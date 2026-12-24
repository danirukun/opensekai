import { MAX_PHYSICAL_PROPS, PHYSICS_DEFAULTS, PHYSICS_PROBE_LIMITS, rotateByQuaternion, type AssetRecord, type AvatarPose, type Id, type PhysicsEngineState, type PhysicsProbe, type Quat, type SceneView, type Vec3 } from '@opensekai/contracts';
import { slerpQuat } from '../bone-offsets';
import { avatarRoot, isTeleport, type RootSample } from '../spring-resets';
import type { BodyState, EngineLoader, PhysicsEngine, PhysicsWorld } from './engine';
import { LAUNCH_PROBLEMS, launchBodies, launchProblem, launchVelocity, type LaunchProblem, type LaunchPropEffect } from './launch';
import { bodyKey, planBodies, type BodyPlan, type BodySpec } from './plan';
import { REACTING_BONES, endReaction, findHits, hitReaction, jointsOf, runCommands, showReaction, stepReaction, type Place, type ReactionState, type StepBody } from './reaction';

// Physics slice 2 R11 to R22, R26, R27: the physics stage of the session tick. It steps one world of rigid bodies and
// gives the places of the Dynamic props to the frame. It never changes the saved scene, the overrides, or the revision.
// Slice 3 R7 to R12: the bodies of a character follow the poses that came into the stage. The stage does not change a pose.
// Slice 4 R12 to R16: the stage does the launches that the session accepted, or drops them and reports them.
// Slice 5 R6 to R19: the stage keeps the reaction state of each character that is not calm, and gives the engine the commands of
// `reaction.ts`. The reaction of a character leaves the stage only in the `boneOffsets` of its pose.
export { PHYSICS_MIN_HALF_EXTENT, PROP_ANGULAR_DAMPING } from './plan';
export const PHYSICS_STEP_SECONDS = 1 / 60;
export const PHYSICS_MAX_STEPS = 4;
export const PHYSICS_GRAVITY = 9.81;
/** A Dynamic prop farther from the scene origin returns to its input transform. Metres. */
export const PHYSICS_RANGE = 100;
/** More resets than `resets` in `seconds` of session time stop the stage. */
export const PHYSICS_RESET_LIMIT = { resets: 3, seconds: 10 } as const;
export const FLOOR_FRICTION = 0.8;
export const FLOOR_BOUNCE = 0;
/** The number of frames for the mean and the maximum of the stage time. */
export const PHYSICS_PROBE_WINDOW = 60;

export interface StageInput {
    /** The evaluated scene of the tick. The stage does not change it. */
    scene: SceneView;
    poses: AvatarPose[];
    tick: number;
    /** The revision of the saved scene. A change ends the state `stopped`. */
    revision: number;
    /** Slice 4 R11: the launches that the session accepted since the last frame. The stage does each one in this frame or drops it. */
    launches?: readonly LaunchPropEffect[];
}
/** A launch that the stage did not do in its frame, with the message of slice 4 R10. */
export interface DroppedLaunch { launch: LaunchPropEffect; problem: LaunchProblem }
/**
 * The scene and the poses for the frame. They are the input objects when the stage changes nothing. A character that reacts
 * has a new pose object with its physics offsets in `boneOffsets` (slice 5 R13); each other pose is the object that came in.
 * `dropped` is there only when the stage dropped a launch (slice 4 R15).
 */
export interface StageOutput { scene: SceneView; poses: AvatarPose[]; dropped?: readonly DroppedLaunch[] }
/** The state of the stage and the body plan of its last frame. The plan has no body before the first frame and after `clear`. */
export interface StageView { engine: PhysicsEngineState; plan: BodyPlan }
export interface PhysicsStage {
    advance(input: StageInput): StageOutput;
    probe(): PhysicsProbe;
    /** Slice 4 R10: the launch check of the session reads the state and the plan of the last frame. */
    view(): StageView;
    /** For a scene replace: frees the world and the counts and goes to `off`. The engine stays loaded, and `failed` stays. */
    clear(): void;
}
export interface StageOptions {
    record: (assetId: Id) => AssetRecord | undefined;
    /** The default is a dynamic import of the Rapier engine, so a scene without a physical prop loads no physics code. */
    load?: EngineLoader;
    /** A monotonic clock in milliseconds. */
    now?: () => number;
    log?: (error: unknown) => void;
}

