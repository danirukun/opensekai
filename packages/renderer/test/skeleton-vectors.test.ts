import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { Group, Object3D, Vector3 } from 'three';
import { VRM, VRMHumanoid, VRMUtils, type VRMHumanBoneName, type VRMHumanBones } from '@pixiv/three-vrm';
import { AvatarPoseSchema, AvatarRigSchema, type AvatarPose, type AvatarRig, type Quat, type Transform, type Vec3 } from '@opensekai/contracts';
import { createAvatarBinding } from '../src/avatar-pose';

// Physics slice 1 R14 and R15. This test is the source of `fixtures/pose/skeleton-vectors.json`: it holds the
// inputs (models, poses, entity transforms), and three-vrm with `createAvatarBinding` gives the expected skeleton.
// `packages/session/test/skeleton.test.ts` reads the same file for `skeletonOf`, and the host test
// `the_host_rig_is_the_rig_of_the_skeleton_vectors` reads the models for `vrm_rig`.
// To write the file again: OPENSEKAI_UPDATE_FIXTURES=1 pnpm exec vitest run --project unit packages/renderer/test/skeleton-vectors.test.ts
const FILE = fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url));
const TOLERANCE = 1e-5;

interface NodeDef { name: string; translation: Vec3; rotation?: Quat; scale?: Vec3; children?: number[] }
interface ModelDef { metaVersion: '0' | '1'; nodes: NodeDef[]; humanBones: Record<string, number> }
interface CaseDef { name: string; model: string; pose: AvatarPose | null; transform: Transform }
interface BoneFrame { position: Vec3; rotation: Quat }
type Expected = { bones: Record<string, BoneFrame>; scale: number } | { reason: 'rawBones' };

// A rotation of `angle` radians about `axis`.
const turn = (axis: Vec3, angle: number): Quat => {
    const length = Math.hypot(...axis), sin = Math.sin(angle / 2) / length;
    return [axis[0] * sin, axis[1] * sin, axis[2] * sin, Math.cos(angle / 2)];
};

// ---- Models. A part is a node: its name, its parent, its local translation, and its other values.
// `bone: false` makes a node that is not a humanoid bone.
type Part = [name: string, parent: string | null, translation: Vec3, more?: { rotation?: Quat; scale?: Vec3; bone?: false }];
// The VRM 1 axes: the character looks to +Z and its left side is at +X. The left and the right side differ,
// and the hips are not on the Y axis, so a sign error or a side error changes a result.
const BODY: Part[] = [
    ['hips', null, [0.02, 0.9, -0.03]],
    ['spine', 'hips', [0, 0.1, 0.01]],
    ['chest', 'spine', [0.005, 0.15, -0.01]],
    ['neck', 'chest', [0, 0.2, 0]],
    ['head', 'neck', [0, 0.08, 0.02]],
    ['leftUpperArm', 'chest', [0.17, 0.16, 0]],
    ['leftLowerArm', 'leftUpperArm', [0.25, 0, 0.01]],
    ['leftHand', 'leftLowerArm', [0.24, -0.01, 0]],
    ['leftIndexProximal', 'leftHand', [0.08, 0, 0.02]],
    ['rightUpperArm', 'chest', [-0.16, 0.17, 0]],
    ['rightLowerArm', 'rightUpperArm', [-0.26, 0, 0]],
    ['rightHand', 'rightLowerArm', [-0.23, 0, 0.01]],
    ['leftUpperLeg', 'hips', [0.09, -0.05, 0]],
    ['leftLowerLeg', 'leftUpperLeg', [0.01, -0.4, 0.02]],
    ['leftFoot', 'leftLowerLeg', [0, -0.41, -0.02]],
    ['rightUpperLeg', 'hips', [-0.08, -0.06, 0]],
    ['rightLowerLeg', 'rightUpperLeg', [0, -0.39, 0.01]],
    ['rightFoot', 'rightLowerLeg', [-0.01, -0.4, -0.01]],
];
const change = (parts: Part[], changes: Record<string, Partial<{ parent: string | null; translation: Vec3; more: Part[3] }>>): Part[] =>
    parts.map(([name, parent, translation, more]) => {
        const next = changes[name];
        return next ? [name, 'parent' in next ? next.parent! : parent, next.translation ?? translation, next.more ?? more] : [name, parent, translation, more];
    });
