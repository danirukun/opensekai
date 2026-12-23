import { beforeAll, expect, it } from 'vitest';
import { makeSmokeScene, rotateByQuaternion, type AssetRecord, type AvatarPose, type AvatarRig, type Quat, type SceneEntity, type SceneView, type Transform, type Vec3 } from '@opensekai/contracts';
import type { PhysicsEngine } from '../src/physics/engine';
import { planBodies, type BodySpec } from '../src/physics/plan';
import { loadRapierEngine } from '../src/physics/rapier-engine';
import {
    REACTING_BONES, REACTION_END_ANGLE, REACTION_END_DISTANCE, REACTION_END_TICKS, REACTION_FADE_SECONDS, REACTION_IMPULSE_STEPS, REACTION_MAX_ANGLE, REACTION_MAX_SECONDS, REACTION_MAX_STEP, REACTION_SPEED_MAX,
    angleBetween, angleOf, findHits, hitReaction, jointsOf, reactionOffsets, rotationOf, runCommands, showReaction, stepReaction,
    type CharacterBody, type Place, type ReactionHit, type ReactionState,
} from '../src/physics/reaction';
import { skeletonOf } from '../src/skeleton';

// Boundary: the reaction module with the real Rapier WASM module in Node, without the stage (physics slice 5 R5 to R17, V10).
// The loop below is the call order that the stage must use. The character has the bodies of the plan for a rig with the sizes of
// Catboy: `docs/evaluation/rigid-body-physics/slice-3/bodies.json` (`catboy.finalRatios`), turned back into bone positions.
// The upper chest and the shoulders are not in that file; their places are estimates, and they have no body.
const STEP = 1 / 60, TICKS = 18000;
const UNIT: Transform = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
const SIDES = [['left', 1], ['right', -1]] as const;
const POSE_FRAME: Record<string, Vec3> = {
    hips: [0, 0.9374, 0.0039], spine: [0, 1.0026, 0.0183], chest: [0, 1.1308, 0.0225], upperChest: [0, 1.27, 0.005], neck: [0, 1.3974, -0.0361], head: [0, 1.4906, -0.0253],
    ...Object.fromEntries(SIDES.flatMap(([side, x]) => Object.entries({
        Shoulder: [0.03, 1.36, -0.02], UpperArm: [0.1484, 1.3507, -0.0269], LowerArm: [0.3662, 1.3507, -0.0269], Hand: [0.61, 1.3507, -0.0265],
        UpperLeg: [0.0846, 0.8942, -0.0003], LowerLeg: [0.0846, 0.5373, -0.0077], Foot: [0.0846, 0.1195, -0.0335], Toes: [0.0846, 0.0446, 0.0981],
    }).map(([bone, [px, y, z]]) => [`${side}${bone}`, [px! * x, y, z]]))),
};
// Catboy is a VRM 0 model: its file has the other X and Z directions.
const RIG: AvatarRig = { metaVersion: '0', identityRest: true, restPositions: {}, modelPositions: Object.fromEntries(Object.entries(POSE_FRAME).map(([bone, [x, y, z]]) => [bone, [-x, y, -z]])) };
const RECORD: AssetRecord = { id: 'catboy_sizes', format: 'vrm', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'hero', expressions: [], rig: RIG, bounds: { min: [-0.75, 0, -0.2], max: [0.75, 1.7687, 0.2] } };
const record = (id: string) => id === RECORD.id ? RECORD : undefined;
const BALL_RADIUS = 0.1;
// The plan has character bodies only when the scene has a Dynamic prop (slice 3 V6). The ball rests far from the character.
const SCENE: SceneView = (() => {
    const scene = makeSmokeScene();
    const ball: SceneEntity = { id: 'ball', name: 'ball', visible: true, transform: { ...UNIT, position: [5, BALL_RADIUS, 5], scale: [2 * BALL_RADIUS, 2 * BALL_RADIUS, 2 * BALL_RADIUS] }, kind: 'mesh', source: { kind: 'box' }, physics: { body: 'dynamic', shape: 'sphere', mass: 1, bounce: 0.3, friction: 0.5 } };
    scene.entities = [...scene.entities.filter(entity => entity.kind === 'avatar').slice(0, 1).map(entity => ({ ...entity, id: 'hero', assetId: RECORD.id, visible: true, transform: UNIT })), ball];
    return scene;
})();
const turn = (axis: Vec3, degrees: number): Quat => rotationOf(axis.map(value => value * degrees * Math.PI / 180) as Vec3);
const bone = (rotation: Quat) => ({ rotation, space: 'normalized' as const });
// The target motion: a sway of the upper body at a frequency. 0 Hz is a fixed pose.
const motion = (hertz: number) => (tick: number): AvatarPose => {
    const wave = Math.sin(2 * Math.PI * hertz * tick * STEP);
    return {
        avatarId: 'hero', expressions: {},
        bones: {
            spine: bone(turn([0, 0, 1], 8 * wave)), chest: bone(turn([0, 1, 0], 10 * wave)), neck: bone(turn([1, 0, 0], 5 * wave)), head: bone(turn([1, 0, 0], 15 * wave)),
            leftUpperArm: bone(turn([0, 0, 1], -40 + 25 * wave)), leftLowerArm: bone(turn([0, 1, 0], 30 + 20 * wave)), rightUpperArm: bone(turn([0, 0, 1], 40 - 25 * wave)), rightHand: bone(turn([1, 0, 0], 20 * wave)),
        },
    };
};

