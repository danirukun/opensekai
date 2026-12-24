import { HUMANOID_PARENTS, rotateByQuaternion, type AvatarPose, type Quat, type Vec3 } from '@opensekai/contracts';
import { IDENTITY, multiplyQuat, normalize } from '../bone-offsets';

// Physics slice 5 (D3), R6 to R17: the hit reaction of one character as pure data. No engine type and no stage state is in this file.
// The stage keeps one `ReactionState` for each character that is not calm, and no state for a calm character. Its calls, in this order:
// before each step `stepReaction`; after each step `findHits`, then `hitReaction` for each hit; one time in each frame, after the
// steps, `showReaction`. `endReaction` makes a character calm at once (R17). Each function gives a new state and a list of
// commands for the engine, which `runCommands` applies. `joints: true` in a result means that the joint list of the world changed:
// the stage then gives `jointsOf` of each state to the engine.

/** `wn` of the pose spring, in radians per second. */
export const REACTION_SPRING = 20;
/** Newton seconds. A smaller contact impulse starts no reaction. */
export const REACTION_IMPULSE_MIN = 0.5;
/** Metres per second. A prop that moves toward the body more slowly starts no reaction. */
export const REACTION_SPEED_MIN = 1;
/** Metres per second, times `reaction`: the largest velocity change of the hit body from one hit. */
export const REACTION_SPEED_MAX = 2;
/** The number of steps over which one hit is applied, in equal parts. */
export const REACTION_IMPULSE_STEPS = 4;
/** One prop gives one hit on one character in this time. */
export const REACTION_REHIT_SECONDS = 0.2;
/** Degrees: the largest change of the shown offset of a bone in one tick. */
export const REACTION_MAX_STEP = 8;
export const REACTION_GAIN = 2;
/** Degrees. */
export const REACTION_END_ANGLE = 1;
/** Metres. */
export const REACTION_END_DISTANCE = 0.01;
export const REACTION_END_TICKS = 10;
/** The time limit after the last hit. */
export const REACTION_MAX_SECONDS = 0.5;
/** The time of the weight from 1 to 0, and from 0 to 1. */
export const REACTION_FADE_SECONDS = 0.2;
/** R8: a joint gets a new anchor when the anchor of the targets is more than this distance (metres) from the anchor that it has. */
export const REACTION_ANCHOR_STEP = 1e-6;
const SIDES = ['left', 'right'] as const;
const TORSO = ['spine', 'chest', 'neck'];
/** The bones whose bodies become dynamic, and that get an offset: 10 at most. */
export const REACTING_BONES: readonly string[] = [...TORSO, 'head', ...SIDES.flatMap(side => [`${side}UpperArm`, `${side}LowerArm`, `${side}Hand`])];
/** Degrees: the largest angle of the physics offset of each reacting bone. */
export const REACTION_MAX_ANGLE: Readonly<Record<string, number>> = Object.freeze(Object.fromEntries(REACTING_BONES.map(bone => [bone, TORSO.includes(bone) ? 30 : 45])));

export interface Place { position: Vec3; rotation: Quat }
export interface Motion { linear: Vec3; angular: Vec3 }
/** A body of a character: its ID in the world, its bone, and the centre of its shape in its frame (`offset` of the plan), which is its centre of mass. */
export interface CharacterBody { id: string; bone: string; offset: Vec3 }
/** A spherical joint, as the engine interface has it. */
export interface ReactionJoint { parent: string; child: string; parentAnchor: Vec3; childAnchor: Vec3; parentBone: string; childBone: string }
/** A contact of a step, as the engine interface has it. `normal` points from the character body toward the prop. */
export interface ReactionContact { propId: string; bodyId: string; point: Vec3; normal: Vec3; impulse: number }
/** The contacts of one prop on one character in one step that passed the trigger rule. */
export interface ReactionHit extends ReactionContact { entityId: string }
/** One hit that is not fully applied: `left` parts stay. `local` is the contact point in the frame of the body. */
export interface ImpulsePart { id: string; impulse: Vec3; local: Vec3; left: number }
export interface ReactionState {
    /** The reacting bodies of the character. */
    bodies: readonly CharacterBody[];
    joints: readonly ReactionJoint[];
    /** True while the bodies are dynamic. False after the end, while a shown offset is not zero. */
    dynamic: boolean;
    weight: number;
    target: 0 | 1;
    /** Steps since the last hit. */
    sinceHit: number;
    /** Steps in a row in which each body was near its target. */
    close: number;
    parts: readonly ImpulsePart[];
    /** The shown physics offset of each bone that has one. */
    shown: Readonly<Record<string, Quat>>;
    /** Steps since the last hit of each prop, by prop ID. */
    hits: Readonly<Record<string, number>>;
}
export type ReactionCommand =
    | { kind: 'setKind'; id: string; bodyKind: 'dynamic' | 'kinematic'; gravityScale: number }
    | { kind: 'setVelocity'; id: string; linear: Vec3; angular: Vec3 }
    | { kind: 'applyImpulse'; id: string; impulse: Vec3; point: Vec3 }
    | { kind: 'place'; id: string; position: Vec3; rotation: Quat };