const model = (metaVersion: '0' | '1', parts: Part[]): ModelDef => {
    const index = new Map(parts.map(([name], at) => [name, at]));
    const nodes: NodeDef[] = parts.map(([name, , translation, more]) => ({ name, translation, ...(more?.rotation ? { rotation: more.rotation } : {}), ...(more?.scale ? { scale: more.scale } : {}) }));
    for (const [name, parent] of parts) if (parent !== null) (nodes[index.get(parent)!]!.children ??= []).push(index.get(name)!);
    return { metaVersion, nodes, humanBones: Object.fromEntries(parts.filter(([, , , more]) => more?.bone !== false).map(([name]) => [name, index.get(name)!])) };
};
// A VRM 0 file has the other X and Z directions: the character looks to -Z.
const vrm0Parts = (parts: Part[]): Part[] => parts.map(([name, parent, [x, y, z], more]) => [name, parent, [-x, y, -z], more]);
// A rig without a chest: the node stays in the tree, and it is not a humanoid bone.
const CHESTLESS = change(BODY, { chest: { more: { bone: false } } });
const MODELS: Record<string, ModelDef> = {
    vrm1: model('1', BODY),
    vrm0: model('0', vrm0Parts(BODY)),
    chestless: model('1', CHESTLESS),
    chestless0: model('0', vrm0Parts(CHESTLESS)),
    // Rest rotations on humanoid bones, and an armature above the hips with a rotation and a scale.
    rotatedRest: model('1', [
        ['armature', null, [0.1, 0, -0.05], { rotation: turn([0, 1, 0], 0.4), scale: [0.5, 0.5, 0.5], bone: false }],
        ...change(BODY, {
            hips: { parent: 'armature', translation: [0.04, 1.8, -0.06], more: { rotation: turn([0, 1, 0.2], 0.15) } },
            spine: { more: { rotation: turn([1, 0, 0], 0.2) } },
            leftUpperArm: { more: { rotation: turn([0, 0, 1], -0.6) } },
            leftLowerArm: { more: { rotation: turn([0, 1, 0], 0.3) } },
            rightUpperArm: { more: { rotation: turn([0, 0.1, 1], 0.6) } },
            rightUpperLeg: { more: { rotation: turn([1, 0, 0], -0.25) } },
        }),
    ]),
    // A rotated node that is not a humanoid bone between two humanoid bones, in 2 places.
    between: model('1', [
        ...change(BODY, { spine: { parent: 'waist' }, leftHand: { parent: 'twist' } }),
        ['waist', 'hips', [0.01, 0.03, 0], { rotation: turn([0, 0, 1], 0.3), bone: false }],
        ['twist', 'leftLowerArm', [0.1, 0, 0.005], { rotation: turn([1, 0, 0], 0.5), bone: false }],
    ]),
};

