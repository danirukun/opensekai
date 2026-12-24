import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, it } from 'vitest';
import { makeSmokeScene, RuntimeFrameSchema, type AssetRecord, type AvatarPhysics, type AvatarPose, type AvatarRig, type LaunchBone, type MeshPhysics, type Quat, type RuntimeFrame, type SceneEntity, type SceneView, type Transform, type Vec3 } from '@opensekai/contracts';
import type { Contact, PhysicsEngine, PhysicsWorld } from '../src/physics/engine';
import type { LaunchPropEffect } from '../src/physics/launch';
import { bodyOfBone, planBodies } from '../src/physics/plan';
import { loadRapierEngine } from '../src/physics/rapier-engine';
import { REACTING_BONES, REACTION_FADE_SECONDS, REACTION_IMPULSE_MIN, REACTION_IMPULSE_STEPS, REACTION_MAX_ANGLE, REACTION_MAX_SECONDS, REACTION_MAX_STEP, REACTION_SPEED_MAX, angleBetween, angleOf, rotationOf } from '../src/physics/reaction';
import { createPhysicsStage, PHYSICS_STEP_SECONDS } from '../src/physics/stage';
import { createSession } from '../src/session';
import { skeletonOf } from '../src/skeleton';

// Boundary: the session API with the real Rapier WASM module in Node (physics slice 5 R6 to R19, R21, R27 to R29). The last tests name
// a different boundary. The session gets the engine through its loader option, with a record of each impulse and each contact at the
// engine interface: a frame has no velocity and no contact. The time is the tick count of the test, and each input is fixed.
// The character is `performer` of the smoke scene at the scene origin, with the VRM 1 rig of the skeleton vectors: its head bone is at
// 1.43 m and its arms are held out along X. That rig has no shoulder bones.
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
const RIG = vectors.models.vrm1!.rig;
const RECORD: AssetRecord = { id: 'fixture_vrm_1', format: 'vrm', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'hero', expressions: [], rig: RIG, bounds: { min: [-0.7, 0, -0.2], max: [0.7, 1.63, 0.15] } };
const record = (id: string) => id === RECORD.id ? RECORD : undefined;
const TICK = 1000 / 60, RADIUS = 0.1;
const IDENTITY: Quat = [0, 0, 0, 1];
const UNIT: Transform = { position: [0, 0, 0], rotation: IDENTITY, scale: [1, 1, 1] };
const LIMIT_TICKS = Math.round(REACTION_MAX_SECONDS / PHYSICS_STEP_SECONDS), FADE_TICKS = Math.round(REACTION_FADE_SECONDS / PHYSICS_STEP_SECONDS);
// The ball starts 2.5 m in front of the character. A launch at 8 m/s reaches the head after about 19 ticks.
const START: Vec3 = [0, 1.2, 2.5];
const ball = (physics: Partial<MeshPhysics> = {}, position: Vec3 = START, id = 'ball'): SceneEntity => ({
    id, name: id, visible: true, transform: { ...UNIT, position, scale: [2 * RADIUS, 2 * RADIUS, 2 * RADIUS] }, kind: 'mesh', source: { kind: 'box' },
    physics: { body: 'dynamic', shape: 'sphere', mass: 1, bounce: 0.5, friction: 0.5, ...physics },
});
interface SceneOptions { idle?: boolean; transform?: Partial<Transform>; physics?: AvatarPhysics; props?: SceneEntity[]; physical?: boolean }
// `idle` gives the character a pose in each frame: the idle animation of the session. Without it the character has no pose.
const sceneOf = ({ idle = false, transform = {}, physics, props = [ball()], physical = true }: SceneOptions = {}): SceneView => {
    const scene = makeSmokeScene();
    scene.entities = [
        ...scene.entities.map(entity => entity.kind !== 'avatar' ? entity
            : { ...entity, visible: true, transform: { ...UNIT, ...transform }, ...(idle ? { idleAnimation: { kind: 'builtin', enabled: true } } : {}), ...(physics ? { physics } : {}) } as SceneEntity),
        ...props.map(item => physical ? item : { ...item, physics: undefined } as SceneEntity),
    ];
    return JSON.parse(JSON.stringify(scene)) as SceneView;
};
const graph = (bone: LaunchBone, speed: number) => ({
    schemaVersion: 1, id: 'g', name: 'g', enabled: true, variables: [],
    nodes: [{ id: 'go', version: 1, type: 'event.manual', settings: {}, position: { x: 0, y: 0 } }, { id: 'throw', version: 1, type: 'prop.launch', settings: { entityId: 'ball', avatarId: 'performer', bone, speed }, position: { x: 0, y: 0 } }],
    connections: [{ id: 'a', sourceNodeId: 'go', sourcePort: 'flow', targetNodeId: 'throw', targetPort: 'flow' }],
});

let rapier: PhysicsEngine;
beforeAll(async () => { rapier = await loadRapierEngine(); });