/** The members of the engine world that a command uses. */
export interface ReactionWorld {
    setKind(id: string, kind: 'dynamic' | 'kinematic', gravityScale: number): void;
    setVelocity(id: string, linear: Vec3, angular: Vec3): void;
    applyImpulse(id: string, impulse: Vec3, point: Vec3): void;
    place(id: string, position: Vec3, rotation: Quat): void;
}
export interface ReactionResult { state: ReactionState; commands: ReactionCommand[]; joints: boolean }

const DEGREES = Math.PI / 180;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (vector: Vec3, factor: number): Vec3 => [vector[0] * factor, vector[1] * factor, vector[2] * factor];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const conjugate = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];
const stepsIn = (seconds: number, stepSeconds: number) => Math.round(seconds / stepSeconds);
const isReacting = (bone: string) => Object.hasOwn(REACTION_MAX_ANGLE, bone);
/** The nearest ancestor of a bone that passes a test. */
const ancestor = (bone: string, test: (bone: string) => boolean): string | undefined => {
    for (let at = HUMANOID_PARENTS[bone]; at !== undefined; at = HUMANOID_PARENTS[at]) if (test(at)) return at;
    return undefined;
};
const centreOf = (place: Place, offset: Vec3): Vec3 => add(place.position, rotateByQuaternion(offset, place.rotation));

/** A rotation as its axis times its angle in radians. The angle is the short way: π at most. */
export function rotationVector([x, y, z, w]: Quat): Vec3 {
    const length = Math.hypot(x, y, z), sign = w < 0 ? -1 : 1;
    if (length < 1e-12) return [2 * x * sign, 2 * y * sign, 2 * z * sign];
    const factor = 2 * Math.atan2(length, w * sign) / length * sign;
    return [x * factor, y * factor, z * factor];
}
/** The rotation of an axis times an angle in radians. */
export function rotationOf(vector: Vec3): Quat {
    const angle = Math.hypot(...vector);
    if (angle < 1e-12) return normalize([vector[0] / 2, vector[1] / 2, vector[2] / 2, 1]);
    const factor = Math.sin(angle / 2) / angle;
    return [vector[0] * factor, vector[1] * factor, vector[2] * factor, Math.cos(angle / 2)];
}
/** The angle of a rotation in degrees, the short way. */
export const angleOf = (rotation: Quat): number => Math.hypot(...rotationVector(rotation)) / DEGREES;
/** The angle in degrees between two rotations. */
export const angleBetween = (a: Quat, b: Quat): number => angleOf(multiplyQuat(a, conjugate(b)));
/** R13: the rotation with the same axis and an angle of `degrees` at most. */
export function limitAngle(rotation: Quat, degrees: number): Quat {
    const vector = rotationVector(rotation), angle = Math.hypot(...vector), limit = degrees * DEGREES;
    return angle <= limit ? rotation : rotationOf(times(vector, limit / angle));
}
/** R13 and D4: the rotation with the same axis and its angle times a weight. */
export const scaleAngle = (rotation: Quat, weight: number): Quat => weight === 1 ? rotation : rotationOf(times(rotationVector(rotation), weight));
/** R13 and D12: the rotation that is `degrees` at most from `from` on the short way to `to`. */
export function turnToward(from: Quat, to: Quat, degrees: number): Quat {
    const vector = rotationVector(multiplyQuat(to, conjugate(from))), angle = Math.hypot(...vector), limit = degrees * DEGREES;
    return angle <= limit ? to : normalize(multiplyQuat(rotationOf(times(vector, limit / angle)), from));
}

