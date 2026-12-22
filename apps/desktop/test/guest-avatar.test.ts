import { expect, it } from 'vitest'
import { SceneViewSchema, isGuestAsset, makeSmokeScene, type SceneEntity } from '@opensekai/contracts'
import { avatarChanges, avatarLicense, licenseLines, sharedAvatar, withAvatars, withoutGuestCharacters } from '../src/editor/guest-avatar'
import { makeAuthoringEntity } from '../src/editor/authoring'

it('reads the license facts of a VRM 1 meta, with the defaults of the specification', () => {
  expect(avatarLicense(1, { authors: ['Aki', 'Xiu'], avatarPermission: 'everyone', allowRedistribution: true })).toEqual({ author: 'Aki', use: 'everyone', redistribution: 'allowed' })
  expect(avatarLicense(1, { authors: ['Aki'], avatarPermission: 'onlySeparatelyLicensedPerson', allowRedistribution: false })).toEqual({ author: 'Aki', use: 'licensed', redistribution: 'prohibited' })
  // No value: only the author, and no redistribution.
  expect(avatarLicense(1, {})).toEqual({ author: null, use: 'author', redistribution: 'prohibited' })
  expect(avatarLicense(1, { avatarPermission: 'toString', allowRedistribution: 'yes' })).toEqual({ author: null, use: 'author', redistribution: 'prohibited' })
})

it('reads the license facts of a VRM 0 meta', () => {
  expect(avatarLicense(0, { author: 'Aki', allowedUserName: 'OnlyAuthor', licenseName: 'Redistribution_Prohibited' })).toEqual({ author: 'Aki', use: 'author', redistribution: 'prohibited' })
  expect(avatarLicense(0, { author: 'Aki', allowedUserName: 'Everyone', licenseName: 'CC_BY_NC' })).toEqual({ author: 'Aki', use: 'everyone', redistribution: 'allowed' })
  // "Other" names a license text that the app does not read.
  expect(avatarLicense(0, { allowedUserName: 'ExplicitlyLicensedPerson', licenseName: 'Other' })).toEqual({ author: null, use: 'licensed', redistribution: null })
  expect(avatarLicense(0, {})).toEqual({ author: null, use: null, redistribution: null })
})

it('states no license fact for a meta that it cannot read', () => {
  const none = { author: null, use: null, redistribution: null }
  expect(avatarLicense(null, { authors: ['Aki'] })).toEqual(none)
  expect(avatarLicense(1, null)).toEqual(none)
  expect(avatarLicense(1, 'text')).toEqual(none)
  // The author is text from a model file.
  expect(avatarLicense(0, { author: `A\u0000ki\n${'x'.repeat(80)}` }).author).toBe(`Aki${'x'.repeat(61)}`)
})

it('shows a line only for a fact that the model states', () => {
  expect(licenseLines({ author: 'Aki', use: 'author', redistribution: 'prohibited' })).toEqual(['By Aki', 'Only the author can use this avatar', 'The license does not allow redistribution'])
  expect(licenseLines({ author: null, use: 'everyone', redistribution: 'allowed' })).toEqual(['Each person can use this avatar', 'The license allows redistribution'])
  expect(licenseLines({ author: null, use: 'licensed', redistribution: null })).toEqual(['Only a licensed person can use this avatar'])
  expect(licenseLines({ author: null, use: null, redistribution: null })).toEqual([])
})

it('shares the avatar only in a room, with the consent, and never the model of another person', () => {
  expect(sharedAvatar({ connected: true, shareAvatar: true, assetId: 'avatar_a' })).toBe('avatar_a')
  expect(sharedAvatar({ connected: false, shareAvatar: true, assetId: 'avatar_a' })).toBeNull()
  expect(sharedAvatar({ connected: true, shareAvatar: false, assetId: 'avatar_a' })).toBeNull()
  expect(sharedAvatar({ connected: true, shareAvatar: true, assetId: null })).toBeNull()
  expect(sharedAvatar({ connected: true, shareAvatar: true, assetId: 'guest_a' })).toBeNull()
  expect(isGuestAsset('guest_a')).toBe(true)
  expect(isGuestAsset('avatar_guest_a')).toBe(false)
  expect(isGuestAsset(null)).toBe(false)
})

it('takes an avatar that the host does not have, and drops one that the guest took back or replaced', () => {
  const guests = [{ id: 'a', name: 'Aki' }, { id: 'b', name: 'Xiu', avatarId: 'v1' }, { id: 'c', name: 'Mio', avatarId: 'v2' }, { id: 'd', name: 'Rin', avatarId: 'v3' }]
  const read = { a: 'v9', c: 'v2', d: 'v4', other: 'v5' }
  const changes = avatarChanges(guests, read)
  // Aki shares a new avatar, Xiu took the avatar back, Mio has no change, and Rin sent another model.
  expect(changes.take).toEqual([{ guest: guests[0], avatarId: 'v9' }, { guest: guests[3], avatarId: 'v4' }])
  expect(changes.gone).toEqual([guests[1], guests[3]])
  expect(withAvatars(guests, read).map(guest => guest.avatarId)).toEqual(['v9', null, 'v2', 'v4'])
  expect(avatarChanges(withAvatars(guests, read), read)).toEqual({ take: [], gone: [] })
  // A value that is not an avatar ID is no avatar.
  expect(avatarChanges([{ id: 'toString', name: 'T' }, { id: 'a', name: 'Aki' }], { a: 7 })).toEqual({ take: [], gone: [] })
})

it('keeps no guest character in the scene of a show', () => {
  const scene = makeSmokeScene()
  const own = scene.entities.find(entity => entity.kind === 'avatar')
  const guest = makeAuthoringEntity('character', 'guest_character', scene.entities)
  const sender = makeAuthoringEntity('vmcSender', 'sender', scene.entities)
  if (guest.kind !== 'avatar' || sender.kind !== 'vmcSender' || !own) throw new Error('fixture')
  const camera = scene.entities.find(entity => entity.kind === 'camera')!
  const entities: SceneEntity[] = [
    ...scene.entities.filter(entity => entity.id !== camera.id),
    { ...camera, navigation: { mode: 'orbitCharacter', targetId: guest.id, sensitivity: 1, pivotOffset: [0, 0, 0] } } as SceneEntity,
    { ...guest, assetId: 'guest_0f' },
    { ...sender, vmcSender: { ...sender.vmcSender, avatarId: guest.id } },
  ]
  const saved = withoutGuestCharacters({ ...scene, entities })
  expect(saved.entities.some(entity => entity.id === guest.id)).toBe(false)
  expect(saved.entities.some(entity => entity.id === own.id)).toBe(true)
  const kept = saved.entities.find(entity => entity.id === sender.id)
  expect(kept?.kind === 'vmcSender' && kept.vmcSender.avatarId).toBeNull()
  const orbit = saved.entities.find(entity => entity.id === camera.id)
  expect(orbit?.kind === 'camera' && orbit.navigation?.mode === 'orbitCharacter' && orbit.navigation.targetId).toBeNull()
  // The scene without the guest character has no reference to it, so it is a scene that a show can keep.
  const parsed = SceneViewSchema.safeParse(saved)
  expect(parsed.success ? [] : parsed.error.issues).toEqual([])
  // A scene without a guest character does not change.
  expect(withoutGuestCharacters(scene)).toBe(scene)
})
