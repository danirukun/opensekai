import type { TrackingSample } from '@opensekai/contracts'

let latest: TrackingSample | null = null
let sequence = 0
let nextDueMs = Number.NEGATIVE_INFINITY
// A clock tick that comes this much before the due time still sends.
const DUE_SLACK_MS = 4
let hz: 30 | 60 = 60
let allow = false
let participantId = ''
let roomOffset = 0

export function noteSample(sample: TrackingSample) {
  latest = sample
}

export function setPoseSending(next: { sending: boolean; participantId: string; hz?: 30 | 60 }) {
  allow = next.sending
  participantId = next.participantId
  if (next.hz) hz = next.hz
  if (!next.sending) {
    latest = null
    nextDueMs = Number.NEGATIVE_INFINITY
  }
}

export function setPoseRate(next: 30 | 60) {
  hz = next
}

export function poseSending() {
  return allow ? participantId : ''
}

export function setRoomOffset(ms: number) {
  roomOffset = ms
}

export function roomOffsetMs() {
  return roomOffset
}

export function poseIntervalMs(rate: 30 | 60) {
  return 1000 / rate
}

/** The pose for this clock tick, or null when none is due. `nowMs` is the sender session clock. */
export function poseTick(nowMs: number) {
  if (!allow || !latest || !participantId || nowMs < nextDueMs - DUE_SLACK_MS) return null
  const step = poseIntervalMs(hz)
  // The schedule keeps its phase, so a tick that is a little early or late does not lose a pose. A long gap starts a new schedule.
  nextDueMs = nowMs - nextDueMs < step ? nextDueMs + step : nowMs + step
  sequence += 1
  return frameFromSample(latest, participantId, sequence, nowMs)
}

export function frameFromSample(sample: TrackingSample, senderId: string, seq = sequence, sendAtMs = sample.receivedAtMs) {
  const bones = Object.fromEntries(Object.entries(sample.bones).map(([name, bone]) => [name, {
    rotation: bone.rotation,
    ...(bone.position ? { position: bone.position } : {}),
  }]))
  return {
    participantId: senderId,
    seq,
    sendAtMs,
    bones,
    expressions: sample.expressions,
    ...(sample.root ? { root: sample.root } : {}),
  }
}

/** Receipt uses the host session clock, the same clock as `playRemote`'s `nowMs`. */
export function receivePose<T extends { sendAtMs: number }>(frame: T, sessionNowMs: number): T & { arrivedAtMs: number } {
  return { ...frame, arrivedAtMs: sessionNowMs }
}
