import { HUMANOID_PARENTS, type AssetBounds, type AssetRecord, type AvatarPose, type AvatarRig, type Id, type PhysicsSkipReason, type Quat, type SceneView, type Vec3 } from '@opensekai/contracts';
import { normalize } from '../bone-offsets';
import { skeletonOf, type BoneFrame } from '../skeleton';

// Physics slice 2 R7 to R10 and slice 3 R1 to R7: the bodies that the physics stage makes for an evaluated scene. Pure data; no engine type.
export const PHYSICS_MIN_HALF_EXTENT = 0.005;
/** The spin loss of a prop body, per second. A ball that rolls on the floor loses no speed without it. */
export const PROP_ANGULAR_DAMPING = 1;
/**
 * The sizes of the bodies of a character (slice 3, "Constants"). The hips values are times the rest distance between the upper
 * legs, the chest and neck values times the rest distance between the upper arms, a limb radius times the length of its bone,
 * the hand values and the foot length times the length of the lower arm or the lower leg, the head scale times half of the
 * distance from the head bone to the top of the bounds, and the foot radius times the height of the foot bone above the bottom of the bounds.
 */
export const BODY_RATIOS = {
    hipsRadius: 0.66, hipsHalf: 0.28, chestRadius: 0.35, chestHalf: 0.2, neckRadius: 0.12, headScale: 0.85,
    upperArmRadius: 0.19, lowerArmRadius: 0.14, handOffset: 0.27, handRadius: 0.13, upperLegRadius: 0.15, lowerLegRadius: 0.11, footLength: 0.4, footRadius: 0.5,
} as const;
export const BODY_FRICTION = 0.5;
export const BODY_BOUNCE = 0;
/** Kilograms in a cubic metre: the mass of a character body when it is dynamic (slice 5). */
export const BODY_DENSITY = 1000;
/** The frame has 2 avatar poses, and the probe range of the character bodies is 34 (slice 3 V7). */
export const MAX_PHYSICAL_CHARACTERS = 2;

/** A capsule is along the Y axis of its own frame; `orientation` of the body turns it. */
export type Shape = { kind: 'box'; half: Vec3 } | { kind: 'sphere'; radius: number } | { kind: 'capsule'; radius: number; halfHeight: number };
/** A `character` body collides only with a dynamic `prop` body. */
export type BodyClass = 'prop' | 'character';
export type BodyKind = 'dynamic' | 'kinematic';
export interface BodySpec {
    /** One time in a plan. The body of a prop has the ID of its entity. */
    id: string;
    entityId: Id;
    class: BodyClass;
    kind: BodyKind;
    shape: Shape;
    /** The centre and the rotation of the shape in the frame of the body. */
    offset: Vec3;
    orientation: Quat;
    mass: number;
    bounce: number;
    friction: number;
    /** The part of the spin that a dynamic body loses in each second. */
    angularDamping: number;
    /** The input transform: the place of a new body, and the target of a kinematic body. */
    position: Vec3;
    rotation: Quat;
    /** The humanoid bone of a character body. The frame of the body is the frame of this bone (`skeletonOf`). */
    bone?: string;
}
export type SkipReason = PhysicsSkipReason;
export interface BodyPlan {
    bodies: BodySpec[];
    skipped: { entityId: Id; reason: SkipReason }[];
    /**
     * Slice 5 R13: the world frame of each bone of each character that has bodies, also of a bone without a body (a shoulder,
     * the upper chest). The plan has this field only when a character has bodies.
     */
    skeletons?: { entityId: Id; bones: Record<string, BoneFrame> }[];
}

const keyOf = ({ class: bodyClass, kind, shape, offset, orientation, mass, bounce, friction, angularDamping }: BodySpec): string =>
    JSON.stringify([bodyClass, kind, shape, offset, orientation, mass, bounce, friction, angularDamping]);
// The key of a character body is made one time for each model and scale. The values of the entry prove that a body still has the key.
type KeyFields = Pick<BodySpec, 'class' | 'kind' | 'offset' | 'orientation' | 'mass' | 'bounce' | 'friction' | 'angularDamping'>;
const knownKeys = new WeakMap<Shape, KeyFields & { key: string }>();
/** Each field of a body except its input transform. The stage and the engine make a body again when its key changes (R12). */
export const bodyKey = (spec: BodySpec): string => {
    const known = knownKeys.get(spec.shape);
    return known && known.class === spec.class && known.kind === spec.kind && known.offset === spec.offset && known.orientation === spec.orientation && known.mass === spec.mass
        && known.bounce === spec.bounce && known.friction === spec.friction && known.angularDamping === spec.angularDamping ? known.key : keyOf(spec);
};

