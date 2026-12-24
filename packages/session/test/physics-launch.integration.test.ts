import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { makeSmokeScene, type AssetRecord, type AvatarRig, type LaunchBone, type RuntimeFrame, type SceneEntity, type SceneView, type Vec3 } from '@opensekai/contracts';
import { bodyOfBone, planBodies } from '../src/physics/plan';
import { createSession, type Session } from '../src/session';

// Boundary: the session API with the real Rapier WASM module in Node, loaded by the default loader of the stage (physics slice 4 R10 to R16).
// A graph run with Launch Prop throws a ball at a character. The character is `performer` of the smoke scene at the scene origin, with the
// VRM 1 rig of the skeleton vectors in its rest pose: its head bone is at 1.43 m and its arms are held out along X.
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
const RECORD: AssetRecord = { id: 'fixture_vrm_1', format: 'vrm', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'hero', expressions: [], rig: vectors.models.vrm1!.rig, bounds: { min: [-0.7, 0, -0.2], max: [0.7, 1.63, 0.15] } };
const record = (id: string) => id === RECORD.id ? RECORD : undefined;
const TICK = 1000 / 60, RADIUS = 0.1;
// The ball starts 2.5 m in front of the character, between the heights of its hips and its head.
const START: Vec3 = [0, 1.2, 2.5];
const ball: SceneEntity = { id: 'ball', name: 'ball', visible: true, transform: { position: START, rotation: [0, 0, 0, 1], scale: [2 * RADIUS, 2 * RADIUS, 2 * RADIUS] }, kind: 'mesh', source: { kind: 'box' }, physics: { body: 'dynamic', shape: 'sphere', mass: 1, bounce: 0.5, friction: 0.5 } };
const sceneOf = (): SceneView => {
    const scene = makeSmokeScene();
    scene.entities = [...scene.entities.map(entity => entity.kind === 'avatar' ? { ...entity, visible: true, transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } } as SceneEntity : entity), ball];
    return scene;
};
const graph = (bone: LaunchBone, speed: number) => ({
    schemaVersion: 1, id: 'g', name: 'g', enabled: true, variables: [],
    nodes: [{ id: 'go', version: 1, type: 'event.manual', settings: {}, position: { x: 0, y: 0 } }, { id: 'throw', version: 1, type: 'prop.launch', settings: { entityId: 'ball', avatarId: 'performer', bone, speed }, position: { x: 0, y: 0 } }],
    connections: [{ id: 'a', sourceNodeId: 'go', sourcePort: 'flow', targetNodeId: 'throw', targetPort: 'flow' }],
});
const placeOf = (frame: RuntimeFrame): Vec3 => frame.scene.entities.find(entity => entity.id === 'ball')!.transform.position;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
async function readySession() {
    const session: Session = createSession(sceneOf(), 'launch', [RECORD]);
    let tick = 0, batch = 0;
    const next = () => session.advance(++tick * TICK);
    next();
    for (let tries = 0; tries < 500 && session.probePhysics().engine !== 'ready'; tries++) { await new Promise(resolve => setTimeout(resolve, 10)); next(); }
    const load = (bone: LaunchBone, speed: number) => {
        const loaded = session.editBlueprints({ clientId: 't', batchId: `b${++batch}`, ops: [{ kind: 'replaceAll', graphs: [graph(bone, speed)] }] } as never);
        if (!loaded.ok) throw new Error(loaded.error.message);
    };
    return { session, next, load };
}

it('a graph run with Launch Prop puts the prop at its input transform and throws it in an arc to the body of the bone, and the prop hits that body (session API and Rapier WASM boundary)', async () => {
    const { session, next, load } = await readySession();
    // The ball fell to the floor in the frames before the launch.
    for (let i = 0; i < 120; i++) next();
    for (const bone of ['head', 'chest', 'hips'] as const) {
        const rest = next();
        expect(placeOf(rest)[1]).toBeLessThan(0.5);
        expect(session.probePhysics()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, resets: 0 });
        const target = bodyOfBone(planBodies(rest.scene, record, rest.avatarPoses ?? []).bodies, 'performer', bone)!;
        const centre: Vec3 = [target.position[0] + target.offset[0], target.position[1] + target.offset[1], target.position[2] + target.offset[2]];
        const reach = RADIUS + (target.shape.kind === 'box' ? 0 : target.shape.radius);
        load(bone, 8);
        const saved = session.inspect();
        expect(session.runBlueprint('g', 'go')).toMatchObject({ ok: true });
        // The first frame after the run: the ball is at its input transform plus one step of 8 m/s.
        let last = placeOf(next());
        expect(distance(last, START)).toBeGreaterThan(0.1);
        expect(distance(last, START)).toBeLessThan(8 / 60 + 0.01);
        let nearest = distance(last, centre), back = false, highest = last[1], hit = 0;
        for (let i = 0; i < 90; i++) {
            const now = placeOf(next());
            if (distance(now, centre) < nearest) { nearest = distance(now, centre); hit = i; }
            // The ball goes toward the character along -Z. After the hit it comes back.
            if (now[2] > last[2] && distance(now, centre) < reach + 0.3) back = true;
            highest = Math.max(highest, now[1]);
            last = now;
        }
        // The ball touches the body: the smallest distance of the two centres is the sum of the radii. Measured for Head, Chest, and
        // Hips: 0.185 m, 0.216 m, and 0.215 m, with the sums 0.185 m, 0.216 m, and 0.212 m, 18 or 19 ticks after the run.
        expect(nearest, bone).toBeLessThan(reach + 0.02);
        expect(nearest, bone).toBeGreaterThan(reach - 0.03);
        expect(hit, bone).toBeLessThan(30);
        expect(back, bone).toBe(true);
        // The throw is an arc: the ball goes above its start height, also to a target that is lower.
        expect(highest, bone).toBeGreaterThan(START[1] + 0.02);
        // R16: no saved value and no revision changed, and the graph has no error.
        expect(session.inspect()).toStrictEqual(saved);
        expect(session.inspectBlueprints().errors).toEqual([]);
        expect(session.probePhysics()).toMatchObject({ engine: 'ready', resets: 0 });
        for (let i = 0; i < 120; i++) next();
    }
});
