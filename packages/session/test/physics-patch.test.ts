import { expect, it } from 'vitest';
import { LIMITS, PHYSICAL_PROPS_MESSAGE, PhysicsProbeSchema, RuntimeFrameSchema, makeSmokeScene, physicsProbeOff, type AvatarPhysics, type MeshPhysics, type SceneEntity, type SceneView } from '@opensekai/contracts';
import { createSession } from '../src/session';
import { SESSION_METHODS, isSessionMethod, sessionApi } from '../src/session-api';
import { EMPTY_OVERRIDES, dropOverrides, touchedProperties, writeOverride } from '../src/overrides';

const patch = (revision: number, operations: unknown[]) => ({ sceneId: 'scene_smoke', expectedRevision: revision, operations } as never);
const group: MeshPhysics = { body: 'dynamic', shape: 'sphere', mass: 2, bounce: 0.4, friction: 0.6 };
const character: AvatarPhysics = { collide: false, reaction: 1.5 };
const prop = (id: string, physics?: MeshPhysics): SceneEntity => ({ id, name: id, visible: true, transform: { position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] }, kind: 'mesh', source: { kind: 'box' }, ...(physics ? { physics } : {}) });
const create = (entity: SceneEntity) => ({ kind: 'createEntity', entity });
const sceneWith = (entities: SceneEntity[]): SceneView => { const scene = makeSmokeScene(); scene.entities.push(...entities); return scene; };
const entity = (s: ReturnType<typeof createSession>, id: string) => s.inspect().entities.find(e => e.id === id);
const refused = (message: string) => ({ ok: false, error: { code: 'INVALID_INPUT', message } });

