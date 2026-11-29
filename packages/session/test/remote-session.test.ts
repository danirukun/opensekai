import { expect, it } from 'vitest'
import { DEFAULT_REMOTE_SMOOTHING, DEFAULT_TRACKING_SMOOTHING, defaultSmoothing, defaultTrackingConfig, makeSmokeScene, type SceneEntity, type TrackingSmoothing } from '@opensekai/contracts'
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

// A guest source that plays a jaw that opens in one step. The result is the weight on the host character 70 ms later.
function jawAfterStep(smoothing?: TrackingSmoothing) {
  const scene = makeSmokeScene()
  scene.entities.push({
    id: 'guest',
    kind: 'tracking',
    name: 'Guest',
    visible: true,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    config: { ...defaultTrackingConfig('remote'), enabled: true, participantId: 'guest-1', offsetMs: 0 },
    generation: 1,
    ...(smoothing ? { smoothing } : {}),
  } as SceneEntity)
  const avatar = scene.entities.find(entity => entity.kind === 'avatar')
  if (avatar?.kind === 'avatar') avatar.tracking = { bodySourceId: 'guest', faceSourceId: 'guest' }
  const session = createSession(scene, 'remote')
  const frame = (seq: number, sendAtMs: number, jawOpen: number) => ({ seq, sendAtMs, arrivedAtMs: 1_000 + sendAtMs, bones: {}, expressions: { jawOpen } })
  session.ingestRemotePose('guest', frame(1, 0, 0))
  const jaw = (time: number) => session.advance(time).avatarPoses?.find(pose => pose.avatarId === 'performer')?.expressions.jawOpen
  expect(jaw(1_040)).toBe(0)
  session.ingestRemotePose('guest', frame(2, 16, 1))
  return jaw(1_110)
}

it('smooths the played pose of a guest source with the settings of the source', () => {
  expect(defaultSmoothing('remote')).toBe(DEFAULT_REMOTE_SMOOTHING)
  expect(defaultSmoothing('vmc')).toBe(DEFAULT_TRACKING_SMOOTHING)
  expect(DEFAULT_REMOTE_SMOOTHING.minCutoff).toBeGreaterThan(DEFAULT_TRACKING_SMOOTHING.minCutoff)
  const off = jawAfterStep({ ...DEFAULT_REMOTE_SMOOTHING, enabled: false })
  const light = jawAfterStep()
  const local = jawAfterStep({ ...DEFAULT_TRACKING_SMOOTHING })
  const heavy = jawAfterStep({ ...DEFAULT_REMOTE_SMOOTHING, minCutoff: 0.5, beta: 0 })
  // Smoothing off gives the played value. The default of a guest source keeps more of the step than the default of a local source.
  expect(off).toBe(1)
  expect(light).toBeLessThan(1)
  expect(light!).toBeGreaterThan(local!)
  expect(local!).toBeGreaterThan(heavy!)
  expect(heavy!).toBeGreaterThan(0)
})
