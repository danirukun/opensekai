import { expect, it } from 'vitest'
import { DEFAULT_RELAY_URL } from '@opensekai/contracts'
import { approveKnock, closedRoom, consentReady, hostRoom, poseRate, poseSender, emptyGuestRoom, endMessage, guestsGone, withoutGuest, GUEST_PREFS_KEY, guestName, guestSourceName, knockCall, knocksFromRelay, newKnocks, pastedJoin, readGuestPrefs, relayBase, relayRoot, withKnocks, writeGuestPrefs, type GuestKnock } from '../src/editor/guest-room'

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

it('takes a guest or a request out of the room, and finds the guests that left', () => {
  const room = approveKnock({ ...emptyGuestRoom(), knocks: [knock('a', 'Aki'), knock('b', 'Xiu')] }, 'a')
  expect(withoutGuest(room, 'a').guests).toEqual([])
  expect(withoutGuest(room, 'b').knocks).toEqual([])
  expect(guestsGone(room.guests, ['a'])).toEqual([])
  expect(guestsGone(room.guests, [])).toEqual([{ id: 'a', name: 'Aki' }])
  // The host accepted Xiu while the relay read was on its way: the read does not know Xiu, and Xiu stays.
  const later = approveKnock(room, 'b')
  expect(guestsGone(room.guests, ['a']).map(guest => guest.id)).toEqual([])
  expect(later.guests.map(guest => guest.id)).toEqual(['a', 'b'])
})

it('tells the guest why the room ended, and keeps the choices of the person for the next room', () => {
  expect(endMessage(404, true)).toBe('The host ended the room')
  expect(endMessage(403, true)).toBe('The host removed you from the room')
  expect(endMessage(403, false)).toBe('The host did not accept the request')
  expect(endMessage(410, false)).toBe('The request ended. Join again.')
  expect(endMessage(200, true)).toBeNull()
  const hosted = { ...emptyGuestRoom(), roomId: 'r', hostSecret: 's', code: 'QA7Z', link: 'l', sendMotion: true, remember: true, rate: 30 as const, offsetMs: 300, guests: [{ id: 'a', name: 'Aki' }] }
  expect(closedRoom(hosted)).toEqual({ ...emptyGuestRoom(), sendMotion: true, remember: true, rate: 30, offsetMs: 300 })
  // The host shares its motion for one room only: the next room starts without it.
  expect(closedRoom({ ...hosted, hostId: 'h', shareMotion: true })).toMatchObject({ hostId: null, shareMotion: false })
})

it('gives the pose rate between two reads of the channel counts', () => {
  expect(poseRate(100, 160, 1000)).toBe(60)
  expect(poseRate(100, 130, 500)).toBe(60)
  expect(poseRate(100, 100, 1000)).toBe(0)
  // A new channel starts its counts at 0.
  expect(poseRate(100, 5, 1000)).toBe(0)
  expect(poseRate(0, 60, 0)).toBe(0)
})

it('sends motion as the guest with the consent, or as the host that shares its motion', () => {
  const created = { roomId: 'room-id-1', hostSecret: 's', linkSecret: '0123456789abcdef0123456789abcdef', roomCode: 'QA7Z', participantId: 'host-1' }
  const hosting = hostRoom(emptyGuestRoom(), created, new Uint8Array(4))
  const out = { connected: false, id: '' }
  expect(hosting.hostId).toBe('host-1')
  expect(poseSender(hosting, out)).toBeNull()
  expect(poseSender({ ...hosting, shareMotion: true }, out)).toBe('host-1')
  // The choice of the host does nothing without a room, and the consent of the guest does nothing for a host.
  expect(poseSender({ ...emptyGuestRoom(), shareMotion: true }, out)).toBeNull()
  expect(poseSender({ ...hosting, sendMotion: true }, out)).toBeNull()
  const joined = { connected: true, id: 'guest-1' }
  expect(poseSender({ ...emptyGuestRoom(), sendMotion: true }, joined)).toBe('guest-1')
  expect(poseSender({ ...emptyGuestRoom(), shareMotion: true }, joined)).toBeNull()
})

it('sends motion only while Send my motion is set', () => {
  expect(consentReady({ ...emptyGuestRoom(), sendMotion: true }, 'motion')).toBe(true)
  expect(consentReady({ ...emptyGuestRoom(), sendMotion: false, remember: true }, 'motion')).toBe(false)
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
  expect(readGuestPrefs(storage)).toEqual({ name: '', sendMotion: false, shareAvatar: false })
  writeGuestPrefs(storage, { name: 'Aki', sendMotion: true, shareAvatar: true }, true)
  expect(readGuestPrefs(storage)).toEqual({ name: 'Aki', sendMotion: true, shareAvatar: true })
  writeGuestPrefs(storage, { name: 'Aki', sendMotion: true, shareAvatar: true }, false)
  expect(storage.values.has(GUEST_PREFS_KEY)).toBe(false)
  storage.setItem(GUEST_PREFS_KEY, '{"sendMotion":"yes","name":7,"shareAvatar":1}')
  expect(readGuestPrefs(storage)).toEqual({ name: '', sendMotion: false, shareAvatar: false })
  // A value from before the avatar consent has no avatar consent.
  storage.setItem(GUEST_PREFS_KEY, '{"sendMotion":true,"name":"Aki"}')
  expect(readGuestPrefs(storage)).toEqual({ name: 'Aki', sendMotion: true, shareAvatar: false })
  storage.setItem(GUEST_PREFS_KEY, 'not json')
  expect(readGuestPrefs(storage)).toEqual({ name: '', sendMotion: false, shareAvatar: false })
  expect(readGuestPrefs(null)).toEqual({ name: '', sendMotion: false, shareAvatar: false })
})
