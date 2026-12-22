import type { Quat, Vec3 } from '@opensekai/contracts';
import { slerpQuat } from './bone-offsets';

export const JITTER_MIN_MS = 30;
export const JITTER_MAX_MS = 100;
export const EXTRAPOLATE_MS = 100;
export const STALE_AFTER_MS = 1000;

export interface RemoteBone {
  rotation: Quat;
  position?: Vec3;
}

export interface RemotePoseFrame {
  seq: number;
  sendAtMs: number;
  arrivedAtMs: number;
  bones: Record<string, RemoteBone>;
  expressions: Record<string, number>;
  root?: { position: Vec3; rotation: Quat };
}

export interface ShownPose {
  bones: Record<string, RemoteBone>;
  expressions: Record<string, number>;
  root?: { position: Vec3; rotation: Quat };
}

export type RemotePlayout =
  | { phase: 'empty' }
  | { phase: 'buffer'; dueAtMs: number }
  | { phase: 'show'; mode: 'sample' | 'interpolate' | 'extrapolate' | 'hold'; dueAtMs: number; pose: ShownPose }
  | { phase: 'stale'; dueAtMs: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function ordered(frames: readonly RemotePoseFrame[]): RemotePoseFrame[] {
  return [...frames].sort((a, b) => a.sendAtMs - b.sendAtMs || a.seq - b.seq);
}

export function bufferDelayMs(frames: readonly RemotePoseFrame[]): number {
  const poses = ordered(frames);
  if (poses.length < 2) return JITTER_MIN_MS;
  let peak = 0;
  for (let i = 1; i < poses.length; i++) {
    const sendDelta = poses[i]!.sendAtMs - poses[i - 1]!.sendAtMs;
    const arriveDelta = poses[i]!.arrivedAtMs - poses[i - 1]!.arrivedAtMs;
    peak = Math.max(peak, Math.abs(arriveDelta - sendDelta));
  }
  return clamp(peak, JITTER_MIN_MS, JITTER_MAX_MS);
}

function copyPose(frame: RemotePoseFrame): ShownPose {
  const bones = Object.fromEntries(Object.entries(frame.bones).map(([name, bone]) => [name, {
    rotation: [...bone.rotation] as Quat,
    ...(bone.position ? { position: [...bone.position] as Vec3 } : {}),
  }]));
  return {
    bones,
    expressions: { ...frame.expressions },
    ...(frame.root ? { root: { position: [...frame.root.position] as Vec3, rotation: [...frame.root.rotation] as Quat } } : {}),
  };
}

function mixBone(a: RemoteBone, b: RemoteBone, t: number): RemoteBone {
  return {
    rotation: slerpQuat(a.rotation, b.rotation, t),
    ...(a.position && b.position ? { position: lerpVec(a.position, b.position, t) } : {}),
  };
}

function mixPose(a: RemotePoseFrame, b: RemotePoseFrame, t: number): ShownPose {
  const names = new Set([...Object.keys(a.bones), ...Object.keys(b.bones)]);
  const bones: Record<string, RemoteBone> = {};
  for (const name of names) {
    const left = a.bones[name];
    const right = b.bones[name];
    if (left && right) bones[name] = mixBone(left, right, t);
    else if (right) bones[name] = mixBone(right, right, 0);
    else if (left) bones[name] = mixBone(left, left, 0);
  }
  const expressions: Record<string, number> = {};
  for (const name of new Set([...Object.keys(a.expressions), ...Object.keys(b.expressions)])) {
    expressions[name] = lerp(a.expressions[name] ?? 0, b.expressions[name] ?? 0, t);
  }
  const root = a.root && b.root
    ? { position: lerpVec(a.root.position, b.root.position, t), rotation: slerpQuat(a.root.rotation, b.root.rotation, t) }
    : undefined;
  return { bones, expressions, ...(root ? { root } : {}) };
}

function extrapolate(previous: RemotePoseFrame, newest: RemotePoseFrame, extraMs: number): ShownPose {
  const span = newest.sendAtMs - previous.sendAtMs;
  const damp = 1 - extraMs / EXTRAPOLATE_MS;
  const step = span > 0 ? (extraMs / span) * damp : 0;
  const names = new Set([...Object.keys(previous.bones), ...Object.keys(newest.bones)]);
  const bones: Record<string, RemoteBone> = {};
  for (const name of names) {
    const from = previous.bones[name];
    const to = newest.bones[name];
    if (!to) continue;
    const rotation = from ? slerpQuat(to.rotation, slerpQuat(from.rotation, to.rotation, 2), step) : [...to.rotation] as Quat;
    const position = from?.position && to.position
      ? lerpVec(to.position, lerpVec(from.position, to.position, 2), step)
      : to.position ? [...to.position] as Vec3 : undefined;
    bones[name] = { rotation, ...(position ? { position } : {}) };
  }
  const root = newest.root
    ? {
        position: previous.root && newest.root ? lerpVec(newest.root.position, lerpVec(previous.root.position, newest.root.position, 2), step) : [...newest.root.position] as Vec3,
        rotation: previous.root ? slerpQuat(newest.root.rotation, slerpQuat(previous.root.rotation, newest.root.rotation, 2), step) : [...newest.root.rotation] as Quat,
      }
    : undefined;
  return { bones, expressions: { ...newest.expressions }, ...(root ? { root } : {}) };
}

export function playRemote(frames: readonly RemotePoseFrame[], nowMs: number, offsetMs = 0): RemotePlayout {
  if (!Number.isFinite(nowMs)) throw new RangeError('Invalid playout time');
  if (!Number.isFinite(offsetMs) || offsetMs < 0) throw new RangeError('Offset is delay only');
  const poses = ordered(frames);
  if (poses.length === 0) return { phase: 'empty' };
  const delay = bufferDelayMs(poses);
  const origin = poses[0]!;
  const newest = poses[poses.length - 1]!;
  const playoutSend = nowMs - origin.arrivedAtMs + origin.sendAtMs - delay - offsetMs;
  const dueAtMs = origin.arrivedAtMs + (newest.sendAtMs - origin.sendAtMs) + delay + offsetMs;
  if (playoutSend < origin.sendAtMs) return { phase: 'buffer', dueAtMs: origin.arrivedAtMs + delay + offsetMs };
  if (nowMs >= dueAtMs + STALE_AFTER_MS) return { phase: 'stale', dueAtMs };
  let index = 0;
  while (index < poses.length - 1 && poses[index + 1]!.sendAtMs <= playoutSend) index += 1;
  const left = poses[index]!;
  const right = poses[index + 1];
  if (right && playoutSend <= right.sendAtMs) {
    const span = right.sendAtMs - left.sendAtMs;
    const t = span > 0 ? (playoutSend - left.sendAtMs) / span : 0;
    return { phase: 'show', mode: t === 0 ? 'sample' : 'interpolate', dueAtMs, pose: t === 0 ? copyPose(left) : mixPose(left, right, t) };
  }
  const extra = playoutSend - newest.sendAtMs;
  if (extra <= EXTRAPOLATE_MS && poses.length >= 2) {
    return { phase: 'show', mode: 'extrapolate', dueAtMs, pose: extrapolate(poses[poses.length - 2]!, newest, extra) };
  }
  return { phase: 'show', mode: 'hold', dueAtMs, pose: copyPose(newest) };
}
