import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { makeSmokeScene, type AssetRecord, type AvatarPhysics, type AvatarPose, type AvatarRig, type MeshPhysics, type Quat, type SceneEntity, type SceneView, type Transform, type Vec3 } from '@opensekai/contracts';
import { BODY_BOUNCE, BODY_DENSITY, BODY_FRICTION, BODY_RATIOS, MAX_PHYSICAL_CHARACTERS, bodyKey, bodyOfBone, planBodies, restBodies, PHYSICS_MIN_HALF_EXTENT, PROP_ANGULAR_DAMPING, type BodySpec } from '../src/physics/plan';
import { skeletonOf } from '../src/skeleton';

const group = (physics: Partial<MeshPhysics> = {}): MeshPhysics => ({ body: 'dynamic', shape: 'box', mass: 2, bounce: 0.4, friction: 0.6, ...physics });
const at = (transform: Partial<Transform> = {}): Transform => ({ position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...transform });
const box = (id: string, physics?: MeshPhysics, transform?: Partial<Transform>, visible = true): SceneEntity => ({ id, name: id, visible, transform: at(transform), kind: 'mesh', source: { kind: 'box' }, ...(physics ? { physics } : {}) });
const model = (id: string, assetId: string | null, physics: MeshPhysics, transform?: Partial<Transform>): SceneEntity => ({ id, name: id, visible: true, transform: at(transform), kind: 'mesh', source: { kind: 'asset', assetId }, physics });
const sceneOf = (...entities: SceneEntity[]): SceneView => ({ ...makeSmokeScene(), entities });
const asset = (id: string, bounds?: AssetRecord['bounds']): AssetRecord => ({ id, format: 'glb', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: id, expressions: [], ...(bounds ? { bounds } : {}) });
const records = (...list: AssetRecord[]) => (id: string) => list.find(item => item.id === id);
const none = records();
const close = (actual: readonly number[], expected: readonly number[]) => actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 9));

// Physics slice 2 R7.
it('plans a dynamic body of the class prop for a Dynamic prop, with the group values and the input transform', () => {
    const half = Math.SQRT1_2;
    const plan = planBodies(sceneOf(box('crate', group(), { position: [1, 2, 3], rotation: [0, half, 0, half], scale: [2, 4, 6] })), none);
    expect(plan.skipped).toEqual([]);
    const { rotation, ...body } = plan.bodies[0]!;
    expect(plan.bodies.length).toBe(1);
    expect(body).toEqual({ id: 'crate', entityId: 'crate', class: 'prop', kind: 'dynamic', shape: { kind: 'box', half: [1, 2, 3] }, offset: [0, 0, 0], orientation: [0, 0, 0, 1], mass: 2, bounce: 0.4, friction: 0.6, angularDamping: PROP_ANGULAR_DAMPING, position: [1, 2, 3] });
    close(rotation, [0, half, 0, half]);
});
it('plans a kinematic body for a Fixed prop', () => {
    expect(planBodies(sceneOf(box('shelf', group({ body: 'fixed' }))), none).bodies[0]).toMatchObject({ id: 'shelf', class: 'prop', kind: 'kinematic', mass: 2 });
});
it('plans no body for a prop without a group, a character with a group, and each other entity', () => {
    const scene = makeSmokeScene();
    scene.entities = scene.entities.map(entity => entity.kind === 'avatar' ? { ...entity, physics: { collide: true, reaction: 1 } } : entity);
    expect(planBodies(scene, none)).toEqual({ bodies: [], skipped: [] });
});
it('gives the input rotation as a unit quaternion', () => {
    close(planBodies(sceneOf(box('crate', group(), { rotation: [0, 0, 0, 1.001] })), none).bodies[0]!.rotation, [0, 0, 0, 1]);
});

// Physics slice 2 R8.
it('skips a physical prop that has no bounds, with the reason', () => {
    const scene = sceneOf(model('empty', null, group()), model('gone', 'asset_gone', group()), model('old', 'asset_old', group()), model('good', 'asset_good', group()));
    const plan = planBodies(scene, records(asset('asset_old'), asset('asset_good', { min: [-1, 0, -1], max: [1, 2, 1] })));
    expect(plan.skipped).toEqual([{ entityId: 'empty', reason: 'noModel' }, { entityId: 'gone', reason: 'noModel' }, { entityId: 'old', reason: 'noBounds' }]);
    expect(plan.bodies.map(body => body.id)).toEqual(['good']);
});