let engine: PhysicsEngine;
beforeAll(async () => { engine = await loadRapierEngine(); });

interface Launch { tick: number; position: Vec3; velocity: Vec3 }
interface Options {
    hertz: number;
    ticks: number;
    /** A hit on a bone each `each` ticks: a contact impulse along `normal`, at the centre of the shape plus `above`. Null: no hit. */
    hit: { each: number; bone: string; impulse: number; normal: Vec3; above: number } | null;
    /** Real launches of the ball. The hits then come from the contacts of the engine. */
    launches?: Launch[];
    /** The target motion, when it is not the sway of `motion`. */
    poseAt?: (tick: number) => AvatarPose;
    /** False: the joints get no targets, so each anchor stays at its place of the hit. */
    follow?: boolean;
}
const character = (specs: readonly BodySpec[]) => specs.filter(spec => spec.class === 'character');
const places = (specs: readonly BodySpec[]): Record<string, Place> => Object.fromEntries(character(specs).map(spec => [spec.bone!, { position: spec.position, rotation: spec.rotation }]));

function simulate({ hertz, ticks, hit, launches = [], poseAt = motion(hertz), follow = true }: Options) {
    const planAt = (tick: number) => planBodies(SCENE, record, [poseAt(tick)]).bodies;
    const world = engine.createWorld({ gravity: 9.81, stepSeconds: STEP, floor: { friction: 0.8, bounce: 0 } });
    let specs = planAt(0);
    world.setBodies(specs);
    world.step();
    const bodies: CharacterBody[] = character(specs).map(spec => ({ id: spec.id, bone: spec.bone!, offset: spec.offset }));
    const idOf = (name: string) => bodies.find(body => body.bone === name)!.id;
    const masses = Object.fromEntries(bodies.map(body => [body.bone, world.read(body.id)!.mass]));
    // The distance from the origin of each body (its bone) to the centre of its shape.
    const centres = Object.fromEntries(bodies.map(body => [body.bone, Math.hypot(...body.offset)]));
    const reacting = new Map(bodies.map(body => [body.id, 'hero']));
    let before = places(specs), state: ReactionState | null = null, shownBefore: ReactionState['shown'] = {}, rawBefore: Record<string, Quat> = {};
    const numbers = {
        finite: true, hits: 0, bodyAngle: 0, bodyDistance: 0, shownAngle: 0, shownChange: 0, rawChange: 0, gap: 0, returnTicks: 0, shownReturnTicks: 0,
        endedByRule: 0, endedByTime: 0, calmAtEnd: false, partSpeed: 0, reactingTicks: 0, headShown: 0, neckShown: 0, poseError: 0, posesChecked: 0, drift: 0,
    };
    const shownBy: Record<string, number> = {};
    let hitTick = -1, lastAway = -1, lastShown = -1;
    const closeHit = () => {
        if (hitTick < 0) return;
        numbers.returnTicks = Math.max(numbers.returnTicks, lastAway - hitTick + 1);
        numbers.shownReturnTicks = Math.max(numbers.shownReturnTicks, lastShown - hitTick + 1);
    };
    for (let tick = 1; tick <= ticks; tick++) {
        const pose = poseAt(tick);
        specs = planAt(tick);
        const targets = places(specs);
        // 1. Before the step: the end rule, the weight, the pose spring, and the impulse parts that are due.
        if (state) {
            const wasTarget: number = state.target;
            const result = stepReaction(state, { bodies: Object.fromEntries(state.bodies.map(body => [body.id, { state: world.read(body.id)!, target: before[body.bone]!, next: targets[body.bone]! }])), targets: follow ? targets : {}, reaction: 1, stepSeconds: STEP });
            runCommands(world, result.commands);
            if (result.joints) world.setJoints(jointsOf([result.state]));
            if (wasTarget === 1 && result.state.target === 0) { if (result.state.close >= REACTION_END_TICKS) numbers.endedByRule += 1; else numbers.endedByTime += 1; }
            // The velocity change of a body from one impulse part: the engine velocity against the velocity of the pose spring.
            for (const command of result.commands) {
                if (command.kind !== 'applyImpulse') continue;
                const spring = result.commands.find(item => item.kind === 'setVelocity' && item.id === command.id) as { linear: Vec3 };
                numbers.partSpeed = Math.max(numbers.partSpeed, Math.hypot(...world.read(command.id)!.linear.map((value, axis) => value - spring.linear[axis]!)));
            }
            state = result.state;
        }
        // 2. The targets of the kinematic bodies. The engine ignores the target of a body that is dynamic.
        for (const spec of character(specs)) world.setTarget(spec.id, spec.position, spec.rotation);
        for (const launch of launches) if (launch.tick === tick) { world.place('ball', launch.position, [0, 0, 0, 1]); world.setVelocity('ball', launch.velocity, [0, 0, 0]); }
        // 3. The velocity of each Dynamic prop from before the step, then the step.
        const velocities = new Map<string, Vec3>([['ball', world.read('ball')!.linear]]);
        world.step();
        // 4. After the step: the hits.
        const found: ReactionHit[] = findHits(world.contacts(), reacting, velocities, new Map([['hero', state]]), STEP);
        if (hit && tick % hit.each === 0) {
            const spec = specs.find(item => item.id === idOf(hit.bone))!, centre = rotateByQuaternion(spec.offset, spec.rotation);
            found.push({ entityId: 'hero', propId: 'test', bodyId: spec.id, point: [spec.position[0] + centre[0], spec.position[1] + centre[1] + hit.above, spec.position[2] + centre[2]], normal: hit.normal, impulse: hit.impulse });
        }
        for (const item of found) {
            const result = hitReaction(state, { hit: item, reaction: 1, body: world.read(item.bodyId)!, bodies, before, targets, stepSeconds: STEP });
            runCommands(world, result.commands);
            if (result.joints) world.setJoints(jointsOf([result.state]));
            state = result.state;
            closeHit();
            numbers.hits += 1;
            hitTick = tick;
            lastAway = lastShown = tick - 1;
        }
        // 5. One time in the frame: the shown offsets and the pose that leaves.
        if (state) {
            numbers.reactingTicks += 1;
            const skeleton = skeletonOf(pose, RIG, UNIT);
            if (!skeleton.ok) throw new Error(skeleton.reason);
            const reads = state.bodies.map(body => ({ ...body, read: world.read(body.id)! }));
            for (const { bone: name, read } of reads) {
                if (![...read.position, ...read.rotation, ...read.linear, ...read.angular].every(Number.isFinite)) numbers.finite = false;
                if (!state.dynamic) continue;
                const angle = angleBetween(read.rotation, targets[name]!.rotation), distance = Math.hypot(...read.position.map((value, axis) => value - targets[name]!.position[axis]!));
                numbers.bodyAngle = Math.max(numbers.bodyAngle, angle);
                numbers.bodyDistance = Math.max(numbers.bodyDistance, distance);
                if (angle > REACTION_END_ANGLE || distance > REACTION_END_DISTANCE) lastAway = tick;
            }
            if (state.dynamic) {
                for (const joint of state.joints) {
                    const parent = world.read(joint.parent)!, child = world.read(joint.child)!, anchor = rotateByQuaternion(joint.parentAnchor, parent.rotation);
                    numbers.gap = Math.max(numbers.gap, Math.hypot(...child.position.map((value, axis) => value - parent.position[axis]! - anchor[axis]!)));
                    // The distance from the target of the child to the place that the joint gives it when the parent is on its target.
                    const above = targets[bodies.find(body => body.id === joint.parent)!.bone]!, below = targets[bodies.find(body => body.id === joint.child)!.bone]!, held = rotateByQuaternion(joint.parentAnchor, above.rotation);
                    numbers.drift = Math.max(numbers.drift, Math.hypot(...below.position.map((value, axis) => value - above.position[axis]! - held[axis]!)));
                }
            }
            const rotations = Object.fromEntries(reads.map(({ bone: name, read }) => [name, read.rotation]));
            const raw = state.dynamic ? reactionOffsets(skeleton.skeleton.bones, rotations) : {};
            for (const name of Object.keys(raw)) numbers.rawChange = Math.max(numbers.rawChange, angleBetween(raw[name]!, rawBefore[name] ?? [0, 0, 0, 1]));
            rawBefore = raw;
            const shown = showReaction(state, { targets: skeleton.skeleton.bones, rotations, pose, steps: 1 });
            const now = shown.state?.shown ?? {};
            for (const name of new Set([...Object.keys(now), ...Object.keys(shownBefore)])) {
                numbers.shownChange = Math.max(numbers.shownChange, angleBetween(now[name] ?? [0, 0, 0, 1], shownBefore[name] ?? [0, 0, 0, 1]));
                const angle = now[name] ? angleOf(now[name]) : 0;
                numbers.shownAngle = Math.max(numbers.shownAngle, angle);
                shownBy[name] = Math.max(shownBy[name] ?? 0, angle);
                if (name === 'head') numbers.headShown = Math.max(numbers.headShown, angle);
                if (name === 'neck') numbers.neckShown = Math.max(numbers.neckShown, angle);
                if (angle > 1) lastShown = tick;
            }
            if (Object.keys(now).length === 0) expect(shown.pose).toBe(pose);
            // R13: with the weight 1 and below the limits, `skeletonOf` of the pose that leaves gives each reacting bone the rotation of its body.
            if (state.dynamic && state.weight === 1 && Object.keys(raw).every(name => angleBetween(now[name] ?? [0, 0, 0, 1], raw[name]!) < 1e-6)) {
                const out = skeletonOf(shown.pose, RIG, UNIT);
                if (!out.ok) throw new Error(out.reason);
                for (const { bone: name, read } of reads) numbers.poseError = Math.max(numbers.poseError, angleBetween(out.skeleton.bones[name]!.rotation, read.rotation));
                numbers.posesChecked += 1;
            }
            shownBefore = now;
            state = shown.state;
        }
        before = targets;
    }
    closeHit();
    numbers.calmAtEnd = state === null;
    for (const spec of specs) { const read = world.read(spec.id)!; if (![...read.position, ...read.rotation, ...read.linear, ...read.angular].every(Number.isFinite)) numbers.finite = false; }
    world.free();
    return { numbers, masses, centres, shownBy };
}