// Physics slice 2 R1 and R6.
it('sets a copy of the group on a prop, changes the revision, and removes the group with null', () => {
    const s = createSession(makeSmokeScene(), 'props-test');
    const before = s.inspect();
    const sent = structuredClone(group);
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: sent }]))).toEqual({ ok: true, data: { revision: 1 } });
    sent.mass = 9;
    expect(entity(s, 'marker')).toStrictEqual({ ...before.entities.find(e => e.id === 'marker'), physics: group });
    expect(s.applyPatch(patch(1, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: null }]))).toEqual({ ok: true, data: { revision: 2 } });
    // toStrictEqual: the field is absent, not undefined, so the saved scene is the same as before the group.
    expect(s.inspect()).toStrictEqual({ ...before, revision: 2 });
});
// Physics slice 2 R2 and R6.
it('sets a copy of the group on a character, changes the revision, and removes the group with null', () => {
    const s = createSession(makeSmokeScene(), 'props-test');
    const before = s.inspect();
    expect(s.applyPatch(patch(0, [{ kind: 'setAvatarPhysics', entityId: 'performer', physics: character }]))).toEqual({ ok: true, data: { revision: 1 } });
    expect(entity(s, 'performer')).toStrictEqual({ ...before.entities.find(e => e.id === 'performer'), physics: character });
    expect(s.applyPatch(patch(1, [{ kind: 'setAvatarPhysics', entityId: 'performer', physics: null }]))).toEqual({ ok: true, data: { revision: 2 } });
    expect(s.inspect()).toStrictEqual({ ...before, revision: 2 });
});
it('rejects another kind, an unknown entity, and a value out of range without a change', () => {
    const s = createSession(makeSmokeScene(), 'props-test');
    const before = s.inspect();
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'performer', physics: group }]))).toMatchObject({ ...refused('Entity is not a prop'), error: { ids: ['performer'] } });
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'camera_wide', physics: null }]))).toMatchObject(refused('Entity is not a prop'));
    expect(s.applyPatch(patch(0, [{ kind: 'setAvatarPhysics', entityId: 'marker', physics: character }]))).toMatchObject({ ...refused('Entity is not an avatar'), error: { ids: ['marker'] } });
    expect(s.applyPatch(patch(0, [{ kind: 'setAvatarPhysics', entityId: 'camera_wide', physics: null }]))).toMatchObject(refused('Entity is not an avatar'));
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'nobody', physics: group }]))).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(s.applyPatch(patch(0, [{ kind: 'setAvatarPhysics', entityId: 'nobody', physics: character }]))).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: { ...group, mass: 0 } }]))).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(s.applyPatch(patch(0, [{ kind: 'setAvatarPhysics', entityId: 'performer', physics: { ...character, reaction: 3 } }]))).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(s.inspect()).toStrictEqual(before);
});
// Physics slice 2 R3.
it('refuses a 17th physical prop from setMeshPhysics and from createEntity with the limit message', () => {
    const full = Array.from({ length: LIMITS.physicalProps }, (_, i) => prop(`physical_${i}`, group));
    const s = createSession(sceneWith([...full, prop('plain')]), 'props-test');
    const before = s.inspect();
    expect(before.entities.filter(e => e.kind === 'mesh' && e.physics).length).toBe(16);
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'plain', physics: group }]))).toMatchObject(refused(PHYSICAL_PROPS_MESSAGE));
    expect(s.applyPatch(patch(0, [create(prop('extra', group))]))).toMatchObject(refused('Too many physical props'));
    expect(s.inspect()).toStrictEqual(before);
    // A prop without a group and a character group do not count.
    expect(s.applyPatch(patch(0, [create(prop('extra')), { kind: 'setAvatarPhysics', entityId: 'performer', physics: character }]))).toEqual({ ok: true, data: { revision: 1 } });
    // One patch that removes a group and adds a group stays at the limit.
    expect(s.applyPatch(patch(1, [{ kind: 'setMeshPhysics', entityId: 'physical_0', physics: null }, { kind: 'setMeshPhysics', entityId: 'plain', physics: group }]))).toEqual({ ok: true, data: { revision: 2 } });
    expect(s.inspect().entities.filter(e => e.kind === 'mesh' && e.physics).length).toBe(16);
});
it('opens a scene with 16 physical props', () => {
    const s = createSession(sceneWith(Array.from({ length: LIMITS.physicalProps }, (_, i) => prop(`physical_${i}`, group))), 'props-test');
    expect(s.inspect().entities.filter(e => e.kind === 'mesh' && e.physics).length).toBe(16);
});
// Physics slice 2 R6.
it('touches no override key', () => {
    expect(touchedProperties({ kind: 'setMeshPhysics', entityId: 'marker', physics: group })).toBeNull();
    expect(touchedProperties({ kind: 'setMeshPhysics', entityId: 'marker', physics: null })).toBeNull();
    expect(touchedProperties({ kind: 'setAvatarPhysics', entityId: 'performer', physics: character })).toBeNull();
    expect(touchedProperties({ kind: 'setAvatarPhysics', entityId: 'performer', physics: null })).toBeNull();
    const scene = makeSmokeScene();
    const written = writeOverride(EMPTY_OVERRIDES, scene, { kind: 'setProperty', entityId: 'marker', property: 'visible', value: false }, 'graph', 0);
    expect(written.ok).toBe(true);
    if (!written.ok) return;
    expect(dropOverrides(written.data, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: group }])).toBe(written.data);
});
it('gives the groups to the frame, and a scene without a group has no physics field', () => {
    // The engine loader never ends, so this unit test loads no WASM.
    const s = createSession(makeSmokeScene(), 'props-test', [], { loadPhysicsEngine: () => new Promise(() => undefined) });
    const plain = s.advance(16);
    expect(JSON.stringify(plain)).not.toContain('physics');
    expect(JSON.stringify(s.inspect())).toBe(JSON.stringify(makeSmokeScene()));
    expect(s.applyPatch(patch(0, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: group }, { kind: 'setAvatarPhysics', entityId: 'performer', physics: character }]))).toEqual({ ok: true, data: { revision: 1 } });
    const frame = s.advance(32);
    expect(RuntimeFrameSchema.safeParse(frame).success).toBe(true);
    expect(frame.scene.entities.find(e => e.id === 'marker')).toMatchObject({ physics: group });
    expect(frame.scene.entities.find(e => e.id === 'performer')).toMatchObject({ physics: character });
    expect(s.probePhysics()).toStrictEqual({ ...physicsProbeOff(), engine: 'loading' });
});
// Physics slice 2 R26: a session whose stage is off.
it('gives the off probe of a session without a physical prop', async () => {
    const s = createSession(makeSmokeScene(), 'props-test');
    const off = { engine: 'off', error: null, loadMs: null, props: 0, characterBodies: 0, reacting: [], steps: 0, stageMs: null, resets: 0, skipped: [] };
    expect(s.probePhysics()).toStrictEqual(off);
    expect(PhysicsProbeSchema.safeParse(s.probePhysics()).success).toBe(true);
    expect(SESSION_METHODS).toContain('physicsProbe');
    expect(isSessionMethod('physicsProbe')).toBe(true);
    expect(await sessionApi(s).physicsProbe({})).toStrictEqual({ ok: true, data: off });
});
