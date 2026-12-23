import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { makeSmokeScene, type AssetRecord, type AvatarRig, type SceneEntity, type SceneView, type Vec3 } from '@opensekai/contracts';
import type { BodyState, PhysicsEngine } from '../src/physics/engine';
import { LAUNCH_MIN_DISTANCE, LAUNCH_PROBLEMS, launchBodies, launchProblem, launchTarget, launchVelocity, type LaunchBody, type LaunchPropEffect } from '../src/physics/launch';
import { compileBlueprint, isLaunchEffect, isSceneEffect, runFlow } from '../src/blueprint';
import { emptyState } from '../src/blueprint-eval';
import { createSession, type Session } from '../src/session';

const G = 9.81;
const length = (v: Vec3) => Math.hypot(...v);
// The place of a point that starts at `from` with the velocity, after `time` seconds without air.
const after = (from: Vec3, velocity: Vec3, time: number): Vec3 => [from[0] + velocity[0] * time, from[1] + velocity[1] * time - G * time * time / 2, from[2] + velocity[2] * time];
// The place of the point when it has gone the horizontal distance to the target.
const arrival = (from: Vec3, to: Vec3, velocity: Vec3): Vec3 => after(from, velocity, Math.hypot(to[0] - from[0], to[2] - from[2]) / Math.hypot(velocity[0], velocity[2]));
const near = (a: Vec3, b: Vec3) => a.forEach((value, axis) => expect(value).toBeCloseTo(b[axis]!, 9));
const angle = (v: Vec3) => Math.atan2(v[1], Math.hypot(v[0], v[2])) * 180 / Math.PI;

// Physics slice 4 R14: the arc of Launch Prop.
it('throws on the low arc to a target at the same height, higher, and lower', () => {
    const from: Vec3 = [1, 0.5, -2];
    for (const to of [[4, 0.5, 2], [3, 1.9, 0], [-3, 0.1, 1]] as Vec3[]) {
        const velocity = launchVelocity(from, to, 8, G);
        expect(length(velocity)).toBeCloseTo(8, 9);
        near(arrival(from, to, velocity), to);
        // Two arcs reach each of these targets. The low one is below 45 degrees, and the high one is above.
        expect(angle(velocity)).toBeLessThan(45);
    }
    // The low arc to a target at the same height is below 45 degrees, and it goes up.
    expect(angle(launchVelocity([0, 1, 0], [3, 1, 0], 8, G))).toBeGreaterThan(0);
});

it('throws at 45 degrees at the largest range, and straight beyond it', () => {
    const range = 8 * 8 / G;
    const far = launchVelocity([0, 0, 0], [0, 0, range], 8, G);
    expect(angle(far)).toBeCloseTo(45, 4);
    near(arrival([0, 0, 0], [0, 0, range], far), [0, 0, range]);
    near(launchVelocity([0, 0, 0], [0, 0, range + 0.01], 8, G), [0, 0, 8]);
});

it('throws straight at the target when the speed is too low for the distance', () => {
    const velocity = launchVelocity([0, 1, 0], [3, 5, 4], 2, G);
    const direction = Math.hypot(3, 4, 4);
    near(velocity, [3 / direction * 2, 4 / direction * 2, 4 / direction * 2]);
});

it('throws straight up or down for a target above or below the start point', () => {
    near(launchVelocity([1, 0, 1], [1, 2, 1], 8, G), [0, 8, 0]);
    near(launchVelocity([1, 3, 1], [1, 2, 1], 8, G), [0, -8, 0]);
    // A horizontal distance below the limit is a vertical throw.
    const almost = launchVelocity([0, 0, 0], [LAUNCH_MIN_DISTANCE / 2, 1, 0], 8, G);
    expect(length(almost)).toBeCloseTo(8, 9);
    expect(almost[1]).toBeCloseTo(8, 6);
});

it('gives no velocity when the start point is the target, and a straight throw without gravity', () => {
    expect(launchVelocity([1, 2, 3], [1, 2, 3], 8, G)).toEqual([0, 0, 0]);
    near(launchVelocity([0, 0, 0], [3, 0, 4], 10, 0), [6, 0, 8]);
});

