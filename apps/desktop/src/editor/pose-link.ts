import type { TrackingSample } from '@opensekai/contracts'

let sending = false
let participantId = ''

export function setPoseSending(next: { sending: boolean; participantId: string }) {
  sending = next.sending
  participantId = next.participantId
}

export function poseSending() {
  return sending ? participantId : ''
}

export function frameFromSample(sample: TrackingSample, senderId: string) {
  const bones = Object.fromEntries(Object.entries(sample.bones).map(([name, bone]) => [name, {
    rotation: bone.rotation,
    ...(bone.position ? { position: bone.position } : {}),
  }]))
  return {
    participantId: senderId,
    seq: sample.generation,
    sendAtMs: sample.receivedAtMs,
    arrivedAtMs: sample.receivedAtMs,
    bones,
    expressions: sample.expressions,
    ...(sample.root ? { root: sample.root } : {}),
  }
}