/** The velocity that takes a body from one place to another place in a time. */
export const trackedMotion = (from: Place, to: Place, seconds: number): Motion => ({
    linear: times(subtract(to.position, from.position), 1 / seconds),
    angular: times(rotationVector(multiplyQuat(to.rotation, conjugate(from.rotation))), 1 / seconds),
});
/**
 * R11: the velocities of a body after one step of the pose spring. `body` and `target` are at the start of the step, and `tracked`
 * is the velocity of the target in the step. The positions and the linear velocities must be those of one point of the body;
 * the engine has its linear velocity at the centre of mass.
 */
export function springStep(body: Place & Motion, target: Place, tracked: Motion, stepSeconds: number, spring = REACTION_SPRING): Motion {
    const stiff = spring * spring * stepSeconds, damp = 2 * spring * stepSeconds;
    const pull = (velocity: Vec3, error: Vec3, goal: Vec3) => velocity.map((value, axis) => value + stiff * error[axis]! + damp * (goal[axis]! - value)) as Vec3;
    return {
        linear: pull(body.linear, subtract(target.position, body.position), tracked.linear),
        angular: pull(body.angular, rotationVector(multiplyQuat(target.rotation, conjugate(body.rotation))), tracked.angular),
    };
}

/** R8: the origin of a child target in the frame of its parent target. */
const anchorOf = (parent: Place, child: Place): Vec3 => rotateByQuaternion(subtract(child.position, parent.position), conjugate(parent.rotation));
/**
 * R8: one joint from each reacting body to the body of its nearest ancestor bone that has a body. `bodies` are all bodies of the
 * character, and `targets` are their targets by bone. The anchor of the child is its origin.
 */
export function reactionJoints(bodies: readonly Pick<CharacterBody, 'id' | 'bone'>[], targets: Readonly<Record<string, Place>>): ReactionJoint[] {
    const ids = new Map(bodies.map(body => [body.bone, body.id]));
    return bodies.flatMap(({ id, bone }) => {
        const above = isReacting(bone) ? ancestor(bone, name => ids.has(name)) : undefined;
        const child = targets[bone], parent = above === undefined ? undefined : targets[above];
        if (above === undefined || !child || !parent) return [];
        return [{ parent: ids.get(above)!, child: id, parentAnchor: anchorOf(parent, child), childAnchor: [0, 0, 0] as Vec3, parentBone: above, childBone: bone }];
    });
}
/**
 * R8 and V4: the joints with the anchors of new targets, so a bone without a body (a shoulder, an upper chest) can move its child.
 * A joint whose anchor is within `REACTION_ANCHOR_STEP` stays the same object. When each joint stays, the result is the list that came in.
 */
export function followJoints(joints: readonly ReactionJoint[], targets: Readonly<Record<string, Place>>): readonly ReactionJoint[] {
    let moved = false;
    const next = joints.map(joint => {
        const parent = targets[joint.parentBone], child = targets[joint.childBone];
        if (!parent || !child) return joint;
        const anchor = anchorOf(parent, child);
        if (Math.hypot(...subtract(anchor, joint.parentAnchor)) <= REACTION_ANCHOR_STEP) return joint;
        moved = true;
        return { ...joint, parentAnchor: anchor };
    });
    return moved ? next : joints;
}
/** The joint list of the world: the joints of each character whose bodies are dynamic. */
export const jointsOf = (states: Iterable<ReactionState | null | undefined>): ReactionJoint[] => [...states].flatMap(state => state?.dynamic ? state.joints : []);

/**
 * R6: the hits of one step. `reacting` gives the character of each reacting body of each character whose `reaction` is above 0.
 * `velocities` are the velocities of the Dynamic props from before the step. `states` are the states by character.
 */