// Physics slice 2 R9.
it('makes a box from the bounds and the absolute scale, at the offset of the bounds centre', () => {
    const body = planBodies(sceneOf(model('prop', 'asset', group(), { scale: [2, 1, 0.5] })), records(asset('asset', { min: [-1, 0, -2], max: [3, 2, 2] }))).bodies[0]!;
    expect(body.shape).toEqual({ kind: 'box', half: [4, 1, 1] });
    expect(body.offset).toEqual([2, 1, 0]);
    const mirrored = planBodies(sceneOf(model('prop', 'asset', group(), { scale: [-2, 1, 0.5] })), records(asset('asset', { min: [-1, 0, -2], max: [3, 2, 2] }))).bodies[0]!;
    expect(mirrored.shape).toEqual({ kind: 'box', half: [4, 1, 1] });
    expect(mirrored.offset).toEqual([2, 1, 0]);
});
it('makes a sphere with half of the largest extent as its radius, also under a scale that is not uniform', () => {
    expect(planBodies(sceneOf(box('ball', group({ shape: 'sphere' }), { scale: [0.2, 0.2, 0.2] })), none).bodies[0]!.shape).toEqual({ kind: 'sphere', radius: 0.1 });
    expect(planBodies(sceneOf(box('ball', group({ shape: 'sphere' }), { scale: [1, 3, 2] })), none).bodies[0]!.shape).toEqual({ kind: 'sphere', radius: 1.5 });
});
it('makes a capsule along the longest extent', () => {
    const shape = (scale: Transform['scale']) => planBodies(sceneOf(box('pole', group({ shape: 'capsule' }), { scale })), none).bodies[0]!;
    const upright = shape([1, 4, 0.5]);
    expect(upright.shape).toEqual({ kind: 'capsule', radius: 0.5, halfHeight: 1.5 });
    expect(upright.orientation).toEqual([0, 0, 0, 1]);
    const half = Math.SQRT1_2;
    // The capsule of the engine is along Y: a quarter turn about Z puts it along X, and about X along Z.
    const alongX = shape([4, 1, 0.5]);
    expect(alongX.shape).toEqual({ kind: 'capsule', radius: 0.5, halfHeight: 1.5 });
    close(alongX.orientation, [0, 0, half, half]);
    const alongZ = shape([1, 0.5, 4]);
    expect(alongZ.shape).toEqual({ kind: 'capsule', radius: 0.5, halfHeight: 1.5 });
    close(alongZ.orientation, [half, 0, 0, half]);
    // A cube gives a sphere: the half height is 0.
    expect(shape([1, 1, 1]).shape).toEqual({ kind: 'capsule', radius: 0.5, halfHeight: 0 });
});
it('keeps each half extent and each radius at the minimum or above', () => {
    const flat = records(asset('asset', { min: [-1, 0, -1], max: [1, 0, 1] }));
    const plan = (shape: MeshPhysics['shape'], scale: Transform['scale'] = [1, 1, 1]) => planBodies(sceneOf(model('prop', 'asset', group({ shape }), { scale })), flat).bodies[0]!.shape;
    expect(plan('box')).toEqual({ kind: 'box', half: [1, PHYSICS_MIN_HALF_EXTENT, 1] });
    expect(plan('sphere', [0.001, 1, 0.001])).toEqual({ kind: 'sphere', radius: PHYSICS_MIN_HALF_EXTENT });
    expect(plan('capsule', [0.001, 1, 0.001])).toEqual({ kind: 'capsule', radius: PHYSICS_MIN_HALF_EXTENT, halfHeight: 0 });
});

// Physics slice 2 R10.
it('plans a body for a hidden physical prop', () => {
    expect(planBodies(sceneOf(box('hidden', group(), {}, false)), none).bodies.map(body => body.id)).toEqual(['hidden']);
});

// Physics slice 2 R12: the key of a body is each field except the input transform.
it('gives the same key when only the transform changes, and another key when a body field changes', () => {
    const body = (physics: MeshPhysics, transform?: Partial<Transform>) => planBodies(sceneOf(box('crate', physics, transform)), none).bodies[0]!;
    const key = bodyKey(body(group()));
    expect(bodyKey(body(group(), { position: [1, 2, 3], rotation: [0, 1, 0, 0] }))).toBe(key);
    for (const changed of [group({ body: 'fixed' }), group({ shape: 'sphere' }), group({ mass: 3 }), group({ bounce: 0.5 }), group({ friction: 0.7 })]) expect(bodyKey(body(changed))).not.toBe(key);
    expect(bodyKey(body(group(), { scale: [1, 2, 1] }))).not.toBe(key);
});

