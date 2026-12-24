import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { makeSmokeScene, PhysicsProbeSchema, physicsProbeOff, rotateByQuaternion, type AssetRecord, type AvatarPose, type AvatarRig, type MeshPhysics, type Quat, type SceneEntity, type SceneView, type Transform, type Vec3 } from '@opensekai/contracts';
import { skeletonOf } from '../src/skeleton';
import { TELEPORT_LIMITS } from '../src/spring-resets';
import { multiplyQuat } from '../src/bone-offsets';
import type { BodyState, Contact, JointSpec, PhysicsEngine, PhysicsWorld, WorldOptions } from '../src/physics/engine';
import { launchVelocity, type LaunchPropEffect } from '../src/physics/launch';
import { bodyKey, bodyOfBone, type BodyKind, type BodySpec } from '../src/physics/plan';
import { REACTING_BONES, REACTION_END_TICKS, REACTION_FADE_SECONDS, REACTION_IMPULSE_STEPS, REACTION_MAX_SECONDS, REACTION_MAX_STEP, REACTION_REHIT_SECONDS, angleBetween, angleOf, hitImpulse, rotationOf } from '../src/physics/reaction';
import { createPhysicsStage, FLOOR_BOUNCE, FLOOR_FRICTION, PHYSICS_GRAVITY, PHYSICS_MAX_STEPS, PHYSICS_PROBE_WINDOW, PHYSICS_RANGE, PHYSICS_RESET_LIMIT, PHYSICS_STEP_SECONDS, type PhysicsStage } from '../src/physics/stage';

// Physics slice 2 R11 to R22 and R27: the stage with a stub of the engine interface (D9).
// The stub world: in each step a dynamic body goes down 1 m, and a kinematic body goes to its target. A step takes 0.5 ms of the injected clock.
// Slice 5: `setKind` changes the kind of a body. A dynamic body with the gravity scale 0 moves with its linear velocity, and its rotation
// stays. The world keeps each impulse and does not apply it. Each step takes the next list of `state.contacts` as the contacts of that step.
interface StubBody { key: string; spec: BodySpec; state: BodyState; target: { position: Vec3; rotation: Quat } | null; kind: BodyKind; gravity: number }
interface StubWorld extends PhysicsWorld { options: WorldOptions; bodies: Map<string, StubBody>; calls: string[]; targets: Quat[]; steps: number; freed: boolean; joints: readonly JointSpec[]; impulses: { id: string; impulse: Vec3; point: Vec3 }[]; touching: Contact[] }
function harness() {
    const state = { clock: 0, throwSteps: 0, thrown: undefined as unknown, poison: null as string | null, loads: 0, logs: [] as unknown[], records: [] as AssetRecord[], contacts: [] as Contact[][] };
    const worlds: StubWorld[] = [];
    const engine: PhysicsEngine = {
        createWorld(options) {
            const bodies = new Map<string, StubBody>(), calls: string[] = [], targets: Quat[] = [];
            const world: StubWorld = {
                options, bodies, calls, targets, steps: 0, freed: false, joints: [], impulses: [], touching: [],
                setBodies(specs) {
                    calls.push(`setBodies ${specs.map(spec => spec.id).join(',')}`);
                    const keys = new Map(specs.map(spec => [spec.id, bodyKey(spec)]));
                    for (const [id, body] of bodies) if (keys.get(id) !== body.key) bodies.delete(id);
                    for (const spec of specs) if (!bodies.has(spec.id)) bodies.set(spec.id, { key: keys.get(spec.id)!, spec, target: null, kind: spec.kind, gravity: 1, state: { position: [...spec.position], rotation: [...spec.rotation], linear: [0, 0, 0], angular: [0, 0, 0], mass: spec.mass } });
                },
                place(id, position, rotation) { calls.push(`place ${id} ${position.join(',')}`); const body = bodies.get(id); if (body) { body.target = null; body.state = { ...body.state, position: [...position], rotation: [...rotation], linear: [0, 0, 0], angular: [0, 0, 0] }; } },
                setTarget(id, position, rotation) { calls.push(`target ${id} ${position.join(',')}`); targets.push(rotation); const body = bodies.get(id); if (body) body.target = { position: [...position], rotation: [...rotation] }; },
                setVelocity(id, linear, angular) { calls.push(`velocity ${id}`); const body = bodies.get(id); if (body) body.state = { ...body.state, linear, angular }; },
                step() {
                    state.clock += 0.5;
                    calls.push('step');
                    if (state.throwSteps > 0) { state.throwSteps -= 1; throw state.thrown === undefined ? new Error('step failed') : state.thrown; }
                    world.steps += 1;
                    for (const body of bodies.values()) {
                        if (body.kind === 'dynamic' && body.gravity === 0) body.state.position = body.state.position.map((value, axis) => value + body.state.linear[axis]! * options.stepSeconds) as Vec3;
                        else if (body.kind === 'dynamic') body.state.position[1] -= 1;
                        else if (body.target) { body.state.position = body.target.position; body.state.rotation = body.target.rotation; }
                    }
                    if (state.poison) { const body = bodies.get(state.poison); if (body) body.state.position[0] = Number.NaN; }
                    world.touching = state.contacts.shift() ?? [];
                },
                read: id => { const body = bodies.get(id); return body ? structuredClone(body.state) : null; },
                free() { world.freed = true; },
                setKind(id, kind, gravity) { calls.push(`kind ${id} ${kind} ${gravity}`); const body = bodies.get(id); if (body) { body.kind = kind; body.gravity = gravity; body.target = null; } },
                setJoints(joints) { calls.push(`joints ${joints.map(joint => `${joint.parent}>${joint.child}`).join(',')}`); world.joints = joints; },
                applyImpulse(id, impulse, point) { calls.push(`impulse ${id}`); world.impulses.push({ id, impulse, point }); },
                contacts: () => world.touching,
            };
            worlds.push(world);
            return world;
        },
    };
    let settle: { resolve(engine: PhysicsEngine): void; reject(error: unknown): void };
    const loaded = new Promise<PhysicsEngine>((resolve, reject) => { settle = { resolve, reject }; });
    const stage = createPhysicsStage({ record: id => state.records.find(item => item.id === id), load: () => { state.loads += 1; return loaded; }, now: () => state.clock, log: error => state.logs.push(error) });
    const flush = async () => { await loaded.catch(() => undefined); await Promise.resolve(); };
    return { state, worlds, stage, world: () => worlds.at(-1)!, ready: async (loadMs = 0) => { state.clock += loadMs; settle.resolve(engine); await flush(); }, fail: async (error: unknown) => { settle.reject(error); await flush(); } };
}

const group = (physics: Partial<MeshPhysics> = {}): MeshPhysics => ({ body: 'dynamic', shape: 'box', mass: 1, bounce: 0.3, friction: 0.5, ...physics });
const at = (position: Vec3, extra: Partial<Transform> = {}): Transform => ({ position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...extra });
const prop = (id: string, position: Vec3, physics?: MeshPhysics, extra?: Partial<Transform>): SceneEntity => ({ id, name: id, visible: true, transform: at(position, extra), kind: 'mesh', source: { kind: 'box' }, ...(physics ? { physics } : {}) });
const sceneOf = (...props: SceneEntity[]): SceneView => { const scene = makeSmokeScene(); scene.entities.push(...props); return scene; };
const POSES: AvatarPose[] = [];
const frame = (stage: PhysicsStage, scene: SceneView, tick: number, revision = 0) => stage.advance({ scene, poses: POSES, tick, revision });
// The character of the smoke scene has a model without a record in this harness. With a body of a Dynamic prop in the plan, the plan skips it (slice 3 R2).
const NO_MODEL = [{ entityId: 'performer', reason: 'noModel' }];
const placeOf = (scene: SceneView, id: string) => scene.entities.find(entity => entity.id === id)!.transform;
// A stage in the state `ready` after one frame at tick 0, with the given props.
async function readyWith(...props: SceneEntity[]) {
    const h = harness(), scene = sceneOf(...props);
    frame(h.stage, scene, 0);
    await h.ready();
    return { ...h, scene };
}

