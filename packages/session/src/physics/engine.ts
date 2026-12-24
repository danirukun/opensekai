import type { Quat, Vec3 } from '@opensekai/contracts';
import type { BodyKind, BodySpec } from './plan';

// Physics slice 2 R23: the boundary between the physics stage and a rigid body engine, in plain data.
// No engine type is in this file. `rapier-engine.ts` is the implementation; the stage tests use a stub.
export interface WorldOptions {
    /** Metres per second squared, down. */
    gravity: number;
    /** The time of one step, in seconds. */
    stepSeconds: number;
    /** A fixed surface at height 0. */
    floor: { friction: number; bounce: number };
}
/**
 * Slice 5 R5: while a character body is dynamic, an engine gives it this many times the mass of its plan entry. A prop then
 * does not push the body, and the body pushes a prop as a kinematic body does. Each reacting body has the same scale, so the
 * joints between them act as before.
 */
export const REACTING_MASS_SCALE = 1000;
/** `mass` is the mass of the plan entry of the body, also while a character body has a scaled mass in the engine. */
export interface BodyState { position: Vec3; rotation: Quat; linear: Vec3; angular: Vec3; mass: number }
/** A spherical joint. Each anchor is in the frame of its body. The two bodies of a joint do not collide. */
export interface JointSpec { parent: string; child: string; parentAnchor: Vec3; childAnchor: Vec3 }
/** One pair of a dynamic prop body and a character body that touched in the last step. */
export interface Contact {
    propId: string;
    bodyId: string;
    /** A point of the contact, in the world. */
    point: Vec3;
    /** A unit vector from the centre of the character body toward the prop. */
    normal: Vec3;
    /** The sum of the contact impulses of the pair in the step, in newton seconds. */
    impulse: number;
}
export interface PhysicsWorld {
    /**
     * Makes the bodies of the world equal to the list. A new ID gives a new body at the transform of its entry. An ID that is
     * not in the list loses its body. A body whose `bodyKey` changed is made again at the transform of its entry. Each other body keeps its state.
     */
    setBodies(bodies: readonly BodySpec[]): void;
    /** Puts a body at a transform with zero linear and angular velocity. */
    place(id: string, position: Vec3, rotation: Quat): void;
    /** The place of a kinematic body at the end of the next step. The engine gives the body the velocity of that move. */
    setTarget(id: string, position: Vec3, rotation: Quat): void;
    setVelocity(id: string, linear: Vec3, angular: Vec3): void;
    /** One step of `stepSeconds`. */
    step(): void;
    /** The state of a body, or null for an unknown ID. */
    read(id: string): BodyState | null;
    /** Releases the world. No other member can be called after this. */
    free(): void;

    // The members below are for the hit reaction (slice 5).
    /**
     * Changes the kind of a body and its gravity scale. The body keeps its collision class and the mass that `read` gives.
     * A character body that becomes dynamic gets `REACTING_MASS_SCALE` times its mass in the engine, and its mass again when
     * it becomes kinematic. A prop body has no scale.
     */
    setKind(id: string, kind: BodyKind, gravityScale: number): void;
    /** Makes the spherical joints of the world equal to the list. A pair of bodies has one joint; a new anchor moves the joint of the pair. */
    setJoints(joints: readonly JointSpec[]): void;
    /**
     * Applies an impulse (newton seconds) to a body at a point of the world. The velocity change is that of the mass that
     * `read` gives, also for a character body with a scaled mass.
     */
    applyImpulse(id: string, impulse: Vec3, point: Vec3): void;
    /** The contacts of the last step between a dynamic prop body and a character body. */
    contacts(): Contact[];
}
export interface PhysicsEngine { createWorld(options: WorldOptions): PhysicsWorld }
/** Loads an engine. The default loader of the stage is a dynamic import of `rapier-engine.ts`. */
export type EngineLoader = () => Promise<PhysicsEngine>;