// The contact impulse of the test hit is far above the maximum of R9, so the impulse on the body is its mass times REACTION_SPEED_MAX.
const HEAD = { each: 120, bone: 'head', impulse: 1000, normal: [0, 0, 1] as Vec3, above: 0.05 };
const LIMIT_TICKS = Math.round(REACTION_MAX_SECONDS / STEP), FADE_TICKS = Math.round(REACTION_FADE_SECONDS / STEP);
const LAUNCHES: Launch[] = Array.from({ length: 10 }, (_, index) => ({ tick: 60 + 120 * index, position: [0, 1.61, 1.4], velocity: [0, 0.86, -8] }));

it('has the masses of the plan for the Catboy sizes: a head of 6.9 kg on a neck of 0.28 kg (Rapier WASM boundary)', () => {
    const { masses, centres } = simulate({ hertz: 0, ticks: 1, hit: null });
    expect(Object.keys(masses).length).toBe(17);
    expect(masses.head).toBeCloseTo(6.92, 1);
    expect(masses.neck).toBeCloseTo(0.279, 2);
    expect(masses.leftHand).toBeCloseTo(0.133, 2);
    expect(masses.chest).toBeCloseTo(8.72, 1);
    // The centre of mass of a reacting body is 4.7 cm (neck) to 13.6 cm (chest) from its origin, so the pose spring must use that centre (R11).
    const reacting = REACTING_BONES.map(name => centres[name]!);
    expect(reacting.length).toBe(10);
    expect(Math.min(...reacting)).toBeCloseTo(centres.neck!, 9);
    expect(centres.neck).toBeCloseTo(0.0469, 3);
    expect(Math.max(...reacting)).toBeCloseTo(centres.chest!, 9);
    expect(centres.chest).toBeCloseTo(0.1365, 3);
});