// R17.
it('stays off and loads nothing for a scene without a physical prop, and gives the same scene and poses', () => {
    const { stage, state } = harness(), scene = sceneOf(prop('plain', [0, 1, 0]));
    const out = frame(stage, scene, 0);
    expect(out.scene).toBe(scene);
    expect(out.poses).toBe(POSES);
    expect(state.loads).toBe(0);
    expect(stage.probe()).toStrictEqual(physicsProbeOff());
});
// R17 and R18.
it('starts the load one time when the plan gets a body, and passes the frames unchanged while it loads', () => {
    const { stage, state, worlds } = harness(), scene = sceneOf(prop('crate', [0, 5, 0], group()));
    for (const tick of [0, 1, 2]) {
        const out = frame(stage, scene, tick);
        expect(out.scene).toBe(scene);
        expect(out.poses).toBe(POSES);
    }
    expect(state.loads).toBe(1);
    expect(worlds.length).toBe(0);
    expect(stage.probe()).toStrictEqual({ ...physicsProbeOff(), engine: 'loading', skipped: NO_MODEL });
});
// R18, R14, R15, R16, R27.
it('builds the world in the next frame after the load, makes one step, and moves only the Dynamic prop in the output', async () => {
    const h = harness(), { stage, state } = h;
    const scene = sceneOf(prop('crate', [0, 5, 0], group(), { scale: [1, 2, 1] }), prop('shelf', [2, 1, 0], group({ body: 'fixed' })), prop('plain', [4, 1, 0]));
    const before = structuredClone(scene);
    frame(stage, scene, 7);
    await h.ready(120);
    expect(stage.probe()).toMatchObject({ engine: 'loading', loadMs: 120, props: 0 });
    const out = frame(stage, scene, 8);
    expect(h.worlds.length).toBe(1);
    expect(h.world().options).toEqual({ gravity: PHYSICS_GRAVITY, stepSeconds: PHYSICS_STEP_SECONDS, floor: { friction: FLOOR_FRICTION, bounce: FLOOR_BOUNCE } });
    expect(h.world().steps).toBe(1);
    expect(placeOf(out.scene, 'crate')).toEqual({ position: [0, 4, 0], rotation: [0, 0, 0, 1], scale: [1, 2, 1] });
    // The input scene, the poses, and each other entity are the same objects.
    expect(scene).toEqual(before);
    expect(out.poses).toBe(POSES);
    for (const entity of scene.entities) if (entity.id !== 'crate') expect(out.scene.entities.find(item => item.id === entity.id)).toBe(entity);
    expect({ ...out.scene, entities: [] }).toEqual({ ...scene, entities: [] });
    expect(stage.probe()).toStrictEqual({ engine: 'ready', error: null, loadMs: 120, props: 2, characterBodies: 0, reacting: [], steps: 1, stageMs: { mean: 0.5, max: 0.5 }, resets: 0, skipped: NO_MODEL });
    expect(state.loads).toBe(1);
});
it('goes to off when the load ends and the plan has no body', async () => {
    const h = harness(), { stage } = h;
    frame(stage, sceneOf(prop('crate', [0, 5, 0], group())), 0);
    await h.ready(30);
    frame(stage, sceneOf(), 1);
    expect(h.worlds.length).toBe(0);
    expect(stage.probe()).toStrictEqual({ ...physicsProbeOff(), loadMs: 30 });
});
// R18.
it('goes to failed with the error text when the load fails, and stays there', async () => {
    const h = harness(), { stage, state } = h, scene = sceneOf(prop('crate', [0, 5, 0], group()));
    frame(stage, scene, 0);
    await h.fail(new Error('no wasm'));
    expect(stage.probe()).toStrictEqual({ ...physicsProbeOff(), engine: 'failed', error: 'no wasm', skipped: NO_MODEL });
    expect(frame(stage, scene, 1).scene).toBe(scene);
    stage.clear();
    expect(frame(stage, scene, 2).scene).toBe(scene);
    expect(frame(stage, sceneOf(), 3).scene).toBeDefined();
    expect(stage.probe().engine).toBe('failed');
    expect(state.loads).toBe(1);
    expect(state.logs.length).toBe(1);
});
it('cuts a long load error to 512 UTF-16 units without half of a pair, and takes a loader that throws', async () => {
    const h = harness();
    frame(h.stage, sceneOf(prop('crate', [0, 5, 0], group())), 0);
    await h.fail('x'.repeat(511) + '😀 and more');
    const probe = h.stage.probe();
    expect(probe.error).toBe('x'.repeat(511));
    expect(PhysicsProbeSchema.safeParse(probe).success).toBe(true);
    const thrown = createPhysicsStage({ record: () => undefined, load: () => { throw new Error('sync'); }, log: () => undefined });
    frame(thrown, sceneOf(prop('crate', [0, 5, 0], group())), 0);
    expect(thrown.probe()).toMatchObject({ engine: 'failed', error: 'sync' });
});

// R14.
it('makes one step for each tick, no step for a frame in the same tick, and at most the maximum', async () => {
    const h = await readyWith(prop('crate', [0, 1000, 0], group()));
    const steps = (tick: number) => { const before = h.worlds.at(-1)?.steps ?? 0; frame(h.stage, h.scene, tick); expect(h.stage.probe().steps).toBe(h.world().steps - before); return h.world().steps - before; };
    expect(steps(10)).toBe(1);
    expect(steps(11)).toBe(1);
    expect(steps(11)).toBe(0);
    expect(steps(14)).toBe(3);
    expect(steps(40)).toBe(PHYSICS_MAX_STEPS);
    // The stage dropped the ticks above the maximum.
    expect(steps(41)).toBe(1);
});
it('gives the body place in a frame that makes no step', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    frame(h.stage, h.scene, 1);
    expect(placeOf(frame(h.stage, h.scene, 1).scene, 'crate').position).toEqual([0, 49, 0]);
});

// R13.
it('keeps the body of a Dynamic prop while its input does not change, and puts it at a new input', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    frame(h.stage, h.scene, 1);
    frame(h.stage, h.scene, 2);
    expect(h.world().calls.filter(call => call.startsWith('place'))).toEqual([]);
    const moved = sceneOf(prop('crate', [3, 20, 0], group()));
    expect(placeOf(frame(h.stage, moved, 3).scene, 'crate').position).toEqual([3, 19, 0]);
    expect(h.world().calls.filter(call => call.startsWith('place'))).toEqual(['place crate 3,20,0']);
    // The same new input in the next frame is not a change.
    expect(placeOf(frame(h.stage, moved, 4).scene, 'crate').position).toEqual([3, 18, 0]);
    // A rotation change is also a change of the input.
    const turned = sceneOf(prop('crate', [3, 20, 0], group(), { rotation: [0, 1, 0, 0] }));
    expect(placeOf(frame(h.stage, turned, 5).scene, 'crate')).toMatchObject({ position: [3, 19, 0], rotation: [0, 1, 0, 0] });
});
// R13 and D7. The moves are below the teleport limits (V11).
it('moves the target of a Fixed prop in equal parts over the steps of a frame, and keeps its input transform in the output', async () => {
    const h = await readyWith(prop('shelf', [0, 1, 0], group({ body: 'fixed' })));
    frame(h.stage, h.scene, 1);
    expect(h.world().calls.filter(call => call.startsWith('target'))).toEqual([]);
    const moved = sceneOf(prop('shelf', [0.0625, 1, 0.03125], group({ body: 'fixed' })));
    const out = frame(h.stage, moved, 5);
    expect(h.world().calls.filter(call => call.startsWith('target'))).toEqual(['target shelf 0.015625,1,0.0078125', 'target shelf 0.03125,1,0.015625', 'target shelf 0.046875,1,0.0234375', 'target shelf 0.0625,1,0.03125']);
    expect(h.world().calls.filter(call => call.startsWith('place'))).toEqual([]);
    expect(out.scene.entities.find(entity => entity.id === 'shelf')).toBe(moved.entities.find(entity => entity.id === 'shelf'));
    // In a frame without a step the target waits for the next frame.
    const again = sceneOf(prop('shelf', [0.125, 1, 0.03125], group({ body: 'fixed' })));
    frame(h.stage, again, 5);
    frame(h.stage, again, 6);
    expect(h.world().calls.filter(call => call.startsWith('target')).slice(4)).toEqual(['target shelf 0.125,1,0.03125']);
});
it('turns the target of a Fixed prop in equal parts', async () => {
    const h = await readyWith(prop('shelf', [0, 1, 0], group({ body: 'fixed' })));
    frame(h.stage, h.scene, 1);
    const turn = (degrees: number): Quat => [0, Math.sin(degrees * Math.PI / 360), 0, Math.cos(degrees * Math.PI / 360)];
    frame(h.stage, sceneOf(prop('shelf', [0, 1, 0], group({ body: 'fixed' }), { rotation: turn(20) })), 3);
    // A turn of 20 degrees about Y in two steps: 10 degrees, then 20 degrees.
    expect(h.world().targets.length).toBe(2);
    h.world().targets[0]!.forEach((value, i) => expect(value).toBeCloseTo(turn(10)[i]!, 9));
    h.world().targets[1]!.forEach((value, i) => expect(value).toBeCloseTo(turn(20)[i]!, 9));
    expect(h.world().calls.filter(call => call.startsWith('place'))).toEqual([]);
});
// R13 and V11.
it('puts a Fixed prop at its place, with no sweep, when its input moves more than the teleport limits in one frame', async () => {
    const h = await readyWith(prop('shelf', [0, 1, 0], group({ body: 'fixed' })));
    const fixed = (position: Vec3, rotation: Quat = [0, 0, 0, 1]) => sceneOf(prop('shelf', position, group({ body: 'fixed' }), { rotation }));
    const calls = (kind: string) => h.world().calls.filter(call => call.startsWith(kind));
    frame(h.stage, h.scene, 1);
    // 0.3 m in one frame of one step.
    const out = frame(h.stage, fixed([0, 1.3, 0]), 2);
    expect(calls('place')).toEqual(['place shelf 0,1.3,0']);
    expect(calls('target')).toEqual([]);
    expect(h.world().bodies.get('shelf')!.state.position).toEqual([0, 1.3, 0]);
    expect(placeOf(out.scene, 'shelf').position).toEqual([0, 1.3, 0]);
    // The limit is for the move of one frame, also when the frame makes 4 steps.
    frame(h.stage, fixed([0, 1.3 + TELEPORT_LIMITS.metres * 2, 0]), 6);
    expect(calls('place').length).toBe(2);
    expect(calls('target')).toEqual([]);
    // A turn of 45 degrees about Y.
    const turned: Quat = [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)];
    frame(h.stage, fixed([0, 1.3 + TELEPORT_LIMITS.metres * 2, 0], turned), 7);
    expect(calls('place').length).toBe(3);
    expect(calls('target')).toEqual([]);
    // A move below the limits is a sweep again, from the place of the last frame.
    frame(h.stage, fixed([0, 1.3 + TELEPORT_LIMITS.metres * 2.5, 0], turned), 8);
    expect(calls('place').length).toBe(3);
    expect(calls('target')).toEqual([`target shelf 0,${1.3 + TELEPORT_LIMITS.metres * 2.5},0`]);
    // A jump in a frame that makes no step also puts the body at its place.
    frame(h.stage, fixed([5, 1, 0], turned), 8);
    expect(calls('place').at(-1)).toBe('place shelf 5,1,0');
    expect(calls('place').length).toBe(4);
    expect(calls('target').length).toBe(1);
});
it('puts each kinematic body at its place, with no sweep, in a frame in which more ticks passed than the maximum', async () => {
    const h = await readyWith(prop('shelf', [0, 1, 0], group({ body: 'fixed' })), prop('crate', [3, 50, 0], group()));
    const scene = (x: number) => sceneOf(prop('shelf', [x, 1, 0], group({ body: 'fixed' })), prop('crate', [3, 50, 0], group()));
    const calls = (kind: string) => h.world().calls.filter(call => call.startsWith(kind));
    frame(h.stage, h.scene, 1);
    // 0.03125 m in a frame of the maximum of ticks: a sweep.
    frame(h.stage, scene(0.03125), 1 + PHYSICS_MAX_STEPS);
    expect(calls('target').length).toBe(PHYSICS_MAX_STEPS);
    expect(calls('place')).toEqual([]);
    // The same move in a frame that is one tick later than the maximum: the stage dropped a tick, so the move has no speed.
    frame(h.stage, scene(0.0625), 2 + 2 * PHYSICS_MAX_STEPS);
    expect(calls('target').length).toBe(PHYSICS_MAX_STEPS);
    expect(calls('place')).toEqual(['place shelf 0.0625,1,0']);
    expect(h.stage.probe().steps).toBe(PHYSICS_MAX_STEPS);
    // The Dynamic prop is not put at a place: its input did not change.
    expect(h.world().bodies.get('crate')!.state.position[1]).toBe(50 - 1 - 2 * PHYSICS_MAX_STEPS);
});