// The engine of a test: the Rapier engine, with the world of the stage for reads, each impulse with the velocity change that it gave, and each contact.
interface Spy { world: PhysicsWorld | null; impulses: { id: string; mass: number; change: number }[]; contacts: Contact[] }
function spyEngine() {
    const spy: Spy = { world: null, impulses: [], contacts: [] };
    const engine: PhysicsEngine = {
        createWorld(options) {
            const world = rapier.createWorld(options);
            spy.world = world;
            return {
                ...world,
                applyImpulse(id, impulse, point) {
                    const before = world.read(id)!.linear;
                    world.applyImpulse(id, impulse, point);
                    const after = world.read(id)!;
                    spy.impulses.push({ id, mass: after.mass, change: Math.hypot(...after.linear.map((value, axis) => value - before[axis]!)) });
                },
                contacts() { const found = world.contacts(); spy.contacts.push(...found); return found; },
            };
        },
    };
    return { spy, load: () => Promise.resolve(engine) };
}
// A session whose stage is ready in its second frame. A scene without a physical prop keeps the stage off.
async function start(scene: SceneView, engine: 'ready' | 'off' = 'ready') {
    const { spy, load } = spyEngine();
    const session = createSession(scene, 'reaction', [RECORD], { loadPhysicsEngine: load });
    let tick = 0, batch = 0;
    const next = (ticks = 1) => { tick += ticks; return session.advance(tick * TICK); };
    next();
    await Promise.resolve();
    await Promise.resolve();
    next();
    expect(session.probePhysics().engine).toBe(engine);
    const aim = (bone: LaunchBone, speed: number) => {
        const loaded = session.editBlueprints({ clientId: 't', batchId: `b${++batch}`, ops: [{ kind: 'replaceAll', graphs: [graph(bone, speed)] }] } as never);
        if (!loaded.ok) throw new Error(loaded.error.message);
    };
    const launch = () => { const run = session.runBlueprint('g', 'go'); if (!run.ok) throw new Error(run.error.message); };
    const patch = (...operations: unknown[]) => {
        const reply = session.applyPatch({ sceneId: 'scene_smoke', expectedRevision: session.inspect().revision, operations } as never);
        if (!reply.ok) throw new Error(reply.error.message);
    };
    return { session, spy, next, aim, launch, patch, reacting: () => session.probePhysics().reacting };
}
const poseOf = (frame: RuntimeFrame): AvatarPose | undefined => frame.avatarPoses?.find(pose => pose.avatarId === 'performer');
const offsetsOf = (frame: RuntimeFrame): Record<string, Quat> => poseOf(frame)?.boneOffsets ?? {};
const placeOf = (frame: RuntimeFrame, id = 'ball'): Vec3 => frame.scene.entities.find(entity => entity.id === id)!.transform.position;
const withoutProps = (frame: RuntimeFrame) => ({ ...frame, scene: { ...frame.scene, entities: frame.scene.entities.filter(entity => entity.kind !== 'mesh') } });
// The numbers of a run of frames: the largest offset angle, and the largest change of an offset in one tick. Degrees.
function watch() {
    let last: Record<string, Quat> = {};
    const numbers = { largest: 0, bone: '', change: 0, finite: true };
    const see = (frame: RuntimeFrame, steps = 1): number => {
        const now = offsetsOf(frame);
        let angle = 0;
        for (const bone of new Set([...Object.keys(now), ...Object.keys(last)])) {
            const value = now[bone] ? angleOf(now[bone]) : 0;
            if (now[bone] && !now[bone].every(Number.isFinite)) numbers.finite = false;
            if (value > numbers.largest) { numbers.largest = value; numbers.bone = bone; }
            numbers.change = Math.max(numbers.change, angleBetween(now[bone] ?? IDENTITY, last[bone] ?? IDENTITY) / steps);
            angle = Math.max(angle, value);
        }
        for (const entity of frame.scene.entities) if (![...entity.transform.position, ...entity.transform.rotation].every(Number.isFinite)) numbers.finite = false;
        last = now;
        return angle;
    };
    return { numbers, see };
}
// R13: the largest angle between the rotation of a reacting bone in the pose of a frame and the rotation of its body. Degrees.
function poseError(frame: RuntimeFrame, world: PhysicsWorld, rig: AvatarRig = RIG, transform: Transform = UNIT, id = 'performer'): number {
    const result = skeletonOf(frame.avatarPoses?.find(pose => pose.avatarId === id), rig, transform);
    if (!result.ok) throw new Error(result.reason);
    return Math.max(...REACTING_BONES.flatMap(bone => { const read = world.read(`${id}:${bone}`); return read && result.skeleton.bones[bone] ? [angleBetween(result.skeleton.bones[bone].rotation, read.rotation)] : []; }));
}
const upperBody = (id: string) => REACTING_BONES.some(bone => id === `performer:${bone}`);

it('a launched ball turns the head and the pose comes back, and a calm character has the frame of a session without physics (session API and Rapier WASM boundary, R13, R16, R19, R21)', async () => {
    const physical = await start(sceneOf({ idle: true })), plain = await start(sceneOf({ idle: true, physical: false }), 'off');
    // Calm: with a physical prop in the scene, each part of the frame except the props is equal to the frame without physics.
    for (let i = 0; i < 60; i++) {
        const frame = physical.next();
        expect(withoutProps(frame)).toEqual(withoutProps(plain.next()));
        expect(offsetsOf(frame)).toEqual({});
        expect(physical.reacting()).toEqual([]);
    }
    // The session without physics gets the same graph. It cannot do the launch: its prop has no body.
    for (const { aim } of [physical, plain]) aim('head', 8);
    const saved = physical.session.inspect(), seen = watch();
    physical.launch();
    let hit = -1, above = -1, listed = -1, proofs = 0, reactionFrame = '';
    for (let i = 0; i < 120; i++) {
        const frame = physical.next(), calm = plain.next(), angle = seen.see(frame);
        expect(RuntimeFrameSchema.safeParse(frame).success).toBe(true);
        if (hit < 0 && physical.reacting().length > 0) hit = i;
        if (angle >= 1) above = i;
        if (physical.reacting().length > 0) listed = i;
        // Only the bone offsets of the pose are from the reaction.
        expect(withoutProps({ ...frame, avatarPoses: frame.avatarPoses!.map(pose => ({ ...pose, boneOffsets: undefined })) } as RuntimeFrame)).toEqual(withoutProps(calm));
        if (angle === 0) continue;
        reactionFrame = JSON.stringify(frame);
        // R13: in the first ticks the weight is 1. Where no limit acted, the pose shows the bodies.
        if (i - hit < 8 && poseError(frame, physical.spy.world!) < 0.01) proofs += 1;
    }
    // Measured: the hit comes 19 ticks after the launch. The largest offset is 19.1° on the neck, the largest change in one tick is 5.3°,
    // each offset is below 1° 20 ticks after the hit, and the probe lists the character for 41 ticks.
    expect(hit).toBeGreaterThan(10);
    expect(hit).toBeLessThan(30);
    expect(seen.numbers.largest).toBeGreaterThan(10);
    expect(seen.numbers.largest).toBeLessThan(30);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(above - hit).toBeLessThan(LIMIT_TICKS);
    expect(listed - hit).toBeLessThan(LIMIT_TICKS + FADE_TICKS);
    expect(listed).toBeGreaterThan(above - 1);
    expect(proofs).toBeGreaterThanOrEqual(6);
    // The hit is one impulse in 4 parts on one upper-body body, and the velocity change is the maximum of R9 at most.
    const { impulses } = physical.spy;
    expect(impulses.length).toBe(REACTION_IMPULSE_STEPS);
    expect(new Set(impulses.map(part => part.id)).size).toBe(1);
    expect(upperBody(impulses[0]!.id)).toBe(true);
    expect(impulses.reduce((sum, part) => sum + part.change, 0)).toBeLessThanOrEqual(REACTION_SPEED_MAX + 1e-6);
    // R21: the frame has the reaction only in the bone offsets. No saved value changed.
    expect(reactionFrame).toMatch(/boneOffsets/);
    expect(reactionFrame).not.toMatch(/velocity|contact|linear|angular|impulse/);
    expect(physical.session.inspect()).toStrictEqual(saved);
    expect(physical.session.inspectBlueprints().errors).toEqual([]);
    expect(physical.session.probePhysics()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, reacting: [], resets: 0 });
});