const BOX_BOUNDS: AssetBounds = { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] };
const UPRIGHT: Quat = [0, 0, 0, 1];
// A quarter turn about Z puts the Y axis of a capsule along X; a quarter turn about X puts it along Z.
const CAPSULE_TURNS: readonly Quat[] = [[0, 0, Math.SQRT1_2, Math.SQRT1_2], UPRIGHT, [Math.SQRT1_2, 0, 0, Math.SQRT1_2]];
const atLeast = (value: number) => Math.max(value, PHYSICS_MIN_HALF_EXTENT);

// R9: the shape and its place from the bounds of the model and the entity scale.
function shapeOf(kind: 'box' | 'sphere' | 'capsule', bounds: AssetBounds, scale: Vec3): Pick<BodySpec, 'shape' | 'offset' | 'orientation'> {
    const size = scale.map(Math.abs) as Vec3;
    const extents = bounds.max.map((max, axis) => (max - bounds.min[axis]!) * size[axis]!) as Vec3;
    const offset = bounds.max.map((max, axis) => (max + bounds.min[axis]!) / 2 * size[axis]!) as Vec3;
    if (kind === 'box') return { shape: { kind, half: extents.map(extent => atLeast(extent / 2)) as Vec3 }, offset, orientation: UPRIGHT };
    const longest = Math.max(...extents);
    if (kind === 'sphere') return { shape: { kind, radius: atLeast(longest / 2) }, offset, orientation: UPRIGHT };
    const axis = extents.indexOf(longest);
    const radius = atLeast(Math.max(...extents.filter((_, index) => index !== axis)) / 2);
    return { shape: { kind, radius, halfHeight: Math.max(0, longest / 2 - radius) }, offset, orientation: CAPSULE_TURNS[axis]! };
}

