import { expect, it } from 'vitest';
import vectors from '../../../fixtures/protocol/physics.json';
import frame from '../../../fixtures/protocol/valid-frame.json';
import { AvatarPhysicsSchema, LIMITS, MeshPhysicsSchema, PHYSICAL_PROPS_MESSAGE, PHYSICS_DEFAULTS, PHYSICS_RANGES, PatchOpSchema, PhysicsProbeParamsSchema, RuntimeFrameSchema, WireMessageSchema, PhysicsProbeSchema, ResultSchemas, SceneEntitySchema, SceneViewSchema, makeSmokeScene, physicalPropsError, replySchema, requiredCapability, validateCall } from '../src/index';

const patch = (operation: unknown) => ({ sceneId: 'scene_physics', expectedRevision: 0, operations: [operation] });
const reply = (data: unknown) => ({ ok: true, data });

// Physics slice 2 R5: the same vectors as crates/contracts/tests/physics.rs.
it.each(vectors.meshPhysics.valid)('accepts the prop group: $name', ({ value }) => {
    expect(MeshPhysicsSchema.safeParse(value).success).toBe(true);
    expect(validateCall('scenePatch', patch({ kind: 'setMeshPhysics', entityId: 'prop', physics: value })).ok).toBe(true);
});
it.each(vectors.meshPhysics.invalid)('rejects the prop group: $name', ({ value }) => {
    expect(MeshPhysicsSchema.safeParse(value).success).toBe(false);
    expect(validateCall('scenePatch', patch({ kind: 'setMeshPhysics', entityId: 'prop', physics: value })).ok).toBe(false);
});
it.each(vectors.avatarPhysics.valid)('accepts the character group: $name', ({ value }) => {
    expect(AvatarPhysicsSchema.safeParse(value).success).toBe(true);
    expect(validateCall('scenePatch', patch({ kind: 'setAvatarPhysics', entityId: 'performer', physics: value })).ok).toBe(true);
});
it.each(vectors.avatarPhysics.invalid)('rejects the character group: $name', ({ value }) => {
    expect(AvatarPhysicsSchema.safeParse(value).success).toBe(false);
    expect(validateCall('scenePatch', patch({ kind: 'setAvatarPhysics', entityId: 'performer', physics: value })).ok).toBe(false);
});
it.each(vectors.entities.valid)('accepts the entity and keeps its fields: $name', ({ entity }) => {
    expect(SceneEntitySchema.parse(entity)).toStrictEqual(entity);
});
it.each(vectors.entities.invalid)('rejects the entity: $name', ({ entity }) => {
    expect(SceneEntitySchema.safeParse(entity).success).toBe(false);
});
it.each(vectors.operations.valid)('accepts the patch operation: $name', ({ operation }) => {
    expect(PatchOpSchema.parse(operation)).toStrictEqual(operation);
    expect(validateCall('scenePatch', patch(operation)).ok).toBe(true);
});
it.each(vectors.operations.invalid)('rejects the patch operation: $name', ({ operation }) => {
    expect(PatchOpSchema.safeParse(operation).success).toBe(false);
    expect(validateCall('scenePatch', patch(operation)).ok).toBe(false);
});
it.each(vectors.scenes.valid)('accepts the scene and keeps its text: $name', ({ scene }) => {
    expect(JSON.stringify(SceneViewSchema.parse(scene))).toBe(JSON.stringify(scene));
    expect(replySchema(ResultSchemas.sceneInspect).safeParse(reply(scene)).success).toBe(true);
    expect(physicalPropsError(scene.entities)).toBeNull();
});
it.each(vectors.scenes.invalid)('rejects the scene: $name', ({ scene }) => {
    expect(SceneViewSchema.safeParse(scene).success).toBe(false);
    expect(replySchema(ResultSchemas.sceneInspect).safeParse(reply(scene)).success).toBe(false);
});
it.each(vectors.probeParams.valid)('accepts the probe parameters: $name', ({ params }) => {
    expect(PhysicsProbeParamsSchema.safeParse(params).success).toBe(true);
    expect(validateCall('physicsProbe', params).ok).toBe(true);
});
it.each(vectors.probeParams.invalid)('rejects the probe parameters: $name', ({ params }) => {
    expect(PhysicsProbeParamsSchema.safeParse(params).success).toBe(false);
    expect(validateCall('physicsProbe', params).ok).toBe(false);
});
it.each(vectors.probes.valid)('accepts the probe result and keeps its fields: $name', ({ probe }) => {
    expect(PhysicsProbeSchema.parse(probe)).toStrictEqual(probe);
    expect(replySchema(ResultSchemas.physicsProbe).safeParse(reply(probe)).success).toBe(true);
});
it.each(vectors.probes.invalid)('rejects the probe result: $name', ({ probe }) => {
    expect(PhysicsProbeSchema.safeParse(probe).success).toBe(false);
    expect(replySchema(ResultSchemas.physicsProbe).safeParse(reply(probe)).success).toBe(false);
});

it('gives the limit and its message for the scene with too many physical props', () => {
    expect(LIMITS.physicalProps).toBe(16);
    const over = vectors.scenes.invalid.find(vector => vector.name === '17 physical props')!.scene;
    expect(over.entities.length).toBe(LIMITS.physicalProps + 1);
    expect(physicalPropsError(over.entities)).toBe(PHYSICAL_PROPS_MESSAGE);
    expect(PHYSICAL_PROPS_MESSAGE).toBe('Too many physical props');
    // The scene is invalid only because of the count: one prop less is valid.
    expect(SceneViewSchema.safeParse({ ...over, entities: over.entities.slice(1) }).success).toBe(true);
});
it('has the ranges and the defaults of the contract', () => {
    expect(PHYSICS_RANGES).toEqual({ mass: [0.01, 1000], bounce: [0, 1], friction: [0, 2], reaction: [0, 2] });
    expect(PHYSICS_DEFAULTS).toEqual({ mass: 1, bounce: 0.3, friction: 0.5, reaction: 1 });
});
it('keeps a scene without a group free of the physics field', () => {
    const scene = makeSmokeScene();
    const text = JSON.stringify(SceneViewSchema.parse(scene));
    expect(text).toBe(JSON.stringify(scene));
    expect(text).not.toContain('physics');
});
it('reads the physics probe with the read capability', () => {
    expect(requiredCapability('physicsProbe')).toBe('read');
});
// The host relays each frame to the renderers: a frame with the groups passes the wire checks, and a wrong group stops it.
it('accepts a frame with the groups and rejects a frame with a wrong group', () => {
    const entities = (prop: unknown, character: unknown) => frame.scene.entities.map((entity, index) => index === 0 ? { ...entity, physics: prop } : index === 1 ? { ...entity, physics: character } : entity);
    const withGroups = (prop: unknown, character: unknown) => ({ ...frame, scene: { ...frame.scene, entities: entities(prop, character) } });
    const group = { body: 'dynamic', shape: 'box', mass: 1, bounce: 0.3, friction: 0.5 };
    const character = { collide: true, reaction: 1 };
    expect(frame.scene.entities.slice(0, 2).map(entity => entity.kind)).toEqual(['mesh', 'avatar']);
    expect(RuntimeFrameSchema.safeParse(withGroups(group, character)).success).toBe(true);
    expect(WireMessageSchema.safeParse({ kind: 'frame', frame: withGroups(group, character) }).success).toBe(true);
    expect(RuntimeFrameSchema.safeParse(withGroups({ ...group, mass: 1001 }, character)).success).toBe(false);
    expect(RuntimeFrameSchema.safeParse(withGroups(group, null)).success).toBe(false);
});
