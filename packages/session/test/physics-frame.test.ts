import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { makeSmokeScene, physicsProbeOff, type SceneEntity, type SceneView } from '@opensekai/contracts';
import { createSession } from '../src/session';

const transform = { position: [0.5, 1, -0.25], rotation: [0, 0, 0, 1], scale: [1, 2, 1] } as SceneEntity['transform'];
// The smoke scene with two props that have no physics group, and a character group (stored, without effect on a prop).
const plainScene = (): SceneView => {
    const scene = makeSmokeScene();
    scene.entities.push(
        { id: 'plain_box', name: 'Box', visible: true, transform, kind: 'mesh', source: { kind: 'box' } },
        { id: 'plain_model', name: 'Model', visible: false, transform, kind: 'mesh', source: { kind: 'asset', assetId: null } },
    );
    return scene;
};
const TIMES = [0, 16, 17, 34, 250, 1000, 1000, 5000];

// Physics slice 2, safeguard: the frames of a scene that has no physical prop are the same as before the stage, byte for byte.
// The hash is of the frames that the session made at commit b09b442f, before the stage was in `advance()`.
it('makes the same frames as before the physics stage for a scene without a physical prop', () => {
    const session = createSession(plainScene(), 'golden');
    const patched = session.applyPatch({ sceneId: 'scene_smoke', expectedRevision: 0, operations: [{ kind: 'setAvatarPhysics', entityId: 'performer', physics: { collide: true, reaction: 1 } }] } as never);
    expect(patched.ok).toBe(true);
    const frames = TIMES.map(time => JSON.stringify(session.advance(time)));
    expect(createHash('sha256').update(frames.join('\n')).digest('hex')).toBe('8716d75615aea16559839f29f2f367917f3162860c3b9b0f884041d4af137489');
});

// Physics slice 2 R17: the stage of such a scene is off and loads no engine.
it('loads no physics engine for a scene without a physical prop', () => {
    let loads = 0;
    const session = createSession(plainScene(), 'no-load', [], { loadPhysicsEngine: () => { loads += 1; return Promise.reject(new Error('not used')); } });
    expect(session.applyPatch({ sceneId: 'scene_smoke', expectedRevision: 0, operations: [{ kind: 'setAvatarPhysics', entityId: 'performer', physics: { collide: true, reaction: 1 } }] } as never).ok).toBe(true);
    for (const time of TIMES) session.advance(time);
    expect(loads).toBe(0);
    expect(session.probePhysics()).toStrictEqual(physicsProbeOff());
});