const loadRapier: EngineLoader = () => import('./rapier-engine').then(module => module.loadRapierEngine());
const RESET_TICKS = PHYSICS_RESET_LIMIT.seconds / PHYSICS_STEP_SECONDS;
/** The probe text of a failure. R22: it cannot throw, and a value without a text form gives "Unknown error". */
const textOf = (error: unknown): string => {
    let full: unknown;
    try { full = error instanceof Error ? error.message : String(error); } catch { full = null; }
    if (typeof full !== 'string') return 'Unknown error';
    const text = full.slice(0, PHYSICS_PROBE_LIMITS.errorLength);
    // The cut must not leave the first half of a surrogate pair: the host rejects that text.
    const last = text.charCodeAt(text.length - 1);
    return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text;
};
const same = (a: readonly number[], b: readonly number[]) => a.every((value, index) => value === b[index]);
const finite = (values: readonly number[]) => values.every(Number.isFinite);
const finiteState = (read: BodyState) => finite(read.position) && finite(read.rotation) && finite(read.linear) && finite(read.angular);
const NO_PLAN: BodyPlan = { bodies: [], skipped: [] };
const NO_IDS: ReadonlySet<string> = new Set();
const REACTING = new Set(REACTING_BONES);
/** The frame has 2 avatar poses at most (`RuntimeFrameSchema`). */
const FRAME_POSES = 2;
/** The bodies of one character in a frame, and its `reaction` setting. */
interface Character { reaction: number; specs: (BodySpec & { bone: string })[] }
/** The centre of the shape of a body in the world. */
const centreOf = (spec: BodySpec): Vec3 => { const [x, y, z] = rotateByQuaternion(spec.offset, spec.rotation); return [spec.position[0] + x, spec.position[1] + y, spec.position[2] + z]; };
const mix = (from: Vec3, to: Vec3, part: number): Vec3 => [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, from[2] + (to[2] - from[2]) * part];

