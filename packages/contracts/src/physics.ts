import { z } from "zod";
// Physical props, slice 2 (R1 to R4): the groups of a prop and a character, and the probe of the physics stage.
// schema.ts imports this file, so this file cannot import it back.
const n = z.number().finite();
const id = z.string().min(1).max(256);
const count = n.int().nonnegative();
const ms = n.nonnegative();
const within = ([min, max]: readonly [number, number]) => n.min(min).max(max);
export const MAX_PHYSICAL_PROPS = 16;
export const PHYSICAL_PROPS_MESSAGE = "Too many physical props";
export const PHYSICS_RANGES = { mass: [0.01, 1000], bounce: [0, 1], friction: [0, 2], reaction: [0, 2] } as const;
export const PHYSICS_DEFAULTS = { mass: 1, bounce: 0.3, friction: 0.5, reaction: 1 } as const;
export const MESH_PHYSICS_BODIES = ["dynamic", "fixed"] as const;
export const MESH_PHYSICS_SHAPES = ["box", "sphere", "capsule"] as const;
export const MeshPhysicsSchema = z.strictObject({
    body: z.enum(MESH_PHYSICS_BODIES),
    shape: z.enum(MESH_PHYSICS_SHAPES),
    mass: within(PHYSICS_RANGES.mass),
    bounce: within(PHYSICS_RANGES.bounce),
    friction: within(PHYSICS_RANGES.friction),
});
export type MeshPhysics = z.infer<typeof MeshPhysicsSchema>;
export const AvatarPhysicsSchema = z.strictObject({
    collide: z.boolean(),
    reaction: within(PHYSICS_RANGES.reaction),
});
export type AvatarPhysics = z.infer<typeof AvatarPhysicsSchema>;
/** The message of R3 when the scene has more physical props than the limit, or null. */
export const physicalPropsError = (entities: readonly { kind: string; physics?: unknown }[]): string | null =>
    entities.filter(entity => entity.kind === "mesh" && entity.physics !== undefined).length > MAX_PHYSICAL_PROPS ? PHYSICAL_PROPS_MESSAGE : null;
export const PHYSICS_ENGINE_STATES = ["off", "loading", "ready", "failed", "stopped"] as const;
export const PHYSICS_SKIP_REASONS = ["noModel", "noBounds", "noRig", "noModelPositions", "rawBones"] as const;
// 2 characters with 17 bodies each.
export const PHYSICS_PROBE_LIMITS = { characterBodies: 34, reacting: 2, steps: 4, skipped: 64, errorLength: 512 } as const;
export const PhysicsProbeParamsSchema = z.strictObject({});
export type PhysicsProbeParams = z.infer<typeof PhysicsProbeParamsSchema>;
export const PhysicsProbeSchema = z.strictObject({
    engine: z.enum(PHYSICS_ENGINE_STATES),
    // UTF-16 units, as Rust counts them; `max` of zod counts code points.
    error: z.string().refine(text => text.length <= PHYSICS_PROBE_LIMITS.errorLength).nullable(),
    loadMs: ms.nullable(),
    props: count.max(MAX_PHYSICAL_PROPS),
    characterBodies: count.max(PHYSICS_PROBE_LIMITS.characterBodies),
    reacting: z.array(id).max(PHYSICS_PROBE_LIMITS.reacting).refine(ids => new Set(ids).size === ids.length),
    steps: count.max(PHYSICS_PROBE_LIMITS.steps),
    stageMs: z.strictObject({ mean: ms, max: ms }).nullable(),
    resets: count.max(Number.MAX_SAFE_INTEGER),
    skipped: z.array(z.strictObject({ entityId: id, reason: z.enum(PHYSICS_SKIP_REASONS) })).max(PHYSICS_PROBE_LIMITS.skipped),
});
export type PhysicsProbe = z.infer<typeof PhysicsProbeSchema>;
/** The result of a session that has no physics stage. */
export const physicsProbeOff = (): PhysicsProbe => ({ engine: "off", error: null, loadMs: null, props: 0, characterBodies: 0, reacting: [], steps: 0, stageMs: null, resets: 0, skipped: [] });
export type PhysicsEngineState = PhysicsProbe["engine"];
export type PhysicsSkipReason = (typeof PHYSICS_SKIP_REASONS)[number];