it('the dynamic bodies follow a target that moves at 0.5 Hz inside the end tolerances, with no impulse (Rapier WASM boundary)', () => {
    // A hit of 0 N·s each 20 ticks keeps the bodies dynamic. Measured: 0.40° and 2 mm from the target, and a shown offset of 0.54° at most.
    const { numbers } = simulate({ hertz: 0.5, ticks: 1200, hit: { ...HEAD, each: 20, impulse: 0 } });
    expect(numbers.finite).toBe(true);
    expect(numbers.bodyAngle).toBeLessThan(REACTION_END_ANGLE);
    expect(numbers.bodyDistance).toBeLessThan(REACTION_END_DISTANCE);
    expect(numbers.shownAngle).toBeLessThan(1);
    expect(numbers.gap).toBeLessThan(0.001);
    expect(numbers.endedByRule).toBe(numbers.hits - 1);
});

it.each([
    // Measured: head offset 15.8°, back inside 1° after 20 ticks, 5.0° in one tick, joint gap 2 mm.
    ['at rest', 0],
    // Measured: head offset 17.5°, back inside 1° after 21 ticks, 5.2° in one tick, joint gap 1 mm.
    ['that moves at 0.5 Hz', 0.5],
])('a capped hit on the head each 120 ticks, with a target %s: finite for 18000 ticks, and each reaction ends by the end rule (Rapier WASM boundary)', { timeout: 60_000 }, (_, hertz) => {
    const { numbers } = simulate({ hertz, ticks: TICKS, hit: HEAD });
    expect(numbers.finite).toBe(true);
    expect(numbers.hits).toBe(TICKS / HEAD.each);
    // The hit shows, and it stays below the largest angle of the head (45°).
    expect(numbers.headShown).toBeGreaterThan(10);
    expect(numbers.headShown).toBeLessThan(25);
    // Each part of the impulse changes the velocity of the head by REACTION_SPEED_MAX / REACTION_IMPULSE_STEPS.
    expect(numbers.partSpeed).toBeCloseTo(REACTION_SPEED_MAX / REACTION_IMPULSE_STEPS, 3);
    // The bodies and the shown offsets are back inside 1° before the time limit.
    expect(numbers.returnTicks).toBeLessThanOrEqual(LIMIT_TICKS);
    expect(numbers.shownReturnTicks).toBeLessThanOrEqual(LIMIT_TICKS);
    expect(numbers.endedByRule).toBe(numbers.hits - 1);
    expect(numbers.endedByTime).toBe(0);
    // The limit of the change in one tick is not reached, and the joints hold.
    expect(numbers.shownChange).toBeLessThan(REACTION_MAX_STEP);
    expect(numbers.rawChange).toBeLessThan(REACTION_MAX_STEP);
    expect(numbers.gap).toBeLessThan(0.005);
    // The pose that leaves shows the bodies.
    expect(numbers.posesChecked).toBeGreaterThan(1000);
    expect(numbers.poseError).toBeLessThan(0.01);
});

