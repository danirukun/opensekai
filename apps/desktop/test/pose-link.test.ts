import { expect, it } from 'vitest'
import type { TrackingSample } from '@opensekai/contracts'
import { noteSample, poseDue, poseIntervalMs, poseTick, receivePose, setPoseSending } from '../src/editor/pose-link'
import { JITTER_MIN_MS, playRemote } from '@opensekai/session'

const sample = {
  sourceId: 'cam',
  generation: 1,
  receivedAtMs: 0,
  bones: { hips: { rotation: [0, 0, 0, 1] as [number, number, number, number] } },
  expressions: {},
} satisfies TrackingSample

it('sends one pose each interval at 60 Hz and at 30 Hz', () => {
  expect(poseIntervalMs(60)).toBeCloseTo(1000 / 60)
  expect(poseIntervalMs(30)).toBeCloseTo(1000 / 30)
  const scan = (rate: 30 | 60) => {
    let last = Number.NEGATIVE_INFINITY
    let sent = 0
    for (let t = 0; t <= 1000; t += 1) {
      if (poseDue(t, last, rate)) {
        sent += 1
        last = t
      }
    }
    return sent
  }
  expect(scan(60)).toBeGreaterThanOrEqual(60)
  expect(scan(60)).toBeLessThanOrEqual(63)
  expect(scan(30)).toBeGreaterThanOrEqual(30)
  expect(scan(30)).toBeLessThanOrEqual(31)
  setPoseSending({ sending: true, participantId: 'guest', hz: 60 })
  noteSample(sample)
  let frames = 0
  for (let i = 0; i < 60; i += 1) {
    if (poseTick(i * poseIntervalMs(60))) frames += 1
  }
  expect(frames).toBe(60)
  setPoseSending({ sending: false, participantId: 'guest' })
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
