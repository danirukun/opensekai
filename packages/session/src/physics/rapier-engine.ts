import { CoefficientCombineRule, ColliderDesc, JointData, RigidBodyDesc, RigidBodyType, World, init, type Collider, type ImpulseJoint, type RigidBody } from '@dimforge/rapier3d-compat';
import type { Quat, Vec3 } from '@opensekai/contracts';
import { REACTING_MASS_SCALE, type BodyState, type Contact, type JointSpec, type PhysicsEngine, type PhysicsWorld, type WorldOptions } from './engine';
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
// Slice 5 R5: a pair is a contact when it has an impulse, or when its surfaces are this near (metres). The engine also has pairs
// for a prop that is still on its way (`CONTACT_PREDICTION`).
const CONTACT_IMPULSE = 1e-9, CONTACT_DISTANCE = 0.002;
const membership = (collider: Collider) => collider.collisionGroups() >>> 16;

function createWorld(options: WorldOptions): PhysicsWorld {
    const world = new World({ x: 0, y: -options.gravity, z: 0 });
    world.timestep = options.stepSeconds;
    world.createCollider(ColliderDesc.cuboid(FLOOR_HALF_WIDTH, FLOOR_HALF_HEIGHT, FLOOR_HALF_WIDTH).setTranslation(0, -FLOOR_HALF_HEIGHT, 0)
        .setFriction(options.floor.friction).setRestitution(options.floor.bounce).setRestitutionCombineRule(CoefficientCombineRule.Max).setCollisionGroups(FLOOR_GROUPS));
    // `position` and `rotation`: the last place or target that the world got for the body. `mass`: the mass of the plan entry.
    // `scale`: slice 5 R5, the body has `mass × scale` in the engine.
    const bodies = new Map<string, { key: string; body: RigidBody; position: Vec3; rotation: Quat; mass: number; scale: number }>();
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
    // Slice 5 R5: the joint of each pair of bodies with the data that it has, and the collider of each body that is a character body.
    const joints = new Map<string, { joint: ImpulseJoint; spec: JointSpec }>();
    const characters = new WeakMap<RigidBody, Collider | null>();
    const characterCollider = (body: RigidBody): Collider | null => {
        const known = characters.get(body);
        if (known !== undefined) return known;
        const collider = body.collider(0), found = membership(collider) === CHARACTER ? collider : null;
        characters.set(body, found);
        return found;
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
                bodies.set(spec.id, { key: wanted.get(spec.id)!, body: make(spec), position: spec.position, rotation: spec.rotation, mass: spec.mass, scale: 1 });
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
            const entry = bodies.get(id);
            if (!entry) return null;
            const { body, mass } = entry, { x, y, z, w } = body.rotation();
            return { position: list(body.translation()), rotation: [x, y, z, w], linear: list(body.linvel()), angular: list(body.angvel()), mass };
        },
        free() { bodies.clear(); world.free(); },
        setKind(id, kind, gravityScale) {
            const entry = bodies.get(id);
            if (!entry) return;
            const { body } = entry;
            body.setBodyType(kind === 'dynamic' ? RigidBodyType.Dynamic : RigidBodyType.KinematicPositionBased, true);
            body.setGravityScale(gravityScale, true);
            // Slice 5 R5: a character body that is dynamic has a scaled mass, so a prop does not push it. The engine makes the
            // angular inertia from the shape and the mass, so each velocity change of the body has the same scale.
            const collider = characterCollider(body), scale = collider && kind === 'dynamic' ? REACTING_MASS_SCALE : 1;
            if (collider && scale !== entry.scale) {
                collider.setMass(entry.mass * scale);
                body.recomputeMassPropertiesFromColliders();
                entry.scale = scale;
            }
            // A new gravity scale alone does not start the sleep time of a body at rest again, and the body can sleep in the next step.
            if (kind === 'dynamic') { body.wakeUp(); return; }
            // A body that becomes kinematic stays at its place until it gets a target.
            body.setNextKinematicTranslation(body.translation());
            body.setNextKinematicRotation(body.rotation());
        },
        setJoints(specs) {
            const wanted = new Map(specs.map(spec => [JSON.stringify([spec.parent, spec.child]), spec]));
            // The engine removes the joints of a body with the body, so a joint of the list can be gone.
            for (const [key, { joint }] of joints) {
                if (wanted.has(key) && joint.isValid()) continue;
                if (joint.isValid()) world.removeImpulseJoint(joint, true);
                joints.delete(key);
            }
            const moved = (a: Vec3, b: Vec3) => a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2];
            for (const [key, spec] of wanted) {
                const known = joints.get(key);
                if (known) {
                    // Slice 5 R8: a new anchor moves the joint. The joint stays, so the engine keeps its solver state.
                    if (moved(known.spec.parentAnchor, spec.parentAnchor)) known.joint.setAnchor1(vector(spec.parentAnchor));
                    if (moved(known.spec.childAnchor, spec.childAnchor)) known.joint.setAnchor2(vector(spec.childAnchor));
                    known.spec = spec;
                    continue;
                }
                const parent = find(spec.parent), child = find(spec.child);
                if (!parent || !child) continue;
                const joint = world.createImpulseJoint(JointData.spherical(vector(spec.parentAnchor), vector(spec.childAnchor)), parent, child, true);
                joint.setContactsEnabled(false);
                joints.set(key, { joint, spec });
            }
        },
        applyImpulse(id, [x, y, z], point) {
            const entry = bodies.get(id);
            if (!entry) return;
            // Slice 5 R5: the impulse gives the velocity change of the plan mass.
            const { body, scale } = entry;
            body.applyImpulseAtPoint({ x: x * scale, y: y * scale, z: z * scale }, vector(point), true);
        },
        contacts() {
            const found: Contact[] = [];
            let ids: Map<number, string> | null = null;
            for (const [bodyId, { body }] of bodies) {
                const collider = characterCollider(body);
                if (!collider) continue;
                const others: Collider[] = [];
                world.contactPairsWith(collider, other => { if (membership(other) === DYNAMIC_PROP) others.push(other); });
                for (const other of others) {
                    // The sum of the pair. The point and the normal are those of the manifold with the largest impulse.
                    let impulse = 0, distance = Infinity, largest = -1, point: Vec3 | null = null, normal: Vec3 | null = null;
                    world.contactPair(collider, other, manifold => {
                        let sum = 0;
                        for (let index = 0; index < manifold.numContacts(); index++) { sum += manifold.contactImpulse(index); distance = Math.min(distance, manifold.contactDist(index)); }
                        impulse += sum;
                        const at = sum > largest && manifold.numSolverContacts() > 0 ? manifold.solverContactPoint(0) : null;
                        if (!at) return;
                        largest = sum;
                        point = list(at);
                        normal = list(manifold.normal());
                    });
                    const prop = other.parent();
                    if (!prop || point === null || normal === null || !(impulse > CONTACT_IMPULSE || distance < CONTACT_DISTANCE)) continue;
                    ids ??= new Map([...bodies].map(([id, entry]) => [entry.body.handle, id]));
                    const propId = ids.get(prop.handle);
                    if (propId === undefined) continue;
                    // The engine does not give the direction of the normal in a fixed order. The centre of a prop is on the prop side of each of its contact points.
                    const [x, y, z]: Vec3 = normal, centre = other.translation(), at: Vec3 = point;
                    const length = Math.hypot(x, y, z) || 1, sign = (x * (centre.x - at[0]) + y * (centre.y - at[1]) + z * (centre.z - at[2]) < 0 ? -1 : 1) / length;
                    found.push({ propId, bodyId, point: at, normal: [x * sign, y * sign, z * sign], impulse });
                }
            }
            return found;
        },
    };
}

/** Starts the Rapier WASM module and gives an engine. It works in the session worker and in Node. */
export async function loadRapierEngine(): Promise<PhysicsEngine> {
    await init();
    return { createWorld };
}