export function findHits(contacts: readonly ReactionContact[], reacting: ReadonlyMap<string, string>, velocities: ReadonlyMap<string, Vec3>,
    states: ReadonlyMap<string, ReactionState | null | undefined>, stepSeconds: number): ReactionHit[] {
    // For one prop and one character: the impulse is the sum, and the body, the point, and the normal are those of the largest contact.
    const pairs = new Map<string, { entityId: string; sum: number; largest: ReactionContact }>();
    for (const contact of contacts) {
        const entityId = reacting.get(contact.bodyId);
        if (entityId === undefined) continue;
        const key = JSON.stringify([contact.propId, entityId]), known = pairs.get(key);
        pairs.set(key, { entityId, sum: (known?.sum ?? 0) + contact.impulse, largest: known && known.largest.impulse >= contact.impulse ? known.largest : contact });
    }
    const rehit = stepsIn(REACTION_REHIT_SECONDS, stepSeconds);
    return [...pairs.values()].flatMap(({ entityId, sum, largest }) => {
        // A prop ID can be a member name of an object (`constructor`), so only an own entry is a count.
        const velocity = velocities.get(largest.propId), counts = states.get(entityId)?.hits;
        const last = counts && Object.hasOwn(counts, largest.propId) ? counts[largest.propId] : undefined;
        const hit = sum >= REACTION_IMPULSE_MIN && velocity !== undefined && -dot(velocity, largest.normal) >= REACTION_SPEED_MIN && (last === undefined || last >= rehit);
        return hit ? [{ ...largest, entityId, impulse: sum }] : [];
    });
}

/** R9: the impulse of a hit on its body. `mass` is the mass that the engine reads for the body. */
export const hitImpulse = (hit: Pick<ReactionContact, 'normal' | 'impulse'>, mass: number, reaction: number): Vec3 =>
    subtract([0, 0, 0], times(hit.normal, Math.min(hit.impulse * REACTION_GAIN * reaction, mass * REACTION_SPEED_MAX * reaction)));

export interface HitInput {
    hit: ReactionHit;
    /** The `reaction` setting of the character. */
    reaction: number;
    /** The place and the mass of the hit body, as the engine reads them after the step. */
    body: Place & { mass: number };
    /** Each body of the character, also the bodies that do not react. */
    bodies: readonly CharacterBody[];
    /** The target of each body by bone, at the start of the last step and at its end. They are equal after a teleport and on the first frame. */
    before: Readonly<Record<string, Place>>;
    targets: Readonly<Record<string, Place>>;
    stepSeconds: number;
}
/** R7, R8, and R10: a hit starts a reaction on a calm character, and adds to a reaction. */
export function hitReaction(state: ReactionState | null | undefined, input: HitInput): ReactionResult {
    const { hit, reaction, body, stepSeconds } = input;
    const part: ImpulsePart = {
        id: hit.bodyId, impulse: times(hitImpulse(hit, body.mass, reaction), 1 / REACTION_IMPULSE_STEPS),
        local: rotateByQuaternion(subtract(hit.point, body.position), conjugate(body.rotation)), left: REACTION_IMPULSE_STEPS,
    };
    if (state?.dynamic) return { state: { ...state, target: 1, sinceHit: 0, close: 0, parts: [...state.parts, part], hits: { ...state.hits, [hit.propId]: 0 } }, commands: [], joints: false };
    const bodies = input.bodies.filter(item => isReacting(item.bone) && input.targets[item.bone]);
    // R7: each body gets the velocity of its tracked motion. The linear velocity is that of the centre of mass.
    const commands = bodies.flatMap(({ id, bone, offset }): ReactionCommand[] => {
        const target = input.targets[bone]!, before = input.before[bone] ?? target;
        const tracked = trackedMotion({ ...before, position: centreOf(before, offset) }, { ...target, position: centreOf(target, offset) }, stepSeconds);
        return [{ kind: 'setKind', id, bodyKind: 'dynamic', gravityScale: 0 }, { kind: 'setVelocity', id, ...tracked }];
    });
    return {
        // The weight is 1 at once (R15). After an end that left a shown offset, the limit of R13 keeps the change small.
        state: { bodies, joints: reactionJoints(input.bodies, input.targets), dynamic: true, weight: 1, target: 1, sinceHit: 0, close: 0, parts: [part], shown: state?.shown ?? {}, hits: { [hit.propId]: 0 } },
        commands, joints: true,
    };
}