// Physics slice 3: the bodies of characters. The rig below has round numbers: a shoulder width of 0.4 m and a hip width of 0.2 m.
const POSITIONS: Record<string, Vec3> = {
    hips: [0, 1, 0], spine: [0, 1.1, 0], chest: [0, 1.2, 0], neck: [0, 1.4, 0], head: [0, 1.5, 0],
    leftUpperArm: [0.2, 1.4, 0], leftLowerArm: [0.5, 1.4, 0], leftHand: [0.75, 1.4, 0],
    rightUpperArm: [-0.2, 1.4, 0], rightLowerArm: [-0.5, 1.4, 0], rightHand: [-0.75, 1.4, 0],
    leftUpperLeg: [0.1, 0.9, 0], leftLowerLeg: [0.1, 0.5, 0], leftFoot: [0.1, 0.1, 0],
    rightUpperLeg: [-0.1, 0.9, 0], rightLowerLeg: [-0.1, 0.5, 0], rightFoot: [-0.1, 0.1, 0],
};
const rigOf = (positions: Record<string, Vec3> = POSITIONS, extra: Partial<AvatarRig> = {}): AvatarRig => ({ metaVersion: '1', restPositions: {}, identityRest: true, modelPositions: positions, ...extra });
const without = (...bones: string[]) => Object.fromEntries(Object.entries(POSITIONS).filter(([bone]) => !bones.includes(bone)));
const BOUNDS: NonNullable<AssetRecord['bounds']> = { min: [-0.8, 0, -0.2], max: [0.8, 1.7, 0.2] };
const avatarAsset = (id: string, rig?: AvatarRig, bounds: AssetRecord['bounds'] | null = BOUNDS): AssetRecord => ({ ...asset(id, bounds ?? undefined), format: 'vrm', ...(rig ? { rig } : {}) });
const performer = makeSmokeScene().entities.find(entity => entity.kind === 'avatar')!;
const avatar = (id: string, assetId: string | null, extra: { transform?: Partial<Transform>; visible?: boolean; physics?: AvatarPhysics } = {}): SceneEntity =>
    ({ ...structuredClone(performer), id, name: id, assetId, visible: extra.visible ?? true, transform: at(extra.transform), ...(extra.physics ? { physics: extra.physics } : {}) } as SceneEntity);
const ball = box('ball', group({ shape: 'sphere' }), { position: [0, 3, 0], scale: [0.2, 0.2, 0.2] });
const hero = records(avatarAsset('asset_hero', rigOf()));
const characterBodies = (plan: { bodies: BodySpec[] }, entityId = 'hero') => plan.bodies.filter(body => body.class === 'character' && body.entityId === entityId);
const bodyOf = (plan: { bodies: BodySpec[] }, bone: string, entityId = 'hero') => { const body = bodyOfBone(plan.bodies, entityId, bone); if (!body) throw new Error(`no body for ${bone}`); return body; };
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'];
const half = Math.SQRT1_2;
const ACROSS: Quat = [0, 0, half, half];
const shapeOfBody = ({ shape, offset, orientation }: Pick<BodySpec, 'shape' | 'offset' | 'orientation'>) => ({ shape, offset, orientation });
function expectShape(actual: Pick<BodySpec, 'shape' | 'offset' | 'orientation'>, expected: { radius: number; halfHeight?: number; offset: Vec3; orientation?: Quat }) {
    expect(actual.shape.kind).toBe(expected.halfHeight === undefined ? 'sphere' : 'capsule');
    if (actual.shape.kind === 'box') throw new Error('a character body is not a box');
    expect(actual.shape.radius).toBeCloseTo(expected.radius, 9);
    if (actual.shape.kind === 'capsule') expect(actual.shape.halfHeight).toBeCloseTo(expected.halfHeight!, 9);
    close(actual.offset, expected.offset);
    const turn = expected.orientation ?? [0, 0, 0, 1];
    // A quaternion and its negative are the same rotation.
    const sign = Math.sign(actual.orientation.reduce((sum, value, i) => sum + value * turn[i]!, 0)) || 1;
    close(actual.orientation.map(value => value * sign), turn);
}