export function createPhysicsStage(options: StageOptions): PhysicsStage {
    const { record, load = loadRapier, now = () => performance.now(), log = error => console.error('Physics stage failed', error) } = options;
    let state: PhysicsEngineState = 'off';
    let engine: PhysicsEngine | null = null;
    let loadMs: number | null = null;
    let error: string | null = null;
    let world: PhysicsWorld | null = null;
    // The bodies of the world: the key of each one, and its last input transform (R13).
    let bodies = new Map<string, { key: string; position: Vec3; rotation: Quat }>();
    // Slice 3 R8: the root of each character that had bodies in the last frame of this world.
    let roots = new Map<Id, RootSample>();
    // Slice 5: the reaction state of each character that is not calm, for this world.
    let reactions = new Map<Id, ReactionState>();
    let counts = { props: 0, characterBodies: 0 };
    let lastTick: number | null = null;
    let steps = 0;
    let times: number[] = [];
    let resets = 0;
    let resetTicks: number[] = [];
    let stoppedRevision: number | null = null;
    let skipped: BodyPlan['skipped'] = [];
    let lastPlan = NO_PLAN;
    let logged = false;

    // R22: a log function that throws does not stop the frame.
    const logOnce = (failure: unknown) => {
        if (logged) return;
        logged = true;
        try { log(failure); } catch { /* The failure is in the probe. */ }
    };
    const freeWorld = () => {
        try { world?.free(); } catch (failure) { logOnce(failure); }
        world = null;
        bodies = new Map();
        roots = new Map();
        reactions = new Map();
        counts = { props: 0, characterBodies: 0 };
        lastTick = null;
        steps = 0;
    };
    const startLoad = () => {
        state = 'loading';
        const started = now();
        const failed = (failure: unknown) => { state = 'failed'; error = textOf(failure); logOnce(failure); };
        try {
            load().then(loaded => { engine = loaded; loadMs = Math.max(0, now() - started); }, failed);
        } catch (failure) { failed(failure); }
    };
    // R19: the world is made again from the plan in the next frame. More resets than the limit stop the stage.
    const reset = (failure: unknown, tick: number, revision: number) => {
        logOnce(failure);
        freeWorld();
        resets += 1;
        resetTicks = [...resetTicks.filter(time => tick - time < RESET_TICKS), tick];
        if (resetTicks.length <= PHYSICS_RESET_LIMIT.resets) return;
        state = 'stopped';
        error = textOf(failure);
        stoppedRevision = revision;
    };
    // R12: the world gets the bodies of the plan. A new body and a body with a new key start at the input transform.
    // The result has the ID of each body that the world lost or made again.
    const sync = (current: PhysicsWorld, plan: readonly BodySpec[]): ReadonlySet<string> => {
        const keys = plan.map(bodyKey);
        if (plan.length === bodies.size && plan.every((spec, index) => bodies.get(spec.id)?.key === keys[index])) return NO_IDS;
        current.setBodies(plan);
        const before = bodies;
        bodies = new Map(plan.map((spec, index) => {
            const known = before.get(spec.id);
            return [spec.id, known?.key === keys[index] ? known : { key: keys[index]!, position: spec.position, rotation: spec.rotation }];
        }));
        counts = { props: plan.filter(spec => spec.class === 'prop').length, characterBodies: plan.filter(spec => spec.class === 'character').length };
        const gone = new Set<string>();
        for (const [id, known] of before) if (bodies.get(id) !== known) gone.add(id);
        return gone;
    };
    const simulate = (current: PhysicsWorld, { bodies: plan, skeletons = [] }: BodyPlan, { scene, poses, tick, launches = [] }: StageInput): StageOutput => {
        const gone = sync(current, plan);
        // R14: one step for each tick since the last frame, and one step in the first frame of a world.
        steps = lastTick === null ? 1 : Math.max(0, Math.min(tick - lastTick, PHYSICS_MAX_STEPS));
        // V11: the stage dropped ticks of this frame. A sweep would give the move of all the ticks the speed of the steps.
        const late = lastTick !== null && tick - lastTick > PHYSICS_MAX_STEPS;
        lastTick = tick;
        // Slice 3 R8: a character whose root made a teleport since the last frame. Its bodies go to their places with no sweep.
        const last = roots, teleported = new Set<Id>(), characters = new Map<Id, Character>(), specs = new Map<string, BodySpec>();
        roots = new Map();
        for (const spec of plan) {
            if (spec.class !== 'character' || spec.bone === undefined) continue;
            let character = characters.get(spec.entityId);
            if (!character) {
                const entity = scene.entities.find(item => item.id === spec.entityId);
                if (!entity) continue;
                const root = avatarRoot(entity.transform, poses.find(pose => pose.avatarId === entity.id)?.root), before = last.get(entity.id);
                if (before && isTeleport(before, root)) teleported.add(entity.id);
                roots.set(entity.id, root);
                // Slice 5 R6: a character without a `physics` group has `reaction` 1.
                characters.set(entity.id, character = { reaction: entity.kind === 'avatar' ? entity.physics?.reaction ?? PHYSICS_DEFAULTS.reaction : 0, specs: [] });
            }
            character.specs.push(spec as BodySpec & { bone: string });
            specs.set(spec.id, spec);
        }
        // Slice 5 R11: the place of each body at the start of the frame, for a body whose target moves in equal parts over the steps.
        const from = new Map<string, Place>();
        const targetAt = (spec: BodySpec, step: number): Place => {
            const start = from.get(spec.id);
            if (!start || step >= steps) return spec;
            return step <= 0 ? start : { position: mix(start.position, spec.position, step / steps), rotation: slerpQuat(start.rotation, spec.rotation, step / steps) };
        };
        const targetsAt = (character: Character | undefined, step: number): Record<string, Place> => Object.fromEntries((character?.specs ?? []).map(spec => [spec.bone, targetAt(spec, step)]));
        // Slice 5 R17: a character that made a teleport, or that lost a body or got a body again (a model change, a scale change,
        // Collide off, a hidden character, no Dynamic prop), is calm at once. A command for a body that is gone does nothing.
        let ended = false;
        for (const [entityId, reaction] of reactions) {
            if (characters.has(entityId) && !teleported.has(entityId) && !reaction.bodies.some(body => gone.has(body.id)) && !reaction.joints.some(joint => gone.has(joint.parent))) continue;
            runCommands(current, endReaction(reaction, targetsAt(characters.get(entityId), steps)));
            reactions.delete(entityId);
            ended = true;
        }
        if (ended) current.setJoints(jointsOf(reactions.values()));
        // Slice 5 R7: the bodies that are dynamic for a reaction. The pose spring moves them: they get no kinematic target and no place.
        const reactingBodies = new Set<string>();
        for (const reaction of reactions.values()) if (reaction.dynamic) for (const body of reaction.bodies) reactingBodies.add(body.id);
        const moving: BodySpec[] = [];
        for (const spec of plan) {
            const body = bodies.get(spec.id)!;
            if (same(body.position, spec.position) && same(body.rotation, spec.rotation)) continue;
            // V11: a Fixed prop that goes more than the teleport limits in one frame has no sweep, as a character that makes a teleport.
            const jump = late || (spec.class === 'character' ? teleported.has(spec.entityId)
                : isTeleport({ position: body.position, rotation: body.rotation, scale: 1 }, { position: spec.position, rotation: spec.rotation, scale: 1 }));
            // Slice 5 V9: the target of a reacting body goes to its new place over the steps, also in a frame that dropped ticks.
            if (reactingBodies.has(spec.id) || (spec.kind === 'kinematic' && !jump)) {
                // R13 and D7: the target of a Fixed prop, and of a character body (slice 3 R7), goes to the new input in equal parts over the steps.
                if (steps === 0) continue;
                from.set(spec.id, { position: body.position, rotation: body.rotation });
                moving.push(spec);
            } else current.place(spec.id, spec.position, spec.rotation);
            body.position = spec.position;
            body.rotation = spec.rotation;
        }
        // Slice 4 R12 and R13: a launch, after the world is equal to the plan and before the steps. The prop starts at its input
        // transform, and its arc goes from the centre of its shape to the centre of the body of the bone in this frame.
        const dropped: DroppedLaunch[] = [];
        for (const launch of launches) {
            const found = launchBodies({ scene, effect: launch, engine: 'ready', plan: { bodies: plan, skipped } });
            if (!found.ok) { dropped.push({ launch, problem: found.problem }); continue; }
            current.place(found.prop.id, found.prop.position, found.prop.rotation);
            current.setVelocity(found.prop.id, launchVelocity(centreOf(found.prop), centreOf(found.target), launch.speed, PHYSICS_GRAVITY), [0, 0, 0]);
        }
        const props = plan.filter(spec => spec.class === 'prop' && spec.kind === 'dynamic');
        // Slice 5 R6: only a character with a `reaction` above 0 can get a hit. Without one, the stage reads no velocity and no contact.
        let hittable = false;
        for (const character of characters.values()) hittable ||= character.reaction > 0;
        let upperBodies: Map<string, Id> | null = null;
        for (let step = 1; step <= steps; step++) {
            // Slice 5 R11 and R14: before the step, the end rule, the weight, the pose spring, and the impulse parts of each reaction.
            // The targets are those of this step, not of the frame.
            let joints = false;
            for (const [entityId, reaction] of reactions) {
                if (!reaction.dynamic) continue;
                const stepBodies: Record<string, StepBody> = {};
                for (const { id } of reaction.bodies) {
                    const spec = specs.get(id), read = current.read(id);
                    // R18: a value that is not finite must not go back into the engine.
                    if (!spec || !read || !finiteState(read)) throw new Error(`The body ${id} has a state that is not finite`);
                    stepBodies[id] = { state: read, target: targetAt(spec, step - 1), next: targetAt(spec, step) };
                }
                const result = stepReaction(reaction, { bodies: stepBodies, targets: targetsAt(characters.get(entityId), step), reaction: characters.get(entityId)?.reaction ?? 0, stepSeconds: PHYSICS_STEP_SECONDS });
                runCommands(current, result.commands);
                reactions.set(entityId, result.state);
                joints ||= result.joints;
                if (result.state.dynamic) continue;
                // R15: the bodies are kinematic again, at their targets of the start of this step. They follow their targets below.
                // V11: in a frame that dropped ticks they go to their places with no sweep.
                for (const { id } of reaction.bodies) {
                    reactingBodies.delete(id);
                    const spec = specs.get(id);
                    if (!late || !spec || !from.delete(id)) continue;
                    current.place(id, spec.position, spec.rotation);
                }
            }
            if (joints) current.setJoints(jointsOf(reactions.values()));
            for (const spec of moving) {
                if (reactingBodies.has(spec.id) || !from.has(spec.id)) continue;
                const target = targetAt(spec, step);
                current.setTarget(spec.id, target.position, target.rotation);
            }
            // Slice 5 R6: the velocity of each Dynamic prop from before the step.
            const velocities = new Map<string, Vec3>();
            if (hittable) for (const spec of props) { const read = current.read(spec.id); if (read) velocities.set(spec.id, read.linear); }
            current.step();
            if (!hittable) continue;
            // Slice 5 R6 to R10: after the step, the contacts on the upper-body bodies (V1), and the hits.
            const contacts = current.contacts();
            if (contacts.length === 0) continue;
            upperBodies ??= new Map([...characters].flatMap(([entityId, character]) => character.reaction > 0 ? character.specs.filter(spec => REACTING.has(spec.bone)).map(spec => [spec.id, entityId] as const) : []));
            for (const hit of findHits(contacts, upperBodies, velocities, reactions, PHYSICS_STEP_SECONDS)) {
                const character = characters.get(hit.entityId), body = current.read(hit.bodyId);
                if (!character || !body) continue;
                const result = hitReaction(reactions.get(hit.entityId), {
                    hit, reaction: character.reaction, body, bodies: character.specs.map(({ id, bone, offset }) => ({ id, bone, offset })),
                    before: targetsAt(character, step - 1), targets: targetsAt(character, step), stepSeconds: PHYSICS_STEP_SECONDS,
                });
                runCommands(current, result.commands);
                reactions.set(hit.entityId, result.state);
                for (const { id } of result.state.bodies) reactingBodies.add(id);
                if (result.joints) current.setJoints(jointsOf(reactions.values()));
            }
        }
        // R15: each Dynamic prop gets the place of its body.
        const places = new Map<Id, { position: Vec3; rotation: Quat }>();
        for (const spec of props) {
            const read = current.read(spec.id);
            if (!read || !finiteState(read)) throw new Error(`The body of ${spec.entityId} has a state that is not finite`);
            if (Math.hypot(...read.position) > PHYSICS_RANGE) {
                // R20: not a reset.
                current.place(spec.id, spec.position, spec.rotation);
                places.set(spec.entityId, { position: spec.position, rotation: spec.rotation });
            } else places.set(spec.entityId, { position: read.position, rotation: read.rotation });
        }
        // Slice 5 R13: one time in the frame, the shown offsets of each reaction and the pose that leaves. The poses that came in do
        // not change. Slice 5 R18: a value of a reacting body that is not finite makes a new world.
        let shown = poses;
        for (const [entityId, reaction] of reactions) {
            const rotations: Record<string, Quat> = {};
            if (reaction.dynamic) for (const { id, bone } of reaction.bodies) {
                const read = current.read(id);
                if (!read || !finiteState(read)) throw new Error(`The body ${id} has a state that is not finite`);
                rotations[bone] = read.rotation;
            }
            const index = poses.findIndex(pose => pose.avatarId === entityId);
            // A character without a pose is in its rest pose. Its reaction goes out in a pose that has only the offsets, as the bone offset layer makes one.
            const pose = poses[index] ?? { avatarId: entityId, bones: {}, expressions: {} };
            const result = showReaction(reaction, { targets: skeletons.find(item => item.entityId === entityId)?.bones ?? {}, rotations, pose, steps });
            if (result.state) reactions.set(entityId, result.state); else reactions.delete(entityId);
            if (result.pose === pose || (index < 0 && shown.length >= FRAME_POSES)) continue;
            if (shown === poses) shown = [...poses];
            if (index < 0) shown.push(result.pose); else shown[index] = result.pose;
        }
        const staged = places.size === 0 ? scene : { ...scene, entities: scene.entities.map(entity => { const place = places.get(entity.id); return place ? { ...entity, transform: { ...entity.transform, ...place } } : entity; }) };
        return dropped.length ? { scene: staged, poses: shown, dropped } : { scene: staged, poses: shown };
    };

    return {
        advance(input) {
            const started = now();
            const unchanged: StageOutput = { scene: input.scene, poses: input.poses };
            // Slice 4 R15: a frame that the stage does not simulate drops each launch. The message is for the scene of this frame.
            const passed = (): StageOutput => !input.launches?.length ? unchanged
                : { ...unchanged, dropped: input.launches.map(launch => ({ launch, problem: launchProblem({ scene: input.scene, effect: launch, engine: 'off', plan: NO_PLAN }) ?? LAUNCH_PROBLEMS.notReady })) };
            let plan: BodyPlan;
            try { plan = planBodies(input.scene, record, input.poses); } catch (failure) { logOnce(failure); lastPlan = NO_PLAN; return passed(); }
            skipped = plan.skipped;
            lastPlan = plan;
            if (state === 'failed') return passed();
            if (state === 'stopped') {
                // R19: only a new revision ends `stopped`, also when the plan has no body.
                if (input.revision === stoppedRevision) return passed();
                resetTicks = [];
                error = null;
                stoppedRevision = null;
            }
            if (plan.bodies.length === 0) {
                // R17: no body, so no world. A load that is in work continues.
                if (world) freeWorld();
                if (state !== 'off' && (state !== 'loading' || engine)) { state = 'off'; error = null; times = []; }
                return passed();
            }
            if (!engine) {
                if (state !== 'loading') startLoad();
                return passed();
            }
            state = 'ready';
            let output: StageOutput;
            try {
                world ??= engine.createWorld({ gravity: PHYSICS_GRAVITY, stepSeconds: PHYSICS_STEP_SECONDS, floor: { friction: FLOOR_FRICTION, bounce: FLOOR_BOUNCE } });
                output = simulate(world, plan, input);
            } catch (failure) {
                // R19 and R22: the frame of this tick passes unchanged.
                reset(failure, input.tick, input.revision);
                output = passed();
            }
            times = [...times.slice(-(PHYSICS_PROBE_WINDOW - 1)), Math.max(0, now() - started)];
            return output;
        },
        probe: () => ({
            engine: state,
            error,
            loadMs,
            props: Math.min(counts.props, MAX_PHYSICAL_PROPS),
            characterBodies: Math.min(counts.characterBodies, PHYSICS_PROBE_LIMITS.characterBodies),
            // Slice 5 V6: a character is in the list while its weight is above 0.
            reacting: [...reactions].flatMap(([entityId, reaction]) => reaction.weight > 0 ? [entityId] : []).slice(0, PHYSICS_PROBE_LIMITS.reacting),
            steps,
            stageMs: times.length ? { mean: times.reduce((sum, time) => sum + time, 0) / times.length, max: Math.max(...times) } : null,
            resets,
            skipped: skipped.slice(0, PHYSICS_PROBE_LIMITS.skipped),
        }),
        view: () => ({ engine: state, plan: lastPlan }),
        clear() {
            freeWorld();
            times = [];
            resets = 0;
            resetTicks = [];
            stoppedRevision = null;
            skipped = [];
            lastPlan = NO_PLAN;
            if (state === 'failed') return;
            // A load that is in work continues: its engine is for the next scene.
            state = engine || state !== 'loading' ? 'off' : 'loading';
            error = null;
            logged = false;
        },
    };
}
