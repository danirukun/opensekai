// Research only: the hit reaction model for spec 1. Hips and legs are kinematic. The spine, chest, neck, head, and arms are
// dynamic bodies on spherical joints with gravity scale 0. A pose spring in world space pulls each dynamic body to its
// tracked orientation and position: dw = (wn^2 * error + 2*wn * (targetVelocity - w)) * dt, and the same for v. No joint motor is used.
// Reports the follow error with no hit, then the head deflection and the recovery time after a ball hits the head.
const RAPIER = (await import(process.argv[2])).default;
await RAPIER.init();
const mul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const conj = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const rot = (q, v) => { const p = mul(mul(q, { x: v[0], y: v[1], z: v[2], w: 0 }), conj(q)); return [p.x, p.y, p.z]; };
const rotvec = q => { const s = q.w < 0 ? -1 : 1, n = Math.hypot(q.x, q.y, q.z); if (n < 1e-9) return [0, 0, 0]; const angle = 2 * Math.atan2(n, q.w * s); return [q.x * s / n * angle, q.y * s / n * angle, q.z * s / n * angle]; };
const rx = a => ({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) });
const side = (sign, tag) => [
  [`${tag}UpperArm`, 'chest', [sign * 0.30, 1.38, 0], 0.11, 0.04, 'x', [sign * 0.17, 1.38, 0]],
  [`${tag}LowerArm`, `${tag}UpperArm`, [sign * 0.55, 1.38, 0], 0.10, 0.035, 'x', [sign * 0.43, 1.38, 0]],
  [`${tag}Hand`, `${tag}LowerArm`, [sign * 0.72, 1.38, 0], 0.03, 0.03, 'x', [sign * 0.67, 1.38, 0]],
];
const SEGMENTS = [
  ['hips', null, [0, 0.95, 0], 0.05, 0.11, 'x', null],
  ['spine', 'hips', [0, 1.10, 0], 0.05, 0.10, 'x', [0, 1.02, 0]],
  ['chest', 'spine', [0, 1.28, 0], 0.07, 0.12, 'x', [0, 1.18, 0]],
  ['neck', 'chest', [0, 1.44, 0], 0.02, 0.04, 'y', [0, 1.40, 0]],
  ['head', 'neck', [0, 1.57, 0], 0.01, 0.10, 'y', [0, 1.48, 0]],
  ...side(-1, 'l'), ...side(1, 'r'),
];
const HALF = Math.SQRT1_2, AXIS_ROT = { y: { x: 0, y: 0, z: 0, w: 1 }, x: { x: 0, y: 0, z: HALF, w: HALF } };
// The tracked pose: each joint turns about its X axis by amplitude * sin(2 pi hz t).
function fk(t, hz, amplitude) {
  const angle = amplitude * Math.sin(2 * Math.PI * hz * t), out = new Map();
  for (const [name, parent, center, , , , joint] of SEGMENTS) {
    if (!parent) { out.set(name, { q: { x: 0, y: 0, z: 0, w: 1 }, p: center, center }); continue; }
    const up = out.get(parent), q = mul(up.q, rx(angle));
    const a = rot(up.q, [joint[0] - up.center[0], joint[1] - up.center[1], joint[2] - up.center[2]]);
    const b = rot(q, [center[0] - joint[0], center[1] - joint[1], center[2] - joint[2]]);
    out.set(name, { q, p: [up.p[0] + a[0] + b[0], up.p[1] + a[1] + b[1], up.p[2] + a[2] + b[2]], center });
  }
  return out;
}
function run({ wn, hz, hit, ballSpeed = 6, ballDensity = 72, feedForward = true }) {
  const dt = 1 / 60, amplitude = 0.25;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  const bodies = new Map();
  for (const [name, parent, center, half, radius, axis, joint] of SEGMENTS) {
    const desc = (parent ? RAPIER.RigidBodyDesc.dynamic().setGravityScale(0) : RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(...center);
    const body = world.createRigidBody(desc);
    world.createCollider(RAPIER.ColliderDesc.capsule(half, radius).setRotation(AXIS_ROT[axis]).setDensity(1000).setCollisionGroups((1 << 16) | 4), body);
    bodies.set(name, { body, center });
    if (!parent) continue;
    const up = bodies.get(parent);
    world.createImpulseJoint(RAPIER.JointData.spherical(
      { x: joint[0] - up.center[0], y: joint[1] - up.center[1], z: joint[2] - up.center[2] },
      { x: joint[0] - center[0], y: joint[1] - center[1], z: joint[2] - center[2] }), up.body, body, true).setContactsEnabled(false);
  }
  const ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -50, 0).setGravityScale(0).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.ball(0.1).setRestitution(0.5).setDensity(ballDensity).setCollisionGroups((4 << 16) | 1), ball);
  const ballMass = ball.mass(), headMass = bodies.get('head').body.mass();
  const degrees = 180 / Math.PI, frames = 600, hitFrame = 240;
  const errors = { head: [], lLowerArm: [], lHand: [], chest: [] }, headPos = [];
  let peak = 0, peakCm = 0, recovered = null, ballAfter = null;
  for (let frame = 0; frame < frames; frame++) {
    const t = frame * dt, now = fk(t, hz, amplitude), next = fk(t + dt, hz, amplitude);
    if (hit && frame === hitFrame) {
      const head = now.get('head').p;
      ball.setTranslation({ x: head[0], y: head[1], z: head[2] + 1.0 }, true);
      ball.setLinvel({ x: 0, y: 0, z: -ballSpeed }, true);
    }
    for (const [name, entry] of bodies) {
      if (name === 'hips') continue;
      const q = entry.body.rotation(), w = entry.body.angvel();
      const error = rotvec(mul(next.get(name).q, conj(q)));
      const target = feedForward ? rotvec(mul(next.get(name).q, conj(now.get(name).q))).map(value => value / dt) : [0, 0, 0];
      // The spring acts on the velocity, so it does not depend on the mass of the body.
      const wNow = [w.x, w.y, w.z], dw = [0, 1, 2].map(i => (wn * wn * error[i] + 2 * wn * (target[i] - wNow[i])) * dt);
      entry.body.setAngvel({ x: w.x + dw[0], y: w.y + dw[1], z: w.z + dw[2] }, true);
      // The same spring on the position. Without it the joint impulses work against the turn of the body.
      const x = entry.body.translation(), v = entry.body.linvel(), goal = next.get(name).p, from = now.get(name).p;
      const xNow = [x.x, x.y, x.z], vNow = [v.x, v.y, v.z];
      const dv = [0, 1, 2].map(i => (wn * wn * (goal[i] - xNow[i]) + 2 * wn * ((feedForward ? (goal[i] - from[i]) / dt : 0) - vNow[i])) * dt);
      entry.body.setLinvel({ x: v.x + dv[0], y: v.y + dv[1], z: v.z + dv[2] }, true);
    }
    world.step();
    const after = fk(t + dt, hz, amplitude);
    for (const name of Object.keys(errors)) errors[name].push(Math.hypot(...rotvec(mul(after.get(name).q, conj(bodies.get(name).body.rotation())))) * degrees);
    const p = bodies.get('head').body.translation(), target = after.get('head').p;
    headPos.push(Math.hypot(p.x - target[0], p.y - target[1], p.z - target[2]) * 100);
    if (hit && frame >= hitFrame) {
      const e = errors.head[frame];
      if (e > peak) peak = e;
      if (headPos[frame] > peakCm) peakCm = headPos[frame];
      if (peak > 1 && recovered === null && e < 1 && headPos[frame] < 1) recovered = (frame - hitFrame) * dt * 1000;
      if (frame === hitFrame + 30) { const v = ball.linvel(); ballAfter = Math.hypot(v.x, v.y, v.z); }
    }
  }
  const rms = values => Math.sqrt(values.slice(60, hit ? hitFrame : frames).reduce((sum, value) => sum + value * value, 0) / (hit ? hitFrame - 60 : frames - 60));
  const maxOf = values => Math.max(...values.slice(60, hit ? hitFrame : frames));
  world.free();
  return { rms: Object.fromEntries(Object.entries(errors).map(([name, values]) => [name, +rms(values).toFixed(2)])), headCmMax: +maxOf(headPos).toFixed(2), peak: +peak.toFixed(1), peakCm: +peakCm.toFixed(1), recovered, ballAfter: ballAfter === null ? null : +ballAfter.toFixed(2), ballMass: +ballMass.toFixed(2), headMass: +headMass.toFixed(2) };
}
console.log('--- follow error with no hit (RMS degrees between the body and its tracked orientation) ---');
for (const hz of [0.5, 2]) for (const wn of [10, 20, 40]) for (const feedForward of [true, false]) {
  const r = run({ wn, hz, hit: false, feedForward });
  console.log(`${hz} Hz wn ${String(wn).padStart(2)} ff ${feedForward ? 'y' : 'n'} | head ${r.rms.head} chest ${r.rms.chest} elbow ${r.rms.lLowerArm} hand ${r.rms.lHand} deg | head position max ${r.headCmMax} cm`);
}
console.log('--- ball hits the head (0.5 Hz motion) ---');
for (const [ballDensity, label] of [[72, 'light ball'], [1200, 'heavy ball']]) for (const wn of [10, 20, 40]) for (const ballSpeed of [6, 12]) {
  const r = run({ wn, hz: 0.5, hit: true, ballSpeed, ballDensity });
  console.log(`${label} ${r.ballMass} kg at ${ballSpeed} m/s, head ${r.headMass} kg, wn ${String(wn).padStart(2)} | head turns ${r.peak} deg, moves ${r.peakCm} cm | back within 1 deg and 1 cm after ${r.recovered === null ? 'no recovery in 6 s' : r.recovered.toFixed(0) + ' ms'} | ball leaves at ${r.ballAfter} m/s`);
}