// A launch, and a second launch that hits during the reaction of the first.
async function twoHits(reaction: number) {
    const { next, aim, launch, spy, reacting, session } = await start(sceneOf({ idle: true, physics: { collide: true, reaction } }));
    for (let i = 0; i < 30; i++) next();
    aim('head', 8);
    launch();
    const seen = watch();
    const angles: number[] = [];
    let first = -1, second = -1, end = -1;
    for (let i = 0; i < 160 && end < 0; i++) {
        angles.push(seen.see(next()));
        if (first < 0 && reacting().length > 0) { first = i; launch(); }
        // The first part of an impulse goes to the body one step after its hit.
        if (second < 0 && spy.impulses.length > REACTION_IMPULSE_STEPS) second = i - 1;
        if (first >= 0 && reacting().length === 0) end = i;
    }
    for (let i = 0; i < 10; i++) expect(offsetsOf(next())).toEqual({});
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', reacting: [], resets: 0 });
    return { first, second, end, parts: spy.impulses.length, change: seen.numbers.change, atSecond: angles[second - 1]!, firstPeak: Math.max(...angles.slice(0, second)), secondPeak: Math.max(...angles.slice(second)) };
}

it('a second launch during a reaction adds what a first hit gives, with no change at the limit of one tick (session API and Rapier WASM boundary, R10, R27)', async () => {
    const hits = await twoHits(1);
    // Measured: the second hit comes 19 ticks after the first. The first hit gives 20.2°. The offset is 1.5° before the second hit and
    // 20.6° after it, with 5.6° in one tick at most. With the plan mass in the engine, the second ball pushed the neck to its limit
    // of 30°, with 8° in one tick for 3 ticks.
    expect(hits.first).toBeGreaterThan(0);
    expect(hits.second - hits.first).toBeGreaterThan(12);
    expect(hits.second - hits.first).toBeLessThan(LIMIT_TICKS);
    // The character reacted from the first hit to the end, and the second hit turned it again.
    expect(hits.end).toBeGreaterThan(hits.second + 10);
    expect(hits.parts).toBe(2 * REACTION_IMPULSE_STEPS);
    expect(hits.secondPeak).toBeGreaterThan(hits.atSecond + 5);
    // R5: the ball does not push the dynamic bodies, so the second hit gives the turn of a first hit on top of the offset that was there.
    expect(hits.secondPeak).toBeLessThan(hits.firstPeak + hits.atSecond + 1);
    expect(hits.change).toBeLessThan(REACTION_MAX_STEP - 1);
});

it('the Reaction setting scales a hit during a reaction as it scales a first hit (session API and Rapier WASM boundary, R9, R27)', async () => {
    const full = await twoHits(1), quarter = await twoHits(0.25);
    // Measured with the reaction 0.25: 4.8° from the first hit, 0.4° before the second hit, 4.8° after it, and 1.3° in one tick at
    // most. With the plan mass in the engine, the second hit gave 24° at this setting.
    expect(quarter.parts).toBe(2 * REACTION_IMPULSE_STEPS);
    expect(quarter.firstPeak).toBeLessThan(0.35 * full.firstPeak);
    expect(quarter.secondPeak).toBeLessThan(0.35 * full.secondPeak);
    expect(quarter.secondPeak).toBeGreaterThan(quarter.atSecond + 1);
    expect(quarter.change).toBeLessThan(0.35 * full.change);
});

it('a prop of 1000 kg at rest on a hand starts no reaction in 600 ticks (session API and Rapier WASM boundary, R6, R28)', async () => {
    const hand = bodyOfBone(planBodies(sceneOf(), record).bodies, 'performer', 'leftHand')!;
    const top: Vec3 = [hand.position[0] + hand.offset[0], hand.position[1] + hand.offset[1] + (hand.shape as { radius: number }).radius, hand.position[2] + hand.offset[2]];
    // A box of 0.2 m, 1 mm above the top of the hand sphere.
    const crate = ball({ shape: 'box', mass: 1000, bounce: 0 }, [top[0], top[1] + RADIUS + 0.001, top[2]], 'crate');
    const { next, spy, reacting, session } = await start(sceneOf({ props: [crate] }));
    let last = placeOf(next(), 'crate'), lowest = Infinity, farthest = 0, fastest = 0;
    for (let i = 0; i < 600; i++) {
        const frame = next(), place = placeOf(frame, 'crate');
        expect(reacting()).toEqual([]);
        expect(frame.avatarPoses).toBeUndefined();
        lowest = Math.min(lowest, place[1]);
        farthest = Math.max(farthest, Math.hypot(place[0] - top[0], place[2] - top[2]));
        fastest = Math.max(fastest, Math.hypot(place[0] - last[0], place[1] - last[1], place[2] - last[2]) / PHYSICS_STEP_SECONDS);
        last = place;
    }
    // The prop stays on the hand: the hand is below the box in each tick, and the box does not go down. In the engine such a prop does
    // not come to a full rest. Measured: it rocks on the hand and the end of the lower arm, tilted by 4°, and its centre moves by 8 cm
    // at most, at 0.11 m/s at most. Its contact impulse on the hand is far above the impulse threshold in each step, so only the speed rule stopped a hit.
    expect(lowest).toBeGreaterThan(top[1] + RADIUS - 0.03);
    expect(farthest).toBeLessThan(RADIUS);
    expect(fastest).toBeLessThan(0.3);
    const onHand = spy.contacts.filter(contact => contact.bodyId === 'performer:leftHand' && contact.impulse > 100 * REACTION_IMPULSE_MIN);
    expect(onHand.length).toBeGreaterThan(590);
    expect(spy.impulses).toEqual([]);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, reacting: [], resets: 0 });
});