/** The bodies go back to their targets as kinematic bodies. */
const release = (state: ReactionState, targetOf: (body: CharacterBody) => Place | undefined): ReactionCommand[] => !state.dynamic ? [] : state.bodies.flatMap((body): ReactionCommand[] => {
    const target = targetOf(body), { id } = body;
    return [{ kind: 'setKind', id, bodyKind: 'kinematic', gravityScale: 1 }, ...(target ? [{ kind: 'place' as const, id, position: target.position, rotation: target.rotation }] : [])];
});
/**
 * R17: the commands that make a character calm at once. `targets` are the targets of the bodies by bone, as in `HitInput`. The stage
 * then drops the state and gives the joint list to the engine. After a world reset or a model change the bodies are new, and the
 * stage only drops the state.
 */
export const endReaction = (state: ReactionState, targets: Readonly<Record<string, Place>>): ReactionCommand[] => release(state, body => targets[body.bone]);

/** One reacting body in a step: its state from the engine, and its target at the start and at the end of this step (not of the frame). */
export interface StepBody { state: Place & Motion; target: Place; next: Place }
export interface StepInput {
    /** By body ID. */
    bodies: Readonly<Record<string, StepBody>>;
    /** The target of each body of the character by bone at the end of this step, also of the bodies that do not react. */
    targets: Readonly<Record<string, Place>>;
    reaction: number;
    stepSeconds: number;
}
/**
 * R8, R9, R11, R14, R15, and V3: the work of one step, before the engine step. The end rule and the weight come first. When the weight is 0
 * and its target is 0, the bodies become kinematic at their targets. If not, each body gets the velocities of the pose spring, and
 * then the impulse parts that are due, and the joints get the anchors of the targets. `joints` of the result is true when the
 * joint list of the world must change.
 */
export function stepReaction(state: ReactionState, { bodies, targets, reaction, stepSeconds }: StepInput): ReactionResult {
    if (!state.dynamic) return { state, commands: [], joints: false };
    const near = state.bodies.every(({ id }) => {
        const body = bodies[id];
        return !body || (angleBetween(body.state.rotation, body.target.rotation) <= REACTION_END_ANGLE && Math.hypot(...subtract(body.state.position, body.target.position)) <= REACTION_END_DISTANCE);
    });
    const close = near ? state.close + 1 : 0;
    const target = state.target === 1 && reaction > 0 && close < REACTION_END_TICKS && state.sinceHit < stepsIn(REACTION_MAX_SECONDS, stepSeconds) ? 1 : 0;
    const rate = stepSeconds / REACTION_FADE_SECONDS, moved = target === 1 ? Math.min(1, state.weight + rate) : Math.max(0, state.weight - rate);
    const weight = moved < 1e-9 ? 0 : moved > 1 - 1e-9 ? 1 : moved;
    const rehit = stepsIn(REACTION_REHIT_SECONDS, stepSeconds);
    const hits = Object.fromEntries(Object.entries(state.hits).flatMap(([prop, steps]) => steps + 1 < rehit ? [[prop, steps + 1]] : []));
    const next = { ...state, weight, target, close, sinceHit: state.sinceHit + 1, hits } satisfies ReactionState;
    if (weight === 0 && target === 0) return { state: { ...next, dynamic: false, parts: [] }, commands: release(state, body => bodies[body.id]?.target), joints: true };
    const commands: ReactionCommand[] = [];
    for (const { id, offset } of state.bodies) {
        const body = bodies[id];
        if (!body) continue;
        const at = centreOf(body.target, offset);
        const tracked = trackedMotion({ ...body.target, position: at }, { ...body.next, position: centreOf(body.next, offset) }, stepSeconds);
        commands.push({ kind: 'setVelocity', id, ...springStep({ ...body.state, position: centreOf(body.state, offset) }, { ...body.target, position: at }, tracked, stepSeconds) });
    }
    // D10: each part comes after the pose spring of its step. The point moves with the body.
    for (const part of state.parts) {
        const body = bodies[part.id];
        if (body) commands.push({ kind: 'applyImpulse', id: part.id, impulse: part.impulse, point: centreOf(body.state, part.local) });
    }
    const joints = followJoints(state.joints, targets);
    return { state: { ...next, joints, parts: state.parts.flatMap(part => part.left > 1 ? [{ ...part, left: part.left - 1 }] : []) }, commands, joints: joints !== state.joints };
}

