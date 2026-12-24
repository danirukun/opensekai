#!/usr/bin/env node
// VMC sender for the hit reaction checks: a tracked upper body at 60 Hz, as a tracking source that is not a person.
// Usage: node docs/evaluation/rigid-body-physics/tracking-feed.mjs <port> [mode=still|sway|shoulders|shoulders-out] [seconds=600] [stopAfter=0]
//   still          a constant pose with the arms down
//   sway           the spine, the head, and the upper arms move slowly (10° to 20°, periods of 2 s to 3 s)
//   shoulders      the arms down, and the two shoulders go up and down by 20° at 1 Hz
//   shoulders-out  the same shoulder motion with the arms held out to the sides (the rest pose of the arms)
// stopAfter: the feed sends nothing after this number of seconds (0: no stop). SIGUSR1 stops the packets at once.
// The process then stays until `seconds`, so that a check can read the time of the stop.
// It prints one JSON line at the start and one at the stop, each with the time in ms since the epoch.
// Use a VMC source with positions 'rotationsOnly': the feed sends no positions that the avatar can use.
import dgram from 'node:dgram';

const [port = '39561', mode = 'still', seconds = '600', stopAfter = '0'] = process.argv.slice(2);
const pad = buffer => Buffer.concat([buffer, Buffer.alloc(4 - (buffer.length % 4))]);
const text = value => pad(Buffer.from(value, 'utf8'));
const message = (address, types, args) => {
    const values = args.map((value, index) => {
        if (types[index] === 's') return text(value);
        const buffer = Buffer.alloc(4);
        types[index] === 'i' ? buffer.writeInt32BE(value) : buffer.writeFloatBE(value);
        return buffer;
    });
    return Buffer.concat([text(address), text(',' + types), ...values]);
};
const bundle = messages => Buffer.concat([text('#bundle'), Buffer.from([0, 0, 0, 0, 0, 0, 0, 1]), ...messages.flatMap(item => {
    const size = Buffer.alloc(4); size.writeInt32BE(item.length); return [size, item];
})]);
// Unity order: Z, then X, then Y. Degrees.
const quat = (rx, ry, rz) => {
    const h = degrees => degrees * Math.PI / 360;
    const [sx, cx, sy, cy, sz, cz] = [Math.sin(h(rx)), Math.cos(h(rx)), Math.sin(h(ry)), Math.cos(h(ry)), Math.sin(h(rz)), Math.cos(h(rz))];
    return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
};
const wave = (t, period) => Math.sin(2 * Math.PI * t / period);
// The Euler angles (x, y, z in degrees, Unity axes) of each bone at the time t in seconds. In Unity axes, +70° on Z puts the left arm down.
const ARM_DOWN = 70;
const angles = (name, t) => ({
    still: {
        Hips: [0, 0, 0], Spine: [0, 0, 0], Chest: [0, 0, 0], Neck: [0, 0, 0], Head: [0, 0, 0],
        LeftShoulder: [0, 0, 0], RightShoulder: [0, 0, 0],
        LeftUpperArm: [0, 0, ARM_DOWN], RightUpperArm: [0, 0, -ARM_DOWN], LeftLowerArm: [0, 0, 0], RightLowerArm: [0, 0, 0],
    },
    sway: {
        Hips: [0, 0, 0], Spine: [6 * wave(t, 2.3), 0, 10 * wave(t, 3.0)], Chest: [0, 0, 0], Neck: [0, 0, 0],
        Head: [8 * wave(t, 2.1), 15 * wave(t, 2.6), 0],
        LeftShoulder: [0, 0, 0], RightShoulder: [0, 0, 0],
        LeftUpperArm: [10 * wave(t, 2.9), 0, ARM_DOWN + 15 * wave(t, 2.4)], RightUpperArm: [10 * wave(t, 2.9), 0, -ARM_DOWN + 15 * wave(t, 2.4)],
        LeftLowerArm: [0, 0, 0], RightLowerArm: [0, 0, 0],
    },
    shoulders: {
        Hips: [0, 0, 0], Spine: [0, 0, 0], Chest: [0, 0, 0], Neck: [0, 0, 0], Head: [0, 0, 0],
        LeftShoulder: [0, 0, -20 * wave(t, 1)], RightShoulder: [0, 0, 20 * wave(t, 1)],
        LeftUpperArm: [0, 0, ARM_DOWN], RightUpperArm: [0, 0, -ARM_DOWN], LeftLowerArm: [0, 0, 0], RightLowerArm: [0, 0, 0],
    },
    'shoulders-out': {
        Hips: [0, 0, 0], Spine: [0, 0, 0], Chest: [0, 0, 0], Neck: [0, 0, 0], Head: [0, 0, 0],
        LeftShoulder: [0, 0, -20 * wave(t, 1)], RightShoulder: [0, 0, 20 * wave(t, 1)],
        LeftUpperArm: [0, 0, 0], RightUpperArm: [0, 0, 0], LeftLowerArm: [0, 0, 0], RightLowerArm: [0, 0, 0],
    },
}[name]);
if (!angles(mode, 0)) { console.error(`Unknown mode ${mode}`); process.exit(2); }
const frame = t => bundle([
    message('/VMC/Ext/OK', 'i', [1]),
    ...Object.entries(angles(mode, t)).map(([name, [rx, ry, rz]]) => message('/VMC/Ext/Bone/Pos', 'sfffffff', [name, 0, 0, 0, ...quat(rx, ry, rz)])),
]);

const socket = dgram.createSocket('udp4'), start = performance.now(), startedAtMs = Date.now();
let sending = true, packets = 0;
const stop = why => { if (!sending) return; sending = false; console.log(JSON.stringify({ stoppedAtMs: Date.now(), secondsAfterStart: Math.round((performance.now() - start)) / 1000, packets, why })); };
process.on('SIGUSR1', () => stop('SIGUSR1'));
console.log(JSON.stringify({ startedAtMs, mode, port: Number(port), stopAfter: Number(stopAfter) }));
const timer = setInterval(() => {
    const t = (performance.now() - start) / 1000;
    if (t > Number(seconds)) { clearInterval(timer); socket.close(); return; }
    if (Number(stopAfter) > 0 && t > Number(stopAfter)) stop('stopAfter');
    if (!sending) return;
    socket.send(frame(t), Number(port), '127.0.0.1'); packets += 1;
}, 1000 / 60);