it('a hand that strikes a prop at rest pushes it and starts no reaction (session API and Rapier WASM boundary, R28, V7)', async () => {
    const hand = bodyOfBone(planBodies(sceneOf(), record).bodies, 'performer', 'leftHand')!;
    const centre: Vec3 = [hand.position[0] + hand.offset[0], hand.position[1] + hand.offset[1], hand.position[2] + hand.offset[2]];
    // The ball is on a Fixed plate, 0.5 m beyond the hand. A character body does not collide with the plate.
    const rest: Vec3 = [centre[0] + 0.5, centre[1], centre[2]];
    const plate: SceneEntity = { id: 'plate', name: 'plate', visible: true, transform: { ...UNIT, position: [rest[0], rest[1] - RADIUS - 0.02, rest[2]], scale: [0.5, 0.04, 0.5] }, kind: 'mesh', source: { kind: 'box' }, physics: { body: 'fixed', shape: 'box', mass: 1, bounce: 0, friction: 0.8 } };
    const { next, patch, spy, reacting, session } = await start(sceneOf({ props: [ball({ bounce: 0 }, rest), plate] }));
    for (let i = 0; i < 30; i++) next();
    const before = placeOf(next());
    expect(Math.hypot(before[0] - rest[0], before[1] - rest[1], before[2] - rest[2])).toBeLessThan(0.01);
    // The character goes 5 cm in each tick: 3 m/s, below the teleport limit. The test ends 10 ticks after the first contact.
    let touched = -1, at = before;
    for (let i = 1; i <= 40 && (touched < 0 || i < touched + 10); i++) {
        patch({ kind: 'setTransform', entityId: 'performer', transform: { ...UNIT, position: [0.05 * i, 0, 0] } });
        at = placeOf(next());
        if (touched < 0 && spy.contacts.length > 0) touched = i;
        expect(reacting()).toEqual([]);
    }
    expect(touched).toBeGreaterThan(0);
    // Measured: the contact comes in the 8th tick, the ball goes 0.53 m, and the largest contact impulse on the hand is 4.7 N·s.
    expect(at[0] - before[0]).toBeGreaterThan(0.1);
    expect(Math.max(...spy.contacts.filter(contact => upperBody(contact.bodyId)).map(contact => contact.impulse))).toBeGreaterThan(REACTION_IMPULSE_MIN);
    expect(spy.impulses).toEqual([]);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 2, reacting: [], resets: 0 });
});

it('a prop of 1000 kg at 30 m/s gives a reaction that stays finite, with no reset and an impulse of the reaction within the maximum (session API and Rapier WASM boundary, R9, R18, R28)', async () => {
    const { next, aim, launch, spy, reacting, session } = await start(sceneOf({ props: [ball({ mass: 1000 })] }));
    for (let i = 0; i < 30; i++) next();
    aim('head', 30);
    launch();
    const seen = watch();
    let hit = -1, end = -1;
    for (let i = 0; i < 240; i++) {
        seen.see(next());
        if (hit < 0 && reacting().length > 0) hit = i;
        if (hit >= 0 && end < 0 && reacting().length === 0) end = i;
    }
    // Measured: the hit comes 5 ticks after the launch, on the neck, with a contact impulse of 23488 N·s. The largest offset is 21.5° on
    // the head, with 7.9° in one tick at most, and the reaction ends 41 ticks after the hit. With the plan mass in the engine, the
    // prop pushed the bodies to the limits (45° on the head, 8° in one tick).
    expect(hit).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(hit);
    expect(seen.numbers.finite).toBe(true);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    // R5: the scaled mass of the head and the neck is above the mass of the prop, so the offsets stay below the limits of R13.
    expect(seen.numbers.largest).toBeLessThan(30);
    // R9: the contact impulse is far above the maximum. Each part changes the velocity of the body by a quarter of the maximum.
    expect(Math.max(...spy.contacts.map(contact => contact.impulse))).toBeGreaterThan(10000);
    const first = spy.impulses.slice(0, REACTION_IMPULSE_STEPS);
    expect(first.length).toBe(REACTION_IMPULSE_STEPS);
    for (const part of first) expect(part.change).toBeCloseTo(REACTION_SPEED_MAX / REACTION_IMPULSE_STEPS, 6);
    expect(first.reduce((sum, part) => sum + part.change, 0)).toBeLessThanOrEqual(REACTION_SPEED_MAX + 1e-6);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', reacting: [], resets: 0 });
});

