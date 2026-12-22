import type {HandPoseId, Quat, Vec3} from '@opensekai/contracts';
import {FINGER_BONES} from '@opensekai/contracts';
import {eulerToQuat} from './bone-offsets';

export type HandBone = {rotation: Quat; space: 'normalized'};

type FingerCurl = readonly [proximal: number, intermediate: number, distal: number];
type FingerEuler = readonly [proximal: Vec3, intermediate: Vec3, distal: Vec3];
type ThumbEuler = readonly [metacarpal: Vec3, proximal: Vec3, distal: Vec3];
type FingerSpec = FingerCurl | FingerEuler;
type HandShape = {
  thumb: ThumbEuler;
  index: FingerSpec;
  middle: FingerSpec;
  ring: FingerSpec;
  little: FingerSpec;
};

// Degrees applied per finger joint (proximal / intermediate / distal) in the right-hand frame.
// Right hand: +Z curls toward palm, +Y adducts toward thumb (+Z), -Y abducts toward pinky (-Z).
const joints = (amount: number): FingerCurl => [amount * 0.85, amount, amount * 0.75];

const spread = (amount: number, splayY: number): FingerEuler => [
  [0, splayY, amount * 0.85],
  [0, 0, amount],
  [0, 0, amount * 0.75],
];

const claw = (prox: number, mid: number, dist: number, splayY: number): FingerEuler => [
  [0, splayY, prox],
  [0, 0, mid],
  [0, 0, dist],
];

// Right thumb: +X folds across palm, +Y abducts outward (+Z), -Y opposes inward (-Z), +Z curls tip down.
// Left mirrors YXZ across the sagittal plane as [x, -y, -z].
const thumbShape = (fold: number, abduct: number, curl: number): ThumbEuler => [
  [fold, abduct, curl * 0.25],
  [fold * 0.55, abduct * 0.7, curl],
  [fold * 0.2, abduct * 0.25, curl * 0.75],
];

const pinchIndex = (curl: number, adduct: number): FingerEuler => [
  [0, adduct, curl * 0.7],
  [0, adduct * 0.45, curl],
  [0, adduct * 0.2, curl * 0.85],
];

