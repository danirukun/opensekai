import {
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
  capFileLightShadows,
  cloneSkinned,
  copyUnlitMaterials,
  createAssetLoader,
  createAvatarBinding,
  createCharacterShare,
  createEnvironmentLight,
  createSceneLights,
  createSnow,
  disposeObject,
  freshModulePerPipeline,
  initializeBackend,
  isLitMaterial,
  isWebKit,
  normalizeRoom,
  roomEnvironmentMap,
  roomIrradiance,
  setRoomFill,
  watchPipelineErrors,
  type Material,
  type Mesh,
  type Object3D,
  type PipelineDevice,
  type SnowEntity,
} from '@opensekai/renderer/spike';
import { DEFAULT_SNOW, type Backend } from '@opensekai/contracts';
import { createStallMeter } from './stall-meter';
import type { ProbeRunOptions, ShaderProfile, SpikeRunReport } from './types';

export function countSceneGeometry(root: Object3D): {
  meshCount: number;
  materialCount: number;
  shaderProfile: ShaderProfile;
} {
  let meshCount = 0;
  const materials = new Set<unknown>();
  let hasLilToon = false;
  let hasMToon = false;
  root.traverse(node => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of list) {
      if (!mat) continue;
      materials.add(mat);
      const name = mat.constructor?.name ?? '';
      if (name.includes('LilToon')) hasLilToon = true;
      else if (name.includes('MToon')) hasMToon = true;
    }
  });
  const shaderProfile: ShaderProfile = hasLilToon
    ? 'liltoon'
    : hasMToon
      ? 'mtoon'
      : materials.size > 0
        ? 'pbr'
        : 'unknown';
  return { meshCount, materialCount: materials.size, shaderProfile };
}

export async function installActiveSnow(options: {
  renderer: WebGPURenderer;
  scene: Scene;
  backendName: Backend | 'unknown';
  characterShare: ReturnType<typeof createCharacterShare>;
  assetId: string;
  kind: 'avatar' | 'environment';
  root: Object3D;
  avatarMaterials: readonly Material[];
}): Promise<{ dispose(): void }> {
  const activeSnow = createSnow({
    tint: options.characterShare.fill,
    compute: options.backendName === 'webgpu',
  });
  options.scene.add(activeSnow.flakes);
  const snowEntity: SnowEntity = {
    id: 'spike_snow',
    kind: 'snow',
    name: 'Snow',
    visible: true,
    transform: { position: [0, 2, 0], rotation: [0, 0, 0, 1], scale: [6, 4, 6] },
    snow: { ...DEFAULT_SNOW },
  };
  const avatars =
    options.kind === 'avatar'
      ? [
          {
            id: options.assetId,
            root: options.root,
            materials: options.avatarMaterials,
            clock: { sessionId: 'spike', tick: 1, elapsedMs: 16, resets: 0 },
          },
        ]
      : [];
  activeSnow.update(snowEntity, 0.016, 0.5, avatars, [options.root]);
  await activeSnow.render(options.renderer, options.scene);
  return { dispose: () => activeSnow.dispose() };
}