// ---- Poses.
const IDENTITY_TRANSFORM: Transform = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
// A rotation about an axis that is not a main axis, and 3 different axis scales.
const PLACED: Transform = { position: [1.5, 0.25, -2], rotation: turn([1, 2, 3], 0.7), scale: [1.2, 0.8, 1.5] };
const TURNED: Transform = { position: [-0.4, 0, 0.6], rotation: turn([0.3, 1, 0], 2.1), scale: [1, 1, 1] };
const ROOT = { position: [0.3, 0.05, -0.2] as Vec3, rotation: turn([0.2, 1, 0.1], 1.1) };
const normalized = (rotation: Quat, more: { position?: Vec3; weight?: number } = {}) => ({ rotation, space: 'normalized' as const, ...more });
const raw = (rotation: Quat, more: { position?: Vec3; weight?: number } = {}) => ({ rotation, space: 'raw' as const, ...more });
// Each pose kind: base bones, weighted tracking bones, bone offsets, bone translations, and a root. The rotations
// use the X and Z axes, because the VRM 0 sign rule does not change a rotation about Y. A parent and its child
// turn about different axes. The weights are between 0 and 1.
const FULL: AvatarPose = {
    avatarId: 'a',
    baseBones: {
        hips: normalized(turn([0, 1, 0.3], 0.25), { position: [0.03, -0.04, 0.05] }),
        spine: normalized(turn([1, 0, 0], 0.3)),
        chest: normalized(turn([0, 0, 1], -0.2)),
        leftUpperArm: normalized(turn([0, 0, 1], -1.1)),
        rightUpperArm: normalized(turn([0.2, 0, 1], 1)),
        // A position on a bone that is not the hips: three-vrm does not use it.
        leftLowerArm: normalized(turn([0, 1, 0], 0.5), { position: [0.5, 0.5, 0.5] }),
        leftUpperLeg: normalized(turn([1, 0, 0.1], -0.4)),
        // The rig has no upper chest: three-vrm does not use the value, and the chest does not get it.
        upperChest: normalized(turn([1, 0, 0], 0.9)),
    },
    bones: {
        hips: normalized(turn([1, 0.5, 0], 0.35), { position: [-0.06, 0.02, 0.08], weight: 0.5 }),
        spine: normalized(turn([0, 0, 1], 0.45), { weight: 0.6 }),
        head: normalized(turn([1, 1, 0], 0.6)),
        neck: normalized(turn([0, 1, 0.5], -0.3), { weight: 0.8 }),
        leftUpperArm: normalized(turn([1, 0, 1], 0.7), { weight: 0.35 }),
        rightLowerArm: normalized(turn([0, 1, 0], -0.9), { position: [0.2, 0.2, 0.2], weight: 0.75 }),
        rightUpperLeg: normalized(turn([1, 0, 0], 0.8), { weight: 0.9 }),
        leftLowerLeg: normalized(turn([1, 0, 0], -0.5)),
        upperChest: normalized(turn([0, 0, 1], 0.7), { weight: 0.5 }),
    },
    expressions: {},
    root: ROOT,
    boneOffsets: { chest: turn([0, 1, 0.4], 0.3), leftLowerArm: turn([1, 0, 0], 0.4), hips: turn([0, 0, 1], 0.1), spine: turn([1, 0, 0], -0.15), upperChest: turn([1, 0, 0], 0.5) },
    boneTranslations: { hips: [0.01, 0.02, -0.03], leftHand: [0.02, 0.01, -0.015], spine: [0, 0.03, 0.01], chest: [0.01, 0, 0.02], upperChest: [1, 1, 1] },
};
// Raw bones are rotations and positions of the nodes of the file. The base bones stay under them.
const RAW: AvatarPose = {
    avatarId: 'a',
    baseBones: FULL.baseBones,
    bones: {
        hips: raw(turn([1, 0.5, 0], 0.35), { position: [0.07, 0.95, -0.1], weight: 0.7 }),
        spine: raw(turn([0, 0, 1], 0.45)),
        // A raw position on a bone that is not the hips moves the node.
        leftUpperArm: raw(turn([1, 0, 1], 0.7), { position: [0.2, 0.2, 0.03], weight: 0.6 }),
        head: raw(turn([1, 1, 0], 0.6), { weight: 0.4 }),
        rightUpperLeg: raw(turn([1, 0, 0], 0.8)),
        // One normalized bone between the raw bones.
        leftLowerLeg: normalized(turn([1, 0, 0], -0.5), { weight: 0.5 }),
    },
    expressions: {},
    root: ROOT,
    boneOffsets: { spine: turn([1, 0, 0], -0.15), chest: turn([0, 1, 0.4], 0.3), head: turn([0, 0, 1], 0.2) },
    boneTranslations: { hips: [0.01, 0.02, -0.03], leftUpperArm: [0.02, 0.01, -0.015], leftHand: [0, 0.02, 0.01] },
};
// A raw position is in the frame of the file: for VRM 0, X and Z have the other sign.
const forVrm0 = (pose: AvatarPose): AvatarPose => ({
    ...pose,
    bones: Object.fromEntries(Object.entries(pose.bones).map(([name, bone]) => [name,
        bone.space === 'raw' && bone.position ? { ...bone, position: [-bone.position[0], bone.position[1], -bone.position[2]] as Vec3 } : bone])),
});
const without = (pose: AvatarPose, ...keys: (keyof AvatarPose)[]): AvatarPose =>
    Object.fromEntries(Object.entries(pose).filter(([key]) => !keys.includes(key as keyof AvatarPose))) as unknown as AvatarPose;
