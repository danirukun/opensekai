import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName} from '@pixiv/three-vrm';
import {Texture, Vector3} from 'three';
import {
  BUILTIN_POSE_CATALOG,
  HAND_POSE_IDS,
  OVERLAY_POSE_IDS,
  type AvatarPose,
} from '@opensekai/contracts';
import {createAvatarBinding} from '../src/avatar-pose';
import {evaluateAvatarIdle} from '../../session/src/idle';
import {evaluateHandPose} from '../../session/src/hand-poses';
import {evaluateOverlayPose} from '../../session/src/overlay-poses';

// Real file boundary: local VRM 1.0 and VRM 0.x fixtures or library avatars.
const manifestPath = fileURLToPath(new URL('../../../fixtures/local/manifest.json', import.meta.url));
const fixturePath = (id: string): string | undefined => {
  if (!existsSync(manifestPath)) return undefined;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {assets: {path: string; record: {id: string}}[]};
  const path = manifest.assets.find(asset => asset.record.id === id)?.path;
  return path && existsSync(path) ? path : undefined;
};

const library =
  process.env.OPENSEKAI_ASSET_LIBRARY ??
  `${process.env.HOME}/Library/Application Support/com.oshi-connect.opensekai/assets/library`;
const libraryPath = (hash: string) => {
  const path = `${library}/avatar_${hash}.vrm`;
  return existsSync(path) ? path : undefined;
};

const vrm1Fixture = fileURLToPath(
  new URL('../../../fixtures/local/vrm1-constraint-twist-sample.vrm', import.meta.url),
);

const models = [
  {
    label: 'vrm1',
    path: existsSync(vrm1Fixture) ? vrm1Fixture : fixturePath('fixture_vrm_1'),
  },
  {
    label: 'vrm0',
    path:
      libraryPath('e129ba50645755b01f138a71d5b6b07fb3b06bbacb7a856259db87aa06f27e56') ??
      fixturePath('fixture_vrm0_arkit'),
  },
] as const;

const loadVrm = async (path: string, label: string): Promise<VRM> => {
  const bytes = readFileSync(path);
  const loader = new GLTFLoader();
  loader.register(() => ({name: 'test_no_images', loadTexture: () => Promise.resolve(new Texture())}) as never);
  loader.register(parser => new VRMLoaderPlugin(parser));
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await loader.parseAsync(copy as ArrayBuffer, '');
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) throw new Error(`${label} VRM failed to load`);
  VRMUtils.rotateVRM0(vrm);
  return vrm;
};

const pos = (vrm: VRM, bone: VRMHumanBoneName): Vector3 => {
  const node = vrm.humanoid.getRawBoneNode(bone);
  if (!node) throw new Error(`Missing bone ${bone}`);
  return node.getWorldPosition(new Vector3());
};

describe('built-in poses 3D FK sanity', () => {
  for (const model of models) {
    it.skipIf(!model.path)(`keeps all 85 body poses, idle, and 20 hand poses anatomically valid on ${model.label}`, async () => {
      const vrm = await loadVrm(model.path!, model.label);
      const binding = createAvatarBinding(vrm);

      // Measure standing rest hips height
      binding.apply({avatarId: 'a', bones: {}, expressions: {}});
      const restHipsY = pos(vrm, 'hips').y;
      const restLeftHand = pos(vrm, 'leftHand');
      const restRightHand = pos(vrm, 'rightHand');

      // 1. Default built-in idle: arms dropped down and hands slightly in front of elbows/hips, not behind
      binding.apply({avatarId: 'a', baseBones: evaluateAvatarIdle(0), bones: {}, expressions: {}});
      const idleHips = pos(vrm, 'hips');
      const idleLHand = pos(vrm, 'leftHand');
      const idleRHand = pos(vrm, 'rightHand');
      const idleLElbow = pos(vrm, 'leftLowerArm');
      const idleRElbow = pos(vrm, 'rightLowerArm');
      expect(idleLHand.y).toBeLessThan(restLeftHand.y - 0.15);
      expect(idleRHand.y).toBeLessThan(restRightHand.y - 0.15);
      expect(idleLHand.z).toBeGreaterThan(idleLElbow.z);
      expect(idleRHand.z).toBeGreaterThan(idleRElbow.z);
      expect(idleLHand.x).toBeGreaterThan(idleHips.x + 0.08);
      expect(idleRHand.x).toBeLessThan(idleHips.x - 0.08);

      // 2. All 85 built-in body poses: finite world positions, no NaN
      for (const id of OVERLAY_POSE_IDS) {
        const baseBones = evaluateOverlayPose(id, 300);
        binding.apply({avatarId: 'a', baseBones, bones: {}, expressions: {}});
        for (const bone of ['hips', 'head', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot'] as const) {
          const p = pos(vrm, bone);
          expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `${id}.${bone}`).toBe(true);
        }
      }

      // 3. Front-arm Face-Only poses place active hands IN FRONT of chest (+Z)
      for (const id of ['selfie', 'wave', 'mic', 'controller'] as const) {
        binding.apply({avatarId: 'a', baseBones: evaluateOverlayPose(id, 0), bones: {}, expressions: {}});
        const chest = pos(vrm, 'chest');
        const rHand = pos(vrm, 'rightHand');
        expect(rHand.z, `${id} rightHand should be in front of chest`).toBeGreaterThan(chest.z + 0.05);
      }
      // Wave specifically raises the right hand above chest height
      binding.apply({avatarId: 'a', baseBones: evaluateOverlayPose('wave', 0), bones: {}, expressions: {}});
      expect(pos(vrm, 'rightHand').y).toBeGreaterThan(pos(vrm, 'chest').y + 0.25);

      // 4. Hands-behind-back pose places both hands BEHIND hips (-Z)
      binding.apply({avatarId: 'a', baseBones: evaluateOverlayPose('idleCalmHandsOnBack', 0), bones: {}, expressions: {}});
      const backHips = pos(vrm, 'hips');
      expect(pos(vrm, 'leftHand').z).toBeLessThan(backHips.z);
      expect(pos(vrm, 'rightHand').z).toBeLessThan(backHips.z);

      // 5. All sitting & lying poses lower hips below standing height
      for (const meta of BUILTIN_POSE_CATALOG.filter(m => m.category === 'sitting')) {
        binding.apply({avatarId: 'a', baseBones: evaluateOverlayPose(meta.id, 0), bones: {}, expressions: {}});
        expect(pos(vrm, 'hips').y, `${meta.id} hips should be lower than rest`).toBeLessThan(restHipsY - 0.15);
      }

      // 6. All 20 hand poses apply cleanly to both hands
      for (const pose of HAND_POSE_IDS) {
        const bones: AvatarPose['bones'] = {
          ...evaluateHandPose('left', pose),
          ...evaluateHandPose('right', pose),
        };
        binding.apply({avatarId: 'a', bones, expressions: {}});
        expect(Number.isFinite(pos(vrm, 'rightIndexDistal').x)).toBe(true);
        expect(Number.isFinite(pos(vrm, 'leftIndexDistal').x)).toBe(true);
      }
    }, 60_000);
  }
});