// R10: the check of a launch against the scene, the state of the stage, and the plan of the last frame.
const transform = { position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } as SceneEntity['transform'];
const mesh = (id: string, physics?: object): SceneEntity => ({ id, name: id, visible: true, transform, kind: 'mesh', source: { kind: 'box' }, ...(physics ? { physics } : {}) }) as SceneEntity;
const dynamic = { body: 'dynamic', shape: 'sphere', mass: 1, bounce: 0.3, friction: 0.5 };
const effect = (extra: Partial<LaunchPropEffect> = {}): LaunchPropEffect => ({ kind: 'launchProp', entityId: 'ball', avatarId: 'performer', bone: 'head', speed: 8, nodeId: 'throw', ...extra });
const sceneWith = (...entities: SceneEntity[]): SceneView => { const scene = makeSmokeScene(); scene.entities.push(...entities); return scene; };
// The body of a prop has the ID of the prop. The body of a bone has the entity ID, a colon, and the bone name.
const bodies = (...ids: string[]): LaunchBody[] => ids.map(id => { const [entityId, bone] = id.split(':'); return bone === undefined ? { id, entityId: id, class: 'prop' } : { id, entityId: entityId!, class: 'character', bone }; });
const CHARACTER = ['performer:hips', 'performer:spine', 'performer:chest', 'performer:head'];
const ready = (ids: string[], skipped: { entityId: string }[] = []) => ({ engine: 'ready' as const, plan: { bodies: bodies(...ids), skipped } });

it('accepts a launch of a Dynamic prop at a character with a body for the bone', () => {
    const scene = sceneWith(mesh('ball', dynamic));
    for (const bone of ['head', 'chest', 'hips'] as const) expect(launchProblem({ scene, effect: effect({ bone }), ...ready(['ball', ...CHARACTER]) })).toBeNull();
});

it('gives the message of each launch that cannot work', () => {
    const scene = sceneWith(mesh('ball', dynamic), mesh('shelf', { ...dynamic, body: 'fixed' }), mesh('plain'));
    const all = ready(['ball', 'shelf', ...CHARACTER]);
    expect(launchProblem({ scene, effect: effect({ entityId: 'gone' }), ...all })).toBe('Prop not found');
    // A character is not a prop, and a prop is not a character.
    expect(launchProblem({ scene, effect: effect({ entityId: 'performer' }), ...all })).toBe('Prop not found');
    expect(launchProblem({ scene, effect: effect({ avatarId: 'gone' }), ...all })).toBe('Character not found');
    expect(launchProblem({ scene, effect: effect({ avatarId: 'ball' }), ...all })).toBe('Character not found');
    expect(launchProblem({ scene, effect: effect({ entityId: 'shelf' }), ...all })).toBe('Prop is not Dynamic');
    expect(launchProblem({ scene, effect: effect({ entityId: 'plain' }), ...all })).toBe('Prop is not Dynamic');
    for (const engine of ['off', 'loading', 'failed', 'stopped'] as const) expect(launchProblem({ scene, effect: effect(), engine, plan: all.plan })).toBe('Physics is not ready');
    expect(launchProblem({ scene, effect: effect(), ...ready(CHARACTER, [{ entityId: 'ball' }]) })).toBe('Prop has no physics body');
    expect(launchProblem({ scene, effect: effect(), ...ready(CHARACTER) })).toBe('Prop has no physics body');
    expect(launchProblem({ scene, effect: effect(), ...ready(['ball']) })).toBe('Character has no physics bodies');
    // The character has bodies, but none for the bone.
    expect(launchProblem({ scene, effect: effect({ bone: 'head' }), ...ready(['ball', 'performer:hips', 'performer:spine']) })).toBe('Character has no physics bodies');
    expect(Object.values(LAUNCH_PROBLEMS)).toEqual(['Prop not found', 'Character not found', 'Prop is not Dynamic', 'Physics is not ready', 'Prop has no physics body', 'Character has no physics bodies']);
});

