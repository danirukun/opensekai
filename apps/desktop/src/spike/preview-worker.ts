import type { Backend, ResourceHost } from '@opensekai/contracts';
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
  disposeObject,
  freshModulePerPipeline,
  isLitMaterial,
  isWebKit,
  normalizeRoom,
  roomEnvironmentMap,
  roomIrradiance,
  setRoomFill,
  watchPipelineErrors,
  type Object3D,
  type PipelineDevice,
} from '@opensekai/renderer/spike';
import { countSceneGeometry } from './baseline';
import type { ShaderProfile } from './types';

export interface PreviewWorkerRunCommand {
  readonly kind: 'run';
  readonly canvas: OffscreenCanvas;
  readonly assetOrigin: string;
  readonly assetToken: string;
  readonly assetId: string;
  readonly assetKind: 'avatar' | 'environment';
  readonly mode: 'auto' | 'force-webgl2';
  readonly maxTextureSize: 1024 | 2048;
  readonly userAgent: string;
  readonly verifyResizeAndRecreate: boolean;
}

export type PreviewWorkerMessage =
  | { readonly kind: 'progress'; readonly message: string }
  | {
      readonly kind: 'done';
      readonly ok: boolean;
      readonly backend: Backend | 'unknown';
      readonly bytes: number;
      readonly meshCount: number;
      readonly materialCount: number;
      readonly shaderProfile: ShaderProfile;
      readonly webgpuInitOk: boolean;
      readonly renderOk: boolean;
      readonly resizeOk: boolean;
      readonly disposeRecreateOk: boolean;
      readonly pipelineErrors: readonly string[];
      readonly workerStagesMs: {
        readonly fetch: number;
        readonly parse: number;
        readonly prepare: number;
        readonly install: number;
      };
      readonly error: string | null;
    };

async function initOffscreenRenderer(canvas: OffscreenCanvas, mode: 'auto' | 'force-webgl2') {
  const renderer = new WebGPURenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    alpha: true,
    antialias: false,
    samples: 0,
    forceWebGL: mode === 'force-webgl2',
    trackTimestamp: false,
  });
  try {
    await renderer.init();
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  const flags = renderer.backend as unknown as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean };
  const backend: Backend = flags.isWebGPUBackend ? 'webgpu' : flags.isWebGLBackend ? 'webgl2' : (() => {
    renderer.dispose();
    throw new Error('Unknown OffscreenCanvas backend');
  })();
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  return { renderer, backend };
}

