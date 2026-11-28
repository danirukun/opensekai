import { describe, expect, it } from 'vitest'
import { JOIN_LINK_HOST, KNOCK_TTL_MS, OFFSET_DEFAULT_MS, OFFSET_MAX_MS, ROOM_CODE_ALPHABET, joinLink, knockOpen, offsetMs, parseJoinLink, roomCode, roomCodeOk, safetyWords } from '../src/collab'
import { SAFETY_WORDS } from '../src/safety-words'

const key = (fill: number) => new Uint8Array(32).fill(fill)

describe('guest room constants', () => {
  it('builds a join link on the one host and keeps the secret in the fragment', () => {
    const link = joinLink('room-id-1', 'ab'.repeat(16))
    expect(link.startsWith(`https://${JOIN_LINK_HOST}/j/`)).toBe(true)
    expect(JOIN_LINK_HOST).toBe('opensekai.oshi-connect.net')
    expect(new URL(link).hash).toBe(`#${'ab'.repeat(16)}`)
    expect(parseJoinLink(link)).toEqual({ roomId: 'room-id-1', secret: 'ab'.repeat(16) })
    expect(parseJoinLink('https://opensekai-app.oshi-connect.net/j/room-id-1#abcd')).toBeNull()
  })

  it('makes a 4 character code from A-Z and 0-9', () => {
    expect(ROOM_CODE_ALPHABET).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
    const code = roomCode(new Uint8Array([0, 10, 26, 35]))
    expect(code).toHaveLength(4)
    expect(roomCodeOk(code)).toBe(true)
    expect(roomCodeOk('ab12')).toBe(false)
    expect(roomCodeOk('ABC')).toBe(false)
  })

  it('expires a knock after 5 minutes', () => {
    expect(KNOCK_TTL_MS).toBe(300_000)
    expect(knockOpen(0, 299_999)).toBe(true)
    expect(knockOpen(0, 300_000)).toBe(false)
  })

  it('steps the delay from 0 to 2000', () => {
    expect(OFFSET_DEFAULT_MS).toBe(0)
    expect(offsetMs(0)).toBe(0)
    expect(offsetMs(150)).toBe(200)
    expect(offsetMs(2000)).toBe(OFFSET_MAX_MS)
    expect(offsetMs(5000)).toBe(2000)
    expect(() => offsetMs(Number.NaN)).toThrow(RangeError)
  })

  it('derives the same three words for both key orders', () => {
    expect(new Set(SAFETY_WORDS).size).toBe(SAFETY_WORDS.length)
    const forward = safetyWords(key(1), key(2))
    const reverse = safetyWords(key(2), key(1))
    expect(forward).toEqual(reverse)
    expect(forward).toHaveLength(3)
    expect(new Set(forward).size).toBe(3)
    for (const word of forward) expect(SAFETY_WORDS).toContain(word)
  })
})