/**
 * R13: the physics offset `O_b = conj(T_p) · conj(D_a) · D_b · T_p` of each bone that has a simulated rotation, with `D_b = S_b · conj(T_b)`.
 * `targets` has the world rotation `T` of each bone of the skeleton, also of a bone without a body. `simulated` has the rotation `S`
 * of each reacting body by bone. `p` is the nearest ancestor that the skeleton has, as `skeletonOf` uses it. `a` is the nearest
 * ancestor with a simulated rotation; each other ancestor is on its target.
 */
export function reactionOffsets(targets: Readonly<Record<string, { rotation: Quat }>>, simulated: Readonly<Record<string, Quat>>): Record<string, Quat> {
    const has = (bone: string) => Object.hasOwn(targets, bone);
    const moved = (bone: string) => has(bone) && Object.hasOwn(simulated, bone);
    const delta = (bone: string | undefined): Quat => bone === undefined ? IDENTITY : multiplyQuat(simulated[bone]!, conjugate(targets[bone]!.rotation));
    const offsets: Record<string, Quat> = {};
    for (const bone of Object.keys(simulated)) {
        if (!has(bone)) continue;
        const parent = ancestor(bone, has), frame = parent === undefined ? IDENTITY : targets[parent]!.rotation;
        const turn = multiplyQuat(conjugate(delta(ancestor(bone, moved))), delta(bone));
        offsets[bone] = normalize(multiplyQuat(multiplyQuat(conjugate(frame), turn), frame));
    }
    return offsets;
}

export interface ShowInput {
    /** The world rotation of each bone of the target skeleton: `skeletonOf` of the pose that came in. */
    targets: Readonly<Record<string, { rotation: Quat }>>;
    /** The rotation of each reacting body, by bone. */
    rotations: Readonly<Record<string, Quat>>;
    /** The pose that came in. */
    pose: AvatarPose;
    /** The steps of this frame. */
    steps: number;
}
/**
 * R13, R15, and R16: the shown offsets of a frame, and the pose with them. The pose that came in does not change. A null state means
 * that the character is calm; the pose is then the object that came in.
 */
export function showReaction(state: ReactionState, { targets, rotations, pose, steps }: ShowInput): { state: ReactionState | null; pose: AvatarPose } {
    const offsets = state.dynamic ? reactionOffsets(targets, Object.fromEntries(state.bodies.flatMap(({ bone }) => rotations[bone] ? [[bone, rotations[bone]]] : []))) : {};
    const shown: Record<string, Quat> = {};
    for (const bone of new Set([...Object.keys(offsets), ...Object.keys(state.shown)])) {
        const wanted = offsets[bone] ? scaleAngle(limitAngle(offsets[bone], REACTION_MAX_ANGLE[bone] ?? 0), state.weight) : IDENTITY;
        const next = turnToward(state.shown[bone] ?? IDENTITY, wanted, REACTION_MAX_STEP * steps);
        if (angleOf(next) > 1e-9) shown[bone] = next;
    }
    const bones = Object.keys(shown);
    if (bones.length === 0) return { state: state.dynamic ? { ...state, shown } : null, pose };
    // On a rig without a chest bone, a `chest` offset acts on the spine after the `spine` offset (`blendBones`), so the physics offset goes there.
    const chestless = !Object.hasOwn(targets, 'chest');
    const boneOffsets = { ...pose.boneOffsets };
    for (const bone of bones) {
        const key = chestless && bone === 'spine' && boneOffsets.chest ? 'chest' : bone;
        boneOffsets[key] = normalize(multiplyQuat(shown[bone]!, normalize(boneOffsets[key] ?? IDENTITY)));
    }
    return { state: { ...state, shown }, pose: { ...pose, boneOffsets } };
}

/** Applies the commands of a result to the engine world, in their order. */
export function runCommands(world: ReactionWorld, commands: readonly ReactionCommand[]): void {
    for (const command of commands) {
        if (command.kind === 'setKind') world.setKind(command.id, command.bodyKind, command.gravityScale);
        else if (command.kind === 'setVelocity') world.setVelocity(command.id, command.linear, command.angular);
        else if (command.kind === 'applyImpulse') world.applyImpulse(command.id, command.impulse, command.point);
        else world.place(command.id, command.position, command.rotation);
    }
}