// Slice 3 R1 and R4.
it('plans one kinematic body of the class character for each main bone of a character, at the frame of the bone', () => {
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    expect(plan.skipped).toEqual([]);
    expect(plan.bodies[0]!.id).toBe('ball');
    const bodies = characterBodies(plan);
    expect(bodies.map(body => body.bone)).toEqual(BONES);
    expect(bodies.map(body => body.id)).toEqual(BONES.map(bone => `hero:${bone}`));
    expect(new Set(plan.bodies.map(body => body.id)).size).toBe(plan.bodies.length);
    for (const body of bodies) {
        expect(body).toMatchObject({ entityId: 'hero', class: 'character', kind: 'kinematic', friction: BODY_FRICTION, bounce: BODY_BOUNCE, angularDamping: 0 });
        // In the rest pose, the frame of a bone is its rest position with no rotation.
        close(body.position, POSITIONS[body.bone!]!);
        close(body.rotation, [0, 0, 0, 1]);
    }
});
it('gives the ratio table the values of the contract', () => {
    expect(BODY_RATIOS).toEqual({ hipsRadius: 0.66, hipsHalf: 0.28, chestRadius: 0.35, chestHalf: 0.2, neckRadius: 0.12, headScale: 0.85, upperArmRadius: 0.19, lowerArmRadius: 0.14, handOffset: 0.27, handRadius: 0.13, upperLegRadius: 0.15, lowerLegRadius: 0.11, footLength: 0.4, footRadius: 0.5 });
    expect([BODY_FRICTION, BODY_BOUNCE, BODY_DENSITY, MAX_PHYSICAL_CHARACTERS]).toEqual([0.5, 0, 1000, 2]);
});
// Slice 3 R5.
it('makes the torso capsules across the body, between a torso bone and the next one', () => {
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    expectShape(bodyOf(plan, 'hips'), { radius: 0.66 * 0.2, halfHeight: 0.28 * 0.2, offset: [0, 0.05, 0], orientation: ACROSS });
    // The spine has the mean of the hips and the chest values.
    expectShape(bodyOf(plan, 'spine'), { radius: (0.132 + 0.14) / 2, halfHeight: (0.056 + 0.08) / 2, offset: [0, 0.05, 0], orientation: ACROSS });
    expectShape(bodyOf(plan, 'chest'), { radius: 0.35 * 0.4, halfHeight: 0.2 * 0.4, offset: [0, 0.1, 0], orientation: ACROSS });
});
it('makes the neck a capsule to the head bone, and the head a sphere that sits on the head bone', () => {
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    // The neck is 0.1 m long and its radius is 0.048 m: the half height is below the minimum.
    expectShape(bodyOf(plan, 'neck'), { radius: 0.12 * 0.4, halfHeight: PHYSICS_MIN_HALF_EXTENT, offset: [0, 0.05, 0] });
    // The top of the bounds is 0.2 m above the head bone.
    expectShape(bodyOf(plan, 'head'), { radius: 0.85 * 0.1, offset: [0, 0.085, 0] });
});
it('makes each limb a capsule from its bone to the child bone, and each hand a sphere after the hand bone', () => {
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    expectShape(bodyOf(plan, 'leftUpperArm'), { radius: 0.19 * 0.3, halfHeight: 0.15 - 0.057, offset: [0.15, 0, 0], orientation: [0, 0, -half, half] });
    expectShape(bodyOf(plan, 'rightUpperArm'), { radius: 0.057, halfHeight: 0.093, offset: [-0.15, 0, 0], orientation: ACROSS });
    expectShape(bodyOf(plan, 'leftLowerArm'), { radius: 0.14 * 0.25, halfHeight: 0.125 - 0.035, offset: [0.125, 0, 0], orientation: [0, 0, -half, half] });
    expectShape(bodyOf(plan, 'leftHand'), { radius: 0.13 * 0.25, offset: [0.27 * 0.25, 0, 0] });
    expectShape(bodyOf(plan, 'rightHand'), { radius: 0.0325, offset: [-0.0675, 0, 0] });
    expectShape(bodyOf(plan, 'leftUpperLeg'), { radius: 0.15 * 0.4, halfHeight: 0.2 - 0.06, offset: [0, -0.2, 0], orientation: [1, 0, 0, 0] });
    expectShape(bodyOf(plan, 'rightLowerLeg'), { radius: 0.11 * 0.4, halfHeight: 0.2 - 0.044, offset: [0, -0.2, 0], orientation: [1, 0, 0, 0] });
});
it('makes a foot a capsule to the toes bone, and forward without a toes bone', () => {
    // Without toes: 0.4 of the lower leg length forward, with a radius of half of the foot height above the bottom of the bounds.
    expectShape(bodyOf(planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero), 'leftFoot'), { radius: 0.05, halfHeight: 0.08 - 0.05, offset: [0, 0, 0.08], orientation: [half, 0, 0, half] });
    const toes = records(avatarAsset('asset_hero', rigOf({ ...POSITIONS, leftToes: [0.1, 0.1, 0.3], rightToes: [-0.1, 0.1, 0.3] })));
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), toes);
    expectShape(bodyOf(plan, 'leftFoot'), { radius: 0.05, halfHeight: 0.15 - 0.05, offset: [0, 0, 0.15], orientation: [half, 0, 0, half] });
    expect(characterBodies(plan).length).toBe(17);
});
it('lets the spine reach to the neck on a rig without a chest, and makes no neck body on a rig without a neck', () => {
    const chestless = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), records(avatarAsset('asset_hero', rigOf(without('chest')))));
    expect(characterBodies(chestless).map(body => body.bone)).toEqual(BONES.filter(bone => bone !== 'chest'));
    expectShape(bodyOf(chestless, 'spine'), { radius: 0.136, halfHeight: 0.068, offset: [0, 0.15, 0], orientation: ACROSS });
    const neckless = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), records(avatarAsset('asset_hero', rigOf(without('neck')))));
    expect(characterBodies(neckless).map(body => body.bone)).toEqual(BONES.filter(bone => bone !== 'neck'));
    // The chest reaches to the head bone.
    expectShape(bodyOf(neckless, 'chest'), { radius: 0.14, halfHeight: 0.08, offset: [0, 0.15, 0], orientation: ACROSS });
});
it('gives a VRM 0 rig the same shapes and the same places as a VRM 1 rig', () => {
    const flipped = Object.fromEntries(Object.entries(POSITIONS).map(([bone, [x, y, z]]) => [bone, [-x, y, -z] as Vec3]));
    const zero = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), records(avatarAsset('asset_hero', rigOf(flipped, { metaVersion: '0' }))));
    const one = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    for (const bone of BONES) {
        const a = bodyOf(zero, bone), b = bodyOf(one, bone);
        expectShape(a, { radius: (b.shape as { radius: number }).radius, ...(b.shape.kind === 'capsule' ? { halfHeight: b.shape.halfHeight } : {}), offset: b.offset, orientation: b.orientation });
        close(a.position, b.position);
    }
});
it('gives each radius the minimum or above', () => {
    // The bounds end below the head bone, and the feet are at the bottom of the bounds.
    const flat = records(avatarAsset('asset_hero', rigOf(), { min: [-0.8, 0.1, -0.2], max: [0.8, 1.2, 0.2] }));
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), flat);
    expect((bodyOf(plan, 'head').shape as { radius: number }).radius).toBe(PHYSICS_MIN_HALF_EXTENT);
    expect((bodyOf(plan, 'leftFoot').shape as { radius: number }).radius).toBe(PHYSICS_MIN_HALF_EXTENT);
});
it('gives each body a mass from the density and the volume of its shape', () => {
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    expect(bodyOf(plan, 'head').mass).toBeCloseTo(BODY_DENSITY * 4 / 3 * Math.PI * 0.085 ** 3, 9);
    // A capsule: a cylinder and a sphere.
    expect(bodyOf(plan, 'leftUpperArm').mass).toBeCloseTo(BODY_DENSITY * (Math.PI * 0.057 ** 2 * 0.186 + 4 / 3 * Math.PI * 0.057 ** 3), 9);
});
it('gives the rest shapes of a rig as a pure function of the rig and the bounds', () => {
    const rest = restBodies(rigOf(), BOUNDS);
    expect(rest.map(body => body.bone)).toEqual(BONES);
    expect(restBodies(rigOf(), BOUNDS)).toEqual(rest);
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    for (const body of rest) expect(shapeOfBody(bodyOf(plan, body.bone))).toEqual(shapeOfBody(body));
});

