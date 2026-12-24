import { HUMANOID_BONES, type AssetRecord, type AvatarPose, type AvatarRig, type Id, type Quat, type SceneView, type TrackingBone, type Vec3 } from '@opensekai/contracts';
import { IDENTITY, multiplyQuat, normalize, slerpQuat } from './bone-offsets';

export interface GuestBone { rotation: Quat; position?: Vec3 }
/** The pose that a guest sends to a host: normalized local rotations with the VRM 1 axes, and expression weights. */
export interface GuestPose { bones: Record<string, GuestBone>; expressions: Record<string, number>; root?: { position: Vec3; rotation: Quat } }

// The pose channel carries 64 expression weights at most (`pose.rs`).
export const GUEST_EXPRESSION_LIMIT = 64;
const humanoid = new Set<string>(HUMANOID_BONES);
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// The base, the tracking of each source by its weight, and the bone offsets, in the normalized space with the VRM 1
// axes. `guestPoseOf` and `skeletonOf` share these steps. They repeat the order of `apply` in
// renderer/src/avatar-pose.ts in data.
// A raw bone (a VMC receiver) is a rotation of the raw rig. It converts to the normalized space only when the rest
// rotations of the rig are identity; then the two spaces differ by the VRM 0 axis sign only. On other rigs the raw
// bones stay out, and the base value of the bone stays.
// `chestless` is for a skeleton of a rig without a chest (physics slice 1 R12). A chest value then acts on the
// spine, as `resolveChest` and the offset rule of the renderer do it: the normalized bones come before the raw
// bones, and the spine offset comes before the chest offset. A guest pose never has it, because a host plays the
// pose on a different model.
export function blendBones(pose: AvatarPose, rig?: AvatarRig, chestless = false): Record<string, GuestBone> {
 const bones: Record<string, GuestBone> = {};
 for (const [name, bone] of Object.entries(pose.baseBones ?? {})) bones[name] = { rotation: bone.rotation, ...(bone.position ? { position: bone.position } : {}) };
 // The spine gets the chest rotation. The chest position is not kept: three-vrm uses the position of the hips only.
 const fold = () => {
  if (!bones.chest) return;
  bones.spine = { ...bones.spine, rotation: multiplyQuat(bones.spine?.rotation ?? IDENTITY, bones.chest.rotation) };
  delete bones.chest;
 };
 const sign = rig?.metaVersion === '0' ? -1 : 1;
 const track = (name: string, bone: TrackingBone) => {
  const raw = bone.space === 'raw';
  if (raw && !rig?.identityRest) return;
  // A normalized chest value drives the spine when no normalized value drives the spine.
  const target = chestless && !raw && name === 'chest' && pose.bones.spine?.space !== 'normalized' ? 'spine' : name;
  // The renderer puts a raw value on the node after the normalized pose. Without base bones, the node starts at rest.
  const weight = bone.weight ?? 1, baseline = chestless && raw && !pose.baseBones ? undefined : bones[target], [x, y, z, w] = bone.rotation;
  const rotation: Quat = raw ? [x * sign, y, z * sign, w] : bone.rotation;
  // A normalized position is a delta from the rest position. A raw position is the position itself.
  const rest = raw ? rig?.restPositions[name] : undefined;
  const tracked: Vec3 | undefined = !bone.position ? undefined : !raw ? bone.position : rest ? [(bone.position[0] - rest[0]) * sign, bone.position[1] - rest[1], (bone.position[2] - rest[2]) * sign] : undefined;
  const position = tracked ? lerp(baseline?.position ?? [0, 0, 0], tracked, weight) : baseline?.position;
  bones[target] = { rotation: slerpQuat(baseline?.rotation ?? IDENTITY, rotation, weight), ...(position ? { position } : {}) };
 };
 const tracking = Object.entries(pose.bones), offsets = Object.entries(pose.boneOffsets ?? {});
 if (chestless) {
  fold();
  for (const [name, bone] of tracking) if (bone.space !== 'raw') track(name, bone);
  fold();
  for (const [name, bone] of tracking) if (bone.space === 'raw') track(name, bone);
  offsets.sort(([a], [b]) => Number(a === 'chest') - Number(b === 'chest'));
 } else for (const [name, bone] of tracking) track(name, bone);
 for (const [name, offset] of offsets) {
  const target = chestless && name === 'chest' ? 'spine' : name, current = bones[target];
  bones[target] = { ...current, rotation: multiplyQuat(normalize(offset), current?.rotation ?? IDENTITY) };
 }
 return bones;
}

// The final pose of one character as a host can play it on a different model: the shared steps of `blendBones`,
// then the bone translations. A normalized value has the VRM 1 axes on each model, so the result does not depend on
// the model of the guest.
export function guestPoseOf(pose: AvatarPose, rig?: AvatarRig): GuestPose {
 const bones = blendBones(pose, rig);
 for (const [name, translation] of Object.entries(pose.boneTranslations ?? {})) {
  const current = bones[name];
  bones[name] = { rotation: current?.rotation ?? IDENTITY, position: add(current?.position ?? [0, 0, 0], translation) };
 }
 // Only weights above 0 go out: the host reads a missing name as 0. The largest weights win the limit.
 const expressions = Object.entries(pose.expressions).filter(([, weight]) => weight > 0).sort(([, a], [, b]) => b - a).slice(0, GUEST_EXPRESSION_LIMIT);
 return {
  bones: Object.fromEntries(Object.entries(bones).filter(([name]) => humanoid.has(name)).map(([name, bone]) => [name, { ...bone, rotation: normalize(bone.rotation) }])),
  expressions: Object.fromEntries(expressions),
  ...(pose.root ? { root: { position: pose.root.position, rotation: normalize(pose.root.rotation) } } : {}),
 };
}

// The pose of the character that the guest shares: the given character, or the first character of the scene when
// that character is not there. Null when the scene has no character, or the frame has no pose for it.
export function guestPoseFor(scene: SceneView, poses: readonly AvatarPose[], avatarId: Id | null, record: (assetId: Id) => AssetRecord | undefined): GuestPose | null {
 const avatars = scene.entities.filter(entity => entity.kind === 'avatar');
 const avatar = avatars.find(entity => entity.id === avatarId) ?? avatars[0];
 if (avatar?.kind !== 'avatar') return null;
 const pose = poses.find(item => item.avatarId === avatar.id);
 return pose ? guestPoseOf(pose, avatar.assetId !== null ? record(avatar.assetId)?.rig : undefined) : null;
}
