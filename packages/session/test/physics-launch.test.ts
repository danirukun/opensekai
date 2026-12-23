import { expect, it } from 'vitest';
import { makeSmokeScene, type SceneEntity, type SceneView, type Vec3 } from '@opensekai/contracts';
import { LAUNCH_MIN_DISTANCE, LAUNCH_PROBLEMS, launchProblem, launchTargetId, launchVelocity, type LaunchPropEffect } from '../src/physics/launch';
import { compileBlueprint, isLaunchEffect, isSceneEffect, runFlow } from '../src/blueprint';
import { emptyState } from '../src/blueprint-eval';
import { createSession } from '../src/session';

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
const bodies = (...ids: string[]) => ids.map(id => ({ id }));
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
    const has = (ids: string[]) => (id: string) => ids.includes(id);
    expect(launchTargetId('performer', 'chest', has(CHARACTER))).toBe('performer:chest');
    expect(launchTargetId('performer', 'chest', has(['performer:hips', 'performer:spine', 'performer:head']))).toBe('performer:spine');
    expect(launchTargetId('performer', 'chest', has(['performer:hips', 'performer:head']))).toBeNull();
    expect(launchTargetId('performer', 'head', has(CHARACTER))).toBe('performer:head');
    expect(launchTargetId('performer', 'hips', has(CHARACTER))).toBe('performer:hips');
    // Only Chest has a second body.
    expect(launchTargetId('performer', 'head', has(['performer:spine']))).toBeNull();
    const scene = sceneWith(mesh('ball', dynamic));
    expect(launchProblem({ scene, effect: effect({ bone: 'chest' }), ...ready(['ball', 'performer:hips', 'performer:spine', 'performer:head']) })).toBeNull();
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

// Part A of the node: the stage has no launch step yet. A launch fails the run, and no effect of the run applies.
it('fails a run with a launch with "Physics is not ready" and the node ID, and applies no effect of that run', () => {
    const session = createSession(sceneWith(mesh('ball', dynamic)), 'launch');
    session.advance(0);
    const hide = node('hide', 'scene.setVisibility', { entityId: 'ball' });
    const loaded = session.editBlueprints({ clientId: 't', batchId: 'b', ops: [{ kind: 'replaceAll', graphs: [graph([node('go', 'event.manual'), hide, launch('throw')], [wire('a', 'go', 'flow', 'hide', 'flow'), wire('b', 'hide', 'exit', 'throw', 'flow')])] }] } as never);
    if (!loaded.ok) throw new Error(loaded.error.message);
    const revision = session.inspect().revision;
    expect(session.runBlueprint('g', 'go')).toMatchObject({ ok: false, error: { message: 'Physics is not ready', ids: ['throw'] } });
    expect(session.inspect().revision).toBe(revision);
    expect(session.inspect().entities.find(entity => entity.id === 'ball')!.visible).toBe(true);
    expect(session.inspectBlueprints().errors).toMatchObject([{ graphId: 'g', kind: 'runtime', error: { message: 'Physics is not ready', ids: ['throw'] } }]);
});