// A box of 0.2 m on the left hand of a character without a pose, and a ball that hits the head. The reaction makes the hand
// dynamic under the box. The character of the smoke scene moves up and down by 2 cm, so the height of the box is from the hand.
async function boxOnHand(mass: number) {
    const hand = bodyOfBone(planBodies(sceneOf(), record).bodies, 'performer', 'leftHand')!;
    const top: Vec3 = [hand.position[0] + hand.offset[0], hand.position[1] + hand.offset[1] + (hand.shape as { radius: number }).radius, hand.position[2] + hand.offset[2]];
    const crate = ball({ shape: 'box', mass, bounce: 0 }, [top[0], top[1] + RADIUS + 0.001, top[2]], 'crate');
    const { next, aim, launch, spy, reacting, session } = await start(sceneOf({ props: [crate, ball()] }));
    const height = () => spy.world!.read('crate')!.position[1] - spy.world!.read('performer:leftHand')!.position[1];
    for (let i = 0; i < 60; i++) next();
    const before = height();
    aim('head', 8);
    launch();
    const seen = watch(), arm: Record<string, number> = {};
    let hit = -1, end = -1, lowest = Infinity;
    for (let i = 0; i < 400; i++) {
        const frame = next();
        seen.see(frame);
        for (const [bone, value] of Object.entries(offsetsOf(frame))) if (bone.startsWith('left')) arm[bone] = Math.max(arm[bone] ?? 0, angleOf(value));
        if (hit < 0 && reacting().length > 0) hit = i;
        if (hit >= 0 && end < 0 && reacting().length === 0) end = i;
        if (hit >= 0) lowest = Math.min(lowest, height());
    }
    return { hit, end, before, lowest, arm, numbers: seen.numbers, parts: spy.impulses.length, probe: session.probePhysics() };
}

it('a box of 3 kg stays on a hand through a reaction, and a box of 1000 kg pushes the arm to its limit (session API and Rapier WASM boundary, R5, R28)', async () => {
    const light = await boxOnHand(3), heavy = await boxOnHand(1000);
    // Measured, 3 kg: the box is 0.1282 m above the bone of the hand, and 0.07 mm lower at most in the reaction and in the 340 ticks
    // after it. The offsets of the arm are 0.35° at most (the hand), and the neck has 19.2°. With the plan mass in the engine, the
    // box pushed the hand to its limit of 45° and fell.
    // Measured, 1000 kg: the hand goes to 45°, the lower arm to 7.8°, with 8° in one tick, and the box falls to the floor.
    expect(light.hit).toBeGreaterThanOrEqual(0);
    expect(light.end).toBeGreaterThan(light.hit);
    expect(light.parts).toBe(REACTION_IMPULSE_STEPS);
    expect(light.numbers.bone).toBe('neck');
    expect(Math.max(...Object.values(light.arm))).toBeLessThan(2);
    expect(light.lowest).toBeGreaterThan(light.before - 0.01);
    expect(light.probe).toMatchObject({ engine: 'ready', reacting: [], resets: 0 });
    // The limit that stays: a prop of about the scaled mass of a body pushes it. The limits of R13 hold, and the reaction ends.
    expect(heavy.end).toBeGreaterThan(heavy.hit);
    expect(heavy.lowest).toBeLessThan(heavy.before - 0.5);
    expect(heavy.numbers.finite).toBe(true);
    expect(heavy.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(heavy.numbers.largest).toBeLessThanOrEqual(REACTION_MAX_ANGLE[heavy.numbers.bone]! + 1e-6);
    expect(heavy.probe).toMatchObject({ engine: 'ready', reacting: [], resets: 0 });
});

it('a hand that strikes a prop during a reaction pushes it as a calm hand does, and starts no second hit (session API and Rapier WASM boundary, R5, R28, V7)', async () => {
    const hand = bodyOfBone(planBodies(sceneOf(), record).bodies, 'performer', 'leftHand')!;
    const centre: Vec3 = [hand.position[0] + hand.offset[0], hand.position[1] + hand.offset[1], hand.position[2] + hand.offset[2]];
    const rest: Vec3 = [centre[0] + 0.5, centre[1], centre[2]];
    const plate: SceneEntity = { id: 'plate', name: 'plate', visible: true, transform: { ...UNIT, position: [rest[0], rest[1] - RADIUS - 0.02, rest[2]], scale: [0.5, 0.04, 0.5] }, kind: 'mesh', source: { kind: 'box' }, physics: { body: 'fixed', shape: 'box', mass: 1, bounce: 0, friction: 0.8 } };
    const { next, aim, launch, patch, spy, reacting, session } = await start(sceneOf({ props: [ball(), ball({ bounce: 0 }, rest, 'rest'), plate] }));
    for (let i = 0; i < 30; i++) next();
    const before = placeOf(next(), 'rest');
    aim('head', 8);
    launch();
    for (let i = 0; i < 60 && reacting().length === 0; i++) next();
    expect(reacting()).toEqual(['performer']);
    // The character goes 5 cm in each tick, as in the test with a calm hand. The hand is a dynamic body in each of these ticks.
    const seen = watch();
    let at = before, touched = -1;
    for (let i = 1; i <= 18; i++) {
        patch({ kind: 'setTransform', entityId: 'performer', transform: { ...UNIT, position: [0.05 * i, 0, 0] } });
        const frame = next();
        seen.see(frame);
        at = placeOf(frame, 'rest');
        if (touched < 0 && spy.contacts.some(contact => contact.propId === 'rest')) touched = i;
        expect(reacting()).toEqual(['performer']);
    }
    let end = -1;
    for (let i = 0; i < 60 && end < 0; i++) { seen.see(next()); if (reacting().length === 0) end = i; }
    // Measured: the contact comes in the 8th tick, and the ball goes 0.59 m in the 18 ticks (0.58 m with a calm hand in the same
    // ticks). The largest contact impulse of the ball is 5.0 N·s. The reaction of the first hit has 20.5° on the neck.
    expect(touched).toBeGreaterThan(0);
    expect(at[0] - before[0]).toBeGreaterThan(0.4);
    expect(spy.impulses.length).toBe(REACTION_IMPULSE_STEPS);
    expect(end).toBeGreaterThanOrEqual(0);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 3, reacting: [], resets: 0 });
});