// R12.
it('makes the world equal to the plan: a new body, no body for a removed prop, and a new body for a changed group', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    frame(h.stage, h.scene, 1);
    expect(h.world().calls.filter(call => call.startsWith('setBodies'))).toEqual(['setBodies crate']);
    frame(h.stage, h.scene, 2);
    expect(h.world().calls.filter(call => call.startsWith('setBodies')).length).toBe(1);
    const two = sceneOf(prop('crate', [0, 50, 0], group()), prop('ball', [5, 9, 0], group({ shape: 'sphere' })));
    const added = frame(h.stage, two, 3);
    expect(placeOf(added.scene, 'ball').position).toEqual([5, 8, 0]);
    expect(placeOf(added.scene, 'crate').position).toEqual([0, 47, 0]);
    expect(h.stage.probe().props).toBe(2);
    // A changed mass makes the body again at the input transform; the other body keeps its motion.
    const heavy = sceneOf(prop('crate', [0, 50, 0], group({ mass: 9 })), prop('ball', [5, 9, 0], group({ shape: 'sphere' })));
    const changed = frame(h.stage, heavy, 4);
    expect(placeOf(changed.scene, 'crate').position).toEqual([0, 49, 0]);
    expect(placeOf(changed.scene, 'ball').position).toEqual([5, 7, 0]);
    expect(h.world().bodies.get('crate')!.state.mass).toBe(9);
    // A scale change is a shape change.
    const large = sceneOf(prop('crate', [0, 50, 0], group({ mass: 9 }), { scale: [2, 2, 2] }), prop('ball', [5, 9, 0], group({ shape: 'sphere' })));
    expect(placeOf(frame(h.stage, large, 5).scene, 'crate')).toEqual({ position: [0, 49, 0], rotation: [0, 0, 0, 1], scale: [2, 2, 2] });
    const one = sceneOf(prop('ball', [5, 9, 0], group({ shape: 'sphere' })));
    const removed = frame(h.stage, one, 6);
    expect(h.world().bodies.has('crate')).toBe(false);
    expect(placeOf(removed.scene, 'ball').position).toEqual([5, 5, 0]);
    expect(h.stage.probe().props).toBe(1);
    expect(h.worlds.length).toBe(1);
});
it('gives the skipped props of the plan in the probe', async () => {
    const h = harness();
    h.state.records = [{ id: 'asset_old', format: 'glb', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'old', expressions: [] }];
    const model = (id: string, assetId: string | null): SceneEntity => ({ ...prop(id, [0, 1, 0], group()), source: { kind: 'asset', assetId } } as SceneEntity);
    frame(h.stage, sceneOf(model('empty', null), model('old', 'asset_old')), 0);
    expect(h.state.loads).toBe(0);
    expect(h.stage.probe()).toStrictEqual({ ...physicsProbeOff(), skipped: [{ entityId: 'empty', reason: 'noModel' }, { entityId: 'old', reason: 'noBounds' }] });
});

// R17.
it('frees the world and goes to off when the plan loses its last body, and makes a new world without a new load', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    frame(h.stage, h.scene, 1);
    const empty = sceneOf(prop('crate', [0, 50, 0]));
    expect(frame(h.stage, empty, 2).scene).toBe(empty);
    expect(h.world().freed).toBe(true);
    expect(h.stage.probe()).toStrictEqual({ ...physicsProbeOff(), loadMs: 0 });
    // The prop starts again at its input transform, in the same frame.
    expect(placeOf(frame(h.stage, h.scene, 3).scene, 'crate').position).toEqual([0, 49, 0]);
    expect(h.worlds.length).toBe(2);
    expect(h.state.loads).toBe(1);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', props: 1, steps: 1 });
});

// R19 and R22.
it('frees the world and counts a reset when a step throws, passes that frame unchanged, and builds a new world in the next frame', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    frame(h.stage, h.scene, 1);
    frame(h.stage, h.scene, 2);
    h.state.throwSteps = 1;
    expect(frame(h.stage, h.scene, 3).scene).toBe(h.scene);
    expect(h.worlds[0]!.freed).toBe(true);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 1, props: 0, error: null });
    // The new world starts from the input transforms.
    expect(placeOf(frame(h.stage, h.scene, 4).scene, 'crate').position).toEqual([0, 49, 0]);
    expect(h.worlds.length).toBe(2);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 1, props: 1, steps: 1 });
    expect(h.state.logs.length).toBe(1);
});
it('counts a reset when a body state is not finite', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()), prop('ball', [5, 50, 0], group()));
    frame(h.stage, h.scene, 1);
    h.state.poison = 'ball';
    expect(frame(h.stage, h.scene, 2).scene).toBe(h.scene);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 1 });
    h.state.poison = null;
    expect(placeOf(frame(h.stage, h.scene, 3).scene, 'ball').position).toEqual([5, 49, 0]);
});
it('logs the failures of the stage one time', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    for (const tick of [1, 1000, 2000]) { h.state.throwSteps = 1; frame(h.stage, h.scene, tick); frame(h.stage, h.scene, tick + 1); }
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 3 });
    expect(h.state.logs.length).toBe(1);
});
it('stops after more resets than the limit in 10 s, and builds a new world when the scene revision changes', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    h.state.throwSteps = 100;
    for (let tick = 1; tick <= PHYSICS_RESET_LIMIT.resets; tick++) frame(h.stage, h.scene, tick);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: PHYSICS_RESET_LIMIT.resets });
    expect(frame(h.stage, h.scene, 4).scene).toBe(h.scene);
    expect(h.stage.probe()).toMatchObject({ engine: 'stopped', resets: PHYSICS_RESET_LIMIT.resets + 1, error: 'step failed', props: 0 });
    expect(PhysicsProbeSchema.safeParse(h.stage.probe()).success).toBe(true);
    // While it is stopped, the stage makes no world and no step.
    const worlds = h.worlds.length;
    h.state.throwSteps = 0;
    for (const tick of [5, 6, 700]) expect(frame(h.stage, h.scene, tick).scene).toBe(h.scene);
    expect(h.worlds.length).toBe(worlds);
    expect(placeOf(frame(h.stage, h.scene, 701, 1).scene, 'crate').position).toEqual([0, 49, 0]);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', error: null, props: 1, resets: PHYSICS_RESET_LIMIT.resets + 1 });
});
it('does not stop for resets that are more than 10 s apart', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    // 4 resets, with 601 ticks from the first to the fourth.
    for (const tick of [1, 300, 500, 602]) { h.state.throwSteps = 1; frame(h.stage, h.scene, tick); }
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 4 });
});

// R19.
it('stays stopped, with its error text, when the plan loses its bodies, and ends only when the scene revision changes', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    h.state.throwSteps = 100;
    for (let tick = 1; tick <= PHYSICS_RESET_LIMIT.resets + 1; tick++) frame(h.stage, h.scene, tick);
    h.state.throwSteps = 0;
    const stopped = { engine: 'stopped', error: 'step failed', resets: PHYSICS_RESET_LIMIT.resets + 1, props: 0 };
    expect(h.stage.probe()).toMatchObject(stopped);
    const worlds = h.worlds.length, empty = sceneOf(prop('crate', [0, 50, 0]));
    expect(frame(h.stage, empty, 10).scene).toBe(empty);
    expect(h.stage.probe()).toMatchObject(stopped);
    // The bodies come back at the same revision: the stage is stopped as before.
    expect(frame(h.stage, h.scene, 11).scene).toBe(h.scene);
    expect(h.stage.probe()).toMatchObject(stopped);
    expect(h.worlds.length).toBe(worlds);
    // A new revision with an empty plan ends the state: off, with no error text.
    frame(h.stage, empty, 12, 1);
    expect(h.stage.probe()).toMatchObject({ engine: 'off', error: null, stageMs: null });
    // One failure after that is one reset of a new count, not a stop.
    h.state.throwSteps = 1;
    frame(h.stage, h.scene, 13, 1);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', error: null, resets: PHYSICS_RESET_LIMIT.resets + 2 });
    expect(placeOf(frame(h.stage, h.scene, 14, 1).scene, 'crate').position).toEqual([0, 49, 0]);
});
// R22.
it('gives "Unknown error" for a failure value that has no text form, and does not throw', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    // A value without a prototype has no conversion to a string.
    h.state.thrown = Object.create(null);
    h.state.throwSteps = 100;
    for (let tick = 1; tick <= PHYSICS_RESET_LIMIT.resets + 1; tick++) expect(frame(h.stage, h.scene, tick).scene).toBe(h.scene);
    expect(h.stage.probe()).toMatchObject({ engine: 'stopped', error: 'Unknown error', resets: PHYSICS_RESET_LIMIT.resets + 1 });
    expect(PhysicsProbeSchema.safeParse(h.stage.probe()).success).toBe(true);
    const loading = harness();
    frame(loading.stage, sceneOf(prop('crate', [0, 5, 0], group())), 0);
    await loading.fail(Object.create(null));
    expect(loading.stage.probe()).toMatchObject({ engine: 'failed', error: 'Unknown error' });
    // A message that is not a string, and a log function that throws.
    const thrown = createPhysicsStage({ record: () => undefined, load: () => { throw Object.assign(new Error('x'), { message: 5 }); }, log: () => { throw new Error('log failed'); } });
    expect(frame(thrown, sceneOf(prop('crate', [0, 5, 0], group())), 0).scene).toBeDefined();
    expect(thrown.probe()).toMatchObject({ engine: 'failed', error: 'Unknown error' });
});