function makeWorkerResources(origin: string, token: string, onBytes: (bytes: number) => void, onFetchMs: (ms: number) => void): ResourceHost {
  return {
    async readAsset(id: string) {
      const start = performance.now();
      const response = await fetch(`${origin}/assets/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Worker fetch failed: HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      onBytes(buffer.byteLength);
      onFetchMs(Math.round((performance.now() - start) * 10) / 10);
      return buffer;
    },
  };
}

const post = (msg: PreviewWorkerMessage) => { (self as unknown as Worker).postMessage(msg); };

self.onmessage = async (event: MessageEvent<PreviewWorkerRunCommand>) => {
  const cmd = event.data;
  if (cmd.kind !== 'run') return;

  let backend: Backend | 'unknown' = 'unknown';
  let bytes = 0;
  let fetchMs = 0;
  let parseMs = 0;
  let prepareMs = 0;
  let installMs = 0;
  let meshCount = 0;
  let materialCount = 0;
  let shaderProfile: ShaderProfile = 'unknown';
  let webgpuInitOk = false;
  let renderOk = false;
  let resizeOk = false;
  let disposeRecreateOk = false;
  const pipelineErrors: string[] = [];

  let renderer: WebGPURenderer | null = null;
  let scene: Scene | null = null;
  let root: Object3D | null = null;
  let disposeAsset: (() => void) | null = null;
  let disposeMaterials: (() => void) | null = null;
  let unwatchPipelines: (() => void) | null = null;
  let restoreModules: (() => void) | null = null;
  let environmentLight: ReturnType<typeof createEnvironmentLight> | null = null;
  let sceneLights: ReturnType<typeof createSceneLights> | null = null;

  const releaseGpu = () => {
    if (root && scene) {
      scene.remove(root);
    }
    if (disposeMaterials) {
      disposeMaterials();
      disposeMaterials = null;
      root = null;
    } else if (root) {
      disposeObject(root);
      root = null;
    }
    disposeAsset?.();
    disposeAsset = null;
    environmentLight?.dispose();
    environmentLight = null;
    sceneLights?.dispose();
    sceneLights = null;
    restoreModules?.();
    restoreModules = null;
    unwatchPipelines?.();
    unwatchPipelines = null;
    renderer?.dispose();
    renderer = null;
    scene = null;
  };

  const donePayload = (ok: boolean, error: string | null): PreviewWorkerMessage => ({
    kind: 'done',
    ok,
    backend,
    bytes,
    meshCount,
    materialCount,
    shaderProfile,
    webgpuInitOk,
    renderOk,
    resizeOk,
    disposeRecreateOk,
    pipelineErrors,
    workerStagesMs: { fetch: fetchMs, parse: Math.max(0, parseMs), prepare: prepareMs, install: installMs },
    error,
  });

  try {
    post({ kind: 'progress', message: `Probe B (${cmd.mode}): initializing OffscreenCanvas renderer…` });
    const initial = await initOffscreenRenderer(cmd.canvas, cmd.mode);
    renderer = initial.renderer;
    backend = initial.backend;
    webgpuInitOk = backend === 'webgpu';
    renderer.setSize(cmd.canvas.width, cmd.canvas.height, false);

    const device = backend === 'webgpu'
      ? (renderer.backend as unknown as { device?: PipelineDevice }).device
      : undefined;
    if (device) {
      unwatchPipelines = watchPipelineErrors(device, failure => { pipelineErrors.push(failure.message); });
      if (isWebKit(cmd.userAgent)) restoreModules = freshModulePerPipeline(device);
    }

    scene = new Scene();
    scene.background = null;
    const camera = new PerspectiveCamera(35, cmd.canvas.width / Math.max(1, cmd.canvas.height), 0.1, 100);
    camera.position.set(0, 1.35, 3.0);
    camera.lookAt(0, 1.2, 0);

    sceneLights = createSceneLights(scene, renderer);
    sceneLights.apply([]);
    environmentLight = createEnvironmentLight(renderer, roomEnvironmentMap(renderer));
    const characterShare = createCharacterShare();

    const resources = makeWorkerResources(cmd.assetOrigin, cmd.assetToken, b => { bytes = b; }, ms => { fetchMs = ms; });
    const loadAsset = createAssetLoader(resources, { maxTextureSize: cmd.maxTextureSize });

    post({ kind: 'progress', message: `Probe B (${cmd.mode}): fetching and parsing inside worker…` });
    const parseStart = performance.now();
    const asset = await loadAsset(cmd.assetId);
    disposeAsset = asset.dispose;
    parseMs = Math.round((performance.now() - parseStart - fetchMs) * 10) / 10;

    post({ kind: 'progress', message: `Probe B (${cmd.mode}): compiling pipelines inside worker…` });
    const prepareStart = performance.now();
    if (cmd.assetKind === 'avatar') {
      if (!asset.vrm) throw new Error('Avatar asset has no VRM');
      const binding = createAvatarBinding(asset.vrm);
      const coefficients = await roomIrradiance(renderer).catch(() => null);
      if (coefficients) setRoomFill(characterShare, normalizeRoom(coefficients));
      for (const mat of binding.characters) mat.characterShare = characterShare;
      sceneLights.assign(binding.root, 'characters');
      root = binding.root;
    } else {
      const envRoot = cloneSkinned(asset.scene);
      root = envRoot;
      const unlit = copyUnlitMaterials(envRoot, isLitMaterial);
      const lit = environmentLight.apply(envRoot);
      disposeMaterials = () => { lit.dispose(); unlit.dispose(); disposeObject(envRoot); };
      capFileLightShadows(envRoot);
      sceneLights.assign(envRoot, 'environment');
    }

    const counts = countSceneGeometry(root);
    meshCount = counts.meshCount;
    materialCount = counts.materialCount;
    shaderProfile = counts.shaderProfile;

    const culled: Object3D[] = [];
    root.traverse(obj => { if (obj.frustumCulled) { culled.push(obj); obj.frustumCulled = false; } });
    try {
      await renderer.compileAsync(root, camera, scene);
    } finally {
      for (const obj of culled) obj.frustumCulled = true;
    }
    prepareMs = Math.round((performance.now() - prepareStart) * 10) / 10;

    post({ kind: 'progress', message: `Probe B (${cmd.mode}): drawing frames inside worker…` });
    const installStart = performance.now();
    scene.add(root);
    for (let i = 0; i < 5; i++) {
      root.rotation.y = i * 0.15;
      await renderer.renderAsync(scene, camera);
      await new Promise<void>(resolve => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
        else setTimeout(resolve, 16);
      });
    }
    installMs = Math.round((performance.now() - installStart) * 10) / 10;
    renderOk = pipelineErrors.length === 0;

    if (cmd.verifyResizeAndRecreate) {
      post({ kind: 'progress', message: 'Probe B: verifying OffscreenCanvas resize…' });
      const nextWidth = Math.max(320, Math.round(cmd.canvas.width * 0.75));
      const nextHeight = Math.max(180, Math.round(cmd.canvas.height * 0.75));
      renderer.setSize(nextWidth, nextHeight, false);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      await renderer.renderAsync(scene, camera);
      resizeOk = cmd.canvas.width === nextWidth && cmd.canvas.height === nextHeight;

      post({ kind: 'progress', message: 'Probe B: verifying dispose and recreate…' });
      const pipelineErrorsBeforeRecreate = pipelineErrors.length;
      releaseGpu();

      let secondUnwatch: (() => void) | null = null;
      try {
        const second = await initOffscreenRenderer(cmd.canvas, cmd.mode);
        try {
          const secondDevice = second.backend === 'webgpu'
            ? (second.renderer.backend as unknown as { device?: PipelineDevice }).device
            : undefined;
          if (secondDevice) {
            secondUnwatch = watchPipelineErrors(secondDevice, failure => { pipelineErrors.push(failure.message); });
          }
          const emptyScene = new Scene();
          await second.renderer.renderAsync(emptyScene, camera);
          const newPipelineErrors = pipelineErrors.length - pipelineErrorsBeforeRecreate;
          disposeRecreateOk =
            second.backend === initial.backend && newPipelineErrors === 0;
        } finally {
          secondUnwatch?.();
          second.renderer.dispose();
        }
      } catch {
        disposeRecreateOk = false;
      }
    }

    const checklistOk =
      renderOk && (!cmd.verifyResizeAndRecreate || (resizeOk && disposeRecreateOk));
    const pipelineError = pipelineErrors.length ? pipelineErrors.join('; ') : null;
    releaseGpu();
    post(donePayload(checklistOk, pipelineError));
  } catch (error) {
    releaseGpu();
    const message = error instanceof Error ? error.message : String(error);
    post(donePayload(false, message));
  }
};