// Slice 3 R6 and V4.
it('multiplies the sizes and the offsets by the mean of the absolute axis scales, and changes the key', () => {
    const base = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    const large = planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { transform: { scale: [1, -2, 3] } })), hero);
    expectShape(bodyOf(large, 'head'), { radius: 0.17, offset: [0, 0.17, 0] });
    expectShape(bodyOf(large, 'leftUpperArm'), { radius: 0.114, halfHeight: 0.186, offset: [0.3, 0, 0], orientation: [0, 0, -half, half] });
    expect(bodyOf(large, 'head').mass).toBeCloseTo(8 * bodyOf(base, 'head').mass, 9);
    expect(bodyKey(bodyOf(large, 'head'))).not.toBe(bodyKey(bodyOf(base, 'head')));
});
it('keeps the key of each character body when only the pose or the transform changes', () => {
    const still = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), hero);
    const pose: AvatarPose = { avatarId: 'hero', bones: { leftUpperArm: { rotation: [0, half, 0, half], space: 'normalized' } }, expressions: {} };
    const moved = planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { transform: { position: [1, 0, 2], rotation: [0, half, 0, half] } })), hero, [pose]);
    for (const bone of BONES) expect(bodyKey(bodyOf(moved, bone))).toBe(bodyKey(bodyOf(still, bone)));
    // A copy of a body with another value has another key.
    expect(bodyKey({ ...bodyOf(still, 'head'), mass: 99 })).not.toBe(bodyKey(bodyOf(still, 'head')));
    expect(bodyKey({ ...bodyOf(still, 'head'), friction: 0.1 })).not.toBe(bodyKey(bodyOf(still, 'head')));
});