// R12: a rig without a chest. The base spine and the base chest are under each case, so an error in the
// baseline after the fold changes the result.
const TORSO_BASE = { hips: FULL.baseBones!.hips!, spine: FULL.baseBones!.spine!, chest: FULL.baseBones!.chest!, leftUpperArm: FULL.baseBones!.leftUpperArm! };
const torso = (more: Partial<AvatarPose>): AvatarPose => ({ avatarId: 'a', baseBones: TORSO_BASE, bones: {}, expressions: {}, ...more });
const CHEST_TRACKED = normalized(turn([1, 0, 0.3], 0.5), { weight: 0.4 });
const SPINE_TRACKED = normalized(turn([0, 0.2, 1], 0.45), { weight: 0.6 });
const chestlessCases = (name: string, modelName: string): CaseDef[] => [
    { name: `${name}: a base chest value`, model: modelName, pose: torso({ bones: { leftUpperArm: normalized(turn([1, 0, 1], 0.7), { weight: 0.35 }) } }), transform: IDENTITY_TRANSFORM },
    { name: `${name}: a tracked chest without a tracked spine`, model: modelName, pose: torso({ bones: { chest: CHEST_TRACKED } }), transform: PLACED },
    { name: `${name}: a tracked chest with a tracked spine`, model: modelName, pose: torso({ bones: { chest: CHEST_TRACKED, spine: SPINE_TRACKED } }), transform: IDENTITY_TRANSFORM },
    { name: `${name}: a tracked spine before a tracked chest`, model: modelName, pose: torso({ bones: { spine: SPINE_TRACKED, chest: CHEST_TRACKED } }), transform: IDENTITY_TRANSFORM },
    { name: `${name}: a tracked chest and no base bones`, model: modelName, pose: { avatarId: 'a', bones: { chest: CHEST_TRACKED }, expressions: {} }, transform: IDENTITY_TRANSFORM },
    {
        name: `${name}: a chest offset and a chest translation`, model: modelName, transform: TURNED,
        pose: torso({ bones: { chest: CHEST_TRACKED, spine: SPINE_TRACKED }, root: ROOT, boneOffsets: { chest: turn([0, 1, 0.4], 0.3), spine: turn([1, 0, 0], -0.15) }, boneTranslations: { chest: [0.01, 0, 0.02], spine: [0, 0.03, 0.01] } }),
    },
    { name: `${name}: a chest offset alone`, model: modelName, pose: torso({ boneOffsets: { chest: turn([0, 1, 0.4], 0.3) } }), transform: IDENTITY_TRANSFORM },
    // A raw spine replaces the normalized value that the chest gave to the spine.
    { name: `${name}: a tracked chest under a raw spine`, model: modelName, pose: torso({ bones: { chest: CHEST_TRACKED, spine: raw(turn([0, 0.2, 1], 0.45), { weight: 0.6 }) }, boneOffsets: { chest: turn([0, 1, 0.4], 0.3) } }), transform: IDENTITY_TRANSFORM },
    { name: `${name}: a tracked chest under a raw spine and no base bones`, model: modelName, pose: { avatarId: 'a', bones: { chest: CHEST_TRACKED, spine: raw(turn([0, 0.2, 1], 0.45), { weight: 0.6 }) }, expressions: {} }, transform: IDENTITY_TRANSFORM },
    // The rig has no chest node, so a raw chest moves nothing.
    { name: `${name}: a raw chest`, model: modelName, pose: torso({ bones: { chest: raw(turn([1, 0, 0.3], 0.5)) } }), transform: IDENTITY_TRANSFORM },
];
const NORMALIZED_ONLY = { ...without(FULL, 'boneTranslations'), boneTranslations: { hips: FULL.boneTranslations!.hips! } };
const CASES: CaseDef[] = [
    { name: 'VRM 1: no pose', model: 'vrm1', pose: null, transform: IDENTITY_TRANSFORM },
    { name: 'VRM 1: no pose under an entity transform', model: 'vrm1', pose: null, transform: PLACED },
    { name: 'VRM 1: a pose without bones', model: 'vrm1', pose: { avatarId: 'a', bones: {}, expressions: {}, root: ROOT }, transform: IDENTITY_TRANSFORM },
    { name: 'VRM 1: each pose kind', model: 'vrm1', pose: FULL, transform: PLACED },
    { name: 'VRM 1: each pose kind without a transform', model: 'vrm1', pose: without(FULL, 'root'), transform: IDENTITY_TRANSFORM },
    { name: 'VRM 1: raw bones', model: 'vrm1', pose: RAW, transform: PLACED },
    { name: 'VRM 1: raw bones and no base bones', model: 'vrm1', pose: without(RAW, 'baseBones'), transform: IDENTITY_TRANSFORM },
    { name: 'VRM 0: no pose', model: 'vrm0', pose: null, transform: IDENTITY_TRANSFORM },
    { name: 'VRM 0: each pose kind', model: 'vrm0', pose: FULL, transform: PLACED },
    { name: 'VRM 0: each pose kind without a transform', model: 'vrm0', pose: without(FULL, 'root'), transform: IDENTITY_TRANSFORM },
    { name: 'VRM 0: raw bones', model: 'vrm0', pose: forVrm0(RAW), transform: PLACED },
    { name: 'VRM 0: raw bones and no base bones', model: 'vrm0', pose: without(forVrm0(RAW), 'baseBones'), transform: TURNED },
    ...chestlessCases('No chest', 'chestless'),
    ...chestlessCases('No chest, VRM 0', 'chestless0'),
    { name: 'Rotated rest: no pose', model: 'rotatedRest', pose: null, transform: PLACED },
    // A bone translation has the units of its parent node, so the scale of the armature changes it. `skeletonOf`
    // does not know that scale (a limit of the contract), so this case has no bone translation.
    { name: 'Rotated rest: normalized bones', model: 'rotatedRest', pose: without(FULL, 'boneTranslations'), transform: PLACED },
    { name: 'Node between bones: no pose', model: 'between', pose: null, transform: IDENTITY_TRANSFORM },
    { name: 'Node between bones: normalized bones', model: 'between', pose: NORMALIZED_ONLY, transform: PLACED },
    { name: 'Node between bones: each pose kind', model: 'between', pose: FULL, transform: TURNED },
    { name: 'Rotated rest: raw bones', model: 'rotatedRest', pose: RAW, transform: IDENTITY_TRANSFORM },
];

