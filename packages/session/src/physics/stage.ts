import { MAX_PHYSICAL_PROPS, PHYSICS_PROBE_LIMITS, rotateByQuaternion, type AssetRecord, type AvatarPose, type Id, type PhysicsEngineState, type PhysicsProbe, type Quat, type SceneView, type Vec3 } from '@opensekai/contracts';
import { slerpQuat } from '../bone-offsets';
import { avatarRoot, isTeleport, type RootSample } from '../spring-resets';
import type { EngineLoader, PhysicsEngine, PhysicsWorld } from './engine';
import { LAUNCH_PROBLEMS, launchBodies, launchProblem, launchVelocity, type LaunchProblem, type LaunchPropEffect } from './launch';
import { bodyKey, planBodies, type BodyPlan, type BodySpec } from './plan';

// Physics slice 2 R11 to R22, R26, R27: the physics stage of the session tick. It steps one world of rigid bodies and
// gives the places of the Dynamic props to the frame. It never changes the saved scene, the overrides, or the revision.
// Slice 3 R7 to R12: the bodies of a character follow the poses that came into the stage. The stage does not change a pose.
// Slice 4 R12 to R16: the stage does the launches that the session accepted, or drops them and reports them.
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
 * The scene and the poses for the frame. They are the input objects when the stage changes nothing.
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
const NO_PLAN: BodyPlan = { bodies: [], skipped: [] };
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
    const sync = (current: PhysicsWorld, plan: readonly BodySpec[]) => {
        const keys = plan.map(bodyKey);
        if (plan.length === bodies.size && plan.every((spec, index) => bodies.get(spec.id)?.key === keys[index])) return;
        current.setBodies(plan);
        bodies = new Map(plan.map((spec, index) => {
            const known = bodies.get(spec.id);
            return [spec.id, known?.key === keys[index] ? known : { key: keys[index]!, position: spec.position, rotation: spec.rotation }];
        }));
        counts = { props: plan.filter(spec => spec.class === 'prop').length, characterBodies: plan.filter(spec => spec.class === 'character').length };
    };
    const simulate = (current: PhysicsWorld, plan: readonly BodySpec[], { scene, poses, tick, launches = [] }: StageInput): StageOutput => {
        sync(current, plan);
        // R14: one step for each tick since the last frame, and one step in the first frame of a world.
        steps = lastTick === null ? 1 : Math.max(0, Math.min(tick - lastTick, PHYSICS_MAX_STEPS));
        // V11: the stage dropped ticks of this frame. A sweep would give the move of all the ticks the speed of the steps.
        const late = lastTick !== null && tick - lastTick > PHYSICS_MAX_STEPS;
        lastTick = tick;
        // Slice 3 R8: a character whose root made a teleport since the last frame. Its bodies go to their places with no sweep.
        const last = roots, teleported = new Set<Id>();
        roots = new Map();
        for (const spec of plan) {
            if (spec.class !== 'character' || roots.has(spec.entityId)) continue;
            const entity = scene.entities.find(item => item.id === spec.entityId);
            if (!entity) continue;
            const root = avatarRoot(entity.transform, poses.find(pose => pose.avatarId === entity.id)?.root), before = last.get(entity.id);
            if (before && isTeleport(before, root)) teleported.add(entity.id);
            roots.set(entity.id, root);
        }
        const moving: { spec: BodySpec; from: { position: Vec3; rotation: Quat } }[] = [];
        for (const spec of plan) {
            const body = bodies.get(spec.id)!;
            if (same(body.position, spec.position) && same(body.rotation, spec.rotation)) continue;
            // V11: a Fixed prop that goes more than the teleport limits in one frame has no sweep, as a character that makes a teleport.
            const jump = late || (spec.class === 'character' ? teleported.has(spec.entityId)
                : isTeleport({ position: body.position, rotation: body.rotation, scale: 1 }, { position: spec.position, rotation: spec.rotation, scale: 1 }));
            if (spec.kind === 'kinematic' && !jump) {
                // R13 and D7: the target of a Fixed prop, and of a character body (slice 3 R7), goes to the new input in equal parts over the steps.
                if (steps > 0) moving.push({ spec, from: { position: body.position, rotation: body.rotation } });
                else continue;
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
        for (let step = 1; step <= steps; step++) {
            for (const { spec, from } of moving) {
                if (step === steps) current.setTarget(spec.id, spec.position, spec.rotation);
                else current.setTarget(spec.id, mix(from.position, spec.position, step / steps), slerpQuat(from.rotation, spec.rotation, step / steps));
            }
            current.step();
        }
        // R15: each Dynamic prop gets the place of its body.
        const places = new Map<Id, { position: Vec3; rotation: Quat }>();
        for (const spec of plan) {
            if (spec.class !== 'prop' || spec.kind !== 'dynamic') continue;
            const read = current.read(spec.id);
            if (!read || !finite(read.position) || !finite(read.rotation) || !finite(read.linear) || !finite(read.angular)) throw new Error(`The body of ${spec.entityId} has a state that is not finite`);
            if (Math.hypot(...read.position) > PHYSICS_RANGE) {
                // R20: not a reset.
                current.place(spec.id, spec.position, spec.rotation);
                places.set(spec.entityId, { position: spec.position, rotation: spec.rotation });
            } else places.set(spec.entityId, { position: read.position, rotation: read.rotation });
        }
        const staged = places.size === 0 ? scene : { ...scene, entities: scene.entities.map(entity => { const place = places.get(entity.id); return place ? { ...entity, transform: { ...entity.transform, ...place } } : entity; }) };
        return dropped.length ? { scene: staged, poses, dropped } : { scene: staged, poses };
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
                output = simulate(world, plan.bodies, input);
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
            reacting: [],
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