// Slice 3 R7.
it('puts each body at the frame of its bone in the skeleton of the pose', () => {
    const pose: AvatarPose = { avatarId: 'hero', bones: { leftUpperArm: { rotation: [0, half, 0, half], space: 'normalized' }, hips: { rotation: [0, 0, 0.1, 0.995], space: 'normalized' } }, expressions: {}, root: { position: [0.1, 0, 0.2], rotation: [0, 0.2, 0, 0.98] } };
    const transform: Transform = { position: [1, 0.5, -2], rotation: [0, half, 0, half], scale: [1.5, 1.5, 1.5] };
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { transform })), hero, [pose]);
    const result = skeletonOf(pose, rigOf(), transform);
    if (!result.ok) throw new Error(result.reason);
    for (const bone of BONES) {
        close(bodyOf(plan, bone).position, result.skeleton.bones[bone]!.position);
        close(bodyOf(plan, bone).rotation, result.skeleton.bones[bone]!.rotation);
    }
    // The arm moved: the lower arm is not at its rest place.
    expect(Math.hypot(...bodyOf(plan, 'leftLowerArm').position.map((value, i) => value - bodyOf(planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { transform })), hero), 'leftLowerArm').position[i]!))).toBeGreaterThan(0.3);
});

// Slice 3 R2.
it('skips a character with the reason, when it has no record, no rig, no model positions, no bounds, or raw bones on a rotated rig', () => {
    const rotated = rigOf(POSITIONS, { identityRest: false });
    const list = records(avatarAsset('asset_plain'), avatarAsset('asset_old', { ...rigOf(), modelPositions: undefined } as AvatarRig), avatarAsset('asset_boundless', rigOf(), null), avatarAsset('asset_rotated', rotated));
    const raw: AvatarPose = { avatarId: 'raw', bones: { head: { rotation: [0, 0, 0, 1], space: 'raw' } }, expressions: {} };
    const reason = (assetId: string, poses: AvatarPose[] = []) => planBodies(sceneOf(ball, avatar('raw', assetId)), list, poses);
    expect(reason('asset_gone')).toMatchObject({ skipped: [{ entityId: 'raw', reason: 'noModel' }] });
    expect(reason('asset_plain').skipped).toEqual([{ entityId: 'raw', reason: 'noRig' }]);
    expect(reason('asset_old').skipped).toEqual([{ entityId: 'raw', reason: 'noModelPositions' }]);
    expect(reason('asset_boundless').skipped).toEqual([{ entityId: 'raw', reason: 'noBounds' }]);
    expect(reason('asset_rotated', [raw]).skipped).toEqual([{ entityId: 'raw', reason: 'rawBones' }]);
    for (const assetId of ['asset_gone', 'asset_plain', 'asset_old', 'asset_boundless']) expect(reason(assetId).bodies.map(body => body.id)).toEqual(['ball']);
    expect(reason('asset_rotated', [raw]).bodies.map(body => body.id)).toEqual(['ball']);
    // Without raw bones, the rotated rig has bodies.
    expect(characterBodies(reason('asset_rotated'), 'raw').length).toBe(17);
});
// Slice 3 R3, V1, V6.
it('plans no body and no skipped entry for a character that is hidden, has collide off, or is in a scene without a Dynamic prop body', () => {
    const none17 = (scene: SceneView, list = hero) => expect(planBodies(scene, list).bodies.filter(body => body.class === 'character')).toEqual([]);
    none17(sceneOf(ball, avatar('hero', 'asset_hero', { visible: false })));
    none17(sceneOf(ball, avatar('hero', 'asset_hero', { physics: { collide: false, reaction: 1 } })));
    expect(planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { visible: false }), avatar('off', 'asset_hero', { physics: { collide: false, reaction: 1 } })), hero).skipped).toEqual([]);
    // A character without a model has the reason `noModel` (R2), but not when it is hidden.
    expect(planBodies(sceneOf(ball, avatar('empty', null), avatar('unseen', null, { visible: false })), hero)).toMatchObject({ skipped: [{ entityId: 'empty', reason: 'noModel' }] });
    // A Fixed prop, a prop without a group, and a Dynamic prop that the plan skipped give no character bodies and no reason.
    const fixed = box('shelf', group({ body: 'fixed' }));
    for (const scene of [sceneOf(avatar('hero', 'asset_hero')), sceneOf(fixed, box('plain'), avatar('hero', 'asset_hero')), sceneOf(fixed, avatar('gone', 'asset_gone'))]) {
        const plan = planBodies(scene, hero);
        expect(plan.bodies.filter(body => body.class === 'character')).toEqual([]);
        expect(plan.skipped).toEqual([]);
    }
    expect(planBodies(sceneOf(model('empty', null, group()), avatar('hero', 'asset_hero')), hero)).toEqual({ bodies: [], skipped: [{ entityId: 'empty', reason: 'noModel' }] });
    // With collide on in the group, the character has bodies.
    expect(characterBodies(planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { physics: { collide: true, reaction: 0 } })), hero)).length).toBe(17);
});
// Slice 3 V7.
it('gives bodies to the first 2 characters of the scene that can have them', () => {
    const scene = sceneOf(ball, avatar('gone', 'asset_gone'), avatar('first', 'asset_hero'), avatar('hidden', 'asset_hero', { visible: false }), avatar('second', 'asset_hero', { transform: { position: [2, 0, 0] } }), avatar('third', 'asset_hero'));
    const plan = planBodies(scene, hero);
    expect([...new Set(plan.bodies.filter(body => body.class === 'character').map(body => body.entityId))]).toEqual(['first', 'second']);
    expect(plan.bodies.filter(body => body.class === 'character').length).toBe(2 * 17);
    expect(plan.skipped).toEqual([{ entityId: 'gone', reason: 'noModel' }]);
    close(bodyOf(plan, 'hips', 'second').position, [2, 1, 0]);
});
// Slice 3 R4: an entity ID can have each character, so the ID of a body is made free.
it('gives a character body an ID that no other body of the plan has', () => {
    const taken = box('hero:head', group({ shape: 'sphere' }), { position: [0, 5, 0] });
    const plan = planBodies(sceneOf(taken, avatar('hero', 'asset_hero')), hero);
    expect(new Set(plan.bodies.map(body => body.id)).size).toBe(plan.bodies.length);
    expect(plan.bodies.find(body => body.id === 'hero:head')!.class).toBe('prop');
    expect(bodyOf(plan, 'head')).toMatchObject({ class: 'character', bone: 'head', id: 'hero:head:' });
    expect(bodyOfBone(plan.bodies, 'hero', 'jaw')).toBeUndefined();
    expect(bodyOfBone(plan.bodies, 'nobody', 'head')).toBeUndefined();
});

