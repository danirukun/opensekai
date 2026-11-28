import type {HandPoseId, Quat, Vec3} from '@opensekai/contracts';
import {eulerToQuat, IDENTITY, slerpQuat} from '../bone-offsets';
import {evaluateHandPose} from '../hand-poses';

export type OverlayBone = {rotation: Quat; space: 'normalized'; position?: Vec3};
export type BoneMap = Record<string, OverlayBone>;
export type PoseEvaluator = (elapsedMs: number, speed: number) => BoneMap;

const DEG = Math.PI / 180;

export const rotX = (deg: number): Quat => {
  const h = deg * DEG * 0.5;
  return [Math.sin(h), 0, 0, Math.cos(h)];
};

export const rotY = (deg: number): Quat => {
  const h = deg * DEG * 0.5;
  return [0, Math.sin(h), 0, Math.cos(h)];
};

export const rotZ = (deg: number): Quat => {
  const h = deg * DEG * 0.5;
  return [0, 0, Math.sin(h), Math.cos(h)];
};

export const mulQ = (a: Quat, b: Quat): Quat => {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
};

export const chainQ = (...qs: Quat[]): Quat => qs.reduce(mulQ, IDENTITY);

export const boneQ = (rotation: Quat, position?: Vec3): OverlayBone =>
  position ? {rotation, space: 'normalized', position} : {rotation, space: 'normalized'};

/** Euler YXZ in degrees (matching bone-offsets.ts). +X fwd pitch, +Y turn left, +Z tilt right. */
export const boneE = (x: number, y: number, z: number, position?: Vec3): OverlayBone =>
  boneQ(eulerToQuat([x, y, z]), position);

export interface ArmSpec {
  /** Shoulder shrug up (+) or drop (-). */
  shUp?: number;
  /** Shoulder roll forward (+) or back (-). */
  shFwd?: number;
  /** Degrees down from T-pose (74 = hanging near side; negative = raised above horizontal). */
  down?: number;
  /** Forward pitch of lowered arm (+ swings forward in front of torso, - swings behind back). */
  fwd?: number;
  /** Horizontal swing across midline (+ forward/inward across chest, - open outward). */
  across?: number;
  /** Axial humerus twist (+ internal/elbow out & forearm folds across chest, - external/forearm folds up to head). */
  twist?: number;
  /** Anatomical elbow flexion in degrees (>= 0). Always bends forward anatomically. */
  elbow?: number;
  /** Forearm pronation/supination twist (+ palm back/down, - palm forward/up). */
  forearmTwist?: number;
  /** Wrist [pitch/twist X, ulnar/radial Y, flex/extend Z] in right-hand sign convention (auto-mirrored for left). */
  hand?: Vec3;
  /** Optional finger pose preset for this hand. */
  fingers?: HandPoseId;
}

export function armBones(side: 'left' | 'right', spec: ArmSpec): BoneMap {
  const s = side === 'left' ? -1 : 1;
  const out: BoneMap = {};
  const shUp = spec.shUp ?? 0;
  const shFwd = spec.shFwd ?? 0;
  if (shUp !== 0 || shFwd !== 0) {
    // Left shoulder (+X): +Z is up (-s), -Y is forward (+s).
    out[`${side}Shoulder`] = boneQ(mulQ(rotY(shFwd * s), rotZ(-shUp * s)));
  }
  const down = spec.down ?? 72;
  const fwd = spec.fwd ?? 6;
  const across = spec.across ?? 0;
  const twist = spec.twist ?? 0;
  const upperQ = chainQ(rotX(-fwd), rotY(across * s), rotZ(down * s), rotX(twist));
  out[`${side}UpperArm`] = boneQ(upperQ);

  const elbow = Math.max(0, spec.elbow ?? 14);
  const forearmTwist = spec.forearmTwist ?? 0;
  // Anatomical elbow flex is -Y on left, +Y on right.
  out[`${side}LowerArm`] = boneQ(mulQ(rotY(elbow * s), rotX(forearmTwist)));

  const [hx, hy, hz] = spec.hand ?? [0, 0, 0];
  out[`${side}Hand`] = boneQ(eulerToQuat([hx, hy * s, hz * s]));

  if (spec.fingers) {
    Object.assign(out, evaluateHandPose(side, spec.fingers));
  }
  return out;
}