// ---- three-vrm.
const round = (value: number) => Number(value.toFixed(9)) + 0;
function build(def: ModelDef) {
    const scene = new Group();
    const nodes = def.nodes.map(node => {
        const object = new Object3D();
        object.name = node.name;
        object.position.fromArray(node.translation);
        if (node.rotation) object.quaternion.fromArray(node.rotation);
        if (node.scale) object.scale.fromArray(node.scale);
        return object;
    });
    const children = new Set(def.nodes.flatMap(node => node.children ?? []));
    def.nodes.forEach((node, index) => { for (const child of node.children ?? []) nodes[index]!.add(nodes[child]!); });
    nodes.forEach((object, index) => { if (!children.has(index)) scene.add(object); });
    scene.updateMatrixWorld(true);
    const bones = Object.fromEntries(Object.entries(def.humanBones).map(([name, index]) => [name, { node: nodes[index]! }])) as VRMHumanBones;
    // The order of the VRM loader: the humanoid from the file, its normalized rig under the scene, then the VRM 0 turn.
    const humanoid = new VRMHumanoid(bones);
    scene.add(humanoid.normalizedHumanBonesRoot);
    const modelPositions = Object.fromEntries(Object.entries(bones).map(([name, bone]) => [name, bone!.node.getWorldPosition(new Vector3()).toArray().map(round) as Vec3]));
    const meta = def.metaVersion === '0' ? { metaVersion: '0' as const, title: 'generated' } : { metaVersion: '1' as const, name: 'generated', authors: ['tests'], licenseUrl: 'https://example.com' };
    const vrm = new VRM({ scene, humanoid, meta } as ConstructorParameters<typeof VRM>[0]);
    VRMUtils.rotateVRM0(vrm);
    return { vrm, nodes, bones, modelPositions };
}
// The rig that the host gives for the model. `identityRest` is the rule of `vrm_rig`: each humanoid bone node has
// no rest rotation, and each node above the hips has no rotation and a scale of 1.
function rigOf(def: ModelDef): AvatarRig {
    const still = (node: NodeDef) => !node.rotation || node.rotation.slice(0, 3).every(value => Math.abs(value) <= 1e-5);
    const parent = new Map(def.nodes.flatMap((node, index) => (node.children ?? []).map(child => [child, index] as const)));
    const above: NodeDef[] = [];
    for (let at = parent.get(def.humanBones.hips!); at !== undefined; at = parent.get(at)) above.push(def.nodes[at]!);
    return {
        metaVersion: def.metaVersion,
        restPositions: Object.fromEntries(Object.entries(def.humanBones).map(([name, index]) => [name, def.nodes[index]!.translation])),
        identityRest: Object.values(def.humanBones).every(index => still(def.nodes[index]!)) && above.every(node => still(node) && !node.scale),
        modelPositions: build(def).modelPositions,
    };
}
// The product of the local rotations from `top` down to `node`. A matrix would mix the axis scales of the entity
// into the rotation, so the rotation comes from the quaternions.
const chain = (node: Object3D, top: Object3D) => {
    const rotation = node.quaternion.clone();
    for (let at = node.parent; at; at = at.parent) {
        rotation.premultiply(at.quaternion);
        if (at === top) return rotation;
    }
    throw new Error(`${node.name} is not under ${top.name}`);
};
function skeleton(def: ModelDef, pose: AvatarPose | null, transform: Transform) {
    const { vrm, bones } = build(def);
    const binding = createAvatarBinding(vrm);
    binding.root.position.fromArray(transform.position);
    binding.root.quaternion.fromArray(transform.rotation);
    binding.root.scale.fromArray(transform.scale);
    binding.root.updateMatrixWorld(true);
    const names = Object.keys(bones) as VRMHumanBoneName[];
    const rawNode = (name: VRMHumanBoneName) => vrm.humanoid.getRawBoneNode(name)!;
    const normalizedNode = (name: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(name)!;
    // The rest rotation of each node in the frame above the model, with the VRM 0 turn of the scene.
    const rest = new Map([...names.map(rawNode), ...names.map(normalizedNode)].map(node => [node, chain(node, vrm.scene).invert()]));
    binding.apply(pose ?? undefined);
    binding.root.updateMatrixWorld(true);
    // The rotation of a bone in the pose frame: its world rotation, without its rest rotation. It is the identity
    // at rest for an entity without a rotation, on VRM 0 and on VRM 1.
    const turned = (node: Object3D) => chain(node, binding.root).multiply(rest.get(node)!);
    const frames = Object.fromEntries(names.map(name => [name, {
        position: rawNode(name).getWorldPosition(new Vector3()).toArray().map(round) as Vec3,
        rotation: turned(rawNode(name)).toArray().map(round) as Quat,
    }]));
    const [sx, sy, sz] = transform.scale;
    return { frames, normalized: Object.fromEntries(names.map(name => [name, turned(normalizedNode(name)).toArray() as Quat])), scale: round((Math.abs(sx) + Math.abs(sy) + Math.abs(sz)) / 3) };
}
const hasRaw = (pose: AvatarPose | null) => Object.values(pose?.bones ?? {}).some(bone => bone.space === 'raw');
const expectedOf = (item: CaseDef): Expected => {
    // R9: `skeletonOf` gives no skeleton for raw bones on a rig with a rotated rest.
    if (hasRaw(item.pose) && !rigOf(MODELS[item.model]!).identityRest) return { reason: 'rawBones' };
    const { frames, scale } = skeleton(MODELS[item.model]!, item.pose, item.transform);
    return { bones: frames, scale };
};
const document = () => ({
    about: 'Skeleton vectors (physics slice 1 R14). packages/renderer/test/skeleton-vectors.test.ts makes this file from three-vrm. Do not edit it by hand.',
    tolerance: TOLERANCE,
    models: Object.fromEntries(Object.entries(MODELS).map(([name, def]) => [name, { ...def, rig: rigOf(def) }])),
    cases: CASES.map(item => ({ ...item, expected: expectedOf(item) })),
});
// Objects on their own lines to a depth of 5; a bone, a node, or a list of numbers stays on one line.
const format = (value: unknown, depth = 0): string => {
    if (depth >= 5 || value === null || typeof value !== 'object' || (Array.isArray(value) && value.every(item => typeof item !== 'object'))) return JSON.stringify(value);
    const pad = ' '.repeat(depth + 1), entries = Array.isArray(value) ? value.map(item => format(item, depth + 1)) : Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${format(item, depth + 1)}`);
    return `${Array.isArray(value) ? '[' : '{'}\n${entries.map(entry => pad + entry).join(',\n')}\n${' '.repeat(depth)}${Array.isArray(value) ? ']' : '}'}`;
};
const sameQuat = (a: Quat, b: Quat) => {
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    return a.every((value, index) => Math.abs(value - Math.sign(dot || 1) * b[index]!) <= TOLERANCE);
};
const sameVec = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((value, index) => Math.abs(value - b[index]!) <= TOLERANCE);

const computed = document();
if (process.env.OPENSEKAI_UPDATE_FIXTURES) writeFileSync(FILE, `${format(computed)}\n`);
type Stored = ReturnType<typeof document>;
const stored = JSON.parse(readFileSync(FILE, 'utf8')) as Stored;
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

it('the vector file has the models and the cases of this test', () => {
    expect(stored.tolerance).toBe(TOLERANCE);
    expect(Object.fromEntries(Object.entries(stored.models).map(([name, { rig: _rig, ...def }]) => [name, def]))).toEqual(plain(MODELS));
    expect(stored.cases.map(({ expected: _expected, ...item }) => item)).toEqual(plain(CASES));
    expect(new Set(CASES.map(item => item.name)).size).toBe(CASES.length);
    for (const item of CASES) if (item.pose) expect(AvatarPoseSchema.safeParse(item.pose).success, item.name).toBe(true);
});
it.each(Object.keys(MODELS))('three gives the rig of the vector file: %s', name => {
    const rig = rigOf(MODELS[name]!), file = stored.models[name]!.rig;
    expect(AvatarRigSchema.safeParse(file).success).toBe(true);
    expect({ ...file, modelPositions: undefined }).toEqual({ ...plain(rig), modelPositions: undefined });
    expect(Object.keys(file.modelPositions!).sort()).toEqual(Object.keys(rig.modelPositions!).sort());
    for (const [bone, position] of Object.entries(rig.modelPositions!)) expect(sameVec(file.modelPositions![bone]!, position), bone).toBe(true);
});
it('the rest rule of each model is the rule that the cases need', () => {
    expect(Object.fromEntries(Object.entries(MODELS).map(([name, def]) => [name, rigOf(def).identityRest])))
        .toEqual({ vrm1: true, vrm0: true, chestless: true, chestless0: true, rotatedRest: false, between: true });
    // The models without a chest have the node, and it is not a humanoid bone.
    expect(MODELS.chestless!.humanBones.chest).toBeUndefined();
    expect(Object.keys(MODELS.vrm1!.humanBones)).not.toContain('upperChest');
});
it.each(CASES.map(item => item.name))('three-vrm gives the expected skeleton: %s', name => {
    const item = CASES.find(entry => entry.name === name)!, file = stored.cases.find(entry => entry.name === name)!.expected as Expected;
    const expected = expectedOf(item);
    if ('reason' in expected) {
        expect(file).toEqual(expected);
        return;
    }
    if ('reason' in file) throw new Error('the file has a reason for a case that has a skeleton');
    expect(file.scale).toBeCloseTo(expected.scale, 9);
    expect(Object.keys(file.bones).sort()).toEqual(Object.keys(expected.bones).sort());
    for (const [bone, frame] of Object.entries(expected.bones)) {
        expect(sameVec(file.bones[bone]!.position, frame.position), `${bone} position ${file.bones[bone]!.position} / ${frame.position}`).toBe(true);
        expect(sameQuat(file.bones[bone]!.rotation, frame.rotation), `${bone} rotation ${file.bones[bone]!.rotation} / ${frame.rotation}`).toBe(true);
    }
});
// V1: without raw bones, the rotation of a bone in the pose frame is the rotation of its normalized bone.
it.each(CASES.filter(item => !hasRaw(item.pose)).map(item => item.name))('the rotation is the rotation of the normalized bone: %s', name => {
    const item = CASES.find(entry => entry.name === name)!;
    const { frames, normalized } = skeleton(MODELS[item.model]!, item.pose, item.transform);
    for (const [bone, frame] of Object.entries(frames)) expect(sameQuat(frame.rotation, normalized[bone]!), bone).toBe(true);
});
it('the rest pose has no rotation in the pose frame, and the positions of the model', () => {
    for (const name of Object.keys(MODELS)) {
        const def = MODELS[name]!, { frames } = skeleton(def, null, IDENTITY_TRANSFORM), sign = def.metaVersion === '0' ? -1 : 1;
        for (const [bone, frame] of Object.entries(frames)) {
            expect(sameQuat(frame.rotation, [0, 0, 0, 1]), `${name} ${bone}`).toBe(true);
            const [x, y, z] = rigOf(def).modelPositions![bone]!;
            expect(sameVec(frame.position, [x * sign, y, z * sign]), `${name} ${bone}`).toBe(true);
        }
    }
});
