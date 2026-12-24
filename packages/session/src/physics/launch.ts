import type { Id, LaunchBone, PhysicsEngineState, SceneView, Vec3 } from '@opensekai/contracts';

// Physics slice 4 R10, R13, R14: the Launch Prop effect, its check, and its arc. Pure data; no engine type.
export interface LaunchPropEffect { kind: 'launchProp'; entityId: Id; avatarId: Id; bone: LaunchBone; speed: number; nodeId: Id }
/** Below this horizontal distance (metres), the throw is straight. */
export const LAUNCH_MIN_DISTANCE = 1e-6;
export const LAUNCH_PROBLEMS = {
    prop: 'Prop not found',
    character: 'Character not found',
    notDynamic: 'Prop is not Dynamic',
    notReady: 'Physics is not ready',
    noPropBody: 'Prop has no physics body',
    noCharacterBodies: 'Character has no physics bodies',
} as const;
export type LaunchProblem = (typeof LAUNCH_PROBLEMS)[keyof typeof LAUNCH_PROBLEMS];
/** The part of a body that the check reads. A `BodySpec` of the plan fits. */
export interface LaunchBody { id: string; entityId: Id; class: 'prop' | 'character'; bone?: string }
/** The part of a body plan that the check reads. A `BodyPlan` of the stage fits. */
export interface LaunchPlan<Body extends LaunchBody = LaunchBody> { bodies: readonly Body[]; skipped: readonly { entityId: Id }[] }
export interface LaunchCheck<Body extends LaunchBody = LaunchBody> {
    /** The evaluated scene. */
    scene: Pick<SceneView, 'entities'>;
    effect: Pick<LaunchPropEffect, 'entityId' | 'avatarId' | 'bone'>;
    /** The state of the stage and the plan of its last frame. */
    engine: PhysicsEngineState;
    plan: LaunchPlan<Body>;
}
export type LaunchBodies<Body extends LaunchBody = LaunchBody> = { ok: true; prop: Body; target: Body } | { ok: false; problem: LaunchProblem };

/**
 * The body that a launch aims at, or undefined. Chest aims at the spine body on a rig without a chest body (V3).
 * The search is by the entity and the bone of a body: the ID of a body can have colons at its end (slice 3 R4).
 */
export function launchTarget<Body extends LaunchBody>(bodies: readonly Body[], avatarId: Id, bone: LaunchBone): Body | undefined {
    const names: readonly string[] = bone === 'chest' ? ['chest', 'spine'] : [bone];
    for (const name of names) {
        const body = bodies.find(item => item.class === 'character' && item.entityId === avatarId && item.bone === name);
        if (body) return body;
    }
    return undefined;
}

/** The body of the prop and the body that the launch aims at, or the message of R10. The check of the session and the launch of the stage use this one function. */
export function launchBodies<Body extends LaunchBody>({ scene, effect, engine, plan }: LaunchCheck<Body>): LaunchBodies<Body> {
    const no = (problem: LaunchProblem) => ({ ok: false as const, problem });
    const entity = scene.entities.find(item => item.id === effect.entityId);
    if (entity?.kind !== 'mesh') return no(LAUNCH_PROBLEMS.prop);
    if (!scene.entities.some(item => item.id === effect.avatarId && item.kind === 'avatar')) return no(LAUNCH_PROBLEMS.character);
    if (entity.physics?.body !== 'dynamic') return no(LAUNCH_PROBLEMS.notDynamic);
    if (engine !== 'ready') return no(LAUNCH_PROBLEMS.notReady);
    const prop = plan.bodies.find(item => item.class === 'prop' && item.entityId === entity.id);
    if (!prop || plan.skipped.some(entry => entry.entityId === entity.id)) return no(LAUNCH_PROBLEMS.noPropBody);
    const target = launchTarget(plan.bodies, effect.avatarId, effect.bone);
    return target ? { ok: true, prop, target } : no(LAUNCH_PROBLEMS.noCharacterBodies);
}

/** Null for a launch that can work, else the message of R10. */
export function launchProblem(check: LaunchCheck): LaunchProblem | null {
    const found = launchBodies(check);
    return found.ok ? null : found.problem;
}

/**
 * The start velocity of a prop that goes from `from` to `to` at `speed` (R14): the low arc when the speed can reach
 * the target, else a straight throw at the target. The length of the result is `speed`; it is zero when the start
 * point is the target.
 */
export function launchVelocity(from: Vec3, to: Vec3, speed: number, gravity: number): Vec3 {
    const x = to[0] - from[0], height = to[1] - from[1], z = to[2] - from[2];
    const distance = Math.hypot(x, z), direct = Math.hypot(x, height, z);
    if (direct === 0) return [0, 0, 0];
    const square = speed * speed, root = square * square - gravity * (gravity * distance * distance + 2 * height * square);
    if (distance < LAUNCH_MIN_DISTANCE || gravity <= 0 || root < 0) return [x / direct * speed, height / direct * speed, z / direct * speed];
    const tangent = (square - Math.sqrt(root)) / (gravity * distance), level = speed / Math.hypot(1, tangent);
    return [x / distance * level, tangent * level, z / distance * level];
}
