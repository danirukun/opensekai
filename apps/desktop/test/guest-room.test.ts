import { expect, it } from 'vitest'
import { DEFAULT_RELAY_URL } from '@opensekai/contracts'
import { approveKnock, consentReady, emptyGuestRoom, GUEST_PREFS_KEY, guestName, guestSourceName, knockCall, knocksFromRelay, newKnocks, pastedJoin, readGuestPrefs, relayBase, relayRoot, withKnocks, writeGuestPrefs, type GuestKnock } from '../src/editor/guest-room'

const knock = (id: string, name = id): GuestKnock => ({ id, name, knockedAtMs: 0, publicKey: null, words: null })
const memory = () => {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) }, values }
}

it('moves a request to the guests on Accept and keeps the other requests', () => {
  const room = approveKnock({ ...emptyGuestRoom(), knocks: [knock('a', 'Aki'), knock('b', 'Xiu')] }, 'a')
  expect(room.knocks.map(item => item.id)).toEqual(['b'])
  expect(room.guests).toEqual([{ id: 'a', name: 'Aki' }])
  expect(approveKnock(room, 'absent')).toBe(room)
})

it('does not show a guest in the room as a request, and reports each new request one time', () => {
  const room = approveKnock({ ...emptyGuestRoom(), knocks: [knock('a')] }, 'a')
  const first = withKnocks(room, [knock('a'), knock('b')])
  expect(first.knocks.map(item => item.id)).toEqual(['b'])
  expect(newKnocks(room.knocks, first.knocks).map(item => item.id)).toEqual(['b'])
  expect(newKnocks(first.knocks, withKnocks(first, [knock('b'), knock('c')]).knocks).map(item => item.id)).toEqual(['c'])
})

it('lists the join requests oldest first, so a new request does not move the rows that show', () => {
  const row = (participantId: string, knockedAt: number) => ({ participantId, name: participantId, knockedAt, publicKey: null })
  expect(knocksFromRelay([row('c', 3_000), row('a', 1_000), row('b', 2_000)], null, 4_000).map(item => item.id)).toEqual(['a', 'b', 'c'])
  expect(knocksFromRelay([row('z', 1_000), row('y', 1_000)], null, 4_000).map(item => item.id)).toEqual(['y', 'z'])
})

it('reads a room code in any letter case, or an invite link, and makes the relay call of each', () => {
  const secret = '0123456789abcdef0123456789abcdef'
  const link = `https://opensekai.oshi-connect.net/j/room-id-1#${secret}`
  expect(pastedJoin(' qa7z ')).toEqual({ kind: 'code', code: 'QA7Z' })
  expect(pastedJoin(link)).toEqual({ kind: 'link', roomId: 'room-id-1', secret })
  expect(pastedJoin('QA7')).toBeNull()
  expect(pastedJoin('QA7Z5')).toBeNull()
  expect(pastedJoin(`https://example.com/j/room-id-1#${secret}`)).toBeNull()
  // The code has no secret. The link sends its secret, which the relay checks.
  expect(knockCall('https://relay.example', { kind: 'code', code: 'QA7Z' }, 'Aki', 'key')).toEqual({ url: 'https://relay.example/api/rooms/code/QA7Z/knock', body: { name: 'Aki', publicKey: 'key' } })
  expect(knockCall('https://relay.example', { kind: 'link', roomId: 'room-id-1', secret }, 'Aki', 'key')).toEqual({ url: 'https://relay.example/api/rooms/room-id-1/knock', body: { name: 'Aki', publicKey: 'key', linkSecret: secret } })
})

it('sends motion only while Send my motion is set', () => {
  expect(consentReady({ ...emptyGuestRoom(), sendMotion: true }, 'motion')).toBe(true)
  expect(consentReady({ ...emptyGuestRoom(), sendMotion: false, rememberMotion: true }, 'motion')).toBe(false)
})

it('uses the hosted relay when Settings has no relay URL', () => {
  expect(relayBase(null)).toBe(DEFAULT_RELAY_URL)
  expect(relayBase('  ')).toBe(DEFAULT_RELAY_URL)
  expect(relayRoot('https://relay.example/')).toBe('https://relay.example/api/rooms')
})

it('makes a safe display name and a free source name from the text of another person', () => {
  expect(guestName(' Aki\u0000\n ')).toBe('Aki')
  expect(guestName('x'.repeat(200))).toHaveLength(64)
  expect(guestName(undefined)).toBe('Guest')
  expect(guestSourceName('Aki', [{ name: 'Camera' }])).toBe('Aki')
  expect(guestSourceName('Aki', [{ name: 'Aki' }, { name: 'Aki 2' }])).toBe('Aki 3')
})

it('stores the name and the consent only with Remember', () => {
  const storage = memory()
  expect(readGuestPrefs(storage)).toEqual({ name: '', sendMotion: false })
  writeGuestPrefs(storage, { name: 'Aki', sendMotion: true }, true)
  expect(readGuestPrefs(storage)).toEqual({ name: 'Aki', sendMotion: true })
  writeGuestPrefs(storage, { name: 'Aki', sendMotion: true }, false)
  expect(storage.values.has(GUEST_PREFS_KEY)).toBe(false)
  storage.setItem(GUEST_PREFS_KEY, '{"sendMotion":"yes","name":7}')
  expect(readGuestPrefs(storage)).toEqual({ name: '', sendMotion: false })
  storage.setItem(GUEST_PREFS_KEY, 'not json')
  expect(readGuestPrefs(storage)).toEqual({ name: '', sendMotion: false })
  expect(readGuestPrefs(null)).toEqual({ name: '', sendMotion: false })
})