export async function runBaselineProbe(options: ProbeRunOptions): Promise<SpikeRunReport> {
  const startedAt = performance.now();
  const meter = createStallMeter();
  let bytes = 0;
  let meshCount = 0;
  let materialCount = 0;
  let shaderProfile: ShaderProfile = 'unknown';
  let backendName: SpikeRunReport['backend'] = 'unknown';
  let disposeAsset: (() => void) | null = null;
  let disposeMaterials: (() => void) | null = null;
  let unwatchPipelines: (() => void) | null = null;
  let restoreModules: (() => void) | null = null;
  let renderer: WebGPURenderer | null = null;
  let activeSnow: { dispose(): void } | null = null;
  let environmentLight: ReturnType<typeof createEnvironmentLight> | null = null;
  let sceneLights: ReturnType<typeof createSceneLights> | null = null;

  try {
    options.onProgress?.('Baseline: initializing renderer…');
    const init = await initializeBackend(options.canvas, options.mode, 0);
    renderer = init.renderer;
    backendName = init.backend;
    renderer.setSize(options.canvas.width, options.canvas.height, false);

    const device =
      backendName === 'webgpu'
        ? (renderer.backend as unknown as { device?: PipelineDevice }).device
        : undefined;
    const pipelineErrors: string[] = [];
    if (device) {
      unwatchPipelines = watchPipelineErrors(device, failure => {
        pipelineErrors.push(failure.message);
      });
      if (isWebKit(navigator.userAgent)) restoreModules = freshModulePerPipeline(device);
    }

    const scene = new Scene();
    scene.background = null;
    const camera = new PerspectiveCamera(35, options.canvas.width / Math.max(1, options.canvas.height), 0.1, 100);
    camera.position.set(0, 1.35, 3.0);
    camera.lookAt(0, 1.2, 0);

    sceneLights = createSceneLights(scene, renderer);
    sceneLights.apply([]);
    environmentLight = createEnvironmentLight(renderer, roomEnvironmentMap(renderer));
    const characterShare = createCharacterShare();

    const meteredResources = {
      async readAsset(id: string, onProgress?: (loaded: number, total: number | null) => void) {
        meter.beginStage('fetch');
        try {
          const buffer = await options.resources.readAsset(id, onProgress);
          bytes = buffer.byteLength;
          return buffer;
        } finally {
          meter.endStage('fetch');
        }
      },
    };
    const loadAsset = createAssetLoader(meteredResources, { maxTextureSize: options.maxTextureSize });

    meter.start();
    options.onProgress?.('Baseline: loading asset…');
    meter.beginStage('parse');
    const asset = await loadAsset(options.assetId);
    disposeAsset = asset.dispose;
    meter.endStage('parse');

    let root: Object3D;
    let avatarMaterials: readonly Material[] = [];
    meter.beginStage('prepare');
    options.onProgress?.('Baseline: compiling pipelines…');
    if (options.kind === 'avatar') {
      if (!asset.vrm) throw new Error('Avatar asset has no VRM');
      const binding = createAvatarBinding(asset.vrm);
      avatarMaterials = binding.characters;
      const coefficients = await roomIrradiance(renderer).catch(() => null);
      if (coefficients) setRoomFill(characterShare, normalizeRoom(coefficients));
      for (const mat of binding.characters) mat.characterShare = characterShare;
      sceneLights.assign(binding.root, 'characters');
      root = binding.root;
    } else {
      root = cloneSkinned(asset.scene);
      const unlit = copyUnlitMaterials(root, isLitMaterial);
      const lit = environmentLight.apply(root);
      disposeMaterials = () => {
        lit.dispose();
        unlit.dispose();
        disposeObject(root);
      };
      capFileLightShadows(root);
      sceneLights.assign(root, 'environment');
    }

    const counts = countSceneGeometry(root);
    meshCount = counts.meshCount;
    materialCount = counts.materialCount;
    shaderProfile = counts.shaderProfile;

    const culled: Object3D[] = [];
    root.traverse(obj => {
      if (obj.frustumCulled) {
        culled.push(obj);
        obj.frustumCulled = false;
      }
    });
    try {
      await renderer.compileAsync(root, camera, scene);
    } finally {
      for (const obj of culled) obj.frustumCulled = true;
    }
    meter.endStage('prepare');

    meter.beginStage('install');
    options.onProgress?.('Baseline: drawing first frame…');
    scene.add(root);
    if (options.withSnow) {
      activeSnow = await installActiveSnow({
        renderer,
        scene,
        backendName,
        characterShare,
        assetId: options.assetId,
        kind: options.kind,
        root,
        avatarMaterials,
      });
    }
    await renderer.renderAsync(scene, camera);
    meter.endStage('install');

    const stalls = meter.stop();

    return {
      track: 'baseline',
      status: pipelineErrors.length === 0 ? 'pass' : 'fail',
      error: pipelineErrors.length ? pipelineErrors.join('; ') : null,
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: backendName,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
    };
  } catch (error) {
    const stalls = meter.stop();
    return {
      track: 'baseline',
      status: 'fail',
      error: error instanceof Error ? error.message : String(error),
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: backendName,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
    };
  } finally {
    activeSnow?.dispose();
    environmentLight?.dispose();
    sceneLights?.dispose();
    disposeMaterials?.();
    disposeAsset?.();
    restoreModules?.();
    unwatchPipelines?.();
    renderer?.dispose();
  }
}