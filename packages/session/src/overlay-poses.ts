import type {BodyPart, OverlayPoseId} from '@opensekai/contracts';
import {bodyPartOf} from '@opensekai/contracts';
import {blendBoneMaps, type BoneMap, type OverlayBone, type PoseEvaluator} from './poses/helpers';
import {FACE_ONLY_POSES} from './poses/face-only';
import {IDLE_POSES} from './poses/idles';
import {LAYER_POSES} from './poses/layers';
import {EMOTE_POSES} from './poses/emotes';
import {SITTING_POSES} from './poses/sitting';

export type {OverlayBone};

const EVALUATORS: Record<OverlayPoseId, PoseEvaluator> = {
  ...FACE_ONLY_POSES,
  ...IDLE_POSES,
  ...LAYER_POSES,
  ...EMOTE_POSES,
  ...SITTING_POSES,
};

export function evaluateOverlayPose(pose: OverlayPoseId, elapsedMs: number, speed = 1): BoneMap {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('Animation time must be finite and nonnegative');
  }
  const safeSpeed = Number.isFinite(speed) && speed >= 0 ? speed : 1;
  return EVALUATORS[pose](elapsedMs, safeSpeed);
}

export function maskOverlayBones(bones: BoneMap, maskedBodyParts: readonly BodyPart[]): BoneMap {
  if (maskedBodyParts.length === 0) return bones;
  const allow = new Set(maskedBodyParts);
  const out: BoneMap = {};
  for (const [name, bone] of Object.entries(bones)) {
    const part = bodyPartOf(name);
    if (part && allow.has(part)) out[name] = bone;
  }
  return out;
}

export function blendOverlayBones(a: BoneMap, b: BoneMap, t: number): BoneMap {
  return blendBoneMaps(a, b, t);
}