// Slice 3 R4 and R5: the bodies of a character in its rest pose. `offset` and `orientation` are in the frame of the bone, for a scale of 1.
export interface RestBody { bone: string; shape: Shape; offset: Vec3; orientation: Quat }
const TORSO = ['hips', 'spine', 'chest', 'neck', 'head'] as const;
const SIDES = ['left', 'right'] as const;
/** The bones that can have a body, in the order of the plan (slice 3 R4). */
export const CHARACTER_BONES: readonly string[] = [...TORSO, ...SIDES.flatMap(side => [`${side}UpperArm`, `${side}LowerArm`, `${side}Hand`]), ...SIDES.flatMap(side => [`${side}UpperLeg`, `${side}LowerLeg`, `${side}Foot`])];
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const middle = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const times = (vector: Vec3, factor: number): Vec3 => [vector[0] * factor, vector[1] * factor, vector[2] * factor];
// The rotation that puts the Y axis of a capsule along a direction.
const along = (direction: Vec3): Quat => {
    const length = Math.hypot(...direction);
    if (length < 1e-9) return UPRIGHT;
    const [x, y, z] = times(direction, 1 / length);
    return y < -1 + 1e-9 ? [1, 0, 0, 0] : normalize([z, 0, -x, 1 + y]);
};
/** The bodies of a rig in the pose frame: the frame of the model with the VRM 1 axes, as `skeletonOf` uses it. */
export function restBodies(rig: AvatarRig, bounds: AssetBounds): RestBody[] {
    const model = rig.modelPositions ?? {};
    const sign = rig.metaVersion === '0' ? -1 : 1;
    const has = (bone: string) => Object.hasOwn(model, bone);
    const at = (bone: string): Vec3 => { const [x, y, z] = model[bone]!; return [x * sign, y, z * sign]; };
    const span = (from: string, to: string) => has(from) && has(to) ? Math.hypot(...subtract(at(to), at(from))) : null;
    const bodies = new Map<string, RestBody>();
    const capsule = (bone: string, centre: Vec3, radius: number, halfHeight: number, orientation: Quat) =>
        bodies.set(bone, { bone, shape: { kind: 'capsule', radius: atLeast(radius), halfHeight: atLeast(halfHeight) }, offset: subtract(centre, at(bone)), orientation });
    const sphere = (bone: string, centre: Vec3, radius: number) => bodies.set(bone, { bone, shape: { kind: 'sphere', radius: atLeast(radius) }, offset: subtract(centre, at(bone)), orientation: UPRIGHT });
    // A capsule from a bone to another bone, with a radius that is a part of that length.
    const limb = (bone: string, child: string, radius: (length: number) => number) => {
        const length = span(bone, child);
        if (length === null) return;
        capsule(bone, middle(at(bone), at(child)), radius(length), Math.max(0, length / 2 - radius(length)), along(subtract(at(child), at(bone))));
    };

    // The torso: a capsule across the body, between a torso bone and the next torso bone that the rig has.
    const shoulders = span('leftUpperArm', 'rightUpperArm'), hipWidth = span('leftUpperLeg', 'rightUpperLeg');
    const hips = hipWidth === null ? null : { radius: BODY_RATIOS.hipsRadius * hipWidth, half: BODY_RATIOS.hipsHalf * hipWidth };
    const chest = shoulders === null ? null : { radius: BODY_RATIOS.chestRadius * shoulders, half: BODY_RATIOS.chestHalf * shoulders };
    const spine = hips && chest ? { radius: (hips.radius + chest.radius) / 2, half: (hips.half + chest.half) / 2 } : hips ?? chest;
    for (const [bone, size] of [['hips', hips], ['spine', spine], ['chest', chest]] as const) {
        const next = TORSO.slice(TORSO.indexOf(bone) + 1).find(has);
        if (size && next && has(bone)) capsule(bone, middle(at(bone), at(next)), size.radius, size.half, CAPSULE_TURNS[0]!);
    }
    if (shoulders !== null) limb('neck', 'head', () => BODY_RATIOS.neckRadius * shoulders);
    if (has('head')) {
        // The sphere sits on the head bone. With a head scale of 1 its top is the top of the bounds.
        const radius = atLeast(BODY_RATIOS.headScale * (bounds.max[1] - at('head')[1]) / 2);
        sphere('head', [at('head')[0], at('head')[1] + radius, at('head')[2]], radius);
    }
    for (const side of SIDES) {
        limb(`${side}UpperArm`, `${side}LowerArm`, length => BODY_RATIOS.upperArmRadius * length);
        limb(`${side}LowerArm`, `${side}Hand`, length => BODY_RATIOS.lowerArmRadius * length);
        const lowerArm = span(`${side}LowerArm`, `${side}Hand`);
        if (lowerArm !== null && lowerArm > 0) {
            const direction = times(subtract(at(`${side}Hand`), at(`${side}LowerArm`)), 1 / lowerArm);
            sphere(`${side}Hand`, at(`${side}Hand`).map((value, axis) => value + direction[axis]! * BODY_RATIOS.handOffset * lowerArm) as Vec3, BODY_RATIOS.handRadius * lowerArm);
        }
        limb(`${side}UpperLeg`, `${side}LowerLeg`, length => BODY_RATIOS.upperLegRadius * length);
        limb(`${side}LowerLeg`, `${side}Foot`, length => BODY_RATIOS.lowerLegRadius * length);
        const foot = `${side}Foot`, lowerLeg = span(`${side}LowerLeg`, foot);
        if (!has(foot)) continue;
        const radius = BODY_RATIOS.footRadius * (at(foot)[1] - bounds.min[1]);
        if (has(`${side}Toes`)) limb(foot, `${side}Toes`, () => radius);
        else if (lowerLeg !== null) {
            // Without a toes bone, the foot goes forward: +Z of the pose frame.
            const length = BODY_RATIOS.footLength * lowerLeg;
            capsule(foot, [at(foot)[0], at(foot)[1], at(foot)[2] + length / 2], radius, Math.max(0, length / 2 - radius), CAPSULE_TURNS[2]!);
        }
    }
    return CHARACTER_BONES.flatMap(bone => bodies.get(bone) ?? []);
}
const volume = (shape: Shape) => shape.kind === 'box' ? 8 * shape.half[0] * shape.half[1] * shape.half[2]
    : 4 / 3 * Math.PI * shape.radius ** 3 + (shape.kind === 'capsule' ? Math.PI * shape.radius ** 2 * 2 * shape.halfHeight : 0);