// R20.
it('puts a Dynamic prop that is out of range at its input transform, without a reset', async () => {
    const h = await readyWith(prop('crate', [0, -PHYSICS_RANGE + 1.5, 0], group()));
    expect(placeOf(frame(h.stage, h.scene, 1).scene, 'crate').position).toEqual([0, -PHYSICS_RANGE + 0.5, 0]);
    expect(placeOf(frame(h.stage, h.scene, 2).scene, 'crate').position).toEqual([0, -PHYSICS_RANGE + 1.5, 0]);
    expect(h.world().calls.filter(call => call.startsWith('place'))).toEqual([`place crate 0,${-PHYSICS_RANGE + 1.5},0`]);
    expect(placeOf(frame(h.stage, h.scene, 3).scene, 'crate').position).toEqual([0, -PHYSICS_RANGE + 0.5, 0]);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 0 });
    expect(h.worlds.length).toBe(1);
});

// R21.
it('clears to off for a scene replace: frees the world and the counts, and keeps the engine', async () => {
    const h = await readyWith(prop('crate', [0, 50, 0], group()));
    h.state.throwSteps = 1;
    frame(h.stage, h.scene, 1);
    frame(h.stage, h.scene, 2);
    frame(h.stage, h.scene, 3);
    h.stage.clear();
    expect(h.world().freed).toBe(true);
    expect(h.stage.probe()).toStrictEqual({ ...physicsProbeOff(), loadMs: 0 });
    // The next scene starts at its saved places, also when it has the same entity ID.
    expect(placeOf(frame(h.stage, h.scene, 4).scene, 'crate').position).toEqual([0, 49, 0]);
    expect(h.state.loads).toBe(1);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 0 });
});

// R27.
it('gives the mean and the maximum of the stage time over the probe window', async () => {
    const h = await readyWith(prop('crate', [0, 5000, 0], group()));
    // One frame of 4 steps (2 ms), then frames of 1 step (0.5 ms).
    frame(h.stage, h.scene, 0);
    frame(h.stage, h.scene, 100);
    expect(h.stage.probe().stageMs).toEqual({ mean: 1.25, max: 2 });
    for (let tick = 101; tick < 100 + PHYSICS_PROBE_WINDOW; tick++) frame(h.stage, h.scene, tick);
    expect(h.stage.probe().stageMs!.max).toBe(2);
    frame(h.stage, h.scene, 100 + PHYSICS_PROBE_WINDOW);
    frame(h.stage, h.scene, 101 + PHYSICS_PROBE_WINDOW);
    expect(h.stage.probe().stageMs).toEqual({ mean: 0.5, max: 0.5 });
});

it('gives a probe that passes the schema in each state', async () => {
    const off = harness();
    expect(PhysicsProbeSchema.safeParse(off.stage.probe()).success).toBe(true);
    const loading = harness();
    frame(loading.stage, sceneOf(prop('crate', [0, 5, 0], group())), 0);
    expect(PhysicsProbeSchema.safeParse(loading.stage.probe()).success).toBe(true);
    const ready = await readyWith(...Array.from({ length: 16 }, (_, i) => prop(`crate_${i}`, [i, 5, 0], group())));
    frame(ready.stage, ready.scene, 1);
    expect(ready.stage.probe().props).toBe(16);
    expect(PhysicsProbeSchema.safeParse(ready.stage.probe()).success).toBe(true);
});

// Physics slice 3 R7 to R9, R11, R12: the bodies of a character in the stage. The character is `performer` of the smoke scene, with the
// VRM 1 rig of the skeleton vectors. The ball is far away, so the stub world moves only what the stage moves.
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
const RIG = vectors.models.vrm1!.rig;
const heroRecord = (rig: AvatarRig = RIG): AssetRecord => ({ id: 'fixture_vrm_1', format: 'vrm', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'hero', expressions: [], rig, bounds: { min: [-0.7, 0, -0.2], max: [0.7, 1.63, 0.15] } });
const farBall = prop('ball', [50, 1000, 0], group({ shape: 'sphere' }));
const poseOf = (bones: AvatarPose['bones'] = {}, root?: AvatarPose['root']): AvatarPose => ({ avatarId: 'performer', bones, expressions: {}, ...(root ? { root } : {}) });
const HALF = Math.SQRT1_2;
const ARM_TURNED = poseOf({ leftUpperArm: { rotation: [0, HALF, 0, HALF], space: 'normalized' } });
const withPerformer = (scene: SceneView, change: (entity: SceneEntity) => SceneEntity): SceneView => ({ ...scene, entities: scene.entities.map(entity => entity.id === 'performer' ? change(entity) : entity) });
const movedBy = (scene: SceneView, x: number) => withPerformer(scene, entity => ({ ...entity, transform: { ...entity.transform, position: [x, 0, 0] } }));
async function readyWithCharacter(rig: AvatarRig = RIG, ...props: SceneEntity[]) {
    const h = harness(), scene = sceneOf(...(props.length ? props : [farBall]));
    h.state.records = [heroRecord(rig)];
    h.stage.advance({ scene, poses: [poseOf()], tick: 0, revision: 0 });
    await h.ready();
    const calls = (kind: 'place' | 'target') => h.world().calls.filter(call => call.startsWith(`${kind} performer:`));
    const characterIds = () => [...h.world().bodies.keys()].filter(id => id.startsWith('performer:'));
    const run = (poses: AvatarPose[], tick: number, next: SceneView = scene) => h.stage.advance({ scene: next, poses, tick, revision: 0 });
    return { ...h, scene, calls, characterIds, run };
}
const near = (actual: readonly number[], expected: readonly number[]) => actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 9));

