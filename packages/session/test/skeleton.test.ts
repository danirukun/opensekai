import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { HUMANOID_PARENTS, type AvatarPose, type AvatarRig, type Quat, type Transform, type Vec3 } from '@opensekai/contracts';
import { guestPoseOf } from '../src/guest-pose';
import { skeletonOf, type BoneFrame, type Skeleton } from '../src/skeleton';
import { avatarRoot } from '../src/spring-resets';

// Physics slice 1 R15. `packages/renderer/test/skeleton-vectors.test.ts` makes the vector file from three-vrm and
// `createAvatarBinding`. This test proves that `skeletonOf` gives the same skeleton from the pose data only.
type Expected = { bones: Record<string, BoneFrame>; scale: number } | { reason: 'rawBones' };
interface Vectors {
    tolerance: number;
    models: Record<string, { metaVersion: '0' | '1'; rig: AvatarRig }>;
    cases: { name: string; model: string; pose: AvatarPose | null; transform: Transform; expected: Expected }[];
}
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as Vectors;
const { tolerance } = vectors;
const worst = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((value, index) => Math.abs(value - b[index]!)));
// A quaternion and its negative are the same rotation.
const turnError = (a: Quat, b: Quat) => Math.min(worst(a, b), worst(a, b.map(value => -value)));
const skeletonFor = (name: string): Skeleton => {
    const item = vectors.cases.find(entry => entry.name === name)!;
    const result = skeletonOf(item.pose ?? undefined, vectors.models[item.model]!.rig, item.transform);
    if (!result.ok) throw new Error(`${name}: ${result.reason}`);
    return result.skeleton;
};
const IDENTITY_TRANSFORM: Transform = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };

it('reads vectors of each kind of R14', () => {
    expect(vectors.tolerance).toBe(1e-5);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(30);
    expect(new Set(vectors.cases.map(item => item.model))).toEqual(new Set(['vrm1', 'vrm0', 'chestless', 'chestless0', 'rotatedRest', 'between']));
    expect(vectors.cases.filter(item => 'reason' in item.expected).map(item => item.name)).toEqual(['Rotated rest: raw bones']);
});
it.each(vectors.cases.map(item => item.name))('gives the skeleton that three-vrm gives: %s', name => {
    const item = vectors.cases.find(entry => entry.name === name)!;
    const result = skeletonOf(item.pose ?? undefined, vectors.models[item.model]!.rig, item.transform);
    if ('reason' in item.expected) {
        expect(result).toEqual({ ok: false, reason: item.expected.reason });
        return;
    }
    if (!result.ok) throw new Error(result.reason);
    expect(Object.keys(result.skeleton.bones).sort()).toEqual(Object.keys(item.expected.bones).sort());
    expect(Math.abs(result.skeleton.scale - item.expected.scale)).toBeLessThanOrEqual(tolerance);
    for (const [bone, frame] of Object.entries(item.expected.bones)) {
        const got = result.skeleton.bones[bone]!;
        expect(worst(got.position, frame.position), `${bone} position ${got.position} / ${frame.position}`).toBeLessThanOrEqual(tolerance);
        expect(turnError(got.rotation, frame.rotation), `${bone} rotation ${got.rotation} / ${frame.rotation}`).toBeLessThanOrEqual(tolerance);
        expect(Math.abs(Math.hypot(...got.rotation) - 1)).toBeLessThanOrEqual(1e-9);
    }
});
it('gives a reason when the rig cannot give a skeleton', () => {
    const { rig } = vectors.models.vrm1!, pose: AvatarPose = { avatarId: 'a', bones: {}, expressions: {} };
    expect(skeletonOf(pose, undefined, IDENTITY_TRANSFORM)).toEqual({ ok: false, reason: 'noRig' });
    const { modelPositions, ...old } = rig;
    expect(skeletonOf(pose, old, IDENTITY_TRANSFORM)).toEqual({ ok: false, reason: 'noModelPositions' });
    const { hips: _hips, ...noHips } = modelPositions!;
    expect(skeletonOf(pose, { ...rig, modelPositions: noHips }, IDENTITY_TRANSFORM)).toEqual({ ok: false, reason: 'noModelPositions' });
    expect(skeletonOf(pose, { ...rig, modelPositions: {} }, IDENTITY_TRANSFORM)).toEqual({ ok: false, reason: 'noModelPositions' });
    // A raw bone needs a rig with identity rest rotations. Without a raw bone, the rest rule does not matter.
    const raw: AvatarPose = { ...pose, bones: { head: { rotation: [0, 0, 0, 1], space: 'raw' } } };
    expect(skeletonOf(raw, { ...rig, identityRest: false }, IDENTITY_TRANSFORM)).toEqual({ ok: false, reason: 'rawBones' });
    expect(skeletonOf(raw, rig, IDENTITY_TRANSFORM).ok).toBe(true);
    expect(skeletonOf(pose, { ...rig, identityRest: false }, IDENTITY_TRANSFORM).ok).toBe(true);
    // No pose is the rest pose (R11), also for a rig that has no skeleton with raw bones.
    expect(skeletonOf(undefined, { ...rig, identityRest: false }, IDENTITY_TRANSFORM).ok).toBe(true);
    expect(skeletonOf(undefined, undefined, IDENTITY_TRANSFORM)).toEqual({ ok: false, reason: 'noRig' });
});
it('has each bone of the rig, and the parent of a bone is its nearest ancestor that the rig has', () => {
    const { rig } = vectors.models.vrm1!;
    // The head alone under the hips: the rig has no spine, chest, or neck.
    const positions = { hips: rig.modelPositions!.hips!, head: rig.modelPositions!.head!, tail: [9, 9, 9] as Vec3 };
    const quarter: Quat = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const pose: AvatarPose = { avatarId: 'a', bones: { hips: { rotation: quarter, space: 'normalized' }, spine: { rotation: quarter, space: 'normalized' }, neck: { rotation: quarter, space: 'normalized' } }, expressions: {} };
    const result = skeletonOf(pose, { ...rig, modelPositions: positions }, IDENTITY_TRANSFORM);
    if (!result.ok) throw new Error(result.reason);
    // A name that is not a humanoid bone is not in the skeleton.
    expect(Object.keys(result.skeleton.bones).sort()).toEqual(['head', 'hips']);
    // The quarter turn of the hips about Z moves the offset (x, y, z) of the head to (-y, x, z). The spine and
    // the neck are not in the rig, so their rotations do not move the head.
    const [hx, hy, hz] = positions.hips, [dx, dy, dz] = [positions.head[0] - hx, positions.head[1] - hy, positions.head[2] - hz];
    expect(worst(result.skeleton.bones.head!.position, [hx - dy, hy + dx, hz + dz])).toBeLessThanOrEqual(1e-12);
    expect(turnError(result.skeleton.bones.head!.rotation, quarter)).toBeLessThanOrEqual(1e-12);
    // Each humanoid parent of the table that the rig has is in the skeleton before its children can use it.
    const full = skeletonFor('VRM 1: each pose kind');
    for (const bone of Object.keys(full.bones)) if (bone !== 'hips') expect(Object.keys(HUMANOID_PARENTS)).toContain(bone);
});
it('ignores bone scales (design call C4), expressions, and the head position of a pose', () => {
    const item = vectors.cases.find(entry => entry.name === 'VRM 0: each pose kind')!, rig = vectors.models.vrm0!.rig;
    const scaled: AvatarPose = { ...item.pose!, boneScales: { spine: 1.5, leftUpperArm: 0.5, hips: 1.2 }, expressions: { happy: 1 }, headPosition: [1, 2, 3] };
    expect(skeletonOf(scaled, rig, item.transform)).toEqual(skeletonOf(item.pose!, rig, item.transform));
});
it('gives the scale of avatarRoot, and puts the hips of the rest pose under the root of the pose and the entity', () => {
    const transform: Transform = { position: [1, 2, 3], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [-2, 0.5, 3] };
    const root = { position: [0.1, 0.2, 0.3] as Vec3, rotation: [0, 0, 0, 1] as Quat };
    const { rig } = vectors.models.vrm1!;
    const result = skeletonOf({ avatarId: 'a', bones: {}, expressions: {}, root }, rig, transform);
    if (!result.ok) throw new Error(result.reason);
    expect(result.skeleton.scale).toBe(avatarRoot(transform, root).scale);
    // The hips in the entity are the root position plus the model position. Then the scale of each axis, the
    // quarter turn about Y ((x, y, z) becomes (z, y, -x)), and the entity position.
    const [x, y, z] = rig.modelPositions!.hips!.map((value, axis) => (value + root.position[axis]!) * transform.scale[axis]!);
    expect(worst(result.skeleton.bones.hips!.position, [1 + z!, 2 + y!, 3 - x!])).toBeLessThanOrEqual(1e-12);
    expect(turnError(result.skeleton.bones.hips!.rotation, transform.rotation)).toBeLessThanOrEqual(1e-12);
});
it('does not change its inputs, and gives the same result for the same inputs', () => {
    const freeze = <T>(value: T): T => {
        if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
        return value;
    };
    for (const item of vectors.cases) {
        const pose = freeze(structuredClone(item.pose ?? undefined)), rig = freeze(structuredClone(vectors.models[item.model]!.rig)), transform = freeze(structuredClone(item.transform));
        expect(skeletonOf(pose, rig, transform)).toEqual(skeletonOf(pose, rig, transform));
    }
});
// R12 and the safeguard: the chest fold is for the skeleton only. A host plays a guest pose on a different model,
// so `guestPoseOf` keeps the chest value on the chest for each rig.
it('guestPoseOf keeps a chest value on the chest for a rig without a chest', () => {
    const item = vectors.cases.find(entry => entry.name === 'No chest: a chest offset and a chest translation')!;
    const withChest = guestPoseOf(item.pose!, vectors.models.vrm1!.rig), without = guestPoseOf(item.pose!, vectors.models.chestless!.rig);
    expect(without).toEqual(withChest);
    expect(without.bones.chest).toBeDefined();
    expect(without.bones.spine).toBeDefined();
});