it('a capped hit on the head each 120 ticks, with a target that moves at 2 Hz: finite for 18000 ticks, and the time limit ends each reaction (Rapier WASM boundary)', { timeout: 60_000 }, () => {
    // Measured: head offset 20.3°, 5.5° in one tick, the bodies up to 2.9 cm from the target, each shown offset below 1° after 39 ticks.
    const { numbers } = simulate({ hertz: 2, ticks: TICKS, hit: HEAD });
    expect(numbers.finite).toBe(true);
    expect(numbers.endedByTime).toBe(numbers.hits - 1);
    expect(numbers.shownReturnTicks).toBeLessThanOrEqual(LIMIT_TICKS + FADE_TICKS);
    expect(numbers.shownChange).toBeLessThan(REACTION_MAX_STEP);
    expect(numbers.gap).toBeLessThan(0.005);
});

it.each([
    // Measured: hand offset 20.6°, 6.3° in one tick, back after 21 ticks. The hand has 0.13 kg.
    ['leftHand', 0],
    // Measured: neck offset 18.9°, 6.7° in one tick, joint gap 4 mm, back after 20 ticks.
    ['chest', 0],
])('a capped hit on the body of %s, with a target at rest: the joints hold and the reaction ends by the end rule (Rapier WASM boundary)', (name, above) => {
    const { numbers } = simulate({ hertz: 0, ticks: 2400, hit: { ...HEAD, bone: name, above } });
    expect(numbers.finite).toBe(true);
    expect(numbers.shownAngle).toBeGreaterThan(10);
    expect(numbers.shownAngle).toBeLessThan(30);
    expect(numbers.partSpeed).toBeCloseTo(REACTION_SPEED_MAX / REACTION_IMPULSE_STEPS, 3);
    expect(numbers.shownReturnTicks).toBeLessThanOrEqual(LIMIT_TICKS);
    expect(numbers.endedByRule).toBe(numbers.hits - 1);
    expect(numbers.shownChange).toBeLessThan(REACTION_MAX_STEP);
    expect(numbers.gap).toBeLessThan(0.01);
});