it('makes the bodies of a character at the frames of its bones, counts them, and changes no pose (slice 3 R7, R11, R12)', async () => {
    const h = await readyWithCharacter();
    const poses = [poseOf()];
    const out = h.run(poses, 1);
    expect(out.poses).toBe(poses);
    expect(out.scene.entities.find(entity => entity.id === 'performer')).toBe(h.scene.entities.find(entity => entity.id === 'performer'));
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, skipped: [] });
    expect(PhysicsProbeSchema.safeParse(h.stage.probe()).success).toBe(true);
    expect(h.characterIds().length).toBe(17);
    near(h.world().bodies.get('performer:head')!.state.position, RIG.modelPositions!.head!);
    // A new body starts at its place. The same pose in the next frames moves nothing.
    h.run([poseOf()], 2);
    h.run([poseOf()], 6);
    expect([...h.calls('place'), ...h.calls('target')]).toEqual([]);
    expect(h.world().calls.filter(call => call.startsWith('setBodies')).length).toBe(1);
});
it('moves the target of a character body to the frame of its bone, in equal parts over the steps (slice 3 R7)', async () => {
    const h = await readyWithCharacter();
    h.run([poseOf()], 1);
    const out = h.run([ARM_TURNED], 3);
    const result = skeletonOf(ARM_TURNED, RIG, { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] });
    if (!result.ok) throw new Error(result.reason);
    // 2 ticks: 2 steps, and 2 targets for each body that the pose moved. The last target is the frame of the bone.
    for (const bone of ['leftUpperArm', 'leftLowerArm', 'leftHand']) {
        expect(h.calls('target').filter(call => call.startsWith(`target performer:${bone} `)).length).toBe(2);
        near(h.world().bodies.get(`performer:${bone}`)!.state.position, result.skeleton.bones[bone]!.position);
        near(h.world().bodies.get(`performer:${bone}`)!.state.rotation, result.skeleton.bones[bone]!.rotation);
    }
    // The first target of the hand is halfway.
    const hand = h.calls('target').filter(call => call.startsWith('target performer:leftHand '))[0]!.split(' ')[2]!.split(',').map(Number);
    near(hand, RIG.modelPositions!.leftHand!.map((value, i) => (value + result.skeleton.bones.leftHand!.position[i]!) / 2));
    expect(h.calls('target').length).toBe(6);
    expect(h.calls('place')).toEqual([]);
    expect(out.poses[0]).toBe(ARM_TURNED);
});
it('puts each body of a character at its place, with no sweep, when the root of the character makes a teleport (slice 3 R8)', async () => {
    const h = await readyWithCharacter();
    h.run([poseOf()], 1);
    // The entity goes 2 m in one frame.
    h.run([poseOf()], 2, movedBy(h.scene, 2));
    expect(h.calls('place').length).toBe(17);
    expect(h.calls('target')).toEqual([]);
    near(h.world().bodies.get('performer:head')!.state.position, [RIG.modelPositions!.head![0] + 2, RIG.modelPositions!.head![1], RIG.modelPositions!.head![2]]);
    // A move below the limit is a sweep: targets, and no new place.
    h.run([poseOf()], 3, movedBy(h.scene, 2 + TELEPORT_LIMITS.metres / 2));
    expect(h.calls('place').length).toBe(17);
    expect(h.calls('target').length).toBe(17);
    // The root of the pose is a part of the root of the character: a half turn is a teleport.
    h.run([poseOf({}, { position: [0, 0, 0], rotation: [0, 1, 0, 0] })], 4, movedBy(h.scene, 2 + TELEPORT_LIMITS.metres / 2));
    expect(h.calls('target').length).toBe(17);
    expect(h.calls('place').length).toBe(2 * 17);
    // A teleport in a frame that makes no step also puts the bodies at their place.
    h.run([poseOf()], 4, movedBy(h.scene, 9));
    expect(h.calls('place').length).toBe(3 * 17);
    expect(h.calls('target').length).toBe(17);
});
it('puts the bodies of a character at their places, with no sweep, in a frame in which more ticks passed than the maximum (slice 2 V11)', async () => {
    const h = await readyWithCharacter();
    h.run([poseOf()], 1);
    h.run([ARM_TURNED], 2 + PHYSICS_MAX_STEPS);
    expect(h.calls('place').length).toBe(3);
    expect(h.calls('target')).toEqual([]);
    const result = skeletonOf(ARM_TURNED, RIG, { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] });
    if (!result.ok) throw new Error(result.reason);
    near(h.world().bodies.get('performer:leftHand')!.state.position, result.skeleton.bones.leftHand!.position);
});
it('moves a limb that goes far in one frame as a sweep, when the root does not make a teleport (slice 3 R8)', async () => {
    const h = await readyWithCharacter();
    h.run([poseOf()], 1);
    h.run([ARM_TURNED], 2);
    expect(h.calls('place')).toEqual([]);
    expect(h.calls('target').length).toBe(3);
});
it('removes the bodies of a character while its pose has raw bones on a rotated rig, and makes them again after that (slice 3 R9)', async () => {
    const h = await readyWithCharacter({ ...RIG, identityRest: false });
    h.run([poseOf()], 1);
    expect(h.stage.probe()).toMatchObject({ characterBodies: 17, skipped: [] });
    h.run([poseOf({ head: { rotation: [0, 0, 0, 1], space: 'raw' } })], 2);
    expect(h.characterIds()).toEqual([]);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 0, skipped: [{ entityId: 'performer', reason: 'rawBones' }] });
    // The bodies come back as new bodies, also at a place that is far from the last one: no sweep.
    h.run([poseOf()], 3, movedBy(h.scene, 5));
    expect(h.characterIds().length).toBe(17);
    expect(h.stage.probe()).toMatchObject({ characterBodies: 17, skipped: [] });
    expect([...h.calls('place'), ...h.calls('target')]).toEqual([]);
    near(h.world().bodies.get('performer:hips')!.state.position, [RIG.modelPositions!.hips![0] + 5, RIG.modelPositions!.hips![1], RIG.modelPositions!.hips![2]]);
});
it('removes the bodies when collide goes off or the character is hidden, and makes them again at a model or scale change (slice 3 R3, R6)', async () => {
    const h = await readyWithCharacter();
    h.run([poseOf()], 1);
    h.run([poseOf()], 2, withPerformer(h.scene, entity => ({ ...entity, physics: { collide: false, reaction: 1 } } as SceneEntity)));
    expect(h.characterIds()).toEqual([]);
    expect(h.stage.probe()).toMatchObject({ characterBodies: 0, skipped: [] });
    h.run([poseOf()], 3);
    expect(h.characterIds().length).toBe(17);
    h.run([poseOf()], 4, withPerformer(h.scene, entity => ({ ...entity, visible: false })));
    expect(h.characterIds()).toEqual([]);
    h.run([poseOf()], 5);
    const before = h.world().bodies.get('performer:head')!.spec.shape;
    // A scale change makes each body again with the new size, at its place.
    h.run([poseOf()], 6, withPerformer(h.scene, entity => ({ ...entity, transform: { ...entity.transform, scale: [1.1, 1.1, 1.1] } })));
    const after = h.world().bodies.get('performer:head')!.spec.shape;
    expect((after as { radius: number }).radius).toBeCloseTo((before as { radius: number }).radius * 1.1, 9);
    expect([...h.calls('place'), ...h.calls('target')]).toEqual([]);
});
it('makes no character body for a scene whose only physical prop is Fixed (slice 3 V6)', async () => {
    const h = await readyWithCharacter(RIG, prop('shelf', [0, 1, 0], group({ body: 'fixed' })));
    h.run([poseOf()], 1);
    expect(h.characterIds()).toEqual([]);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 0, skipped: [] });
});
it('keeps the last root of a character for one world only (slice 3 R8)', async () => {
    const h = await readyWithCharacter();
    h.run([poseOf()], 1);
    h.stage.clear();
    // After a scene replace, the character is at another place. Its bodies are new, and nothing is put or swept.
    h.run([poseOf()], 2, movedBy(h.scene, 7));
    expect(h.worlds.length).toBe(2);
    expect([...h.calls('place'), ...h.calls('target')]).toEqual([]);
    expect(h.characterIds().length).toBe(17);
});

// Physics slice 4 R12, R13, R15, R16: the launch in the stage. The prop is a model with its origin at a corner, so the centre of its shape is not its origin.
const cornerRecord: AssetRecord = { id: 'asset_corner', format: 'glb', sha256: 'b'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'corner', expressions: [], bounds: { min: [0, 0, 0], max: [0.2, 0.4, 0.2] } };
const QUARTER: Quat = [0, HALF, 0, HALF];
const thrownBall = (position: Vec3 = [0.5, 1, 3], rotation: Quat = QUARTER): SceneEntity => ({ ...prop('ball', position, group({ shape: 'sphere' }), { rotation }), source: { kind: 'asset', assetId: 'asset_corner' } } as SceneEntity);
const launchOf = (extra: Partial<LaunchPropEffect> = {}): LaunchPropEffect => ({ kind: 'launchProp', entityId: 'ball', avatarId: 'performer', bone: 'head', speed: 8, nodeId: 'throw', ...extra });
const centre = (spec: BodySpec): Vec3 => { const [x, y, z] = rotateByQuaternion(spec.offset, spec.rotation); return [spec.position[0] + x, spec.position[1] + y, spec.position[2] + z]; };
async function readyToLaunch(...props: SceneEntity[]) {
    const h = harness(), scene = sceneOf(...(props.length ? props : [thrownBall()]));
    h.state.records = [heroRecord(), cornerRecord];
    const poses = [poseOf()];
    const run = (tick: number, launches?: LaunchPropEffect[], next: SceneView = scene) => h.stage.advance({ scene: next, poses, tick, revision: 0, ...(launches ? { launches } : {}) });
    run(0);
    await h.ready();
    return { ...h, scene, poses, run };
}

it('launches a prop: puts its body at its input transform and gives it the velocity of the arc, before the steps of the frame (slice 4 R12, R13, R16)', async () => {
    const h = await readyToLaunch();
    h.run(1);
    h.run(2);
    // The stub moved the body of the prop 2 m down.
    expect(h.world().bodies.get('ball')!.state.position).toEqual([0.5, -1, 3]);
    const before = structuredClone(h.scene), calls = h.world().calls.length;
    const out = h.run(4, [launchOf()]);
    expect(out.dropped).toBeUndefined();
    expect(h.world().calls.slice(calls)).toEqual(['place ball 0.5,1,3', 'velocity ball', 'step', 'step']);
    const plan = h.stage.view().plan.bodies, ball = plan.find(spec => spec.id === 'ball')!, head = bodyOfBone(plan, 'performer', 'head')!;
    // The start point is the centre of the shape, which the rotation of the prop moves, and not the origin of the prop.
    expect(ball.offset.some(value => value !== 0)).toBe(true);
    near(centre(ball), [0.5 + ball.offset[2], 1 + ball.offset[1], 3 - ball.offset[0]]);
    const state = h.world().bodies.get('ball')!.state;
    near(state.linear, launchVelocity(centre(ball), centre(head), 8, PHYSICS_GRAVITY));
    expect(Math.hypot(...state.linear)).toBeCloseTo(8, 9);
    expect(state.angular).toEqual([0, 0, 0]);
    // The launch starts at the input transform: 2 steps of the stub from there.
    expect(placeOf(out.scene, 'ball').position).toEqual([0.5, -1, 3]);
    near(placeOf(out.scene, 'ball').rotation, QUARTER);
    // R16: the input does not change, and the next frame does not put the prop at its place again.
    expect(h.scene).toEqual(before);
    h.run(5);
    expect(h.world().calls.filter(call => call.startsWith('place') || call.startsWith('velocity')).length).toBe(2);
    expect(placeOf(h.run(6).scene, 'ball').position).toEqual([0.5, -3, 3]);
    // A launch in a frame that makes no step: the prop is at its input transform in the frame, and the velocity is for the next step.
    const still = h.run(6, [launchOf({ bone: 'hips', speed: 3 })]);
    expect(still.dropped).toBeUndefined();
    expect(placeOf(still.scene, 'ball').position).toEqual([0.5, 1, 3]);
    near(h.world().bodies.get('ball')!.state.linear, launchVelocity(centre(ball), centre(bodyOfBone(plan, 'performer', 'hips')!), 3, PHYSICS_GRAVITY));
});

