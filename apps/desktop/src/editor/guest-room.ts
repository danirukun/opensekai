import { DEFAULT_RELAY_URL, joinLink, knockOpen, offsetMs, parseJoinLink, roomCode, roomCodeOk, safetyWords } from '@opensekai/contracts'

// Time between two reads of the join requests while the host has a room.
export const REQUEST_POLL_MS = 2000
export const GUEST_PREFS_KEY = 'opensekai.collab.guest'

export interface GuestKnock {
  id: string
  name: string
  knockedAtMs: number
  publicKey: string | null
  words: readonly [string, string, string] | null
}

/** A guest that the host accepted. `avatarId` names the avatar of the guest that the host took, or takes now. */
export interface RoomGuest {
  id: string
  name: string
  avatarId?: string | null
}

export interface GuestRoom {
  relayUrl: string
  roomId: string | null
  /** The participant ID of this host in its room. The poses that the host shares carry it. */
  hostId: string | null
  hostSecret: string | null
  code: string | null
  link: string | null
  offsetMs: number
  rate: 30 | 60
  knocks: GuestKnock[]
  guests: RoomGuest[]
  /** The guest gives the model of its character to the host of the room. */
  shareAvatar: boolean
  /** The guest sends the motion of its character to the room. */
  sendMotion: boolean
  /** The host sends the motion of its character to each guest of the room. */
  shareMotion: boolean
  /** The two consents of the guest and its name stay for the next start of the app. */
  remember: boolean
}

export const emptyGuestRoom = (relayUrl = ''): GuestRoom => ({
  relayUrl, roomId: null, hostId: null, hostSecret: null, code: null, link: null, offsetMs: 0, rate: 60, knocks: [], guests: [],
  shareAvatar: false, sendMotion: false, shareMotion: false, remember: false,
})

export function hostRoom(room: GuestRoom, created: { roomId: string; hostSecret: string; linkSecret: string; roomCode: string | null; participantId?: string }, codeBytes: Uint8Array): GuestRoom {
  const code = created.roomCode && roomCodeOk(created.roomCode) ? created.roomCode : roomCode(codeBytes)
  return { ...room, roomId: created.roomId, hostId: created.participantId ?? null, hostSecret: created.hostSecret, code, link: joinLink(created.roomId, created.linkSecret), knocks: [], guests: [] }
}

export function knocksFromRelay(rows: { participantId: string; name: string; knockedAt: number; publicKey: string | null }[], hostKey: Uint8Array | null, nowMs: number): GuestKnock[] {
  return rows.flatMap(row => {
    if (!knockOpen(row.knockedAt, nowMs)) return []
    const guest = row.publicKey ? decodeKey(row.publicKey) : null
    const words = hostKey && guest ? safetyWords(hostKey, guest) : null
    return [{ id: row.participantId, name: guestName(row.name), knockedAtMs: row.knockedAt, publicKey: row.publicKey, words }]
    // Oldest first: a new request goes below the rows that show, so an Accept button does not move under the pointer.
  }).sort((a, b) => a.knockedAtMs - b.knockedAtMs || a.id.localeCompare(b.id))
}

/** The open requests of a relay read. A guest that is already in the room is not a request. */
export function withKnocks(room: GuestRoom, knocks: GuestKnock[]): GuestRoom {
  return { ...room, knocks: knocks.filter(knock => !room.guests.some(guest => guest.id === knock.id)) }
}

/** The requests that the last read did not have. Each one gets one toast. */
export function newKnocks(previous: readonly GuestKnock[], next: readonly GuestKnock[]): GuestKnock[] {
  return next.filter(knock => !previous.some(old => old.id === knock.id))
}