it('aims Chest at the spine body of a rig without a chest (V3)', () => {
    const target = (bone: 'head' | 'chest' | 'hips', ...ids: string[]) => launchTarget(bodies(...ids), 'performer', bone)?.id;
    expect(target('chest', ...CHARACTER)).toBe('performer:chest');
    expect(target('chest', 'performer:hips', 'performer:spine', 'performer:head')).toBe('performer:spine');
    expect(target('chest', 'performer:hips', 'performer:head')).toBeUndefined();
    expect(target('head', ...CHARACTER)).toBe('performer:head');
    expect(target('hips', ...CHARACTER)).toBe('performer:hips');
    // Only Chest has a second body, and the body of another character is not a target.
    expect(target('head', 'performer:spine')).toBeUndefined();
    expect(target('head', 'guest:head')).toBeUndefined();
    const scene = sceneWith(mesh('ball', dynamic));
    expect(launchProblem({ scene, effect: effect({ bone: 'chest' }), ...ready(['ball', 'performer:hips', 'performer:spine', 'performer:head']) })).toBeNull();
});

it('finds the two bodies of a launch by the entity and the bone, also when a body ID has colons at its end', () => {
    // A prop with the ID `performer:head` takes that body ID, so the head body of the character has a colon more (slice 3 R4).
    const scene = sceneWith(mesh('performer:head', dynamic));
    const plan = { bodies: [{ id: 'performer:head', entityId: 'performer:head', class: 'prop' }, { id: 'performer:head:', entityId: 'performer', class: 'character', bone: 'head' }] as LaunchBody[], skipped: [] };
    expect(launchBodies({ scene, effect: effect({ entityId: 'performer:head' }), engine: 'ready', plan })).toEqual({ ok: true, prop: plan.bodies[0], target: plan.bodies[1] });
    // A character body is not the body of a prop.
    expect(launchBodies({ scene, effect: effect({ entityId: 'performer:head' }), engine: 'ready', plan: { ...plan, bodies: [plan.bodies[1]!] } })).toEqual({ ok: false, problem: 'Prop has no physics body' });
});

// R10: the node emits one effect.
const at = { x: 0, y: 0 };
const node = (id: string, type: string, settings: object = {}) => ({ id, version: 1, type, settings, position: at });
const wire = (id: string, sourceNodeId: string, sourcePort: string, targetNodeId: string, targetPort: string) => ({ id, sourceNodeId, sourcePort, targetNodeId, targetPort });
const launch = (id: string, settings: object = {}) => node(id, 'prop.launch', { entityId: 'ball', avatarId: 'performer', bone: 'head', speed: 8, ...settings });
const graph = (nodes: unknown[], connections: unknown[]) => ({ schemaVersion: 1, id: 'g', name: 'g', enabled: true, variables: [], nodes, connections });

it('emits one launch effect with the node ID, as one effect of the budget', () => {
    const compiled = compileBlueprint(graph([node('go', 'event.manual'), launch('throw', { bone: 'chest', speed: 12 }), launch('again')], [wire('a', 'go', 'flow', 'throw', 'flow'), wire('b', 'throw', 'exit', 'again', 'flow')]));
    if (!compiled.ok) throw new Error(compiled.error.message);
    const run = runFlow(compiled.data, { nodeId: 'go', port: 'flow' }, emptyState(), { visits: 16, effects: 2 }, 0);
    if (!run.ok) throw new Error(run.error.message);
    expect(run.data.effects).toEqual([
        { kind: 'launchProp', entityId: 'ball', avatarId: 'performer', bone: 'chest', speed: 12, nodeId: 'throw' },
        { kind: 'launchProp', entityId: 'ball', avatarId: 'performer', bone: 'head', speed: 8, nodeId: 'again' },
    ]);
    expect(run.data.effects.every(isLaunchEffect)).toBe(true);
    // A launch changes no saved value, so it is not a scene effect.
    expect(run.data.effects.some(isSceneEffect)).toBe(false);
    const short = runFlow(compiled.data, { nodeId: 'go', port: 'flow' }, emptyState(), { visits: 16, effects: 1 }, 0);
    expect(short).toMatchObject({ ok: false, error: { message: 'Blueprint run exceeded its operation limit', ids: ['again'] } });
});