it('aims a launch at the body of the bone in this frame, also in the first frame of a world (slice 4 R13)', async () => {
    const h = await readyToLaunch();
    // The first frame after the load makes the world, and the character is 0.05 m from its last place.
    const moved = movedBy(h.scene, 0.05);
    const out = h.run(1, [launchOf({ bone: 'chest' })], moved);
    expect(out.dropped).toBeUndefined();
    const plan = h.stage.view().plan.bodies, chest = bodyOfBone(plan, 'performer', 'chest')!;
    near(chest.position, [RIG.modelPositions!.chest![0] + 0.05, RIG.modelPositions!.chest![1], RIG.modelPositions!.chest![2]]);
    near(h.world().bodies.get('ball')!.state.linear, launchVelocity(centre(plan.find(spec => spec.id === 'ball')!), centre(chest), 8, PHYSICS_GRAVITY));
});

it('drops a launch that it cannot do, reports it with the message of the check, and continues the frame (slice 4 R15)', async () => {
    // While the engine loads.
    const loading = harness(), scene = sceneOf(thrownBall());
    loading.state.records = [heroRecord(), cornerRecord];
    const waits = loading.stage.advance({ scene, poses: [poseOf()], tick: 0, revision: 0, launches: [launchOf()] });
    expect(waits).toEqual({ scene, poses: [poseOf()], dropped: [{ launch: launchOf(), problem: 'Physics is not ready' }] });
    expect(waits.scene).toBe(scene);

    const h = await readyToLaunch(thrownBall(), prop('crate', [9, 50, 0], group()));
    h.run(1);
    const crate = prop('crate', [9, 50, 0], group());
    // One launch of the frame works, and the stage drops the other ones: each has its message.
    const hidden = withPerformer(sceneOf(thrownBall(), crate), entity => ({ ...entity, visible: false }));
    const mixed = h.run(2, [launchOf({ nodeId: 'a' }), launchOf({ nodeId: 'b', entityId: 'gone' }), launchOf({ nodeId: 'c', avatarId: 'gone' })]);
    expect(mixed.dropped).toEqual([{ launch: launchOf({ nodeId: 'b', entityId: 'gone' }), problem: 'Prop not found' }, { launch: launchOf({ nodeId: 'c', avatarId: 'gone' }), problem: 'Character not found' }]);
    expect(h.world().calls.filter(call => call.startsWith('velocity'))).toEqual(['velocity ball']);
    // The character has no bodies in this frame: no launch, and the prop moves on as before.
    const none = h.run(3, [launchOf()], hidden);
    expect(none.dropped).toEqual([{ launch: launchOf(), problem: 'Character has no physics bodies' }]);
    expect(placeOf(none.scene, 'ball').position).toEqual([0.5, -1, 3]);
    // The prop is not Dynamic in this frame, or its model has no record.
    const fixed = sceneOf({ ...thrownBall(), physics: group({ body: 'fixed' }) } as SceneEntity, crate);
    expect(h.run(4, [launchOf()], fixed).dropped).toEqual([{ launch: launchOf(), problem: 'Prop is not Dynamic' }]);
    const lost = sceneOf({ ...thrownBall(), source: { kind: 'asset', assetId: 'asset_none' } } as SceneEntity, crate);
    expect(h.run(5, [launchOf()], lost).dropped).toEqual([{ launch: launchOf(), problem: 'Prop has no physics body' }]);
    expect(h.world().calls.filter(call => call.startsWith('velocity')).length).toBe(1);
    // A frame that fails drops its launches, and the launch does not come back in the new world.
    h.state.throwSteps = 1;
    const failed = h.run(6, [launchOf()]);
    expect(failed.scene).toBe(h.scene);
    expect(failed.dropped).toEqual([{ launch: launchOf(), problem: 'Physics is not ready' }]);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', resets: 1 });
    expect(h.run(7).dropped).toBeUndefined();
    expect(h.worlds.length).toBe(2);
    expect(h.world().calls.filter(call => call.startsWith('velocity'))).toEqual([]);
    // A plan without a body: the message is for the scene of the frame.
    const empty = sceneOf(prop('ball', [0.5, 1, 3]));
    expect(h.run(8, [launchOf()], empty).dropped).toEqual([{ launch: launchOf(), problem: 'Prop is not Dynamic' }]);
    expect(h.run(9, [launchOf()], sceneOf()).dropped).toEqual([{ launch: launchOf(), problem: 'Prop not found' }]);
});

it('gives its state and the body plan of its last frame, and no body after a clear (slice 4 R10)', async () => {
    const off = harness();
    expect(off.stage.view()).toEqual({ engine: 'off', plan: { bodies: [], skipped: [] } });
    const h = await readyToLaunch(thrownBall(), { ...thrownBall(), id: 'lost', source: { kind: 'asset', assetId: 'asset_none' } } as SceneEntity);
    // The plan of the frame that started the load.
    expect(h.stage.view().engine).toBe('loading');
    expect(h.stage.view().plan.bodies.length).toBe(18);
    h.run(1);
    const view = h.stage.view();
    expect(view.engine).toBe('ready');
    expect(view.plan.bodies.map(spec => spec.id).slice(0, 2)).toEqual(['ball', 'performer:hips']);
    expect(view.plan.skipped).toEqual([{ entityId: 'lost', reason: 'noModel' }]);
    expect(bodyOfBone(view.plan.bodies, 'performer', 'head')).toMatchObject({ class: 'character', kind: 'kinematic' });
    h.stage.clear();
    expect(h.stage.view()).toEqual({ engine: 'off', plan: { bodies: [], skipped: [] } });
});

// Physics slice 5 R6 to R19, V9: the reaction in the stage, with the stub world. The ball is in the range of the stage, and its body
// gets a velocity toward the character, so a contact of the stub passes the trigger rule (R6). In the stub a reacting body does not
// turn, so a test turns a body to make an offset.
const STEP_TICKS = (seconds: number) => Math.round(seconds / PHYSICS_STEP_SECONDS);
const nearBall = prop('ball', [0, 50, 3], group({ shape: 'sphere' }));
const touch = (extra: Partial<Contact> = {}): Contact => ({ propId: 'ball', bodyId: 'performer:head', point: [0, 1.5, 0.1], normal: [0, 0, 1], impulse: 5, ...extra });
const turnX = (degrees: number): Quat => rotationOf([degrees * Math.PI / 180, 0, 0]);
const UPPER = REACTING_BONES.map(bone => `performer:${bone}`);
const LEG_TURNED = poseOf({ leftUpperLeg: { rotation: [HALF, 0, 0, HALF], space: 'normalized' } });
const withReaction = (scene: SceneView, reaction: number) => withPerformer(scene, entity => ({ ...entity, physics: { collide: true, reaction } } as SceneEntity));
// A character with its bodies in the world after the frame of tick 1. `hit` runs a frame of one step that has a contact of the ball on the head.
async function readyToReact(...props: SceneEntity[]) {
    const h = await readyWithCharacter(RIG, ...(props.length ? props : [nearBall]));
    h.run([poseOf()], 1);
    const since = (mark: number, kind = '') => h.world().calls.slice(mark).filter(call => call.startsWith(kind));
    const hit = (tick: number, poses: AvatarPose[] = [poseOf()], next: SceneView = h.scene, contact = touch()) => {
        h.world().bodies.get('ball')!.state.linear = [0, 0, -8];
        h.state.contacts = [[contact]];
        return h.run(poses, tick, next);
    };
    return { ...h, since, hit, mark: () => h.world().calls.length, body: (bone: string) => h.world().bodies.get(`performer:${bone}`)! };
}

it('starts a reaction on a hit: the upper-body bodies become dynamic with no gravity, get their tracked velocity, and get joints (slice 5 R6 to R8, R19)', async () => {
    const h = await readyToReact(), poses = [poseOf()], mark = h.mark();
    const out = h.hit(2, poses);
    // The hit comes from the contacts after the step.
    expect(h.since(mark)[0]).toBe('step');
    expect(h.since(mark, 'kind ')).toEqual(UPPER.map(id => `kind ${id} dynamic 0`));
    expect(h.since(mark, 'velocity ')).toEqual(UPPER.map(id => `velocity ${id}`));
    expect(h.since(mark, 'impulse ')).toEqual([]);
    // Each reacting body is on the nearest body above it. A shoulder has no body, so an upper arm is on the chest.
    expect(h.world().joints.map(joint => `${joint.parent}>${joint.child}`)).toEqual([
        'performer:hips>performer:spine', 'performer:spine>performer:chest', 'performer:chest>performer:neck', 'performer:neck>performer:head',
        'performer:chest>performer:leftUpperArm', 'performer:leftUpperArm>performer:leftLowerArm', 'performer:leftLowerArm>performer:leftHand',
        'performer:chest>performer:rightUpperArm', 'performer:rightUpperArm>performer:rightLowerArm', 'performer:rightLowerArm>performer:rightHand',
    ]);
    for (const id of UPPER) expect(h.world().bodies.get(id)).toMatchObject({ kind: 'dynamic', gravity: 0 });
    for (const bone of ['hips', 'leftUpperLeg', 'rightFoot']) expect(h.body(bone)).toMatchObject({ kind: 'kinematic', gravity: 1 });
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', reacting: ['performer'], characterBodies: 17, resets: 0 });
    expect(PhysicsProbeSchema.safeParse(h.stage.probe()).success).toBe(true);
    // R13: no shown offset is above zero, so the pose leaves as the object that came in. The plan keeps the kind `kinematic` (V8).
    expect(out.poses).toBe(poses);
    expect(bodyOfBone(h.stage.view().plan.bodies, 'performer', 'head')).toMatchObject({ kind: 'kinematic' });
    expect(h.world().calls.filter(call => call.startsWith('setBodies')).length).toBe(1);
});

