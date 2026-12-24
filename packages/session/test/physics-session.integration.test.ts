import { expect, it } from 'vitest';
import { makeSmokeScene, PhysicsProbeSchema, physicsProbeOff, RuntimeFrameSchema, type MeshPhysics, type RuntimeFrame, type SceneEntity, type Vec3 } from '@opensekai/contracts';
import { createSession, type Session } from '../src/session';
import { sessionApi } from '../src/session-api';

// Boundary: the session API with the real Rapier WASM module in Node, loaded by the default loader of the stage (physics slice 2 R11, R25 to R27).
const TICK = 1000 / 60;
const group = (physics: Partial<MeshPhysics> = {}): MeshPhysics => ({ body: 'dynamic', shape: 'box', mass: 1, bounce: 0, friction: 0.5, ...physics });
const prop = (id: string, position: Vec3, physics?: MeshPhysics, scale: Vec3 = [1, 1, 1]): SceneEntity => ({ id, name: id, visible: true, transform: { position, rotation: [0, 0, 0, 1], scale }, kind: 'mesh', source: { kind: 'box' }, ...(physics ? { physics } : {}) });
const patch = (session: Session, operations: unknown[]) => session.applyPatch({ sceneId: 'scene_smoke', expectedRevision: session.inspect().revision, operations } as never);
const place = (frame: RuntimeFrame, id: string) => frame.scene.entities.find(entity => entity.id === id)!.transform;
// A clock of whole ticks for one session.
function clockOf(session: Session) {
    let tick = 0;
    const next = (ticks = 1) => { tick += ticks; return session.advance(tick * TICK); };
    const untilReady = async () => {
        for (let tries = 0; tries < 500 && session.probePhysics().engine !== 'ready'; tries++) { await new Promise(resolve => setTimeout(resolve, 10)); next(); }
        expect(session.probePhysics().engine).toBe('ready');
    };
    return { next, untilReady };
}

it('a patch makes a prop Dynamic, the frames show it fall and rest, and the saved scene does not change (session API and Rapier WASM boundary)', async () => {
    const session = createSession(makeSmokeScene(), 'physics');
    const clock = clockOf(session);
    expect(patch(session, [{ kind: 'createEntity', entity: prop('crate', [0, 3, 0]) }])).toEqual({ ok: true, data: { revision: 1 } });
    expect(place(clock.next(), 'crate').position).toEqual([0, 3, 0]);
    expect(session.probePhysics()).toStrictEqual(physicsProbeOff());
    expect(patch(session, [{ kind: 'setMeshPhysics', entityId: 'crate', physics: group() }])).toEqual({ ok: true, data: { revision: 2 } });
    // The frames pass unchanged while the engine loads.
    expect(place(clock.next(), 'crate').position).toEqual([0, 3, 0]);
    expect(session.probePhysics().engine).toBe('loading');
    await clock.untilReady();
    const saved = session.inspect();
    const heights: number[] = [];
    for (let i = 0; i < 180; i++) {
        const frame = clock.next();
        expect(RuntimeFrameSchema.safeParse(frame).success).toBe(true);
        heights.push(place(frame, 'crate').position[1]);
    }
    expect(heights[0]).toBeLessThan(3);
    for (let i = 1; i < 30; i++) expect(heights[i]).toBeLessThan(heights[i - 1]!);
    expect(heights.at(-1)).toBeCloseTo(0.5, 2);
    // Only the place of the prop is from the stage: the scale and the group are the input values.
    const last = clock.next();
    expect(place(last, 'crate').scale).toEqual([1, 1, 1]);
    expect(last.scene.entities.find(entity => entity.id === 'crate')).toMatchObject({ physics: group(), visible: true });
    expect(last.scene.revision).toBe(2);
    expect(JSON.stringify(last)).not.toMatch(/velocity|contact|linear|angular/);
    // The saved scene, the revision, and the overrides are as before: the prop is at its saved place there.
    expect(session.inspect()).toStrictEqual(saved);
    expect(session.inspect().entities.find(entity => entity.id === 'crate')!.transform.position).toEqual([0, 3, 0]);
    const probe = session.probePhysics();
    expect(PhysicsProbeSchema.safeParse(probe).success).toBe(true);
    // The session has no record for the model of the character of the smoke scene, so the plan skips it (slice 3 R2).
    expect(probe).toMatchObject({ engine: 'ready', error: null, props: 1, characterBodies: 0, steps: 1, resets: 0, skipped: [{ entityId: 'performer', reason: 'noModel' }] });
    expect(probe.loadMs).toBeGreaterThan(0);
    expect(probe.stageMs!.mean).toBeGreaterThan(0);
    expect(await sessionApi(session).physicsProbe({})).toStrictEqual({ ok: true, data: session.probePhysics() });
});

