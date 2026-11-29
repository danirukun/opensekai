import { expect, it } from 'vitest'
import { makeSmokeScene, type AvatarPose, type AvatarRig, type Quat, type SceneEntity } from '@opensekai/contracts'
import { GUEST_EXPRESSION_LIMIT, guestPoseFor, guestPoseOf } from '../src/guest-pose'
import { createSession } from '../src/session'

// 90 degrees about X, about Y, and about Z.
const X90: Quat = [Math.SQRT1_2, 0, 0, Math.SQRT1_2]
const Y90: Quat = [0, Math.SQRT1_2, 0, Math.SQRT1_2]
const Z90: Quat = [0, 0, Math.SQRT1_2, Math.SQRT1_2]
const ID: Quat = [0, 0, 0, 1]
const close = (actual: readonly number[] | undefined, expected: readonly number[]) => expected.forEach((value, index) => expect(actual?.[index]).toBeCloseTo(value, 6))
const pose = (part: Partial<AvatarPose>): AvatarPose => ({ avatarId: 'a', bones: {}, expressions: {}, ...part })
const rig = (part: Partial<AvatarRig> = {}): AvatarRig => ({ metaVersion: '1', restPositions: { hips: [0, 1, 0] }, identityRest: true, ...part })

it('sends the idle base when no source moves a bone, and the tracked value by its weight', () => {
  const base = { leftUpperArm: { rotation: Z90, space: 'normalized' as const }, hips: { rotation: ID, space: 'normalized' as const, position: [0, 0.1, 0] as [number, number, number] } }
  const idle = guestPoseOf(pose({ baseBones: base }))
  close(idle.bones.leftUpperArm?.rotation, Z90)
  expect(idle.bones.hips?.position).toEqual([0, 0.1, 0])
  const tracked = guestPoseOf(pose({ baseBones: base, bones: { leftUpperArm: { rotation: ID, space: 'normalized', weight: 1 }, head: { rotation: Y90, space: 'normalized', weight: 0.5 } } }))
  close(tracked.bones.leftUpperArm?.rotation, ID)
  // Half of 90 degrees about Y, from the identity.
  close(tracked.bones.head?.rotation, [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)])
})

it('puts a bone offset on the composed rotation and keeps only humanoid bones', () => {
  const result = guestPoseOf(pose({ bones: { head: { rotation: Y90, space: 'normalized' }, tail: { rotation: X90, space: 'normalized' } }, boneOffsets: { head: Y90, neck: X90 }, boneTranslations: { hips: [0, 0.2, 0] } }))
  // 90 degrees and 90 degrees about Y.
  close(result.bones.head?.rotation, [0, 1, 0, 0])
  close(result.bones.neck?.rotation, X90)
  expect(result.bones.hips?.position).toEqual([0, 0.2, 0])
  expect(result.bones.tail).toBeUndefined()
})

it('sends a raw bone only on a rig with identity rest rotations, with the VRM 1 axes', () => {
  const raw = pose({ bones: { head: { rotation: X90, space: 'raw' }, hips: { rotation: ID, space: 'raw', position: [0.5, 1.2, 0] } } })
  expect(guestPoseOf(raw).bones).toEqual({})
  expect(guestPoseOf(raw, rig({ identityRest: false })).bones).toEqual({})
  const vrm1 = guestPoseOf(raw, rig())
  close(vrm1.bones.head?.rotation, X90)
  close(vrm1.bones.hips?.position, [0.5, 0.2, 0])
  // A VRM 0 rig has the X and Z axes the other way.
  const vrm0 = guestPoseOf(raw, rig({ metaVersion: '0' }))
  close(vrm0.bones.head?.rotation, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2])
  close(vrm0.bones.hips?.position, [-0.5, 0.2, 0])
})

it('sends expression weights above 0 and keeps the largest when there are too many', () => {
  expect(guestPoseOf(pose({ expressions: { blink: 0, aa: 0.4, jawOpen: 1 } })).expressions).toEqual({ aa: 0.4, jawOpen: 1 })
  const many = Object.fromEntries(Array.from({ length: GUEST_EXPRESSION_LIMIT + 6 }, (_, index) => [`e${index}`, (index + 1) / 100]))
  const sent = guestPoseOf(pose({ expressions: many })).expressions
  expect(Object.keys(sent)).toHaveLength(GUEST_EXPRESSION_LIMIT)
  expect(sent.e0).toBeUndefined()
  expect(sent[`e${GUEST_EXPRESSION_LIMIT + 5}`]).toBeCloseTo((GUEST_EXPRESSION_LIMIT + 6) / 100)
})

it('shares the first character, or the character that the guest selected', () => {
  const scene = makeSmokeScene()
  const first = scene.entities.find(entity => entity.kind === 'avatar')!
  scene.entities.push({ ...first, id: 'second', name: 'Second' } as SceneEntity)
  const poses = [pose({ avatarId: first.id, expressions: { aa: 1 } }), pose({ avatarId: 'second', expressions: { oh: 1 } })]
  const record = () => undefined
  expect(guestPoseFor(scene, poses, null, record)?.expressions).toEqual({ aa: 1 })
  expect(guestPoseFor(scene, poses, 'second', record)?.expressions).toEqual({ oh: 1 })
  // A character that is gone gives the first character.
  expect(guestPoseFor(scene, poses, 'gone', record)?.expressions).toEqual({ aa: 1 })
  expect(guestPoseFor(scene, [], null, record)).toBeNull()
  expect(guestPoseFor({ ...scene, entities: scene.entities.filter(entity => entity.kind !== 'avatar') }, poses, null, record)).toBeNull()
})

it('gives the pose of the frame through the session, with the idle motion', () => {
  const scene = makeSmokeScene()
  const avatar = scene.entities.find(entity => entity.kind === 'avatar')
  if (avatar?.kind === 'avatar') avatar.idleAnimation = { kind: 'builtin', enabled: true }
  const session = createSession(scene, 'guest')
  const sent = session.guestPose(session.advance(1_000), null)
  // The default idle holds the arms down and moves the chest.
  expect(Object.keys(sent?.bones ?? {})).toEqual(expect.arrayContaining(['leftUpperArm', 'rightUpperArm', 'chest']))
  expect(sent?.bones.leftUpperArm?.rotation).not.toEqual([0, 0, 0, 1])
})
