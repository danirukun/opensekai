import {
  CharacterLilToonMaterial,
  CharacterMToonMaterial,
  GLTFLoader,
  MToonMaterialLoaderPlugin,
  PerspectiveCamera,
  Scene,
  Texture,
  VRMLoaderPlugin,
  VRMUtils,
  WebGPURenderer,
  applyLilToonExpressionBinds,
  applyMissingShadeMultiply,
  capFileLightShadows,
  cloneSkinned,
  copyUnlitMaterials,
  createAvatarBinding,
  createCharacterShare,
  createEnvironmentLight,
  createSceneLights,
  disposeObject,
  enableLilToonNodeVRM,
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
  type Object3D,
  type PipelineDevice,
  type VRM,
} from '@opensekai/renderer/spike';
import DecodeWorker from './decode-worker?worker';
import type { DecodeRequest, DecodeResponse } from './decode-worker';
import { countSceneGeometry, installActiveSnow } from './baseline';
import { collectCompileTargets, compileIncrementally } from './compile-scheduler';
import { createStallMeter } from './stall-meter';
import type { MaterialCompileStat, ProbeRunOptions, ShaderProfile, SpikeRunReport } from './types';

const nextFrame = (): Promise<void> => new Promise(resolve => { requestAnimationFrame(() => resolve()); });

function runDecodeWorker(bytes: ArrayBuffer, maxTextureSize: 1024 | 2048): Promise<Extract<DecodeResponse, { ok: true }>> {
  return new Promise((resolve, reject) => {
    const worker = new DecodeWorker();
    const cleanup = () => { worker.terminate(); };
    worker.onmessage = (event: MessageEvent<DecodeResponse>) => {
      cleanup();
      if (event.data.ok) resolve(event.data);
      else reject(new Error(event.data.error));
    };
    worker.onerror = error => {
      cleanup();
      reject(new Error(error.message || 'Decode worker error'));
    };
    worker.onmessageerror = () => {
      cleanup();
      reject(new Error('Decode worker message error'));
    };
    const request: DecodeRequest = { bytes, maxTextureSize };
    worker.postMessage(request, [bytes]);
  });
}

