import type { AssetBounds, AssetRecord, Id, PhysicsSkipReason, Quat, SceneView, Vec3 } from '@opensekai/contracts';
import { normalize } from '../bone-offsets';

// Physics slice 2 R7 to R10: the bodies that the physics stage makes for an evaluated scene. Pure data; no engine type.
export const PHYSICS_MIN_HALF_EXTENT = 0.005;
/** The spin loss of a prop body, per second. A ball that rolls on the floor loses no speed without it. */
export const PROP_ANGULAR_DAMPING = 1;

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
}
export type SkipReason = PhysicsSkipReason;
export interface BodyPlan { bodies: BodySpec[]; skipped: { entityId: Id; reason: SkipReason }[] }

/** Each field of a body except its input transform. The stage and the engine make a body again when its key changes (R12). */
export const bodyKey = ({ class: bodyClass, kind, shape, offset, orientation, mass, bounce, friction, angularDamping }: BodySpec): string =>
    JSON.stringify([bodyClass, kind, shape, offset, orientation, mass, bounce, friction, angularDamping]);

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

export function planBodies(scene: SceneView, record: (assetId: Id) => AssetRecord | undefined): BodyPlan {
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
    return plan;
}