/** The name that another person typed. It is display text only: no control characters, 64 characters at most. */
export function guestName(name: unknown): string {
  return (typeof name === 'string' ? name : '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64) || 'Guest'
}

/** The name of the source that Accept adds: the guest's name, with a number when the scene has that name. */
export function guestSourceName(name: string, taken: readonly { name: string }[]): string {
  const base = guestName(name)
  const names = new Set(taken.map(item => item.name))
  let n = 2
  while (names.has(`${base} ${n}`)) n++
  return names.has(base) ? `${base} ${n}` : base
}

export function approveKnock(room: GuestRoom, id: string): GuestRoom {
  const knock = room.knocks.find(item => item.id === id)
  if (!knock) return room
  return { ...room, knocks: room.knocks.filter(item => item.id !== id), guests: [...room.guests.filter(guest => guest.id !== id), { id, name: knock.name }] }
}

/** The room without one guest or one join request: the host removed the guest, or refused the request. */
export function withoutGuest(room: GuestRoom, id: string): GuestRoom {
  return { ...room, knocks: room.knocks.filter(knock => knock.id !== id), guests: room.guests.filter(guest => guest.id !== id) }
}

/**
 * The guests that left. `before` is the guest list at the start of a relay read, and `present` is the list of that
 * read. A guest that the host accepted during the read is not in `before`, so the read cannot remove it.
 */
export function guestsGone(before: readonly RoomGuest[], present: readonly string[]): RoomGuest[] {
  return before.filter(guest => !present.includes(guest.id))
}

/** The guest side after the host closed the room, removed the guest, or refused the request. */
export function endMessage(status: number, connected: boolean): string | null {
  if (status === 404) return 'The host ended the room'
  if (status === 403) return connected ? 'The host removed you from the room' : 'The host did not accept the request'
  if (status === 410) return 'The request ended. Join again.'
  return null
}

/**
 * Who sends motion from this app, and with which participant ID. A guest sends in a room when it gave the consent.
 * A host sends to its guests when it shares its motion. Null when this app sends nothing.
 */
export function poseSender(room: GuestRoom, guest: { connected: boolean; id: string }): string | null {
  if (guest.connected) return consentReady(room, 'motion') && guest.id ? guest.id : null
  return room.roomId !== null && room.shareMotion && room.hostId ? room.hostId : null
}

/** The counts of the pose channel that the `pose` command gives (`stats`). */
export interface PoseStats {
  channel: boolean
  roomKey: boolean
  txFrames: number
  txBytes: number
  txDropped: number
  rxFrames: number
  rxBytes: number
  rxRejected: number
}

/** Poses each second between two reads of a count. A count that went down is a new channel: the rate is 0. */
export function poseRate(before: number, after: number, elapsedMs: number): number {
  return elapsedMs > 0 && after >= before ? ((after - before) * 1000) / elapsedMs : 0
}

/** A new host room keeps the choices of the person: the consent, the rate, and the delay. */
export function closedRoom(room: GuestRoom): GuestRoom {
  return { ...emptyGuestRoom(), offsetMs: room.offsetMs, rate: room.rate, shareAvatar: room.shareAvatar, sendMotion: room.sendMotion, remember: room.remember }
}

export function setDelay(room: GuestRoom, value: number): GuestRoom {
  return { ...room, offsetMs: offsetMs(value) }
}

export function setRate(room: GuestRoom, rate: 30 | 60): GuestRoom {
  return { ...room, rate }
}

export function consentReady(room: GuestRoom, kind: 'avatar' | 'motion'): boolean {
  // Remember only stores the choice. A cleared choice stops the share at once.
  return kind === 'avatar' ? room.shareAvatar : room.sendMotion
}

/** The room that a guest named: with the room code that a person types, or with the invite link. */
export type JoinTarget = { kind: 'code'; code: string } | { kind: 'link'; roomId: string; secret: string }

/** A room code in any letter case, or an invite link. Null for other text. */
export function pastedJoin(value: string): JoinTarget | null {
  const text = value.trim(), code = text.toUpperCase()
  if (roomCodeOk(code)) return { kind: 'code', code }
  const link = parseJoinLink(text)
  return link ? { kind: 'link', ...link } : null
}

/** The relay call of a join request. A code finds the room; a link names it and proves the invite with its secret. */
export function knockCall(relayUrl: string, target: JoinTarget, name: string, publicKey: string) {
  return target.kind === 'code'
    ? { url: `${relayRoot(relayUrl)}/code/${target.code}/knock`, body: knockBody(name, publicKey) }
    : { url: `${relayRoot(relayUrl)}/${target.roomId}/knock`, body: { ...knockBody(name, publicKey), linkSecret: target.secret } }
}

/** The relay of Settings, or the hosted relay when Settings has none (R25). */
export function relayBase(relayUrl: string | null | undefined): string {
  return ((relayUrl ?? '').trim() || DEFAULT_RELAY_URL).replace(/\/$/, '')
}

export function relayRoot(relayUrl: string): string {
  return `${relayBase(relayUrl)}/api/rooms`
}

export function createRoomBody(name: string, codeBytes: Uint8Array, hostPublicKey: string) {
  return { name, roomCode: roomCode(codeBytes), hostPublicKey }
}

export function knockBody(name: string, publicKey: string) {
  return { name, publicKey }
}

function decodeKey(value: string): Uint8Array | null {
  try {
    const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0))
    return bytes.length === 32 ? bytes : null
  } catch {
    return null
  }
}

export interface GuestPrefs {
  name: string
  sendMotion: boolean
  shareAvatar: boolean
}

type PrefStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The remembered name and the two consents. Without a stored value there is no consent. */
export function readGuestPrefs(storage: PrefStorage | null): GuestPrefs {
  try {
    const value: unknown = JSON.parse(storage?.getItem(GUEST_PREFS_KEY) ?? 'null')
    if (value && typeof value === 'object') {
      const { name, sendMotion, shareAvatar } = value as Record<string, unknown>
      return { name: typeof name === 'string' ? name.slice(0, 64) : '', sendMotion: sendMotion === true, shareAvatar: shareAvatar === true }
    }
  } catch { /* A bad value is no value. */ }
  return { name: '', sendMotion: false, shareAvatar: false }
}

/** Remember stores the name and the two consents. Without Remember, the stored value goes. */
export function writeGuestPrefs(storage: PrefStorage | null, prefs: GuestPrefs, remember: boolean) {
  try {
    if (remember) storage?.setItem(GUEST_PREFS_KEY, JSON.stringify(prefs))
    else storage?.removeItem(GUEST_PREFS_KEY)
  } catch { /* The storage is a convenience only. */ }
}