it('starts no reaction for a contact that does not pass the trigger rule, and gives the same pose object (slice 5 R6, R16, V1)', async () => {
    const h = await readyToReact(), poses = [poseOf()], mark = h.mark();
    // A contact on a leg body, a contact with a small impulse, and a contact of a prop that does not move toward the body.
    expect(h.hit(2, poses, h.scene, touch({ bodyId: 'performer:leftUpperLeg' })).poses).toBe(poses);
    expect(h.hit(3, poses, h.scene, touch({ impulse: 0.4 })).poses).toBe(poses);
    h.state.contacts = [[touch()]];
    h.world().bodies.get('ball')!.state.linear = [0, 0, -0.5];
    expect(h.run(poses, 4).poses).toBe(poses);
    expect([...h.since(mark, 'kind '), ...h.since(mark, 'joints'), ...h.since(mark, 'impulse ')]).toEqual([]);
    expect(h.stage.probe().reacting).toEqual([]);
});

it('before each step of a reaction: the pose spring, then one part of the impulse; a reacting body gets no target and no place (slice 5 R7, R9, R11)', async () => {
    const h = await readyToReact();
    h.hit(2);
    const moved = poseOf({ ...ARM_TURNED.bones, ...LEG_TURNED.bones });
    let mark = h.mark();
    h.run([moved], 3);
    expect(h.since(mark, 'velocity ')).toEqual(UPPER.map(id => `velocity ${id}`));
    expect(h.since(mark).slice(10, 12)).toEqual(['impulse performer:head', 'target performer:leftUpperLeg ' + h.body('leftUpperLeg').state.position.join(',')]);
    expect(h.since(mark).at(-1)).toBe('step');
    // The arm bodies react: only the leg bodies follow the pose as kinematic bodies.
    expect(h.calls('target').slice(-3).map(call => call.split(' ')[1])).toEqual(['performer:leftUpperLeg', 'performer:leftLowerLeg', 'performer:leftFoot']);
    expect(h.since(mark, 'target ').length).toBe(3);
    expect(h.since(mark, 'place ')).toEqual([]);
    // A frame of 3 steps: the other 3 parts, one before each step. After that, the hit is fully applied.
    mark = h.mark();
    h.run([moved], 6);
    expect(h.since(mark).filter(call => call === 'step' || call.startsWith('impulse'))).toEqual(['impulse performer:head', 'step', 'impulse performer:head', 'step', 'impulse performer:head', 'step']);
    expect(h.since(mark, 'velocity ').length).toBe(30);
    mark = h.mark();
    h.run([moved], 7);
    expect(h.since(mark, 'impulse ')).toEqual([]);
    // R9: the parts are equal, and their sum is the impulse of the hit with the mass of the body.
    const impulses = h.world().impulses, mass = h.body('head').state.mass;
    expect(impulses.length).toBe(REACTION_IMPULSE_STEPS);
    near(impulses[0]!.impulse, hitImpulse(touch(), mass, 1).map(value => value / REACTION_IMPULSE_STEPS));
    for (const part of impulses) expect(part.impulse).toEqual(impulses[0]!.impulse);
});

it('one prop gives one hit on a character in the time of the rule, and a later hit adds to the reaction (slice 5 R6, R10)', async () => {
    const h = await readyToReact(), again = 2 + STEP_TICKS(REACTION_REHIT_SECONDS);
    h.hit(2);
    h.hit(3);
    for (let tick = 4; tick < again; tick++) h.run([poseOf()], tick);
    expect(h.world().impulses.length).toBe(REACTION_IMPULSE_STEPS);
    // The end rule passed in the stub, where each body is on its target: the weight goes down. The hit stops that.
    const mark = h.mark();
    h.hit(again);
    expect(h.since(mark, 'kind ')).toEqual([]);
    for (let tick = again + 1; tick <= again + REACTION_END_TICKS; tick++) h.run([poseOf()], tick);
    expect(h.world().impulses.length).toBe(2 * REACTION_IMPULSE_STEPS);
    expect(h.stage.probe().reacting).toEqual(['performer']);
    expect(h.since(mark, 'kind ')).toEqual([]);
});

it('ends a reaction by the end rule and the fade: the bodies are kinematic at their targets, the joints are gone, and the character is calm (slice 5 R14 to R16, R19)', async () => {
    const h = await readyToReact();
    h.hit(2);
    // In the stub each body stays on its target, so the end rule passes after its ticks. The weight then goes to 0 in the fade time.
    const last = 2 + REACTION_END_TICKS + STEP_TICKS(REACTION_FADE_SECONDS) - 1;
    for (let tick = 3; tick < last; tick++) {
        h.run([poseOf()], tick);
        expect(h.stage.probe().reacting, String(tick)).toEqual(['performer']);
    }
    expect(h.since(0, 'kind ').length).toBe(10);
    const mark = h.mark(), poses = [poseOf()];
    expect(h.run(poses, last).poses).toBe(poses);
    expect(h.since(mark, 'kind ')).toEqual(UPPER.map(id => `kind ${id} kinematic 1`));
    expect(h.since(mark, 'place ').map(call => call.split(' ')[1])).toEqual(UPPER);
    expect(h.since(mark, 'joints')).toEqual(['joints ']);
    expect(h.stage.probe().reacting).toEqual([]);
    near(h.body('head').state.position, RIG.modelPositions!.head!);
    // The character is calm: the next frames have no spring, and the arm follows the pose as a kinematic body again.
    const calm = h.mark();
    h.run([ARM_TURNED], last + 1);
    expect(h.since(calm, 'velocity ')).toEqual([]);
    expect(h.since(calm, 'target ').length).toBe(3);
});

it('ends a reaction by the time limit when a body stays away from its target (slice 5 R14, V5)', async () => {
    const h = await readyToReact();
    h.hit(2);
    h.body('head').state.rotation = turnX(20);
    const last = 2 + STEP_TICKS(REACTION_MAX_SECONDS) + STEP_TICKS(REACTION_FADE_SECONDS);
    for (let tick = 3; tick < last; tick++) h.run([poseOf()], tick);
    expect(h.stage.probe().reacting).toEqual(['performer']);
    expect(h.since(0, 'kind ').length).toBe(10);
    h.run([poseOf()], last);
    expect(h.since(0, 'kind ').length).toBe(20);
    expect(h.stage.probe().reacting).toEqual([]);
});

it('writes the shown offset of a bone to a new pose object, with the limit of one tick for each step, and does not change the pose that came in (slice 5 R13)', async () => {
    const h = await readyToReact(), tilt: Quat = rotationOf([0, 0, 0.2]);
    const poses = [{ ...poseOf({ head: { rotation: [0, 0, 0, 1], space: 'normalized' } }), boneOffsets: { head: tilt, neck: tilt } }], copy = structuredClone(poses);
    h.hit(2, poses);
    // The head body is 40° from its target.
    h.body('head').state.rotation = multiplyQuat(turnX(40), h.body('head').state.rotation);
    const shownOf = (out: { poses: AvatarPose[] }) => angleBetween(out.poses[0]!.boneOffsets!.head!, tilt);
    const first = h.run(poses, 3);
    expect(first.poses).not.toBe(poses);
    expect(first.poses[0]).not.toBe(poses[0]);
    expect(poses).toEqual(copy);
    // `O · B`: the offset that came in stays under the physics offset, and each other field is the value that came in.
    expect(shownOf(first)).toBeCloseTo(REACTION_MAX_STEP, 6);
    expect(first.poses[0]).toEqual({ ...poses[0], boneOffsets: { head: first.poses[0]!.boneOffsets!.head, neck: tilt } });
    expect(first.poses[0]!.bones).toBe(poses[0]!.bones);
    // A frame of 2 steps permits 2 times the limit. A frame without a step keeps the shown offset.
    expect(shownOf(h.run(poses, 5))).toBeCloseTo(3 * REACTION_MAX_STEP, 6);
    expect(shownOf(h.run(poses, 5))).toBeCloseTo(3 * REACTION_MAX_STEP, 6);
    expect(shownOf(h.run(poses, 6))).toBeCloseTo(4 * REACTION_MAX_STEP, 6);
    expect(shownOf(h.run(poses, 7))).toBeCloseTo(40, 6);
    expect(poses).toEqual(copy);
});

it('gives a character without a pose a pose that has only the physics offsets, when the frame has room for it (slice 5 R13)', async () => {
    const h = await readyToReact();
    h.hit(2, []);
    h.body('head').state.rotation = turnX(5);
    const none: AvatarPose[] = [];
    const out = h.run(none, 3);
    expect(none).toEqual([]);
    expect(out.poses).toEqual([{ avatarId: 'performer', bones: {}, expressions: {}, boneOffsets: { head: out.poses[0]!.boneOffsets!.head } }]);
    expect(angleOf(out.poses[0]!.boneOffsets!.head!)).toBeCloseTo(5, 6);
    // The frame has 2 poses at most. With 2 poses of other characters, the reaction of this frame is not shown.
    const full: AvatarPose[] = [{ ...poseOf(), avatarId: 'other_a' }, { ...poseOf(), avatarId: 'other_b' }];
    expect(h.run(full, 4).poses).toBe(full);
});

it('uses the targets of each step, not of the frame, for the pose spring (slice 5 R11)', async () => {
    const h = await readyToReact(), hand = RIG.modelPositions!.leftHand!;
    // The character goes 0.03 m in each tick. The hit gives each reacting body that velocity.
    h.hit(2, [poseOf()], movedBy(h.scene, 0.03));
    near(h.body('leftHand').state.linear, [0.03 / PHYSICS_STEP_SECONDS, 0, 0]);
    // A frame of 2 steps: the target moves 0.03 m in each step, so a body that is on its target stays on it.
    const mark = h.mark();
    h.run([poseOf()], 4, movedBy(h.scene, 0.09));
    near(h.body('leftHand').state.position, [hand[0] + 0.09, hand[1], hand[2]]);
    near(h.body('leftHand').state.linear, [0.03 / PHYSICS_STEP_SECONDS, 0, 0]);
    expect(h.since(mark, 'target performer:leftHand ')).toEqual([]);
    expect(h.body('leftHand').kind).toBe('dynamic');
});