// Slice 3, "Approach": the rigs of the skeleton vectors (`fixtures/pose/skeleton-vectors.json`), which three-vrm made.
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
it.each(Object.keys(vectors.models))('plans the bodies of the %s rig of the skeleton vectors at the frames of its skeleton', name => {
    const { rig } = vectors.models[name]!;
    // The rigs have 2 sizes. The bounds are from the bones: the top is above the head bone by 0.15 of the height, and the bottom is below the feet.
    const heights = Object.values(rig.modelPositions!).map(position => position[1]);
    const height = rig.modelPositions!.head![1] - Math.min(...heights);
    const bounds = { min: [-height, Math.min(...heights) - 0.04 * height, -height] as Vec3, max: [height, rig.modelPositions!.head![1] + 0.15 * height, height] as Vec3 };
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero')), records(avatarAsset('asset_hero', rig, bounds)));
    const result = skeletonOf(undefined, rig, at());
    if (!result.ok) throw new Error(result.reason);
    const bodies = characterBodies(plan);
    expect(bodies.map(body => body.bone)).toEqual(BONES.filter(bone => Object.hasOwn(rig.modelPositions!, bone)));
    expect(bodies.length).toBe(Object.hasOwn(rig.modelPositions!, 'chest') ? 17 : 16);
    for (const body of bodies) {
        close(body.position, result.skeleton.bones[body.bone!]!.position);
        if (body.shape.kind === 'box') throw new Error('a character body is not a box');
        expect(body.shape.radius).toBeGreaterThan(0.01 * height);
        expect(body.shape.radius).toBeLessThan(0.1 * height);
        expect(body.mass).toBeGreaterThan(0);
        expect(Math.hypot(...body.orientation)).toBeCloseTo(1, 9);
        expect(Math.hypot(...body.offset)).toBeLessThan(0.2 * height);
    }
    // The two arms have almost the same sizes, and the head is above its bone.
    expect((bodyOf(plan, 'leftUpperArm').shape as { radius: number }).radius / (bodyOf(plan, 'rightUpperArm').shape as { radius: number }).radius).toBeCloseTo(1, 1);
    expect(bodyOf(plan, 'head').offset[1]).toBeCloseTo(0.85 * 0.075 * height, 9);
});
// The plan gives `skeletonOf` only the body bones and the bones above them. The frames are those of the full rig.
it('gives the bodies the frames of the full skeleton for a rig with shoulders, an upper chest, fingers, eyes, and a jaw', () => {
    const full = { ...POSITIONS, upperChest: [0, 1.3, 0], leftShoulder: [0.05, 1.4, 0], rightShoulder: [-0.05, 1.4, 0], leftIndexProximal: [0.85, 1.4, 0], rightThumbMetacarpal: [-0.78, 1.4, 0.02], leftEye: [0.03, 1.6, 0.08], jaw: [0, 1.5, 0.05], leftToes: [0.1, 0.02, 0.12] } as Record<string, Vec3>;
    const rig = rigOf(full);
    const quarter: Quat = [0, 0, Math.sin(0.4), Math.cos(0.4)], nod: Quat = [Math.sin(0.2), 0, 0, Math.cos(0.2)];
    const bones = Object.fromEntries(['spine', 'upperChest', 'leftShoulder', 'rightShoulder', 'leftUpperArm', 'leftLowerArm', 'leftIndexProximal', 'rightThumbMetacarpal', 'leftEye', 'jaw', 'rightUpperLeg']
        .map((bone, index) => [bone, { rotation: index % 2 ? nod : quarter, space: 'normalized' as const }]));
    const pose: AvatarPose = { avatarId: 'hero', bones, expressions: {}, root: { position: [0.2, 0, -0.1], rotation: [0, Math.sin(0.3), 0, Math.cos(0.3)] }, boneTranslations: { hips: [0, 0.05, 0] } };
    const transform = at({ position: [1, 0.5, -2], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [1.5, 1.5, 1.5] });
    const plan = planBodies(sceneOf(ball, avatar('hero', 'asset_hero', { transform })), records(avatarAsset('asset_hero', rig)), [pose]);
    const result = skeletonOf(pose, rig, transform);
    if (!result.ok) throw new Error(result.reason);
    const bodies = characterBodies(plan);
    expect(bodies.map(body => body.bone)).toEqual(BONES);
    for (const body of bodies) {
        close(body.position, result.skeleton.bones[body.bone!]!.position);
        close(body.rotation, result.skeleton.bones[body.bone!]!.rotation);
    }
    // The shoulder turn moves the arm: the check above is not empty.
    const still = skeletonOf({ ...pose, bones: { ...bones, leftShoulder: { rotation: [0, 0, 0, 1], space: 'normalized' } } }, rig, transform);
    if (!still.ok) throw new Error(still.reason);
    expect(Math.hypot(...bodyOf(plan, 'leftHand').position.map((value, axis) => value - still.skeleton.bones.leftHand!.position[axis]!))).toBeGreaterThan(0.05);
});
it('gives 2 characters with one model and 2 scales their own sizes in each frame', () => {
    const scene = sceneOf(ball, avatar('small', 'asset_hero'), avatar('large', 'asset_hero', { transform: { scale: [2, 2, 2] } }));
    const first = planBodies(scene, hero), second = planBodies(scene, hero);
    expect((bodyOf(first, 'head', 'large').shape as { radius: number }).radius).toBeCloseTo(0.17, 9);
    expect((bodyOf(first, 'head', 'small').shape as { radius: number }).radius).toBeCloseTo(0.085, 9);
    // The second frame has the same shape objects: the plan made no new sizes.
    for (const id of ['small', 'large']) expect(bodyOf(second, 'head', id).shape).toBe(bodyOf(first, 'head', id).shape);
});
