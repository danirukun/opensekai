import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { makeSmokeScene, type AssetRecord, type AvatarPhysics, type AvatarPose, type AvatarRig, type MeshPhysics, type SceneEntity, type SceneView, type Transform, type Vec3 } from '@opensekai/contracts';
import { bodyOfBone, planBodies, type BodySpec } from '../src/physics/plan';
import { loadRapierEngine } from '../src/physics/rapier-engine';
import { createPhysicsStage, type PhysicsStage } from '../src/physics/stage';
import { createSession } from '../src/session';
import { skeletonOf } from '../src/skeleton';
import { TELEPORT_LIMITS } from '../src/spring-resets';

// Boundary: the physics stage with the real Rapier WASM module in Node (physics slice 3 R7 to R11). The character is `performer` of the
// smoke scene with the VRM 1 rig of the skeleton vectors: its head bone is at 1.43 m and its arms are held out along X at 1.31 m.
// These tests are for the kinematic bodies of slice 3. The character has the reaction 0, so a hit starts no reaction (slice 5 R6).
const NO_REACTION: AvatarPhysics = { collide: true, reaction: 0 };
const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
const RIG = vectors.models.vrm1!.rig;
const RECORD: AssetRecord = { id: 'fixture_vrm_1', format: 'vrm', sha256: 'a'.repeat(64), bytes: 1, sourceUrl: null, licenseLabel: 'fixture', importerVersion: 1, name: 'hero', expressions: [], rig: RIG, bounds: { min: [-0.7, 0, -0.2], max: [0.7, 1.63, 0.15] } };
const record = (id: string) => id === RECORD.id ? RECORD : undefined;
const RADIUS = 0.1;
const UNIT: Transform = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
const group = (physics: Partial<MeshPhysics> = {}): MeshPhysics => ({ body: 'dynamic', shape: 'sphere', mass: 1, bounce: 0.5, friction: 0.5, ...physics });
const ball = (position: Vec3, physics?: Partial<MeshPhysics>): SceneEntity => ({ id: 'ball', name: 'ball', visible: true, transform: { ...UNIT, position, scale: [2 * RADIUS, 2 * RADIUS, 2 * RADIUS] }, kind: 'mesh', source: { kind: 'box' }, physics: group(physics) });
// A Fixed plate with its top at a height. A character body does not collide with it.
const plate = (centre: Vec3, top: number): SceneEntity => ({ id: 'plate', name: 'plate', visible: true, transform: { ...UNIT, position: [centre[0], top - 0.02, centre[2]], scale: [0.5, 0.04, 0.5] }, kind: 'mesh', source: { kind: 'box' }, physics: { body: 'fixed', shape: 'box', mass: 1, bounce: 0, friction: 0.8 } });
const sceneOf = (performer: { transform?: Partial<Transform>; visible?: boolean; physics?: AvatarPhysics }, ...props: SceneEntity[]): SceneView => {
    const scene = makeSmokeScene();
    scene.entities = [...scene.entities.filter(entity => entity.kind === 'avatar').map(entity => ({ ...entity, visible: performer.visible ?? true, transform: { ...UNIT, ...performer.transform }, physics: performer.physics ?? NO_REACTION } as SceneEntity)), ...props];
    return scene;
};
const pose = (bones: AvatarPose['bones'] = {}): AvatarPose => ({ avatarId: 'performer', bones, expressions: {} });
const REST = [pose()];
const placeOf = (scene: SceneView, id = 'ball') => scene.entities.find(entity => entity.id === id)!.transform.position;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// The centre of the shape of a body in the world, for a character without a rotation of that bone.
const centreOf = (body: BodySpec): Vec3 => [body.position[0] + body.offset[0], body.position[1] + body.offset[1], body.position[2] + body.offset[2]];
const restBody = (bone: string) => bodyOfBone(planBodies(sceneOf({}, ball([9, 9, 9])), record, REST).bodies, 'performer', bone)!;
const radiusOf = (body: BodySpec) => body.shape.kind === 'box' ? 0 : body.shape.radius;

// A stage that is ready: the first frame starts the load, and the world is made in the next frame.
async function ready(): Promise<{ stage: PhysicsStage; run(scene: SceneView, poses?: AvatarPose[]): SceneView; tick(): number }> {
    const engine = await loadRapierEngine();
    const stage = createPhysicsStage({ record, load: () => Promise.resolve(engine) });
    let tick = 0;
    stage.advance({ scene: sceneOf({}, ball([9, 9, 9])), poses: REST, tick, revision: 0 });
    await Promise.resolve();
    await Promise.resolve();
    stage.clear();
    return { stage, tick: () => tick, run(scene, poses = REST) { tick += 1; const out = stage.advance({ scene, poses, tick, revision: 0 }); expect(out.poses).toBe(poses); return out.scene; } };
}

