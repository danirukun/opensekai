import {describe, expect, it} from 'vitest';
import {
  AvatarPoseSchema,
  BUILTIN_POSE_CATALOG,
  OVERLAY_POSE_IDS,
  makeSmokeScene,
} from '@opensekai/contracts';
import {blendOverlayBones, evaluateOverlayPose} from '../src/overlay-poses';
import {composeAvatarAnimation} from '../src/avatar-animation-compose';

describe('evaluateOverlayPose', () => {
  it('evaluates all 85 built-in poses deterministically with unit normalized quaternions', () => {
    expect(OVERLAY_POSE_IDS.length).toBe(85);
    for (const meta of BUILTIN_POSE_CATALOG) {
      const a = evaluateOverlayPose(meta.id, 0);
      const b = evaluateOverlayPose(meta.id, 0);
      expect(a).toEqual(b);
      expect(Object.keys(a).length).toBeGreaterThan(0);
      for (const bone of Object.values(a)) {
        expect(bone.space).toBe('normalized');
        expect(bone.rotation.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...bone.rotation)).toBeCloseTo(1, 5);
        if (bone.position) expect(bone.position.every(Number.isFinite)).toBe(true);
      }
      expect(
        AvatarPoseSchema.safeParse({avatarId: 'a', baseBones: a, bones: {}, expressions: {}}).success,
      ).toBe(true);
    }
  });

  it('animates every pose marked animated and keeps static poses constant', () => {
    for (const meta of BUILTIN_POSE_CATALOG) {
      const t0 = evaluateOverlayPose(meta.id, 0, 1);
      const samples = [120, 370, 620].map(ms => evaluateOverlayPose(meta.id, ms, 1));
      if (meta.animated) {
        const diffIdx = samples.findIndex(s => JSON.stringify(s) !== JSON.stringify(t0));
        expect(diffIdx, `${meta.id} should animate`).toBeGreaterThanOrEqual(0);
        const ms = [120, 370, 620][diffIdx]!;
        expect(evaluateOverlayPose(meta.id, ms / 2, 2)).toEqual(samples[diffIdx]);
      } else {
        for (const s of samples) expect(s, `${meta.id} should stay static`).toEqual(t0);
      }
    }
  });

  it('gives distinct held poses and lowers hips for sitting/sleeping poses', () => {
    const rest = evaluateOverlayPose('rest', 0);
    const selfie = evaluateOverlayPose('selfie', 0);
    expect(rest.rightUpperArm!.rotation).not.toEqual(selfie.rightUpperArm!.rotation);
    expect(evaluateOverlayPose('sitNormalFemale', 0).hips?.position?.[1]).toBeLessThan(-0.2);
    expect(evaluateOverlayPose('sleepRelaxed', 0).hips?.position?.[1]).toBeLessThan(-0.7);
  });
});

describe('blendOverlayBones', () => {
  it('returns endpoints at t=0 and t=1 and interpolates hips position', () => {
    const a = evaluateOverlayPose('rest', 0);
    const b = evaluateOverlayPose('sitNormalFemale', 0);
    expect(blendOverlayBones(a, b, 0).rightUpperArm!.rotation).toEqual(a.rightUpperArm!.rotation);
    expect(blendOverlayBones(a, b, 1).rightUpperArm!.rotation).toEqual(b.rightUpperArm!.rotation);
    const mid = blendOverlayBones(a, b, 0.5);
    expect(mid.hips?.position?.[1]).toBeCloseTo((b.hips!.position![1]!) * 0.5, 5);
  });

  it('preserves hips position when composing full-body sitting overlay', () => {
    const scene = makeSmokeScene();
    const avatar = scene.entities.find(e => e.kind === 'avatar')!;
    if (avatar.kind !== 'avatar') throw new Error('missing avatar');
    avatar.animation = {
      overlayingPoses: [{
        id: 'sit',
        pose: 'sitNormalFemale',
        maskedBodyParts: ['body', 'leftLeg', 'rightLeg', 'leftArm', 'rightArm'],
        weight: 0.5,
      }],
      overlayTransitionSeconds: 0,
      overrideHandPoses: {},
      handPin: {},
    };
    const {poses} = composeAvatarAnimation(
      [{avatarId: avatar.id, bones: {}, expressions: {}}],
      scene,
      0,
      new Map(),
    );
    const fullY = evaluateOverlayPose('sitNormalFemale', 0).hips!.position![1]!;
    expect(poses[0]!.bones.hips?.position?.[1]).toBeCloseTo(fullY * 0.5, 5);
  });
});
