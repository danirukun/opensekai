import { expect, it } from 'vitest'
import { poseFrame, poseIntervalMs, poseTick, receivePose, setPoseSending } from '../src/editor/pose-link'
import { JITTER_MIN_MS, playRemote, type GuestPose } from '@opensekai/session'

const pose = {
  bones: { hips: { rotation: [0, 0, 0, 1] as [number, number, number, number] } },
  expressions: { aa: 0.5 },
} satisfies GuestPose

it('sends one pose each interval at 60 Hz and at 30 Hz', () => {
  expect(poseIntervalMs(60)).toBeCloseTo(1000 / 60)
  expect(poseIntervalMs(30)).toBeCloseTo(1000 / 30)
  // `times` are the clock ticks of one second. The count is the poses that go out.
  const scan = (rate: 30 | 60, times: number[]) => {
    setPoseSending({ sending: true, participantId: 'guest', hz: rate })
    const sent = times.filter(time => poseTick(time, pose)).length
    setPoseSending({ sending: false, participantId: 'guest' })
    return sent
  }
  const everyMs = Array.from({ length: 1001 }, (_, t) => t)
  expect(scan(60, everyMs)).toBeGreaterThanOrEqual(60)
  expect(scan(60, everyMs)).toBeLessThanOrEqual(63)
  expect(scan(30, everyMs)).toBeGreaterThanOrEqual(30)
  expect(scan(30, everyMs)).toBeLessThanOrEqual(31)
  expect(scan(60, Array.from({ length: 60 }, (_, i) => i * poseIntervalMs(60)))).toBe(60)
  // The host clock gives whole milliseconds, 16 or 17 apart, and a tick can come 2 ms early or late.
  const jitter = [0, -2, 1, 2, -1]
  const clock = Array.from({ length: 60 }, (_, i) => Math.round(i * poseIntervalMs(60)) + jitter[i % jitter.length]!)
  expect(scan(60, clock)).toBe(60)
  expect(scan(30, clock)).toBe(30)
})

it('sends the pose with the sender, a rising sequence, and the send time, and nothing without the consent', () => {
  expect(poseTick(0, pose)).toBeNull()
  setPoseSending({ sending: true, participantId: 'guest', hz: 60 })
  const first = poseTick(100, pose), second = poseTick(117, pose)
  expect(first).toMatchObject({ participantId: 'guest', sendAtMs: 100, bones: pose.bones, expressions: pose.expressions })
  expect(second!.seq).toBe(first!.seq + 1)
  expect(first).not.toHaveProperty('root')
  expect(poseFrame({ ...pose, root: { position: [0, 0, 1], rotation: [0, 0, 0, 1] } }, 'guest', 7, 5).root).toEqual({ position: [0, 0, 1], rotation: [0, 0, 0, 1] })
  setPoseSending({ sending: false, participantId: 'guest' })
  expect(poseTick(200, pose)).toBeNull()
})

it('plays a pose when arrival uses the session clock', () => {
  const sessionNow = 800_000
  const sendAtMs = 1_200
  const received = receivePose({ seq: 1, sendAtMs, participantId: 'guest', bones: { hips: { rotation: [0, 0, 0, 1] as [number, number, number, number] } }, expressions: { jawOpen: 0.4 } }, sessionNow)
  expect(received.arrivedAtMs).toBe(sessionNow)
  expect(playRemote([received], sessionNow + JITTER_MIN_MS, 0).phase).toBe('show')
  const mixed = playRemote([{ ...received, arrivedAtMs: 1_700_000_000_000 }], sessionNow + 5_000, 0)
  expect(mixed.phase).toBe('buffer')
})
