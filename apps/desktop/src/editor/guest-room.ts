import { AVATAR_TTL_MS, joinLink, knockOpen, offsetMs, parseJoinLink, roomCode, roomCodeOk, safetyWords } from '@opensekai/contracts'

export interface GuestKnock {
  id: string
  name: string
  knockedAtMs: number
  publicKey: string | null
  words: readonly [string, string, string] | null
}

export interface GuestRoom {
  relayUrl: string
  roomId: string | null
  hostSecret: string | null
  code: string | null
  link: string | null
  offsetMs: number
  rate: 30 | 60
  knocks: GuestKnock[]
  shareAvatar: boolean
  sendMotion: boolean
  rememberAvatar: boolean
  rememberMotion: boolean
  license: string | null
}

export const emptyGuestRoom = (relayUrl = ''): GuestRoom => ({
  relayUrl, roomId: null, hostSecret: null, code: null, link: null, offsetMs: 0, rate: 60, knocks: [],
  shareAvatar: false, sendMotion: false, rememberAvatar: false, rememberMotion: false, license: null,
})

export function hostRoom(room: GuestRoom, created: { roomId: string; hostSecret: string; linkSecret: string; roomCode: string | null }, codeBytes: Uint8Array): GuestRoom {
  const code = created.roomCode && roomCodeOk(created.roomCode) ? created.roomCode : roomCode(codeBytes)
  return { ...room, roomId: created.roomId, hostSecret: created.hostSecret, code, link: joinLink(created.roomId, created.linkSecret), knocks: [] }
}

export function knocksFromRelay(rows: { participantId: string; name: string; knockedAt: number; publicKey: string | null }[], hostKey: Uint8Array | null, nowMs: number): GuestKnock[] {
  return rows.flatMap(row => {
    if (!knockOpen(row.knockedAt, nowMs)) return []
    const guest = row.publicKey ? decodeKey(row.publicKey) : null
    const words = hostKey && guest ? safetyWords(hostKey, guest) : null
    return [{ id: row.participantId, name: row.name, knockedAtMs: row.knockedAt, publicKey: row.publicKey, words }]
  })
}

export function approveKnock(room: GuestRoom, id: string): GuestRoom {
  return { ...room, knocks: room.knocks.filter(knock => knock.id !== id) }
}

export function setDelay(room: GuestRoom, value: number): GuestRoom {
  return { ...room, offsetMs: offsetMs(value) }
}

export function setRate(room: GuestRoom, rate: 30 | 60): GuestRoom {
  return { ...room, rate }
}

export function consentReady(room: GuestRoom, kind: 'avatar' | 'motion'): boolean {
  if (kind === 'avatar') return room.rememberAvatar || room.shareAvatar
  return room.rememberMotion || room.sendMotion
}

export function pastedJoin(value: string): { roomId: string; secret: string } | null {
  return parseJoinLink(value.trim())
}

export function relayRoot(relayUrl: string): string {
  return `${relayUrl.replace(/\/$/, '')}/api/rooms`
}

export function createRoomBody(name: string, codeBytes: Uint8Array, hostPublicKey: string) {
  return { name, roomCode: roomCode(codeBytes), hostPublicKey }
}

export function knockBody(name: string, publicKey: string) {
  return { name, publicKey }
}

export function avatarBody(participantSecret: string, bytes: string) {
  return { participantSecret, bytes, ttlMs: AVATAR_TTL_MS }
}

function decodeKey(value: string): Uint8Array | null {
  try {
    const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0))
    return bytes.length === 32 ? bytes : null
  } catch {
    return null
  }
}
