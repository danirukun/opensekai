import { HUMANOID_BONES, HUMANOID_PARENTS, rotateByQuaternion, type AvatarPose, type AvatarRig, type Quat, type Transform, type Vec3 } from '@opensekai/contracts';
import { IDENTITY, multiplyQuat, normalize } from './bone-offsets';
import { blendBones } from './guest-pose';
import { avatarRoot } from './spring-resets';

/** A bone in the world: the position of its node, and its rotation from the rest pose (the identity at rest for an entity without a rotation). */
export interface BoneFrame { position: Vec3; rotation: Quat }
/** The bones of one character in the world. `scale` is the mean of the absolute axis scales of the entity, as `avatarRoot` gives it. */
export interface Skeleton { bones: Record<string, BoneFrame>; scale: number }
export type SkeletonReason = 'noRig' | 'noModelPositions' | 'rawBones';
export type SkeletonResult = { ok: true; skeleton: Skeleton } | { ok: false; reason: SkeletonReason };

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const ZERO: Vec3 = [0, 0, 0];

// The world position and rotation of each humanoid bone that the rig has (physics slice 1 R9 to R13). It is the
// pose that the renderer shows (`apply` in renderer/src/avatar-pose.ts with three-vrm), computed from pose data in
// the pose frame: the normalized frame with the VRM 1 axes. `fixtures/pose/skeleton-vectors.json` is the proof.
// No pose is the rest pose. Bone scales are not used (design call C4).
// Limits: a bone translation, and the raw position of a bone, have the units of the parent node in the renderer.
// The rig does not have the scale of a node, so a model with a scaled node gets these 2 values without that scale.
export function skeletonOf(pose: AvatarPose | undefined, rig: AvatarRig | undefined, transform: Transform): SkeletonResult {
 if (!rig) return { ok: false, reason: 'noRig' };
 const model = rig.modelPositions;
 if (!model || !Object.hasOwn(model, 'hips')) return { ok: false, reason: 'noModelPositions' };
 if (!rig.identityRest && Object.values(pose?.bones ?? {}).some(bone => bone.space === 'raw')) return { ok: false, reason: 'rawBones' };
 const has = (name: string) => Object.hasOwn(model, name);
 // A VRM 0 file has the other X and Z directions.
 const sign = rig.metaVersion === '0' ? -1 : 1;
 const rest = (name: string): Vec3 => { const [x, y, z] = model[name]!; return [x * sign, y, z * sign]; };
 const chestless = !has('chest');
 const local = pose ? blendBones(pose, rig, chestless) : {};
 const translations: Record<string, Vec3> = { ...pose?.boneTranslations };
 if (chestless && translations.chest) {
  translations.spine = add(translations.spine ?? ZERO, translations.chest);
  delete translations.chest;
 }
 // The move of a bone from its rest place, in the frame of its parent. three-vrm uses the position of a normalized
 // bone for the hips only. A raw position moves the node of each bone, by its weight, from the rest place.
 const shift = (name: string): Vec3 => {
  const translation = translations[name] ?? ZERO;
  if (name === 'hips') return add(local.hips?.position ?? ZERO, translation);
  const bone = pose?.bones[name], node = rig.restPositions[name];
  if (bone?.space !== 'raw' || !bone.position || !node) return translation;
  const weight = bone.weight ?? 1, [x, y, z] = subtract(bone.position, node);
  return add([x * sign * weight, y * weight, z * sign * weight], translation);
 };
 // The parent of a bone is its nearest ancestor that the rig has (R8). Each chain of the table ends at the hips.
 const parentOf = (name: string): string | undefined => {
  for (let at = HUMANOID_PARENTS[name]; at !== undefined; at = HUMANOID_PARENTS[at]) if (has(at)) return at;
  return undefined;
 };
 const inModel: Record<string, BoneFrame> = {};
 const frame = (name: string): BoneFrame => {
  const known = inModel[name];
  if (known) return known;
  const rotation = local[name]?.rotation ?? IDENTITY, parent = parentOf(name);
  if (parent === undefined) return inModel[name] = { position: add(rest(name), shift(name)), rotation };
  const above = frame(parent);
  return inModel[name] = {
   position: add(above.position, rotateByQuaternion(add(subtract(rest(name), rest(parent)), shift(name)), above.rotation)),
   rotation: multiplyQuat(above.rotation, rotation),
  };
 };
 // Above the model: the root of the pose, then the entity. A point p of the model goes to T + R · (S ⊙ p).
 const root = avatarRoot(transform, pose?.root), [sx, sy, sz] = transform.scale;
 const bones: Record<string, BoneFrame> = {};
 for (const name of HUMANOID_BONES) {
  if (!has(name)) continue;
  const { position, rotation } = frame(name);
  const [x, y, z] = pose?.root ? rotateByQuaternion(position, pose.root.rotation) : position;
  bones[name] = { position: add(root.position, rotateByQuaternion([sx * x, sy * y, sz * z], transform.rotation)), rotation: normalize(multiplyQuat(root.rotation, rotation)) };
 }
 return { ok: true, skeleton: { bones, scale: root.scale } };
}