it('a ball that falls on the head, on a hand, and on a shoulder bounces off and does not go in (stage and Rapier WASM boundary)', async () => {
    for (const bone of ['head', 'leftHand', 'rightUpperArm']) {
        const { stage, run } = await ready();
        const body = restBody(bone), centre = centreOf(body), limit = radiusOf(body) + RADIUS;
        const scene = sceneOf({}, ball([centre[0], centre[1] + 1, centre[2]]));
        let nearest = Infinity, last = placeOf(scene), rose = false, lowest = Infinity;
        for (let frame = 0; frame < 90; frame++) {
            const at = placeOf(run(scene));
            // For a capsule, the distance to its centre is the radius at least.
            nearest = Math.min(nearest, distance(at, centre));
            lowest = Math.min(lowest, at[1]);
            if (frame > 0 && at[1] > last[1] + 0.001) rose = true;
            last = at;
        }
        expect(stage.probe()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, resets: 0, skipped: [] });
        // The ball turned back at the surface of the body: it did not go in by more than 1 cm.
        expect(nearest, bone).toBeGreaterThan(limit - 0.01);
        expect(nearest, bone).toBeLessThan(limit + 0.02);
        expect(rose, bone).toBe(true);
        expect(lowest, bone).toBeGreaterThan(centre[1]);
    }
});

it('a ball passes through a character that has collide off, and through a hidden character (stage and Rapier WASM boundary)', async () => {
    const centre = centreOf(restBody('head'));
    for (const performer of [{ physics: { collide: false, reaction: 1 } }, { visible: false }]) {
        const { stage, run } = await ready();
        const scene = sceneOf(performer, ball([centre[0], centre[1] + 1, centre[2]], { bounce: 0 }));
        let at = placeOf(scene);
        for (let frame = 0; frame < 150; frame++) at = placeOf(run(scene));
        expect(stage.probe()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 0, skipped: [] });
        // The ball is on the floor, below the place of the head.
        expect(at[1]).toBeCloseTo(RADIUS, 2);
        expect(Math.hypot(at[0] - centre[0], at[2] - centre[2])).toBeLessThan(0.01);
    }
});

// The arm turns about the vertical axis at the shoulder. The ball is on a plate, on the path of the lower arm.
const turned = (degrees: number) => { const half = degrees * Math.PI / 360; return pose({ leftUpperArm: { rotation: [0, Math.sin(half), 0, Math.cos(half)], space: 'normalized' } }); };
function onArmPath(): Vec3 {
    const result = skeletonOf(turned(60), RIG, UNIT);
    if (!result.ok) throw new Error(result.reason);
    const { leftLowerArm, leftHand } = result.skeleton.bones;
    return [(leftLowerArm!.position[0] + leftHand!.position[0]) / 2, leftLowerArm!.position[1], (leftLowerArm!.position[2] + leftHand!.position[2]) / 2];
}
it('an arm that moves through a ball at rest pushes it (stage and Rapier WASM boundary)', async () => {
    const start = onArmPath();
    const moved = async (performer: { physics?: AvatarPhysics }) => {
        const { stage, run } = await ready();
        const scene = sceneOf(performer, ball(start, { bounce: 0 }), plate(start, start[1] - RADIUS));
        for (let frame = 0; frame < 30; frame++) run(scene);
        const rest = placeOf(run(scene));
        expect(distance(rest, start)).toBeLessThan(0.01);
        // 90° in 1 s.
        let at = rest, fastest = 0;
        for (let frame = 1; frame <= 60; frame++) {
            const next = placeOf(run(scene, [turned(frame * 1.5)]));
            fastest = Math.max(fastest, distance(next, at) * 60);
            at = next;
        }
        expect(stage.probe()).toMatchObject({ engine: 'ready', resets: 0 });
        return { push: Math.hypot(at[0] - rest[0], at[2] - rest[2]), fastest };
    };
    const pushed = await moved({});
    expect(pushed.push).toBeGreaterThan(0.1);
    // The hand moves at about 0.8 m/s. The ball does not leave much faster than the arm.
    expect(pushed.fastest).toBeLessThan(5);
    // The arm of a character with collide off goes through the ball.
    expect((await moved({ physics: { collide: false, reaction: 1 } })).push).toBeLessThan(0.005);
});