it.each([
    // Measured: head offset 20.5°, neck offset 21.1°, 5.8° in one tick, back after 21 ticks.
    ['at rest', 0],
    // Measured: head offset 16.0°, neck offset 18.8°, 5.4° in one tick, back after 20 ticks.
    ['that moves at 0.5 Hz', 0.5],
])('a ball of 1 kg at 8 m/s at the head, with a target %s: the contacts of the engine give one hit for each launch, and the character is calm again (Rapier WASM boundary)', (_, hertz) => {
    const { numbers } = simulate({ hertz, ticks: 1200, hit: null, launches: LAUNCHES });
    expect(numbers.finite).toBe(true);
    expect(numbers.hits).toBe(LAUNCHES.length);
    expect(numbers.headShown).toBeGreaterThan(10);
    expect(numbers.shownAngle).toBeLessThan(30);
    expect(numbers.shownReturnTicks).toBeLessThanOrEqual(LIMIT_TICKS);
    expect(numbers.endedByRule).toBe(LAUNCHES.length);
    expect(numbers.shownChange).toBeLessThan(REACTION_MAX_STEP);
    expect(numbers.gap).toBeLessThan(0.005);
    expect(numbers.calmAtEnd).toBe(true);
});

// V4: the two shoulders go up and down at 1 Hz, with the arms down. A shoulder has no body, so each upper arm joins the chest, and
// the turn of the shoulder moves the origin of the upper arm in the frame of the chest by 8 cm.
const shoulders = (degrees: number) => (tick: number): AvatarPose => {
    const wave = Math.sin(2 * Math.PI * tick * STEP);
    return {
        avatarId: 'hero', expressions: {},
        bones: { leftShoulder: bone(turn([0, 0, 1], degrees * wave)), rightShoulder: bone(turn([0, 0, 1], -degrees * wave)), leftUpperArm: bone(turn([0, 0, 1], -70)), rightUpperArm: bone(turn([0, 0, 1], 70)) },
    };
};
// A launch each 126 ticks: the hits come at 10 different points of the shoulder motion.
const SHOULDER_LAUNCHES: Launch[] = Array.from({ length: 10 }, (_, index) => ({ tick: 60 + 126 * index, position: [0, 1.61, 1.4], velocity: [0, 0.86, -8] }));
const ARMS = ['left', 'right'].flatMap(side => [`${side}UpperArm`, `${side}LowerArm`, `${side}Hand`]);