export interface LegSpec {
  /** Thigh forward lift (+90 = sitting horizontal forward, -20 = extended back). */
  fwd?: number;
  /** Standing outward abduction (+ spreads legs apart, - crosses inward). */
  spread?: number;
  /** Seated horizontal splay around world Y (+ opens raised knees wide apart, - pulls knees together). */
  splay?: number;
  /** Axial thigh external rotation (+ turns knees/toes outward for agura, - turns inward for W-sitting). */
  turnout?: number;
  /** Anatomical knee flexion in degrees (>= 0). Always bends shin backward. */
  knee?: number;
  /** Foot plantarflexion (+ toes point down) / dorsiflexion (- toes pull up). */
  footPitch?: number;
  /** Foot yaw (+ turns toes outward). */
  footYaw?: number;
  /** Foot roll (+ tilts sole inward). */
  footRoll?: number;
}

export function legBones(side: 'left' | 'right', spec: LegSpec): BoneMap {
  const s = side === 'left' ? -1 : 1;
  const fwd = spec.fwd ?? 0;
  const spread = spec.spread ?? 0;
  const splay = spec.splay ?? 0;
  const turnout = spec.turnout ?? 0;
  const knee = Math.max(0, spec.knee ?? 0);
  const footPitch = spec.footPitch ?? 0;
  const footYaw = spec.footYaw ?? 0;
  const footRoll = spec.footRoll ?? 0;

  const upperQ = chainQ(
    rotY(-splay * s),
    rotX(-fwd),
    rotZ(-spread * s),
    rotY(-turnout * s),
  );
  const out: BoneMap = {
    [`${side}UpperLeg`]: boneQ(upperQ),
    [`${side}LowerLeg`]: boneQ(rotX(knee)),
    [`${side}Foot`]: boneQ(eulerToQuat([footPitch, -footYaw * s, -footRoll * s])),
  };
  return out;
}

export interface BodyPoseSpec {
  hips?: Vec3;
  hipsPos?: Vec3;
  spine?: Vec3;
  chest?: Vec3;
  upperChest?: Vec3;
  neck?: Vec3;
  head?: Vec3;
  leftArm?: ArmSpec;
  rightArm?: ArmSpec;
  leftLeg?: LegSpec;
  rightLeg?: LegSpec;
}

export function buildPose(spec: BodyPoseSpec): BoneMap {
  const out: BoneMap = {};
  if (spec.hips || spec.hipsPos) {
    const [x, y, z] = spec.hips ?? [0, 0, 0];
    out.hips = boneE(x, y, z, spec.hipsPos);
  }
  if (spec.spine) out.spine = boneE(...spec.spine);
  if (spec.chest) out.chest = boneE(...spec.chest);
  if (spec.upperChest) out.upperChest = boneE(...spec.upperChest);
  if (spec.neck) out.neck = boneE(...spec.neck);
  if (spec.head) out.head = boneE(...spec.head);
  if (spec.leftArm) Object.assign(out, armBones('left', spec.leftArm));
  if (spec.rightArm) Object.assign(out, armBones('right', spec.rightArm));
  if (spec.leftLeg) Object.assign(out, legBones('left', spec.leftLeg));
  if (spec.rightLeg) Object.assign(out, legBones('right', spec.rightLeg));
  return out;
}

export const staticPose = (spec: BodyPoseSpec): PoseEvaluator => {
  const cached = buildPose(spec);
  return () => {
    const copy: BoneMap = {};
    for (const [k, v] of Object.entries(cached)) {
      copy[k] = v.position
        ? {space: 'normalized', rotation: [...v.rotation] as Quat, position: [...v.position] as Vec3}
        : {space: 'normalized', rotation: [...v.rotation] as Quat};
    }
    return copy;
  };
};

export const osc = (elapsedMs: number, speed: number, periodMs: number, phaseOffset = 0): number => {
  const p = periodMs <= 0 ? 1000 : periodMs;
  const t = ((elapsedMs * speed) % p) / p;
  return Math.sin((t * 2 * Math.PI) + phaseOffset);
};

export const lerpVec3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export const ZERO_VEC: Vec3 = [0, 0, 0];

export function blendBoneMaps(a: BoneMap, b: BoneMap, t: number): BoneMap {
  const clamped = Math.min(1, Math.max(0, t));
  const out: BoneMap = {};
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const qa = a[name]?.rotation ?? IDENTITY;
    const qb = b[name]?.rotation ?? IDENTITY;
    const pa = a[name]?.position;
    const pb = b[name]?.position;
    const pos = pa || pb ? lerpVec3(pa ?? ZERO_VEC, pb ?? ZERO_VEC, clamped) : undefined;
    const rot = clamped <= 0 ? ([...qa] as Quat) : clamped >= 1 ? ([...qb] as Quat) : slerpQuat(qa, qb, clamped);
    out[name] = boneQ(rot, pos);
  }
  return out;
}
