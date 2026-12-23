import { CoefficientCombineRule, ColliderDesc, RigidBodyDesc, World, init, type RigidBody } from '@dimforge/rapier3d-compat';
import type { Quat, Vec3 } from '@opensekai/contracts';
import type { BodyState, PhysicsEngine, PhysicsWorld, WorldOptions } from './engine';
import { bodyKey, type BodySpec } from './plan';

// Physics slice 2 R24: the only file that imports Rapier. The stage loads it with a dynamic import, so a scene
// without a physical prop loads no physics code.

// Collision groups: the membership bits in the high half, the filter bits in the low half. Two bodies touch when each one
// has the other in its filter. A character body touches only a dynamic prop, also after slice 5 makes it dynamic.
const FLOOR = 1, DYNAMIC_PROP = 2, FIXED_PROP = 4, CHARACTER = 8;
const groups = (membership: number, filter: number) => (membership << 16) | filter;
const FLOOR_GROUPS = groups(FLOOR, DYNAMIC_PROP);
const groupsOf = (spec: BodySpec) => spec.class === 'character' ? groups(CHARACTER, DYNAMIC_PROP)
    : spec.kind === 'dynamic' ? groups(DYNAMIC_PROP, FLOOR | DYNAMIC_PROP | FIXED_PROP | CHARACTER) : groups(FIXED_PROP, DYNAMIC_PROP);
// The floor is a thick box with its top at height 0, much wider than the range of the stage.
const FLOOR_HALF_WIDTH = 1000, FLOOR_HALF_HEIGHT = 1;
// The engine finds a contact of a dynamic body this far ahead on its path (metres), so a body that lands does not go into the
// surface first. Without it, a body goes in by as much as its travel in one step. 1 m is the travel of a step at 60 m/s.
const CONTACT_PREDICTION = 1;
const ZERO = { x: 0, y: 0, z: 0 };
const vector = ([x, y, z]: Vec3) => ({ x, y, z });
const rotationOf = ([x, y, z, w]: Quat) => { const length = Math.hypot(x, y, z, w) || 1; return { x: x / length, y: y / length, z: z / length, w: w / length }; };
const list = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];
const later = (member: string) => (): never => { throw new Error(`The physics engine has no ${member} before slice 5`); };

function createWorld(options: WorldOptions): PhysicsWorld {
    const world = new World({ x: 0, y: -options.gravity, z: 0 });
    world.timestep = options.stepSeconds;
    world.createCollider(ColliderDesc.cuboid(FLOOR_HALF_WIDTH, FLOOR_HALF_HEIGHT, FLOOR_HALF_WIDTH).setTranslation(0, -FLOOR_HALF_HEIGHT, 0)
        .setFriction(options.floor.friction).setRestitution(options.floor.bounce).setRestitutionCombineRule(CoefficientCombineRule.Max).setCollisionGroups(FLOOR_GROUPS));
    // `position` and `rotation`: the last place or target that the world got for the body.
    const bodies = new Map<string, { key: string; body: RigidBody; position: Vec3; rotation: Quat }>();
    // V12: a body at rest sleeps, and a body that only arrives in its place does not wake it. So a body that was made, a body
    // that was put at a place, and a kinematic body with a new target wake each dynamic body before the next step.
    let disturbed = false;
    const same = (a: readonly number[], b: readonly number[]) => a.every((value, index) => value === b[index]);
    const make = (spec: BodySpec): RigidBody => {
        const description = spec.kind === 'dynamic' ? RigidBodyDesc.dynamic().setCcdEnabled(true).setSoftCcdPrediction(CONTACT_PREDICTION) : RigidBodyDesc.kinematicPositionBased();
        const body = world.createRigidBody(description.setAngularDamping(spec.angularDamping).setTranslation(...spec.position).setRotation(rotationOf(spec.rotation)));
        const { shape } = spec;
        // A capsule without a half height is a ball.
        const collider = shape.kind === 'box' ? ColliderDesc.cuboid(...shape.half) : shape.kind === 'sphere' || shape.halfHeight <= 0 ? ColliderDesc.ball(shape.radius) : ColliderDesc.capsule(shape.halfHeight, shape.radius);
        // Bounce: the larger value of the two bodies (D6). Friction: the mean, which is the default rule of the engine.
        world.createCollider(collider.setTranslation(...spec.offset).setRotation(rotationOf(spec.orientation)).setMass(spec.mass)
            .setFriction(spec.friction).setRestitution(spec.bounce).setRestitutionCombineRule(CoefficientCombineRule.Max).setCollisionGroups(groupsOf(spec)), body);
        return body;
    };
    const find = (id: string) => bodies.get(id)?.body;
    return {
        setBodies(specs) {
            const wanted = new Map(specs.map(spec => [spec.id, bodyKey(spec)]));
            for (const [id, entry] of bodies) {
                if (wanted.get(id) === entry.key) continue;
                world.removeRigidBody(entry.body);
                bodies.delete(id);
            }
            for (const spec of specs) {
                if (bodies.has(spec.id)) continue;
                bodies.set(spec.id, { key: wanted.get(spec.id)!, body: make(spec), position: spec.position, rotation: spec.rotation });
                disturbed = true;
            }
        },
        place(id, position, rotation) {
            const entry = bodies.get(id);
            if (!entry) return;
            const { body } = entry;
            entry.position = position;
            entry.rotation = rotation;
            disturbed = true;
            body.setTranslation(vector(position), true);
            body.setRotation(rotationOf(rotation), true);
            if (body.isKinematic()) { body.setNextKinematicTranslation(vector(position)); body.setNextKinematicRotation(rotationOf(rotation)); return; }
            body.setLinvel(ZERO, true);
            body.setAngvel(ZERO, true);
        },
        setTarget(id, position, rotation) {
            const entry = bodies.get(id);
            if (!entry?.body.isKinematic()) return;
            const { body } = entry;
            // A target that is the place of the body is not a move.
            if (!same(entry.position, position) || !same(entry.rotation, rotation)) disturbed = true;
            entry.position = position;
            entry.rotation = rotation;
            body.setNextKinematicTranslation(vector(position));
            body.setNextKinematicRotation(rotationOf(rotation));
        },
        setVelocity(id, linear, angular) {
            const body = find(id);
            if (!body) return;
            body.setLinvel(vector(linear), true);
            body.setAngvel(vector(angular), true);
        },
        step() {
            if (disturbed) for (const { body } of bodies.values()) if (body.isDynamic()) body.wakeUp();
            disturbed = false;
            world.step();
        },
        read(id): BodyState | null {
            const body = find(id);
            if (!body) return null;
            const { x, y, z, w } = body.rotation();
            return { position: list(body.translation()), rotation: [x, y, z, w], linear: list(body.linvel()), angular: list(body.angvel()), mass: body.mass() };
        },
        free() { bodies.clear(); world.free(); },
        setKind: later('body kind change'),
        setJoints: later('joints'),
        applyImpulse: later('impulse'),
        contacts: later('contact list'),
    };
}

/** Starts the Rapier WASM module and gives an engine. It works in the session worker and in Node. */
export async function loadRapierEngine(): Promise<PhysicsEngine> {
    await init();
    return { createWorld };
}