it('a transform patch puts a Dynamic prop at its new place, and a Fixed prop that a patch moves pushes it (session API and Rapier WASM boundary)', async () => {
    const scene = makeSmokeScene();
    scene.entities.push(prop('crate', [0, 0.2, 0], group(), [0.4, 0.4, 0.4]), prop('pusher', [-2, 0.5, 0], group({ body: 'fixed' })));
    const session = createSession(scene, 'physics');
    const clock = clockOf(session);
    clock.next();
    await clock.untilReady();
    for (let i = 0; i < 30; i++) clock.next();
    expect(patch(session, [{ kind: 'setTransform', entityId: 'crate', transform: { position: [0, 2, 0], rotation: [0, 0, 0, 1], scale: [0.4, 0.4, 0.4] } }]).ok).toBe(true);
    const lifted = place(clock.next(), 'crate').position[1];
    expect(lifted).toBeLessThan(2);
    expect(lifted).toBeGreaterThan(1.9);
    for (let i = 0; i < 120; i++) clock.next();
    expect(place(clock.next(), 'crate').position[1]).toBeCloseTo(0.2, 2);
    // The pusher goes 3 m in 1 s, 5 cm in each tick, through the place of the crate.
    for (let i = 1; i <= 60; i++) {
        expect(patch(session, [{ kind: 'setTransform', entityId: 'pusher', transform: { position: [-2 + 3 * i / 60, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } }]).ok).toBe(true);
        clock.next();
    }
    const frame = clock.next();
    expect(place(frame, 'pusher').position).toEqual([1, 0.5, 0]);
    expect(place(frame, 'crate').position[0]).toBeGreaterThan(1.6);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 2, resets: 0 });
});

// Slice 2 V11 and V12. Before these rules, the same patch threw the crate up at 18.8 m/s.
it('a Fixed prop that one patch raises by 0.3 m under a prop at rest does not throw it (session API and Rapier WASM boundary)', async () => {
    const scene = makeSmokeScene();
    // The shelf is 1 m high with its top at 1 m. The crate of 0.4 m rests on it with its centre at 1.2 m.
    scene.entities.push(prop('shelf', [0, 0.5, 0], group({ body: 'fixed' }), [2, 1, 2]), prop('crate', [0, 1.2, 0], group(), [0.4, 0.4, 0.4]));
    const session = createSession(scene, 'physics');
    const clock = clockOf(session);
    clock.next();
    await clock.untilReady();
    for (let i = 0; i < 120; i++) clock.next();
    let last = place(clock.next(), 'crate').position;
    expect(last[1]).toBeCloseTo(1.2, 2);
    expect(patch(session, [{ kind: 'setTransform', entityId: 'shelf', transform: { position: [0, 0.8, 0], rotation: [0, 0, 0, 1], scale: [2, 1, 2] } }]).ok).toBe(true);
    let fastest = 0, highest = 0;
    for (let i = 0; i < 240; i++) {
        const next = place(clock.next(), 'crate').position;
        fastest = Math.max(fastest, Math.hypot(next[0] - last[0], next[1] - last[1], next[2] - last[2]) * 60);
        highest = Math.max(highest, next[1]);
        last = next;
    }
    // The top of the shelf is at 1.3 m: the engine moves the crate out of the shelf, and the crate rests on it.
    // Measured: the largest speed is 2.3 m/s, the crate does not go above its rest place, and it goes 3.4 cm to the side.
    expect(fastest).toBeLessThan(4);
    expect(highest).toBeLessThan(1.52);
    expect(last[1]).toBeCloseTo(1.5, 2);
    expect(Math.hypot(last[0], last[2])).toBeLessThan(0.1);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 2, resets: 0 });
});

it('a scene replace makes a new world with the props at their saved places (session API and Rapier WASM boundary)', async () => {
    const scene = makeSmokeScene();
    scene.entities.push(prop('crate', [0, 3, 0], group()));
    const session = createSession(scene, 'physics');
    const clock = clockOf(session);
    clock.next();
    await clock.untilReady();
    for (let i = 0; i < 120; i++) clock.next();
    expect(place(clock.next(), 'crate').position[1]).toBeCloseTo(0.5, 2);
    expect(session.replaceScene(scene, session.inspect().revision).ok).toBe(true);
    expect(session.probePhysics()).toMatchObject({ engine: 'off', props: 0, stageMs: null });
    const first = place(clock.next(), 'crate').position[1];
    expect(first).toBeLessThan(3);
    expect(first).toBeGreaterThan(2.99);
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 1, resets: 0 });
});

it('a failed load gives failed, and the frames show the props at their saved places (session API boundary)', async () => {
    const scene = makeSmokeScene();
    scene.entities.push(prop('crate', [0, 3, 0], group()));
    let loads = 0;
    const session = createSession(scene, 'physics', [], { loadPhysicsEngine: () => { loads += 1; return Promise.reject(new Error('The module did not start')); } });
    const clock = clockOf(session);
    expect(place(clock.next(), 'crate').position).toEqual([0, 3, 0]);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(session.probePhysics()).toStrictEqual({ ...physicsProbeOff(), engine: 'failed', error: 'The module did not start', skipped: [{ entityId: 'performer', reason: 'noModel' }] });
    for (let i = 0; i < 10; i++) expect(place(clock.next(), 'crate').position).toEqual([0, 3, 0]);
    expect(loads).toBe(1);
    expect(PhysicsProbeSchema.safeParse(session.probePhysics()).success).toBe(true);
});