it('a character that goes 2 m in one frame does not throw a ball that was next to it, and the same move in small parts pushes it (stage and Rapier WASM boundary)', async () => {
    // The ball is 0.2 m beyond the right hand, at the height of the arm. After the move, the right arm is on the other side of it.
    const hand = restBody('rightHand'), centre = centreOf(hand);
    const start: Vec3 = [centre[0] - radiusOf(hand) - RADIUS - 0.2, centre[1], centre[2]];
    const far = 2 * Math.abs(start[0]) + 0.6;
    const moved = async (parts: number) => {
        const { stage, run } = await ready();
        const props = [ball(start, { bounce: 0 }), plate(start, start[1] - RADIUS)];
        for (let frame = 0; frame < 30; frame++) run(sceneOf({}, ...props));
        const rest = placeOf(run(sceneOf({}, ...props)));
        let at = rest, fastest = 0;
        for (let frame = 1; frame <= parts + 30; frame++) {
            const next = placeOf(run(sceneOf({ transform: { position: [-far * Math.min(frame, parts) / parts, 0, 0] } }, ...props)));
            fastest = Math.max(fastest, distance(next, at) * 60);
            at = next;
        }
        expect(stage.probe()).toMatchObject({ engine: 'ready', characterBodies: 17, resets: 0 });
        return { push: distance(at, rest), fastest };
    };
    const teleport = await moved(1);
    expect(far).toBeGreaterThan(TELEPORT_LIMITS.metres);
    expect(teleport.push).toBeLessThan(0.001);
    expect(teleport.fastest).toBeLessThan(0.01);
    // Each part is below the teleport limit, so the bodies sweep and the arm pushes the ball.
    const parts = Math.ceil(far / (TELEPORT_LIMITS.metres * 0.8));
    expect((await moved(parts)).push).toBeGreaterThan(0.1);
});

it('gives the frame the pose objects that came in, and the character entity without a change (stage and Rapier WASM boundary, slice 3 R11)', async () => {
    const { run } = await ready();
    const centre = centreOf(restBody('head'));
    const scene = sceneOf({}, ball([centre[0], centre[1] + 0.5, centre[2]]));
    const performer = scene.entities.find(entity => entity.id === 'performer');
    for (let frame = 0; frame < 60; frame++) {
        const poses = [turned(frame)], copy = structuredClone(poses);
        const out = run(scene, poses);
        expect(poses).toEqual(copy);
        expect(out.entities.find(entity => entity.id === 'performer')).toBe(performer);
    }
});

// Boundary: the session API with the real Rapier WASM module, loaded by the default loader of the stage.
it('a session gives its poses to the stage: a ball bounces off the head, and each other part of the frame is the same as without physics (session API and Rapier WASM boundary, slice 3 R11)', async () => {
    const centre = centreOf(restBody('head'));
    const sceneWith = (physical: boolean): SceneView => {
        const scene = makeSmokeScene(), prop = ball([centre[0], centre[1] + 1, centre[2]]);
        // The idle animation gives the character a pose in each frame.
        scene.entities = scene.entities.map(entity => entity.kind === 'avatar' ? { ...entity, idleAnimation: { kind: 'builtin', enabled: true }, physics: NO_REACTION } : entity);
        scene.entities.push(physical ? prop : { ...prop, physics: undefined } as SceneEntity);
        return JSON.parse(JSON.stringify(scene)) as SceneView;
    };
    const physical = createSession(sceneWith(true), 'bodies', [RECORD]), plain = createSession(sceneWith(false), 'bodies', [RECORD]);
    const TICK = 1000 / 60;
    let tick = 0;
    for (let tries = 0; tries < 500 && physical.probePhysics().engine !== 'ready'; tries++) { await new Promise(resolve => setTimeout(resolve, 10)); tick += 1; physical.advance(tick * TICK); plain.advance(tick * TICK); }
    expect(physical.probePhysics().engine).toBe('ready');
    const withoutBall = (frame: ReturnType<typeof physical.advance>) => ({ ...frame, scene: { ...frame.scene, entities: frame.scene.entities.filter(entity => entity.id !== 'ball') } });
    let lowest = Infinity, rose = false, last = Infinity;
    for (let frame = 0; frame < 120; frame++) {
        tick += 1;
        const a = physical.advance(tick * TICK), b = plain.advance(tick * TICK);
        // The poses, the expressions, and each entity except the ball are equal in the two sessions.
        expect(withoutBall(a)).toEqual(withoutBall(b));
        expect(a.avatarPoses?.length).toBe(1);
        expect(Object.keys(a.avatarPoses![0]!.baseBones ?? {}).length).toBeGreaterThan(0);
        const height = placeOf(a.scene)[1];
        if (height > last + 0.001) rose = true;
        // The height at which the ball turned back the first time.
        if (!rose) lowest = Math.min(lowest, height);
        last = height;
        expect(placeOf(b.scene)[1]).toBe(centre[1] + 1);
    }
    expect(physical.probePhysics()).toMatchObject({ engine: 'ready', props: 1, characterBodies: 17, resets: 0, skipped: [] });
    expect(plain.probePhysics().engine).toBe('off');
    expect(rose).toBe(true);
    // The ball turned back on the head sphere. The idle motion of the session moves the head by some centimetres. After that the ball rolls off.
    expect(lowest).toBeGreaterThan(centre[1] + radiusOf(restBody('head')) + RADIUS - 0.05);
    expect(lowest).toBeLessThan(centre[1] + radiusOf(restBody('head')) + RADIUS + 0.05);
});