it('a character with the reaction 0 starts no reaction, and the reaction 0 ends a reaction over the fade time (session API and Rapier WASM boundary, R6, R17, V3)', async () => {
    const { next, aim, launch, patch, spy, reacting } = await start(sceneOf({ physics: { collide: true, reaction: 0 } }));
    for (let i = 0; i < 30; i++) next();
    aim('head', 8);
    launch();
    let nearest = Infinity, back = 0;
    for (let i = 0; i < 60; i++) {
        const frame = next(), z = placeOf(frame)[2];
        expect(frame.avatarPoses).toBeUndefined();
        expect(reacting()).toEqual([]);
        nearest = Math.min(nearest, z);
        back = Math.max(back, z - nearest);
    }
    // The ball hit the head and came back. With no character that can react, the stage reads no contact.
    expect(nearest).toBeLessThan(0.3);
    expect(back).toBeGreaterThan(0.5);
    expect(spy.contacts).toEqual([]);
    expect(spy.impulses).toEqual([]);
    patch({ kind: 'setAvatarPhysics', entityId: 'performer', physics: { collide: true, reaction: 1 } });
    launch();
    const seen = watch();
    let hit = -1, off = -1, end = -1, atOff = 0, afterOff = 0;
    for (let i = 0; i < 90 && end < 0; i++) {
        const angle = seen.see(next());
        if (hit < 0 && reacting().length > 0) hit = i;
        if (off === i - 1) afterOff = angle;
        // 6 ticks after the hit, the offsets are large.
        if (hit >= 0 && i === hit + 6) { off = i; atOff = angle; patch({ kind: 'setAvatarPhysics', entityId: 'performer', physics: { collide: true, reaction: 0 } }); }
        if (off >= 0 && reacting().length === 0) end = i;
    }
    // Not at once: the weight goes to 0 in the fade time, as at the time limit. Measured: 16.0° at the patch and 12.3° in the next tick.
    expect(atOff).toBeGreaterThan(5);
    expect(afterOff).toBeGreaterThan(atOff / 2);
    expect(end - off).toBe(FADE_TICKS);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    for (let i = 0; i < 10; i++) expect(next().avatarPoses).toBeUndefined();
});

it('the guest pose and the VMC poses of a frame have the reaction (session API and Rapier WASM boundary, R29)', async () => {
    const sender: SceneEntity = { id: 'sender', name: 'sender', visible: true, transform: UNIT, kind: 'vmcSender', vmcSender: { enabled: false, address: '127.0.0.1', port: 39540, avatarId: 'performer' } };
    const scene = (physical: boolean) => sceneOf({ idle: true, physical, props: [ball(), sender] });
    const physical = await start(scene(true)), plain = await start(scene(false), 'off');
    // A sender of a start scene is disabled. A patch enables it.
    for (const { patch } of [physical, plain]) patch({ kind: 'setVmcSender', entityId: 'sender', vmcSender: { ...sender.vmcSender, enabled: true } });
    for (let i = 0; i < 30; i++) { physical.next(); plain.next(); }
    physical.aim('head', 8);
    physical.launch();
    let checked = 0, largest = 0;
    for (let i = 0; i < 90; i++) {
        const frame = physical.next(), calm = plain.next(), offsets = offsetsOf(frame);
        const guest = physical.session.guestPose(frame, 'performer')!, calmGuest = plain.session.guestPose(calm, 'performer')!;
        const sent = physical.session.vmcPoses(frame)!.poses[0]!, calmSent = plain.session.vmcPoses(calm)!.poses[0]!;
        // Each bone of the two outputs is turned by its physics offset, and by nothing else.
        for (const bone of Object.keys(RIG.modelPositions!)) {
            const angle = offsets[bone] ? angleOf(offsets[bone]) : 0;
            expect(angleBetween(guest.bones[bone]?.rotation ?? IDENTITY, calmGuest.bones[bone]?.rotation ?? IDENTITY)).toBeCloseTo(angle, 4);
            expect(angleBetween(sent.bones[bone]!.rotation, calmSent.bones[bone]!.rotation)).toBeCloseTo(angle, 4);
            largest = Math.max(largest, angle);
        }
        if (Object.keys(offsets).length > 0) checked += 1;
        else { expect(guest).toEqual(calmGuest); expect(sent).toEqual(calmSent); }
    }
    expect(checked).toBeGreaterThan(10);
    expect(largest).toBeGreaterThan(10);
});

it('a frame of 3 ticks makes 3 steps of a reaction, and the shown offsets change by 3 times the limit at most (session API and Rapier WASM boundary, R11, R13)', async () => {
    const { next, aim, launch, spy, reacting, session } = await start(sceneOf({ idle: true }));
    for (let i = 0; i < 10; i++) next(3);
    aim('head', 8);
    launch();
    const seen = watch();
    let hit = -1, end = -1, proofs = 0;
    for (let i = 0; i < 40; i++) {
        const frame = next(3), angle = seen.see(frame, 3);
        expect(session.probePhysics().steps).toBe(3);
        if (hit < 0 && reacting().length > 0) hit = i;
        if (hit >= 0 && end < 0 && reacting().length === 0) end = i;
        if (angle > 0 && i - hit < 3 && poseError(frame, spy.world!) < 0.01) proofs += 1;
    }
    // Measured: the largest offset is 19.5° on the neck, the largest change in one frame is 3 times 3.4°, and the character is calm 13 frames after the hit.
    expect(hit).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(hit);
    expect((end - hit) * 3).toBeLessThan(LIMIT_TICKS + FADE_TICKS + 3);
    expect(seen.numbers.largest).toBeGreaterThan(10);
    expect(seen.numbers.largest).toBeLessThan(30);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(proofs).toBeGreaterThanOrEqual(1);
    expect(spy.impulses.length).toBe(REACTION_IMPULSE_STEPS);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', reacting: [], resets: 0 });
});