export async function runTimeSliceProbe(options: ProbeRunOptions): Promise<SpikeRunReport> {
  const startedAt = performance.now();
  const meter = createStallMeter();
  let bytesLen = 0;
  let meshCount = 0;
  let materialCount = 0;
  let shaderProfile: ShaderProfile = 'unknown';
  let backendName: SpikeRunReport['backend'] = 'unknown';
  let perMaterialCompile: MaterialCompileStat[] = [];
  let loadedScene: Object3D | null = null;
  let disposeMaterials: (() => void) | null = null;
  let unwatchPipelines: (() => void) | null = null;
  let restoreModules: (() => void) | null = null;
  let renderer: WebGPURenderer | null = null;
  let preDecodedBitmaps: readonly (ImageBitmap | null)[] = [];
  let activeSnow: { dispose(): void } | null = null;
  let environmentLight: ReturnType<typeof createEnvironmentLight> | null = null;
  let sceneLights: ReturnType<typeof createSceneLights> | null = null;

  try {
    options.onProgress?.('Probe A: initializing renderer…');
    const init = await initializeBackend(options.canvas, options.mode, 0);
    renderer = init.renderer;
    backendName = init.backend;
    renderer.setSize(options.canvas.width, options.canvas.height, false);

    const device = backendName === 'webgpu'
      ? (renderer.backend as unknown as { device?: PipelineDevice }).device
      : undefined;
    const pipelineErrors: string[] = [];
    if (device) {
      unwatchPipelines = watchPipelineErrors(device, failure => { pipelineErrors.push(failure.message); });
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

    meter.start();

    options.onProgress?.('Probe A: fetching asset…');
    meter.beginStage('fetch');
    const fetched = await options.resources.readAsset(options.assetId);
    bytesLen = fetched.byteLength;
    meter.endStage('fetch');

    options.onProgress?.('Probe A: decoding JSON & images in worker…');
    meter.beginStage('inspect');
    const decoded = await runDecodeWorker(fetched, options.maxTextureSize);
    preDecodedBitmaps = decoded.bitmaps;
    meter.endStage('inspect');

    await nextFrame();

    options.onProgress?.('Probe A: parsing scene graph…');
    meter.beginStage('parse');
    const loader = new GLTFLoader();
    loader.register(parser => {
      const originalLoad = parser.loadImageSource.bind(parser);
      parser.loadImageSource = (index, imageLoader) => {
        const bitmap = preDecodedBitmaps[index];
        if (!bitmap) return originalLoad(index, imageLoader);
        const texture = new Texture(bitmap);
        texture.flipY = false;
        texture.needsUpdate = true;
        return Promise.resolve(texture);
      };
      return { name: 'OPENSEKAI_spike_predecoded_images' };
    });
    loader.register(parser => {
      const plugin = new VRMLoaderPlugin(parser, {
        mtoonMaterialPlugin: new MToonMaterialLoaderPlugin(parser, { materialType: CharacterMToonMaterial }),
      });
      const used: unknown[] = parser.json.extensionsUsed ?? [];
      return used.includes('VRMC_vrm') || used.includes('VRM')
        ? enableLilToonNodeVRM(plugin, { materialType: CharacterLilToonMaterial })
        : plugin;
    });

    const gltf = await loader.parseAsync(decoded.bytes, '');
    loadedScene = gltf.scene;
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (vrm) {
      await nextFrame();
      VRMUtils.rotateVRM0(vrm);
      applyLilToonExpressionBinds(vrm);
    }
    applyMissingShadeMultiply(gltf.scene);
    meter.endStage('parse');

    await nextFrame();

    options.onProgress?.('Probe A: time-sliced pipeline compile…');
    meter.beginStage('prepare');
    let root: Object3D;
    let avatarMaterials: readonly Material[] = [];
    if (options.kind === 'avatar') {
      if (!vrm) throw new Error('Avatar asset has no VRM');
      const binding = createAvatarBinding(vrm);
      avatarMaterials = binding.characters;
      await nextFrame();
      const coefficients = await roomIrradiance(renderer).catch(() => null);
      if (coefficients) setRoomFill(characterShare, normalizeRoom(coefficients));
      for (const mat of binding.characters) mat.characterShare = characterShare;
      sceneLights.assign(binding.root, 'characters');
      root = binding.root;
    } else {
      root = cloneSkinned(gltf.scene);
      const unlit = copyUnlitMaterials(root, isLitMaterial);
      const lit = environmentLight.apply(root);
      disposeMaterials = () => { lit.dispose(); unlit.dispose(); disposeObject(root); };
      capFileLightShadows(root);
      sceneLights.assign(root, 'environment');
    }

    const counts = countSceneGeometry(root);
    meshCount = counts.meshCount;
    materialCount = counts.materialCount;
    shaderProfile = counts.shaderProfile;

    await nextFrame();
    const targets = collectCompileTargets(root);
    const activeRenderer = renderer;
    perMaterialCompile = await compileIncrementally(
      targets,
      async target => {
        await activeRenderer.compileAsync(target.mesh as Object3D, camera, scene);
      },
      {
        budgetMs: 8,
        onItem: (done, total) => {
          options.onProgress?.(`Probe A: compiling mesh ${done}/${total}…`);
        },
      },
    );
    meter.endStage('prepare');

    await nextFrame();

    options.onProgress?.('Probe A: drawing first frame…');
    meter.beginStage('install');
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
      track: 'probe-a',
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
        bytes: bytesLen,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
      perMaterialCompile,
    };
  } catch (error) {
    const stalls = meter.stop();
    return {
      track: 'probe-a',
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
        bytes: bytesLen,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
      perMaterialCompile,
    };
  } finally {
    activeSnow?.dispose();
    environmentLight?.dispose();
    sceneLights?.dispose();
    disposeMaterials?.();
    if (loadedScene) disposeObject(loadedScene);
    for (const bmp of preDecodedBitmaps) bmp?.close();
    restoreModules?.();
    unwatchPipelines?.();
    renderer?.dispose();
  }
}