// Slice 3 R6: the bodies of a model at a scale, without their places. Each record keeps its last scales, so 2 characters with one model do not make them again in each frame.
type ScaledBody = Omit<BodySpec, 'id' | 'entityId' | 'position' | 'rotation'> & { bone: string };
const scaledBodies = new WeakMap<AssetRecord, Map<number, ScaledBody[]>>();
const KEPT_SCALES = 4;
function bodiesAtScale(model: AssetRecord, rig: AvatarRig, bounds: AssetBounds, scale: number): ScaledBody[] {
    const scales = scaledBodies.get(model) ?? new Map<number, ScaledBody[]>();
    const known = scales.get(scale);
    if (known) return known;
    const bodies = restBodies(rig, bounds).map(({ bone, shape: rest, offset, orientation }): ScaledBody => {
        const shape: Shape = rest.kind === 'sphere' ? { kind: 'sphere', radius: atLeast(rest.radius * scale) } : rest.kind === 'capsule' ? { kind: 'capsule', radius: atLeast(rest.radius * scale), halfHeight: atLeast(rest.halfHeight * scale) } : rest;
        const body: ScaledBody = { bone, class: 'character', kind: 'kinematic', shape, offset: times(offset, scale), orientation, mass: BODY_DENSITY * volume(shape), bounce: BODY_BOUNCE, friction: BODY_FRICTION, angularDamping: 0 };
        knownKeys.set(shape, { ...body, key: keyOf(body as BodySpec) });
        return body;
    });
    if (scales.size >= KEPT_SCALES) scales.delete(scales.keys().next().value!);
    scaledBodies.set(model, scales.set(scale, bodies));
    return bodies;
}
// The rig with only the bones that a body has, and the bones above them. `skeletonOf` gives these bones the same frames, and it
// does not calculate the fingers, the toes, the eyes, and the jaw: 20 bones in place of 54 for a full humanoid.
const bodyRigs = new WeakMap<AvatarRig, AvatarRig>();
function bodyRig(rig: AvatarRig | undefined): AvatarRig | undefined {
    if (!rig?.modelPositions) return rig;
    const known = bodyRigs.get(rig);
    if (known) return known;
    const all = rig.modelPositions, kept: Record<string, Vec3> = {};
    for (const bone of CHARACTER_BONES) for (let at: string | undefined = bone; at !== undefined; at = HUMANOID_PARENTS[at]) if (Object.hasOwn(all, at)) kept[at] = all[at]!;
    const small = { ...rig, modelPositions: kept };
    bodyRigs.set(rig, small);
    return small;
}
/** The body of a bone of a character, or undefined. The ID of a body can have colons at its end, so search with this function. */
export const bodyOfBone = (bodies: readonly BodySpec[], entityId: Id, bone: string): BodySpec | undefined =>
    bodies.find(body => body.class === 'character' && body.entityId === entityId && body.bone === bone);

/**
 * `poses` are the poses that came into the stage; a character without a pose has its rest pose (slice 3 R1).
 * The same input gives the same plan. The function keeps the bodies of a model at its last scale.
 */
export function planBodies(scene: SceneView, record: (assetId: Id) => AssetRecord | undefined, poses: readonly AvatarPose[] = []): BodyPlan {
    const plan: BodyPlan = { bodies: [], skipped: [] };
    for (const entity of scene.entities) {
        if (entity.kind !== 'mesh' || !entity.physics) continue;
        const { physics, source, transform } = entity;
        const model = source.kind === 'asset' && source.assetId !== null ? record(source.assetId) : undefined;
        if (source.kind === 'asset' && !model) { plan.skipped.push({ entityId: entity.id, reason: 'noModel' }); continue; }
        const bounds = source.kind === 'box' ? BOX_BOUNDS : model!.bounds;
        if (!bounds) { plan.skipped.push({ entityId: entity.id, reason: 'noBounds' }); continue; }
        plan.bodies.push({
            id: entity.id, entityId: entity.id, class: 'prop', kind: physics.body === 'fixed' ? 'kinematic' : 'dynamic',
            ...shapeOf(physics.shape, bounds, transform.scale),
            mass: physics.mass, bounce: physics.bounce, friction: physics.friction, angularDamping: PROP_ANGULAR_DAMPING,
            position: [...transform.position], rotation: normalize(transform.rotation),
        });
    }
    // Slice 3 V6: a character body collides only with a Dynamic prop.
    if (!plan.bodies.some(body => body.kind === 'dynamic')) return plan;
    const ids = new Set(plan.bodies.map(body => body.id));
    let characters = 0;
    for (const entity of scene.entities) {
        // R3: a character that is hidden or has collide off has no bodies and no reason.
        if (entity.kind !== 'avatar' || !entity.visible || entity.physics?.collide === false) continue;
        if (characters >= MAX_PHYSICAL_CHARACTERS) break;
        const model = entity.assetId === null ? undefined : record(entity.assetId);
        if (!model) { plan.skipped.push({ entityId: entity.id, reason: 'noModel' }); continue; }
        const result = skeletonOf(poses.find(pose => pose.avatarId === entity.id), bodyRig(model.rig), entity.transform);
        const reason = !result.ok && result.reason !== 'rawBones' ? result.reason : !model.bounds ? 'noBounds' : !result.ok ? result.reason : null;
        if (reason !== null || !result.ok) { plan.skipped.push({ entityId: entity.id, reason: reason ?? 'rawBones' }); continue; }
        characters += 1;
        (plan.skeletons ??= []).push({ entityId: entity.id, bones: result.skeleton.bones });
        for (const body of bodiesAtScale(model, model.rig!, model.bounds!, result.skeleton.scale)) {
            const frame = result.skeleton.bones[body.bone];
            if (!frame) continue;
            // R4: an entity ID can have each character. Colons at the end make the ID free.
            let id = `${entity.id}:${body.bone}`;
            while (ids.has(id)) id += ':';
            ids.add(id);
            plan.bodies.push({ ...body, id, entityId: entity.id, position: frame.position, rotation: frame.rotation });
        }
    }
    return plan;
}
