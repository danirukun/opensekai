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
/** The part of a body plan that the check reads. A `BodyPlan` of the stage fits. */
export interface LaunchPlan { bodies: readonly { id: string }[]; skipped: readonly { entityId: Id }[] }
export interface LaunchCheck {
    /** The evaluated scene. */
    scene: Pick<SceneView, 'entities'>;
    effect: Pick<LaunchPropEffect, 'entityId' | 'avatarId' | 'bone'>;
    /** The state of the stage and the plan of its last frame. */
    engine: PhysicsEngineState;
    plan: LaunchPlan;
}

/** The ID of the body of a bone of a character: the entity ID, a colon, and the bone name (slice 3 R4). */
export const characterBodyId = (avatarId: Id, bone: string): string => `${avatarId}:${bone}`;
/** The body that a launch aims at, or null. Chest aims at the spine body on a rig without a chest body (V3). */
export function launchTargetId(avatarId: Id, bone: LaunchBone, has: (bodyId: string) => boolean): string | null {
    const bones: readonly string[] = bone === 'chest' ? ['chest', 'spine'] : [bone];
    return bones.map(name => characterBodyId(avatarId, name)).find(has) ?? null;
}

/** Null for a launch that can work, else the message of R10. */
export function launchProblem({ scene, effect, engine, plan }: LaunchCheck): LaunchProblem | null {
    const prop = scene.entities.find(entity => entity.id === effect.entityId);
    if (prop?.kind !== 'mesh') return LAUNCH_PROBLEMS.prop;
    if (!scene.entities.some(entity => entity.id === effect.avatarId && entity.kind === 'avatar')) return LAUNCH_PROBLEMS.character;
    if (prop.physics?.body !== 'dynamic') return LAUNCH_PROBLEMS.notDynamic;
    if (engine !== 'ready') return LAUNCH_PROBLEMS.notReady;
    const ids = new Set(plan.bodies.map(body => body.id));
    if (!ids.has(prop.id) || plan.skipped.some(entry => entry.entityId === prop.id)) return LAUNCH_PROBLEMS.noPropBody;
    return launchTargetId(effect.avatarId, effect.bone, id => ids.has(id)) === null ? LAUNCH_PROBLEMS.noCharacterBodies : null;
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
