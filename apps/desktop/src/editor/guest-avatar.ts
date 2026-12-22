import { isGuestAsset, type SceneEntity } from '@opensekai/contracts'
import type { RoomGuest } from './guest-room'

/** What the `guest_avatar` command says about a stored avatar (`describe`). */
export interface AvatarFacts {
  name: string
  bytes: number
  tooLarge: boolean
  version: number | null
  meta: unknown
}

/** The license facts of a VRM that matter when a guest gives the model file to a host. Null is not stated. */
export interface AvatarLicense {
  author: string | null
  use: 'author' | 'licensed' | 'everyone' | null
  redistribution: 'allowed' | 'prohibited' | null
}

const USE_1 = { onlyAuthor: 'author', onlySeparatelyLicensedPerson: 'licensed', everyone: 'everyone' } as const
const USE_0 = { OnlyAuthor: 'author', ExplicitlyLicensedPerson: 'licensed', Everyone: 'everyone' } as const
// The meta is text from a model file: display text only, no control characters, 64 characters at most.
const shown = (value: unknown): string | null => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64) : '') || null
const pick = <T extends Record<string, string>>(table: T, key: unknown): T[keyof T] | null => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key as keyof T] : null)

/**
 * Reads the license facts of a VRM meta. VRM 1 and VRM 0 name them differently. A VRM 1 file without a
 * value has the default of the specification: only the author, and no redistribution.
 */
export function avatarLicense(version: number | null, meta: unknown): AvatarLicense {
  const none: AvatarLicense = { author: null, use: null, redistribution: null }
  if (!meta || typeof meta !== 'object') return none
  const fields = meta as Record<string, unknown>
  if (version === 1) {
    const authors = Array.isArray(fields.authors) ? fields.authors : []
    return { author: shown(authors[0]), use: pick(USE_1, fields.avatarPermission) ?? 'author', redistribution: fields.allowRedistribution === true ? 'allowed' : 'prohibited' }
  }
  if (version !== 0) return none
  const license = typeof fields.licenseName === 'string' ? fields.licenseName : ''
  return {
    author: shown(fields.author),
    use: pick(USE_0, fields.allowedUserName),
    redistribution: license === 'Redistribution_Prohibited' ? 'prohibited' : /^CC/.test(license) ? 'allowed' : null,
  }
}

/** The license lines of the consent, in the order that the panel shows. A fact that the model does not state has no line. */
export function licenseLines(license: AvatarLicense): string[] {
  const use = { author: 'Only the author can use this avatar', licensed: 'Only a licensed person can use this avatar', everyone: 'Each person can use this avatar' } as const
  return [
    ...(license.author ? [`By ${license.author}`] : []),
    ...(license.use ? [use[license.use]] : []),
    ...(license.redistribution ? [license.redistribution === 'allowed' ? 'The license allows redistribution' : 'The license does not allow redistribution'] : []),
  ]
}

/**
 * The asset that the guest shares now, or null. The guest shares only in a room and with the consent, and
 * never a model that it got from another person.
 */
export function sharedAvatar(state: { connected: boolean; shareAvatar: boolean; assetId: string | null }): string | null {
  return state.connected && state.shareAvatar && state.assetId && !isGuestAsset(state.assetId) ? state.assetId : null
}

/** The tries of one avatar transfer before the app stops and shows the failure. */
export const AVATAR_TRIES = 3

/**
 * What one read of the guest list means for the avatars on the host. `avatars` gives the avatar ID of each
 * guest that shares one. `take` has the guests with an avatar that the host does not have. `gone` has the
 * guests whose avatar on the host has no more use: the guest took it back, or sent a new one.
 */
export function avatarChanges(guests: readonly RoomGuest[], avatars: Readonly<Record<string, unknown>>): { take: { guest: RoomGuest; avatarId: string }[]; gone: RoomGuest[] } {
  const take: { guest: RoomGuest; avatarId: string }[] = [], gone: RoomGuest[] = []
  for (const guest of guests) {
    const shared = Object.hasOwn(avatars, guest.id) ? avatars[guest.id] : null
    const avatarId = typeof shared === 'string' && shared ? shared : null
    if (avatarId === (guest.avatarId ?? null)) continue
    if (guest.avatarId) gone.push(guest)
    if (avatarId) take.push({ guest, avatarId })
  }
  return { take, gone }
}

/** The guest list with the avatar ID that the last read gave for each guest. */
export function withAvatars(guests: readonly RoomGuest[], avatars: Readonly<Record<string, unknown>>): RoomGuest[] {
  return guests.map(guest => {
    const shared = Object.hasOwn(avatars, guest.id) ? avatars[guest.id] : null
    return { ...guest, avatarId: typeof shared === 'string' && shared ? shared : null }
  })
}

/**
 * The scene that a show can keep: no character that uses the model of a guest, because that model must not
 * go to a file. A VMC sender or an orbit camera that named such a character names no character.
 */
export function withoutGuestCharacters<T extends { entities: SceneEntity[] }>(scene: T): T {
  const guests = new Set(scene.entities.filter(entity => entity.kind === 'avatar' && isGuestAsset(entity.assetId)).map(entity => entity.id))
  if (!guests.size) return scene
  return {
    ...scene,
    entities: scene.entities.filter(entity => !guests.has(entity.id)).map(entity => {
      if (entity.kind === 'vmcSender' && entity.vmcSender.avatarId && guests.has(entity.vmcSender.avatarId)) return { ...entity, vmcSender: { ...entity.vmcSender, avatarId: null } }
      if (entity.kind === 'camera' && entity.navigation?.mode === 'orbitCharacter' && entity.navigation.targetId && guests.has(entity.navigation.targetId)) return { ...entity, navigation: { ...entity.navigation, targetId: null } }
      return entity
    }),
  }
}