it('a character with the scale 1.3 and without a pose reacts: the frame gets a pose with only the offsets, and that pose shows the bodies (session API and Rapier WASM boundary, R13)', async () => {
    const transform: Transform = { ...UNIT, scale: [1.3, 1.3, 1.3] };
    const { next, aim, launch, spy, reacting, session } = await start(sceneOf({ transform }));
    for (let i = 0; i < 30; i++) expect(next().avatarPoses).toBeUndefined();
    aim('head', 8);
    launch();
    const seen = watch();
    let hit = -1, end = -1, proofs = 0;
    for (let i = 0; i < 120; i++) {
        const frame = next(), angle = seen.see(frame);
        if (hit < 0 && reacting().length > 0) hit = i;
        if (hit >= 0 && end < 0 && reacting().length === 0) end = i;
        if (angle === 0) { expect(frame.avatarPoses).toBeUndefined(); continue; }
        expect(frame.avatarPoses).toEqual([{ avatarId: 'performer', bones: {}, expressions: {}, boneOffsets: offsetsOf(frame) }]);
        if (i - hit < 8 && poseError(frame, spy.world!, RIG, transform) < 0.01) proofs += 1;
    }
    // Measured: the largest offset is 16.6° on the neck, with 4.6° in one tick at most, and the character is calm 40 ticks after the hit.
    expect(hit).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(hit);
    expect(seen.numbers.largest).toBeGreaterThan(10);
    expect(seen.numbers.largest).toBeLessThan(30);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(proofs).toBeGreaterThanOrEqual(6);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', characterBodies: 17, reacting: [], resets: 0 });
});

// The run of operation 5. One launch each 120 ticks, at a character with the idle animation.
const LONG_TICKS = 18000, LAUNCH_EACH = 120;
it('a run of 18000 ticks with a launch each 120 ticks stays finite, with no reset, and each reaction ends (session API and Rapier WASM boundary, R18, gate item 3)', { timeout: 120_000 }, async () => {
    const { next, aim, launch, reacting, session, spy } = await start(sceneOf({ idle: true }));
    aim('head', 8);
    const seen = watch();
    let reactions = 0, was = false, open = 0;
    for (let i = 0; i < LONG_TICKS; i++) {
        if (i % LAUNCH_EACH === 0) { if (reacting().length > 0) open += 1; launch(); }
        seen.see(next());
        const now = reacting().length > 0;
        if (now && !was) reactions += 1;
        was = now;
    }
    // Measured: 150 launches give 150 reactions. The largest offset is 21.1° on the neck, with 5.9° in one tick at most.
    expect(seen.numbers.finite).toBe(true);
    expect(open).toBe(0);
    expect(reactions).toBe(LONG_TICKS / LAUNCH_EACH);
    expect(spy.impulses.length).toBe(reactions * REACTION_IMPULSE_STEPS);
    expect(seen.numbers.change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(seen.numbers.largest).toBeLessThan(30);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, reacting: [], resets: 0 });
});

// Boundary: the physics stage with the real Rapier WASM module, with poses from the test. The session has no input for a pose of a
// shoulder. The rig has the sizes of Catboy (`physics-reaction.integration.test.ts`), with shoulders and an upper chest at estimated
// places: they have no body, so an upper arm is on a joint to the chest while its shoulder moves.
const SIDES = [['left', 1], ['right', -1]] as const;
const HERO_FRAME: Record<string, Vec3> = {
    hips: [0, 0.9374, 0.0039], spine: [0, 1.0026, 0.0183], chest: [0, 1.1308, 0.0225], upperChest: [0, 1.27, 0.005], neck: [0, 1.3974, -0.0361], head: [0, 1.4906, -0.0253],
    ...Object.fromEntries(SIDES.flatMap(([side, x]) => Object.entries({
        Shoulder: [0.03, 1.36, -0.02], UpperArm: [0.1484, 1.3507, -0.0269], LowerArm: [0.3662, 1.3507, -0.0269], Hand: [0.61, 1.3507, -0.0265],
        UpperLeg: [0.0846, 0.8942, -0.0003], LowerLeg: [0.0846, 0.5373, -0.0077], Foot: [0.0846, 0.1195, -0.0335], Toes: [0.0846, 0.0446, 0.0981],
    }).map(([bone, [px, y, z]]) => [`${side}${bone}`, [px! * x, y, z]]))),
};
const HERO_RIG: AvatarRig = { metaVersion: '0', identityRest: true, restPositions: {}, modelPositions: Object.fromEntries(Object.entries(HERO_FRAME).map(([bone, [x, y, z]]) => [bone, [-x, y, -z]])) };
const HERO: AssetRecord = { ...RECORD, id: 'catboy_sizes', rig: HERO_RIG, bounds: { min: [-0.75, 0, -0.2], max: [0.75, 1.7687, 0.2] } };
const turn = (axis: Vec3, degrees: number): Quat => rotationOf(axis.map(value => value * degrees * Math.PI / 180) as Vec3);
const bone = (rotation: Quat) => ({ rotation, space: 'normalized' as const });
const heroScene = (ids: string[], props: SceneEntity[]): SceneView => {
    const scene = makeSmokeScene(), avatar = scene.entities.find(entity => entity.kind === 'avatar')!;
    scene.entities = [...ids.map((id, index) => ({ ...avatar, id, assetId: HERO.id, visible: true, transform: { ...UNIT, position: [2 * index, 0, 0] } } as SceneEntity)), ...props];
    return scene;
};
const launchAt = (avatarId: string, entityId = 'ball'): LaunchPropEffect => ({ kind: 'launchProp', entityId, avatarId, bone: 'head', speed: 8, nodeId: 'throw' });
async function readyStage() {
    const { spy, load } = spyEngine();
    const stage = createPhysicsStage({ record: id => id === HERO.id ? HERO : undefined, load });
    stage.advance({ scene: heroScene(['hero'], [ball()]), poses: [], tick: 0, revision: 0 });
    await Promise.resolve();
    await Promise.resolve();
    stage.clear();
    return { stage, spy };
}