const SHAPES: Record<HandPoseId, HandShape> = {
  open: {
    thumb: [[2, 12, 0], [0, 4, 2], [0, 0, 2]],
    index: spread(5, 4),
    middle: spread(6, 1),
    ring: spread(8, -2),
    little: spread(10, -5),
  },
  idle: {
    thumb: thumbShape(24, -4, 12),
    index: spread(20, 3),
    middle: spread(26, 0),
    ring: spread(32, -2),
    little: spread(38, -4),
  },
  fist: {
    thumb: thumbShape(70, 22, 42),
    index: joints(95),
    middle: joints(98),
    ring: joints(100),
    little: joints(102),
  },
  grab: {
    thumb: thumbShape(34, 4, 28),
    index: spread(54, 4),
    middle: spread(58, 1),
    ring: spread(62, -2),
    little: spread(66, -4),
  },
  pinch1: {
    thumb: thumbShape(16, -16, 8),
    index: pinchIndex(55, -8),
    middle: joints(58),
    ring: joints(64),
    little: joints(68),
  },
  pinch2: {
    thumb: thumbShape(20, -20, 10),
    index: pinchIndex(70, -10),
    middle: joints(82),
    ring: joints(86),
    little: joints(88),
  },
  hold1: {
    thumb: thumbShape(46, -6, 26),
    index: joints(66),
    middle: joints(70),
    ring: joints(74),
    little: joints(76),
  },
  hold2: {
    thumb: thumbShape(28, 6, 18),
    index: spread(42, 3),
    middle: spread(46, 0),
    ring: spread(50, -2),
    little: spread(54, -4),
  },
  okayDokey: {
    thumb: thumbShape(22, -18, 12),
    index: pinchIndex(58, -10),
    middle: spread(10, 6),
    ring: spread(14, -1),
    little: spread(18, -8),
  },
  peace: {
    thumb: thumbShape(58, -10, 36),
    index: spread(4, 12),
    middle: spread(4, -10),
    ring: joints(86),
    little: joints(90),
  },
  point1: {
    thumb: thumbShape(56, -8, 34),
    index: spread(3, 2),
    middle: joints(86),
    ring: joints(90),
    little: joints(92),
  },
  point2: {
    thumb: thumbShape(58, -10, 36),
    index: spread(3, -2),
    middle: spread(3, 2),
    ring: joints(88),
    little: joints(92),
  },
  hangLoose: {
    thumb: [[-2, 22, -2], [0, 8, -2], [0, 0, -2]],
    index: joints(86),
    middle: joints(90),
    ring: joints(92),
    little: spread(4, -12),
  },
  rockOn: {
    thumb: thumbShape(56, -10, 34),
    index: spread(4, 8),
    middle: joints(88),
    ring: joints(90),
    little: spread(4, -10),
  },
  pistolGrip: {
    thumb: [[-4, 24, -4], [0, 8, -2], [0, 0, -2]],
    index: spread(4, 2),
    middle: joints(84),
    ring: joints(88),
    little: joints(90),
  },
  scoop: {
    thumb: thumbShape(22, -14, 14),
    index: claw(30, 38, 28, -3),
    middle: claw(32, 40, 30, -1),
    ring: claw(34, 42, 32, 2),
    little: claw(36, 44, 34, 5),
  },
  scratch: {
    thumb: thumbShape(24, -4, 34),
    index: claw(14, 74, 68, 8),
    middle: claw(16, 78, 72, 2),
    ring: claw(18, 78, 72, -4),
    little: claw(20, 74, 68, -10),
  },
  screwYou: {
    thumb: thumbShape(56, -6, 34),
    index: joints(88),
    middle: spread(3, 0),
    ring: joints(90),
    little: joints(92),
  },
  splayedOut: {
    thumb: [[-4, 24, -4], [0, 8, -4], [0, 0, -4]],
    index: spread(0, 16),
    middle: spread(0, 5),
    ring: spread(0, -7),
    little: spread(0, -18),
  },
  thumbsUp: {
    thumb: [[-4, 22, -4], [0, 8, -4], [0, 0, -4]],
    index: joints(90),
    middle: joints(94),
    ring: joints(96),
    little: joints(98),
  },
};

const DIGIT = /^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/;

const sideBones = (side: 'left' | 'right') =>
  FINGER_BONES.filter(name => name.startsWith(side));

const scaleEuler = (euler: Vec3, sign: number): Vec3 => [euler[0], euler[1] * sign, euler[2] * sign];

function boneRotation(shape: HandShape, bone: string, sign: number): Quat {
  const match = DIGIT.exec(bone);
  if (!match) return eulerToQuat([0, 0, 0]);
  const digit = match[2] as 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Little';
  const joint = match[3]!;
  if (digit === 'Thumb') {
    const index = joint === 'Metacarpal' ? 0 : joint === 'Proximal' ? 1 : 2;
    return eulerToQuat(scaleEuler(shape.thumb[index]!, sign));
  }
  const digitShape = shape[digit.toLowerCase() as 'index' | 'middle' | 'ring' | 'little'];
  const curlIndex = joint === 'Proximal' ? 0 : joint === 'Intermediate' ? 1 : 2;
  const sample = digitShape[curlIndex]!;
  const euler: Vec3 = typeof sample === 'number' ? [0, 0, sample] : sample;
  return eulerToQuat(scaleEuler(euler, sign));
}

export function evaluateHandPose(side: 'left' | 'right', pose: HandPoseId): Record<string, HandBone> {
  const shape = SHAPES[pose];
  const sign = side === 'left' ? -1 : 1;
  const out: Record<string, HandBone> = {};
  for (const bone of sideBones(side)) {
    out[bone] = {space: 'normalized', rotation: boneRotation(shape, bone, sign)};
  }
  return out;
}