it('a ball at the head while the shoulders turn by 20° at 1 Hz: the joint anchors follow the targets, and the arms stay on their targets (Rapier WASM boundary)', () => {
    // Measured: neck 21.2°, head 20.7°, 0.8° at most on an arm bone, 5.9° in one tick, joint gap 1.1 mm, each offset below 1° after 22 ticks.
    // The end rule ends 8 reactions and the time limit ends 2.
    const { numbers, shownBy } = simulate({ hertz: 0, ticks: 1400, hit: null, launches: SHOULDER_LAUNCHES, poseAt: shoulders(20) });
    expect(numbers.finite).toBe(true);
    expect(numbers.hits).toBe(SHOULDER_LAUNCHES.length);
    expect(numbers.drift).toBeLessThan(1e-5);
    for (const name of ARMS) expect(shownBy[name]).toBeLessThan(3);
    expect(shownBy.neck).toBeGreaterThan(15);
    expect(shownBy.neck).toBeLessThan(REACTION_MAX_ANGLE.neck!);
    expect(numbers.shownChange).toBeLessThan(REACTION_MAX_STEP);
    expect(numbers.gap).toBeLessThan(0.005);
    expect(numbers.endedByRule + numbers.endedByTime).toBe(numbers.hits);
    expect(numbers.calmAtEnd).toBe(true);
    // With anchors that stay at their places of the hit, the same motion puts the lower arms and the hands at their limit, and the
    // time limit ends each reaction. Measured: upper arms 29.8°, chest 11.7°, neck 24.6°. Thus the check above is not empty.
    const stay = simulate({ hertz: 0, ticks: 1400, hit: null, launches: SHOULDER_LAUNCHES, poseAt: shoulders(20), follow: false });
    expect(stay.numbers.drift).toBeGreaterThan(0.05);
    expect(stay.shownBy.leftHand).toBeCloseTo(REACTION_MAX_ANGLE.leftHand!, 6);
    expect(stay.shownBy.rightLowerArm).toBeCloseTo(REACTION_MAX_ANGLE.rightLowerArm!, 6);
    expect(stay.numbers.endedByTime).toBe(stay.numbers.hits);
});
