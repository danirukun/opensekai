import {describe, expect, it} from 'vitest';
import {DEFAULT_AVATAR_ANIMATION} from '@opensekai/contracts';
import {
  animationOf,
  isOverlayClipEntry,
  moveOverlay,
  newOverlayEntry,
  removeOverlay,
  withHandOverride,
  withOverlayClip,
  withOverlayPose,
} from '../src/editor/avatar-animation';

describe('avatar animation editor helpers', () => {
  it('adds a unique overlay entry and switches its pose', () => {
    const base = animationOf(undefined);
    expect(base).toEqual(DEFAULT_AVATAR_ANIMATION);
    const entry = newOverlayEntry([]);
    expect(entry?.id).toBe('overlay-1');
    const withEntry = {...base, overlayingPoses: [entry!]};
    expect(withOverlayPose(withEntry, 'overlay-1', 'wave').overlayingPoses[0]?.pose).toBe('wave');
    const clipped = withOverlayClip(withEntry, 'overlay-1', 'animation_idle');
    expect(isOverlayClipEntry(clipped.overlayingPoses[0]!)).toBe(true);
    expect(isOverlayClipEntry(clipped.overlayingPoses[0]!) && clipped.overlayingPoses[0].assetId).toBe('animation_idle');
  });

  it('reorders and removes overlays and updates hand overrides', () => {
    const animation = {
      ...DEFAULT_AVATAR_ANIMATION,
      overlayingPoses: [
        {id: 'a', pose: 'rest' as const, weight: 1, maskedBodyParts: ['leftArm' as const]},
        {id: 'b', pose: 'selfie' as const, weight: 1, maskedBodyParts: ['rightArm' as const]},
      ],
    };
    expect(moveOverlay(animation, 'a', 1).overlayingPoses.map(e => e.id)).toEqual(['b', 'a']);
    expect(removeOverlay(animation, 'a').overlayingPoses.map(e => e.id)).toEqual(['b']);
    expect(withHandOverride(animation, 'right', {enabled: true, pose: 'fist'}).overrideHandPoses.right).toMatchObject({
      enabled: true,
      pose: 'fist',
      weight: 1,
      highPriority: true,
    });
  });

  it('plain-copies a proxy-backed animation (Svelte state rejects structuredClone)', () => {
    const raw = {
      ...DEFAULT_AVATAR_ANIMATION,
      overrideHandPoses: {left: {enabled: true, pose: 'open' as const, weight: 1, highPriority: true}},
    };
    const proxied = new Proxy(raw, {});
    expect(() => structuredClone(proxied)).toThrow();
    const copy = animationOf(proxied);
    expect(copy.overrideHandPoses.left).toEqual({enabled: true, pose: 'open', weight: 1, highPriority: true});
    copy.overrideHandPoses.left!.enabled = false;
    expect(raw.overrideHandPoses.left.enabled).toBe(true);
  });

  it('applies defaultMask when switching pose categories unless the user customized the mask', () => {
    const base = animationOf(undefined);
    const entry = newOverlayEntry([]);
    const withEntry = {...base, overlayingPoses: [entry!]};
    const sitting = withOverlayPose(withEntry, 'overlay-1', 'sitNormalFemale');
    expect(sitting.overlayingPoses[0]?.maskedBodyParts).toContain('leftLeg');
    expect(sitting.overlayingPoses[0]?.maskedBodyParts).toContain('body');

    const custom = {
      ...base,
      overlayingPoses: [{id: 'overlay-1', pose: 'rest' as const, maskedBodyParts: ['rightArm' as const], weight: 1}],
    };
    const kept = withOverlayPose(custom, 'overlay-1', 'sitNormalFemale');
    expect(kept.overlayingPoses[0]?.maskedBodyParts).toEqual(['rightArm']);
  });
});