it('continues a reaction in a frame that dropped ticks, while the calm bodies go to their places with no sweep (slice 5 V9, slice 2 V11)', async () => {
    const h = await readyToReact();
    h.hit(2);
    const mark = h.mark();
    h.run([poseOf({ ...ARM_TURNED.bones, ...LEG_TURNED.bones })], 4 + PHYSICS_MAX_STEPS);
    expect(h.since(mark, 'place ').map(call => call.split(' ')[1])).toEqual(['performer:leftUpperLeg', 'performer:leftLowerLeg', 'performer:leftFoot']);
    expect(h.since(mark, 'target ')).toEqual([]);
    expect(h.since(mark, 'velocity ').length).toBe(10 * PHYSICS_MAX_STEPS);
    expect(h.since(mark, 'kind ')).toEqual([]);
    expect(h.stage.probe()).toMatchObject({ reacting: ['performer'], steps: PHYSICS_MAX_STEPS, resets: 0 });
});

it('lets the bodies follow their targets again when a reaction ends in a step of a longer frame (slice 5 R15)', async () => {
    const h = await readyToReact(), hand = RIG.modelPositions!.leftHand!;
    const last = 2 + REACTION_END_TICKS + STEP_TICKS(REACTION_FADE_SECONDS) - 1;
    // The character goes 0.03 m in each tick, and each reacting body stays on its target.
    h.hit(2, [poseOf()], movedBy(h.scene, 0.03));
    for (let tick = 3; tick < last; tick++) h.run([poseOf()], tick, movedBy(h.scene, 0.03 * (tick - 1)));
    // The bodies become kinematic before the first step of this frame, and the frame has one more step.
    const mark = h.mark();
    h.run([poseOf()], last + 1, movedBy(h.scene, 0.03 * last));
    expect(h.since(mark, 'kind ').length).toBe(10);
    expect(h.since(mark, 'target performer:leftHand ').length).toBe(2);
    expect(h.body('leftHand').kind).toBe('kinematic');
    near(h.body('leftHand').state.position, [hand[0] + 0.03 * last, hand[1], hand[2]]);
    expect(h.stage.probe().reacting).toEqual([]);
});

// R17 and V2. Each case ends the reaction in one frame: the bodies that stay are kinematic, the world has no joint, and the pose is the object that came in.
it.each([
    ['its root makes a teleport', (scene: SceneView) => movedBy(scene, 2), 17],
    ['its model changes', null, 17],
    ['its scale changes', (scene: SceneView) => withPerformer(scene, entity => ({ ...entity, transform: { ...entity.transform, scale: [1.1, 1.1, 1.1] } })), 17],
    ['Collide goes off', (scene: SceneView) => withPerformer(scene, entity => ({ ...entity, physics: { collide: false, reaction: 1 } } as SceneEntity)), 0],
    ['it is hidden', (scene: SceneView) => withPerformer(scene, entity => ({ ...entity, visible: false })), 0],
    ['the scene has no Dynamic prop', (scene: SceneView) => ({ ...scene, entities: scene.entities.map(entity => entity.id === 'ball' ? { ...entity, physics: group({ body: 'fixed', shape: 'sphere' }) } as SceneEntity : entity) }), 0],
] as const)('makes a reacting character calm at once when %s (slice 5 R17)', async (_, change, bodies) => {
    const h = await readyToReact();
    h.hit(2);
    h.body('head').state.rotation = turnX(20);
    const shown = h.run([poseOf()], 3);
    expect(angleOf(shown.poses[0]!.boneOffsets!.head!)).toBeCloseTo(REACTION_MAX_STEP, 6);
    if (!change) h.state.records = [{ ...heroRecord(), bounds: { min: [-0.7, 0, -0.2], max: [0.7, 1.7, 0.15] } }];
    const mark = h.mark(), poses = [poseOf()];
    const out = h.run(poses, 4, change ? change(h.scene) : h.scene);
    expect(out.poses).toBe(poses);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', reacting: [], characterBodies: bodies, resets: 0 });
    expect(h.since(mark, 'kind ')).toEqual(UPPER.map(id => `kind ${id} kinematic 1`));
    expect(h.since(mark, 'joints')).toEqual(['joints ']);
    expect(h.since(mark, 'velocity ')).toEqual([]);
    expect(h.characterIds().length).toBe(bodies);
    for (const id of h.characterIds()) expect(h.world().bodies.get(id)!.kind, id).toBe('kinematic');
    if (bodies === 0) return;
    // The bodies are at the places of this frame.
    const plan = h.stage.view().plan.bodies;
    for (const id of UPPER) near(h.world().bodies.get(id)!.state.position, plan.find(spec => spec.id === id)!.position);
    // The next frames are those of a calm character.
    const calm = h.mark();
    expect(h.run(poses, 5, change ? change(h.scene) : h.scene).poses).toBe(poses);
    expect(h.since(calm).filter(call => call !== 'step')).toEqual([]);
});

it('drops each reaction with the world: a reset and a clear leave no reacting character (slice 5 R17, R18)', async () => {
    const h = await readyToReact(), poses = [poseOf()];
    h.hit(2);
    h.state.throwSteps = 1;
    expect(h.run(poses, 3).poses).toBe(poses);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', reacting: [], resets: 1 });
    h.run(poses, 4);
    expect(h.worlds.length).toBe(2);
    expect(h.world().calls.filter(call => call.startsWith('kind ') || call.startsWith('joints'))).toEqual([]);
    // A value of a reacting body that is not finite is a reset.
    h.hit(5);
    expect(h.stage.probe().reacting).toEqual(['performer']);
    h.state.poison = 'performer:head';
    expect(h.run(poses, 6).poses).toBe(poses);
    expect(h.stage.probe()).toMatchObject({ reacting: [], resets: 2 });
    h.state.poison = null;
    h.run(poses, 7);
    h.hit(8);
    expect(h.stage.probe().reacting).toEqual(['performer']);
    h.stage.clear();
    expect(h.stage.probe().reacting).toEqual([]);
    h.run(poses, 9);
    expect(h.worlds.length).toBe(4);
    expect(h.stage.probe()).toMatchObject({ engine: 'ready', reacting: [], characterBodies: 17 });
});

it('a character that became calm at once has no count of the last hit: the same prop can hit it in the next step (slice 5 R17)', async () => {
    const h = await readyToReact();
    h.hit(2);
    const mark = h.mark();
    h.hit(3, [poseOf()], movedBy(h.scene, 2));
    expect(h.since(mark, 'kind ')).toEqual([...UPPER.map(id => `kind ${id} kinematic 1`), ...UPPER.map(id => `kind ${id} dynamic 0`)]);
    expect(h.stage.probe().reacting).toEqual(['performer']);
    // After a teleport the tracked velocity is zero.
    expect(h.body('leftHand').state.linear).toEqual([0, 0, 0]);
});

it('starts no reaction for a character with the reaction 0, and ends a reaction over the fade time when the reaction becomes 0 (slice 5 R6, R17, V3)', async () => {
    const h = await readyToReact(), off = withReaction(h.scene, 0), poses = [poseOf()];
    expect(h.hit(2, poses, off).poses).toBe(poses);
    expect(h.since(0, 'kind ')).toEqual([]);
    expect(h.stage.probe().reacting).toEqual([]);
    // A reaction of 0.5 gives half of the impulse.
    h.hit(3, poses, withReaction(h.scene, 0.5));
    h.run(poses, 4, withReaction(h.scene, 0.5));
    near(h.world().impulses[0]!.impulse, hitImpulse(touch(), h.body('head').state.mass, 0.5).map(value => value / REACTION_IMPULSE_STEPS));
    h.body('head').state.rotation = turnX(20);
    // With the reaction 0 the weight goes down from the next step, and the character is calm after the fade time, not at once.
    const fade = STEP_TICKS(REACTION_FADE_SECONDS);
    for (let tick = 5; tick < 4 + fade; tick++) {
        h.run(poses, tick, off);
        expect(h.stage.probe().reacting, String(tick)).toEqual(['performer']);
    }
    expect(h.since(0, 'kind ').length).toBe(10);
    h.run(poses, 4 + fade, off);
    expect(h.since(0, 'kind ').length).toBe(20);
    expect(h.stage.probe().reacting).toEqual([]);
});

it('does a launch and starts a reaction in one frame: the trigger rule has the velocity of the launch (slice 4 R12, slice 5 R6)', async () => {
    const ball = prop('ball', [0, 1.5, 3], group({ shape: 'sphere' }));
    const h = await readyToReact(ball), poses = [poseOf()];
    const run = (tick: number, launches?: LaunchPropEffect[]) => { h.state.contacts = [[touch()]]; return h.stage.advance({ scene: h.scene, poses, tick, revision: 0, ...(launches ? { launches } : {}) }); };
    // The ball of the stub does not move toward the character, so its contact is not a hit.
    run(2);
    expect(h.stage.probe().reacting).toEqual([]);
    const mark = h.mark();
    expect(run(3, [launchOf()]).dropped).toBeUndefined();
    expect(h.since(mark).slice(0, 3)).toEqual(['place ball 0,1.5,3', 'velocity ball', 'step']);
    expect(h.since(mark, 'kind ').length).toBe(10);
    expect(h.stage.probe().reacting).toEqual(['performer']);
});