// R10, R11, R15, R16: the launch through the session. The engine is a stub of the engine interface: a body stays at its place, and
// the world records each velocity that it gets. The character is `performer` of the smoke scene, with the VRM 1 rig of the skeleton vectors.
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
const RECORD: AssetRecord = { id: 'fixture_vrm_1', format: 'vrm', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'hero', expressions: [], rig: vectors.models.vrm1!.rig, bounds: { min: [-0.7, 0, -0.2], max: [0.7, 1.63, 0.15] } };
const TICK = 1000 / 60;
function stubEngine() {
    const velocities: { id: string; linear: Vec3; angular: Vec3 }[] = [];
    const engine: PhysicsEngine = {
        createWorld() {
            const states = new Map<string, BodyState>();
            return {
                setBodies(specs) {
                    for (const id of [...states.keys()]) if (!specs.some(spec => spec.id === id)) states.delete(id);
                    for (const spec of specs) if (!states.has(spec.id)) states.set(spec.id, { position: spec.position, rotation: spec.rotation, linear: [0, 0, 0], angular: [0, 0, 0], mass: spec.mass });
                },
                place(id, position, rotation) { const state = states.get(id); if (state) states.set(id, { ...state, position, rotation }); },
                setTarget() {},
                setVelocity(id, linear, angular) { velocities.push({ id, linear, angular }); },
                step() {},
                read: id => states.get(id) ?? null,
                free() {},
                setKind() {}, setJoints() {}, applyImpulse() {}, contacts: () => [],
            };
        },
    };
    return { engine, velocities };
}
// A prop with a model that the session has no record for: the plan skips it.
const lost = { ...mesh('lost', dynamic), source: { kind: 'asset', assetId: 'asset_none' } } as SceneEntity;
// A second character without a model: it has no bodies.
const guestOf = (scene: SceneView) => ({ ...scene.entities.find(entity => entity.kind === 'avatar')!, id: 'guest', name: 'guest', assetId: null }) as SceneEntity;
function launchSession() {
    const scene = sceneWith(mesh('ball', dynamic), mesh('shelf', { ...dynamic, body: 'fixed' }), mesh('plain'), lost);
    scene.entities.push(guestOf(scene));
    const stub = stubEngine();
    const session = createSession(scene, 'launch', [RECORD], { loadPhysicsEngine: () => Promise.resolve(stub.engine) });
    let batch = 0, tick = 0;
    const next = () => session.advance(++tick * TICK);
    // One graph: a manual event, a node that hides the ball, and the launch nodes in a row.
    const load = (...launches: unknown[]) => {
        const ids = ['go', 'hide', ...launches.map(item => (item as { id: string }).id)];
        const wires = ids.slice(1).map((id, i) => wire(`w${i}`, ids[i]!, i === 0 ? 'flow' : 'exit', id, 'flow'));
        const loaded = session.editBlueprints({ clientId: 't', batchId: `b${++batch}`, ops: [{ kind: 'replaceAll', graphs: [graph([node('go', 'event.manual'), node('hide', 'scene.setVisibility', { entityId: 'plain' }), ...launches], wires)] }] } as never);
        if (!loaded.ok) throw new Error(loaded.error.message);
    };
    const untilReady = async () => { next(); await Promise.resolve(); await Promise.resolve(); next(); expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 2, characterBodies: 17 }); };
    const hidden = () => !session.inspect().entities.find(entity => entity.id === 'plain')!.visible;
    return { session, scene, next, load, untilReady, hidden, ...stub };
}
const errorsOf = (session: Session) => session.inspectBlueprints().errors;