it('a shoulder that moves during a reaction: the pose shows the bodies, and the reaction ends (stage and Rapier WASM boundary, R8, R13)', async () => {
    const { stage, spy } = await readyStage(), scene = heroScene(['hero'], [ball()]);
    // The two shoulders go up and down by 20° at 1 Hz, and the arms hang at 40°.
    const poseAt = (tick: number): AvatarPose => {
        const wave = 20 * Math.sin(2 * Math.PI * tick * PHYSICS_STEP_SECONDS);
        return { avatarId: 'hero', expressions: {}, bones: { leftShoulder: bone(turn([0, 0, 1], wave)), rightShoulder: bone(turn([0, 0, 1], -wave)), leftUpperArm: bone(turn([0, 0, 1], -40)), rightUpperArm: bone(turn([0, 0, 1], 40)) } };
    };
    let hit = -1, end = -1, proofs = 0, largest = 0, most = '', arms = 0, change = 0, last: Record<string, Quat> = {};
    for (let tick = 1; tick <= 240; tick++) {
        const poses = [poseAt(tick)];
        const out = stage.advance({ scene, poses, tick, revision: 0, ...(tick === 30 ? { launches: [launchAt('hero')] } : {}) });
        const now = out.poses[0]!.boneOffsets ?? {}, reacting = stage.probe().reacting.length > 0;
        if (hit < 0 && reacting) hit = tick;
        if (hit >= 0 && end < 0 && !reacting) end = tick;
        for (const name of new Set([...Object.keys(now), ...Object.keys(last)])) {
            if (now[name] && angleOf(now[name]) > largest) { largest = angleOf(now[name]); most = name; }
            if (now[name] && /Arm|Hand/.test(name)) arms = Math.max(arms, angleOf(now[name]));
            change = Math.max(change, angleBetween(now[name] ?? IDENTITY, last[name] ?? IDENTITY));
        }
        last = now;
        if (Object.keys(now).length === 0) { expect(out.poses).toBe(poses); continue; }
        expect(out.poses[0]).toEqual({ ...poses[0], boneOffsets: now });
        if (tick - hit < 8 && poseError({ avatarPoses: out.poses } as RuntimeFrame, spy.world!, HERO_RIG, UNIT, 'hero') < 0.01) proofs += 1;
    }
    // Measured: the largest offset is 21.0° on the neck, with 5.9° in one tick at most, and an arm bone has 0.87° at most. The reaction
    // ends 41 ticks after the hit. These are the numbers of shoulders at rest (21.1° on the neck). The anchor of the joint of an upper
    // arm follows the target of the arm (V4). With an anchor that stayed at its place of the hit, the left lower arm had 34.9°.
    expect(hit).toBeGreaterThan(30);
    expect(end - hit).toBeLessThanOrEqual(LIMIT_TICKS + FADE_TICKS + 1);
    expect(largest).toBeGreaterThan(10);
    expect(largest).toBeLessThanOrEqual(REACTION_MAX_ANGLE[most]! + 1e-6);
    expect(most).toBe('neck');
    expect(arms).toBeLessThan(3);
    expect(change).toBeLessThanOrEqual(REACTION_MAX_STEP + 1e-6);
    expect(proofs).toBeGreaterThanOrEqual(6);
    expect(stage.probe()).toMatchObject({ engine: 'ready', characterBodies: 17, reacting: [], resets: 0 });
});

// The stage time in Node, for the contract. It is not a test of a limit, so it runs only by hand:
// PHYSICS_STAGE_TIME=1 pnpm vitest run --silent=false --project integration packages/session/test/physics-reaction-session.integration.test.ts -t "stage time"
// PHYSICS_STAGE_TIME=shoulders adds shoulders that turn by 20° at 1 Hz, so each joint of an upper arm gets a new anchor in each step (V4).
it.skipIf(!process.env.PHYSICS_STAGE_TIME)('prints the stage time with 2 characters and 16 props, calm and in a reaction (stage and Rapier WASM boundary)', async () => {
    const { stage } = await readyStage();
    // 2 balls for the launches, and 14 boxes at rest on the floor.
    const props = [ball({}, [0, 1.2, 2.5], 'ball'), ball({}, [2, 1.2, 2.5], 'ball_2'), ...Array.from({ length: 14 }, (_, index) => ball({ shape: 'box' }, [-3 + 0.5 * index, 0.1, -2], `box_${index}`))];
    const scene = heroScene(['hero', 'hero_2'], props);
    const shrug = (tick: number) => process.env.PHYSICS_STAGE_TIME === 'shoulders' ? 20 * Math.sin(2 * Math.PI * tick * PHYSICS_STEP_SECONDS) : 0;
    const poseAt = (avatarId: string, tick: number): AvatarPose => ({ avatarId, expressions: {}, bones: {
        spine: bone(turn([0, 0, 1], 8 * Math.sin(Math.PI * tick * PHYSICS_STEP_SECONDS))), leftUpperArm: bone(turn([0, 0, 1], -40)), rightUpperArm: bone(turn([0, 0, 1], 40)),
        ...(shrug(tick) === 0 ? {} : { leftShoulder: bone(turn([0, 0, 1], shrug(tick))), rightShoulder: bone(turn([0, 0, 1], -shrug(tick))) }),
    } });
    const times = { calm: [] as number[], reacting: [] as number[] };
    for (let tick = 1; tick <= 6000; tick++) {
        // The first 1200 ticks have no launch. After that, a launch at each character each 30 ticks keeps the 2 characters in a reaction.
        const launches = tick > 1200 && tick % 30 === 0 ? [launchAt('hero'), launchAt('hero_2', 'ball_2')] : [];
        const input = { scene, poses: [poseAt('hero', tick), poseAt('hero_2', tick)], tick, revision: 0, launches };
        const started = performance.now();
        stage.advance(input);
        const time = performance.now() - started, count = stage.probe().reacting.length;
        if (tick > 600 && tick <= 1200) times.calm.push(time);
        if (count === 2) times.reacting.push(time);
    }
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(stage.probe()).toMatchObject({ engine: 'ready', props: 16, characterBodies: 34, resets: 0 });
    console.log(`stage time in Node ${process.version}, load ${loadavg().map(value => value.toFixed(1)).join(' ')}: calm ${mean(times.calm).toFixed(3)} ms mean, ${Math.max(...times.calm).toFixed(3)} ms max, ${times.calm.length} frames; 2 characters in a reaction ${mean(times.reacting).toFixed(3)} ms mean, ${Math.max(...times.reacting).toFixed(3)} ms max, ${times.reacting.length} frames`);
});
