// Dev-only spike re-exports. Production code must not import `@opensekai/renderer/spike`.
export {
  createAssetLoader,
  disposeObject,
  extensionWarnings,
  inspectContainer,
  liveTextures,
  meshObjects,
} from './assets';
export { createAvatarBinding } from './avatar-pose';
export { initializeBackend } from './backend';
export { normalizeRoom } from './character-lighting-math';
export { CharacterLilToonMaterial } from './character-liltoon';
export { CharacterMToonMaterial, createCharacterShare, setRoomFill } from './character-mtoon';
export { createEnvironmentLight, roomEnvironmentMap, roomIrradiance } from './environment-light';
export { applyLilToonExpressionBinds } from './liltoon-binds';
export { copyUnlitMaterials, createMaterialBinding } from './material-values';
export { applyMissingShadeMultiply } from './mtoon-shade';
export { watchPipelineErrors, type PipelineDevice, type PipelineFailure } from './pipeline-diagnostics';
export { capFileLightShadows, createSceneLights, isLitMaterial } from './scene-lights';
export { createSnow, type SnowAvatar } from './snow';
export type { SnowEntity } from './snow-sky';
export { freshModulePerPipeline, isWebKit } from './webkit-shader-modules';

export {
  Box3,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Texture,
  WebGPURenderer,
  type Material,
  type Mesh,
  type Object3D,
} from 'three/webgpu';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
export { MToonMaterialLoaderPlugin, VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
export { enableLilToonNodeVRM, type LilToonNodeWarning } from '@mochiya/three-liltoon/webgpu';