it('fails a run with the message of the launch check and the node ID, and applies no effect and no launch of that run', async () => {
    const h = launchSession(), { session } = h;
    const fails = (message: string, settings: object) => {
        h.load(launch('throw', settings));
        const revision = session.inspect().revision;
        expect(session.runBlueprint('g', 'go'), message).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', message, ids: ['throw'] } });
        expect(session.inspect().revision).toBe(revision);
        expect(h.hidden()).toBe(false);
        expect(errorsOf(session)).toMatchObject([{ graphId: 'g', kind: 'runtime', error: { message, ids: ['throw'] } }]);
    };
    // V5: before the first frame of the stage, and while the engine loads.
    fails('Physics is not ready', {});
    h.next();
    expect(session.probePhysics().engine).toBe('loading');
    fails('Physics is not ready', {});
    await h.untilReady();
    fails('Prop not found', { entityId: 'gone' });
    fails('Prop not found', { entityId: 'performer' });
    fails('Character not found', { avatarId: 'gone' });
    fails('Character not found', { avatarId: 'shelf' });
    fails('Prop is not Dynamic', { entityId: 'shelf' });
    fails('Prop is not Dynamic', { entityId: 'plain' });
    fails('Prop has no physics body', { entityId: 'lost' });
    fails('Character has no physics bodies', { avatarId: 'guest' });
    // The second launch of a run fails the run: the first one does not go to the stage.
    h.load(launch('first'), launch('throw', { entityId: 'shelf' }));
    expect(session.runBlueprint('g', 'go')).toMatchObject({ ok: false, error: { message: 'Prop is not Dynamic', ids: ['throw'] } });
    h.next();
    h.next();
    expect(h.velocities).toEqual([]);
    expect(h.hidden()).toBe(false);
});

it('accepts a launch and gives it to the next frame of the stage one time: the last launch of a prop applies, and no saved value changes', async () => {
    const h = launchSession(), { session } = h;
    await h.untilReady();
    h.load(launch('throw'), launch('again', { bone: 'hips', speed: 12 }));
    expect(session.runBlueprint('g', 'go')).toMatchObject({ ok: true });
    // The other effect of the run applied, and the launch waits for the frame.
    expect(h.hidden()).toBe(true);
    expect(h.velocities).toEqual([]);
    const saved = session.inspect();
    const frame = h.next();
    // V4: one launch for the prop, from the last node.
    expect(h.velocities.length).toBe(1);
    expect(h.velocities[0]).toMatchObject({ id: 'ball', angular: [0, 0, 0] });
    expect(Math.hypot(...h.velocities[0]!.linear)).toBeCloseTo(12, 9);
    // R16: the saved scene, the revision, and the input transform of the prop are as before.
    expect(session.inspect()).toStrictEqual(saved);
    expect(frame.scene.entities.find(entity => entity.id === 'ball')!.transform).toEqual(transform);
    h.next();
    expect(h.velocities.length).toBe(1);
    expect(errorsOf(session)).toEqual([]);
    // R11: a scene replace drops a launch that waits.
    expect(session.runBlueprint('g', 'go').ok).toBe(true);
    expect(session.replaceScene(h.scene, session.inspect().revision).ok).toBe(true);
    h.next();
    h.next();
    expect(session.probePhysics()).toMatchObject({ engine: 'ready', characterBodies: 17 });
    expect(h.velocities.length).toBe(1);
    expect(errorsOf(session)).toEqual([]);
});

it('records the error of a launch that the stage dropped for its graph, and the frame continues (R15)', async () => {
    const h = launchSession(), { session } = h;
    await h.untilReady();
    h.load(launch('throw'));
    expect(session.runBlueprint('g', 'go').ok).toBe(true);
    // After the run and before the frame, a patch takes the Body from the prop.
    expect(session.applyPatch({ sceneId: 'scene_smoke', expectedRevision: session.inspect().revision, operations: [{ kind: 'setMeshPhysics', entityId: 'ball', physics: null }] } as never).ok).toBe(true);
    const frame = h.next();
    expect(frame.scene.entities.find(entity => entity.id === 'ball')!.transform).toEqual(transform);
    expect(h.velocities).toEqual([]);
    expect(errorsOf(session)).toMatchObject([{ graphId: 'g', kind: 'runtime', error: { code: 'INVALID_INPUT', message: 'Prop is not Dynamic', ids: ['throw'] } }]);
    // The stage does not try the launch again.
    expect(session.applyPatch({ sceneId: 'scene_smoke', expectedRevision: session.inspect().revision, operations: [{ kind: 'setMeshPhysics', entityId: 'ball', physics: dynamic }] } as never).ok).toBe(true);
    h.next();
    h.next();
    expect(h.velocities).toEqual([]);
    // The next run that applies removes the error.
    expect(session.runBlueprint('g', 'go').ok).toBe(true);
    expect(errorsOf(session)).toEqual([]);
    h.next();
    expect(h.velocities.length).toBe(1);
});
