import { expect, it } from 'vitest'
import { defaultTrackingConfig, makeSmokeScene, type SceneEntity } from '@opensekai/contracts'
import { createSession } from '../src/session'

it('plays a remote pose through the session after the delay', () => {
  const scene = makeSmokeScene()
  scene.entities.push({
    id: 'guest',
    kind: 'tracking',
    name: 'Guest',
    visible: true,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    config: { ...defaultTrackingConfig('remote'), enabled: true, participantId: 'guest-1', offsetMs: 100 },
    generation: 1,
  } as SceneEntity)
  const avatar = scene.entities.find(entity => entity.kind === 'avatar')
  if (avatar?.kind === 'avatar') avatar.tracking = { bodySourceId: 'guest', faceSourceId: 'guest' }
  const session = createSession(scene, 'remote')
  const frame = {
    seq: 1,
    sendAtMs: 0,
    arrivedAtMs: 1_000,
    bones: { hips: { rotation: [0, 0, 0, 1] as [number, number, number, number] } },
    expressions: { jawOpen: 0.5 },
  }
  expect(session.ingestRemotePose('guest', frame).ok).toBe(true)
  const waiting = session.advance(1_000)
  expect(waiting.avatarPoses?.find(pose => pose.avatarId === 'performer')?.bones.hips).toBeUndefined()
  const shown = session.advance(1_130)
  expect(shown.avatarPoses?.find(pose => pose.avatarId === 'performer')?.bones.hips?.rotation).toEqual([0, 0, 0, 1])
  expect(shown.avatarPoses?.find(pose => pose.avatarId === 'performer')?.expressions.jawOpen).toBe(0.5)
  // The status counts each accepted pose (R24).
  expect(waiting.trackingStatus?.find(status => status.sourceId === 'guest')?.packets).toBe(1)
  expect(session.ingestRemotePose('guest', { ...frame, seq: 2, sendAtMs: 16, arrivedAtMs: 1_140 }).ok).toBe(true)
  expect(session.advance(1_150).trackingStatus?.find(status => status.sourceId === 'guest')?.packets).toBe(2)
})
