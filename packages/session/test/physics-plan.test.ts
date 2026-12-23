import { expect, it } from 'vitest';
import { makeSmokeScene, type AssetRecord, type MeshPhysics, type SceneEntity, type SceneView, type Transform } from '@opensekai/contracts';
import { bodyKey, planBodies, PHYSICS_MIN_HALF_EXTENT, PROP_ANGULAR_DAMPING } from '../src/physics/plan';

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
