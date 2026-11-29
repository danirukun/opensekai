import { SAFETY_WORD_COUNT, SAFETY_WORDS } from './safety-words'

// The only join-link host. Links are https://opensekai.oshi-connect.net/j/<room>#<secret>.
export const JOIN_LINK_HOST = 'opensekai.oshi-connect.net'
export const ROOM_CODE_LENGTH = 4
// The only room-code alphabet: uppercase A-Z and digits 0-9.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
export const KNOCK_TTL_MS = 5 * 60 * 1000
export const OFFSET_MIN_MS = 0
export const OFFSET_MAX_MS = 2000
export const OFFSET_STEP_MS = 100
export const OFFSET_DEFAULT_MS = 0
// The largest model that a guest can share: the import limit of the app. The host process and the relay have the same value.
export const GUEST_AVATAR_MAX_BYTES = 256 * 1024 * 1024
// The ID prefix of a memory asset: the model of a guest, which the host process holds without a file.
export const GUEST_ASSET_PREFIX = 'guest_'
/** True for the model of a guest. It must not go to a show or to another person. */
export const isGuestAsset = (assetId: string | null | undefined): boolean => typeof assetId === 'string' && assetId.startsWith(GUEST_ASSET_PREFIX)
// The hosted relay. Settings can name another relay for a self-hosted room.
export const DEFAULT_RELAY_URL = 'https://opensekai-relay.fly.dev'

const ROOM_ID = /^[A-Za-z0-9_-]{8,64}$/
const SECRET = /^[0-9a-f]{32}$/

export function joinLink(roomId: string, secret: string): string {
  if (!ROOM_ID.test(roomId) || !SECRET.test(secret)) throw new RangeError('Invalid join link')
  return `https://${JOIN_LINK_HOST}/j/${roomId}#${secret}`
}

export function parseJoinLink(value: string): { roomId: string; secret: string } | null {
  let url: URL
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || url.host !== JOIN_LINK_HOST) return null
  const roomId = url.pathname.replace(/^\/j\//, '')
  const secret = url.hash.startsWith('#') ? url.hash.slice(1) : ''
  if (url.pathname !== `/j/${roomId}` || !ROOM_ID.test(roomId) || !SECRET.test(secret)) return null
  return { roomId, secret }
}

export function roomCode(bytes: Uint8Array): string {
  if (bytes.length < ROOM_CODE_LENGTH) throw new RangeError('Room code needs 4 bytes')
  let code = ''
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length]
  return code
}

export function roomCodeOk(code: string): boolean {
  return code.length === ROOM_CODE_LENGTH && [...code].every(char => ROOM_CODE_ALPHABET.includes(char))
}

export function knockOpen(knockedAtMs: number, nowMs: number): boolean {
  return Number.isFinite(knockedAtMs) && Number.isFinite(nowMs) && nowMs - knockedAtMs < KNOCK_TTL_MS && nowMs >= knockedAtMs
}

export function offsetMs(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Invalid offset')
  const stepped = Math.round(value / OFFSET_STEP_MS) * OFFSET_STEP_MS
  return Math.min(OFFSET_MAX_MS, Math.max(OFFSET_MIN_MS, stepped))
}

export function sha256Hex(bytes: Uint8Array): string {
  return hex(sha256(bytes))
}

function sha256(bytes: Uint8Array): Uint8Array {
  const k = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ])
  const bitLength = bytes.length * 8
  const withPad = new Uint8Array(((bytes.length + 9 + 63) & ~63))
  withPad.set(bytes)
  withPad[bytes.length] = 0x80
  const view = new DataView(withPad.buffer)
  view.setUint32(withPad.length - 4, bitLength, false)
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  const w = new Uint32Array(64)
  for (let offset = 0; offset < withPad.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3)
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10)
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e!, 6) ^ rotr(e!, 11) ^ rotr(e!, 25)
      const ch = (e! & f!) ^ (~e! & g!)
      const temp1 = (hh! + s1 + ch + k[i]! + w[i]!) >>> 0
      const s0 = rotr(a!, 2) ^ rotr(a!, 13) ^ rotr(a!, 22)
      const maj = (a! & b!) ^ (a! & c!) ^ (b! & c!)
      const temp2 = (s0 + maj) >>> 0
      hh = g; g = f; f = e; e = (d! + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0
    }
    h[0] = (h[0]! + a!) >>> 0; h[1] = (h[1]! + b!) >>> 0; h[2] = (h[2]! + c!) >>> 0; h[3] = (h[3]! + d!) >>> 0
    h[4] = (h[4]! + e!) >>> 0; h[5] = (h[5]! + f!) >>> 0; h[6] = (h[6]! + g!) >>> 0; h[7] = (h[7]! + hh!) >>> 0
  }
  const out = new Uint8Array(32)
  const outView = new DataView(out.buffer)
  h.forEach((word, index) => outView.setUint32(index * 4, word, false))
  return out
}

const rotr = (value: number, bits: number) => (value >>> bits) | (value << (32 - bits))

function hex(bytes: Uint8Array): string {
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export function safetyWords(left: Uint8Array, right: Uint8Array): readonly [string, string, string] {
  if (left.length !== 32 || right.length !== 32) throw new RangeError('Safety words need two X25519 keys')
  const [first, second] = hex(left) < hex(right) ? [left, right] : [right, left]
  const hash = sha256(new Uint8Array([...first, ...second]))
  const words: string[] = []
  for (let cursor = 0; words.length < SAFETY_WORD_COUNT && cursor < 30; cursor += 2) {
    const index = ((hash[cursor]! << 8) | hash[cursor + 1]!) % SAFETY_WORDS.length
    const word = SAFETY_WORDS[index]!
    if (!words.includes(word)) words.push(word)
  }
  if (words.length < SAFETY_WORD_COUNT) throw new RangeError('Safety word list is too small')
  return words as [string, string, string]
}
