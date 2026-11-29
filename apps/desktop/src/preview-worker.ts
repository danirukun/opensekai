/// <reference lib="webworker" />
import { connectClient, type RendererClient } from '@opensekai/browser-client';
import { QUALITY_PROFILES, type AppError, type Reply, type RuntimeFrame, type SceneView } from '@opensekai/contracts';
import {
 SRGBColorSpace,
 Texture,
 createProxyViewportSurface,
 createRenderer,
 visibleCounter,
 type EditorOptions,
 type RendererHandle,
 type ScreenVideoPlayer,
 type VideoScreenHost,
} from '@opensekai/renderer';
import { createPreviewPump, type FrameScheduler } from './preview-pump';
import { playbackState, samePlayback, type PlaybackState } from './editor/screen';
import {
 createRpcTracker,
 type MainToPreviewMessage,
 type PreviewToMainMessage,
 type ViewportInputMessage,
} from './preview-worker-protocol';

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: PreviewToMainMessage) => { self.postMessage(msg); };

const workerScheduler: FrameScheduler = typeof globalThis.requestAnimationFrame === 'function'
 ? { request: cb => globalThis.requestAnimationFrame(cb), cancel: id => globalThis.cancelAnimationFrame(id) }
 : { request: cb => Number(setTimeout(cb, 16)), cancel: id => clearTimeout(id) };

interface WorkerVideoEntry {
 texture: Texture;
 current: ImageBitmap;
 warning: AppError | null;
 failure?: string;
 disposed: boolean;
}

const rpc = createRpcTracker();
let stopped = false;
let previewClient: RendererClient | null = null;
let renderer: RendererHandle | null = null;
let surface = createProxyViewportSurface();
let stopAll = () => {};

let nextVideoId = 1;
const pendingVideoOpens = new Map<number, {
 resolve: (info: { width: number; height: number; alpha: boolean; bitmap: ImageBitmap }) => void;
 reject: (error: AppError) => void;
}>();
const activeVideos = new Map<number, WorkerVideoEntry>();

const videoHost: VideoScreenHost = {
 async open(assetId, options): Promise<ScreenVideoPlayer> {
  const playerId = nextVideoId++;
  post({ kind: 'videoOpen', playerId, assetId, loop: options.loop, volume: options.volume });
  const opened = await new Promise<{ width: number; height: number; alpha: boolean; bitmap: ImageBitmap }>((resolve, reject) => {
   pendingVideoOpens.set(playerId, { resolve, reject });
  });
  if (stopped) {
   opened.bitmap.close();
   post({ kind: 'videoDispose', playerId });
   throw { code: 'CANCELLED', message: 'Renderer disposed', ids: [] };
  }
  const texture = new Texture(opened.bitmap);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.premultiplyAlpha = false;
  texture.needsUpdate = true;

  const entry: WorkerVideoEntry = { texture, current: opened.bitmap, warning: null, disposed: false };
  activeVideos.set(playerId, entry);

  return {
   texture,
   width: opened.width,
   height: opened.height,
   alpha: opened.alpha,
   sync(playbackEntry, content, visible) {
    if (entry.disposed) return null;
    post({ kind: 'videoSync', playerId, entry: playbackEntry ? { playing: playbackEntry.playing, positionMs: playbackEntry.positionMs } : undefined, content, visible });
    return entry.warning;
   },
   pause() {
    if (!entry.disposed) post({ kind: 'videoPause', playerId });
   },
   failure: () => entry.failure,
   settled: () => Promise.resolve(),
   dispose() {
    if (entry.disposed) return;
    entry.disposed = true;
    activeVideos.delete(playerId);
    texture.dispose();
    entry.current.close();
    post({ kind: 'videoDispose', playerId });
   },
  };
 },
};

function dispatchViewportInput(input: ViewportInputMessage) {
 switch (input.type) {
  case 'pointerdown':
  case 'pointermove':
  case 'pointerup':
  case 'pointercancel':
  case 'lostpointercapture':
   surface.dispatch(input.type, input.event);
   return;
  case 'mousedown':
  case 'contextmenu':
   surface.dispatch(input.type, input.event);
   return;
  case 'wheel':
   surface.dispatch('wheel', input.event);
   return;
  case 'keydown':
  case 'keyup':
   surface.dispatch(input.type, input.event);
   return;
  case 'blur':
   surface.dispatch('blur', {});
   return;
  case 'windowblur':
   surface.dispatch('windowblur', {});
   return;
 }
}

function makeEditorOptions(): EditorOptions {
 return {
  onSelect(id) { post({ kind: 'editorSelect', id }); },
  onDraft(draft) { post({ kind: 'editorDraft', draft }); },
  onGestureEnd() { post({ kind: 'editorGestureEnd' }); },
  onNavigateEnd() { post({ kind: 'editorNavigateEnd' }); },
  onCycleCamera(direction) { post({ kind: 'editorCycleCamera', direction }); },
  onCommit(edit) {
   const id = rpc.nextId();
   const reply = rpc.register<Reply<{ revision: number }>>(id);
   post({ kind: 'editorRpc', id, method: 'commit', edit });
   return reply;
  },
  onNavigate(edit) {
   const id = rpc.nextId();
   const reply = rpc.register<Reply<{ revision: number }>>(id);
   post({ kind: 'editorRpc', id, method: 'navigate', edit });
   return reply;
  },
  onInspect(sceneId) {
   const id = rpc.nextId();
   const reply = rpc.register<Reply<SceneView>>(id);
   post({ kind: 'editorRpc', id, method: 'inspect', sceneId });
   return reply;
  },
 };
}

let setPreviewEnabled = (_enabled: boolean) => {};

async function handleInit(msg: Extract<MainToPreviewMessage, { kind: 'init' }>) {
 try {
  surface = createProxyViewportSurface({
   focus() { post({ kind: 'surfaceAction', action: { kind: 'focus' } }); },
   setPointerCapture(pointerId) { post({ kind: 'surfaceAction', action: { kind: 'setPointerCapture', pointerId } }); },
   releasePointerCapture(pointerId) { post({ kind: 'surfaceAction', action: { kind: 'releasePointerCapture', pointerId } }); },
   dispatchContextMenu(clientX, clientY) { post({ kind: 'surfaceAction', action: { kind: 'dispatchContextMenu', clientX, clientY } }); },
  });
  surface.setRect(msg.initialRect);

  previewClient = await connectClient(msg.preview);
  if (stopped) { previewClient.close(); return; }

  const activePreview = previewClient;
  const activeRenderer = await createRenderer({
   canvas: msg.canvas,
   viewportSurface: surface,
   outputId: 'preview_main',
   mode: msg.rendererMode,
   resources: activePreview,
   diagnostics: false,
   quality: QUALITY_PROFILES.preview_v1,
   editor: msg.hasEditor ? makeEditorOptions() : undefined,
   onWebLayerFrame: snapshot => { if (!stopped) post({ kind: 'webLayerSnapshot', snapshot }); },
   onModelInfo: (assetId, debug) => { if (!stopped) post({ kind: 'modelInfo', assetId, debug }); },
   videoHost,
   capture: {
    onStatus: listener => activePreview.onCaptureStatus(listener),
    open: (streamId, handlers) => activePreview.openCapture(streamId, handlers),
   },
  });
  if (stopped) {
   activeRenderer.dispose();
   activePreview.close();
   return;
  }
  renderer = activeRenderer;

  const offLoads = activeRenderer.onLoadStatus(entries => {
   if (!stopped) post({ kind: 'loadStatus', entries });
  });

  const previewEpoch = crypto.randomUUID();
  let decoderReported = false;
  const pump = createPreviewPump<RuntimeFrame>(async frame => {
   const applied = await activeRenderer.applyFrame(frame);
   if (!stopped) {
    post({ kind: 'frameApplied', counter: visibleCounter(frame.scene) });
    activePreview.sendApplied(applied);
    if (!decoderReported) {
     const report = activeRenderer.decoderReport(previewEpoch);
     if (report) {
      decoderReported = true;
      activePreview.sendDiagnostics?.(report);
     }
    }
   }
  }, error => {
   const code = (error as { code?: string })?.code;
   if (code !== 'CANCELLED') console.error('Preview worker submission failed', code ?? 'UNAVAILABLE');
  }, workerScheduler);

  let playback: PlaybackState = new Map();
  const offFrame = activePreview.onFrame(frame => {
   const next = playbackState(frame);
   if (!samePlayback(playback, next)) {
    playback = next;
    post({ kind: 'playback', entries: [...next.entries()] });
   }
   pump.offer(frame);
  });

  let previewEnabled = true;
  const pauseVideos = () => activeRenderer.pauseVideos();
  setPreviewEnabled = (enabled: boolean) => {
   previewEnabled = enabled;
   pump.setEnabled(enabled);
   if (!enabled) pauseVideos();
  };

  const offScreenshot = activePreview.onScreenshot(async params => {
   const release = pump.wake();
   try {
    return { ok: true, data: await activeRenderer.screenshot(params.cameraId, params.expectedRevision) };
   } catch (error) {
    const e = error as Partial<AppError>;
    return { ok: false, error: { code: e.code ?? 'UNAVAILABLE', message: e.code ? e.message ?? 'Screenshot failed' : 'Screenshot failed', ids: e.ids ?? [] } };
   } finally {
    release();
    if (!previewEnabled) pauseVideos();
   }
  });

  stopAll = () => {
   offLoads();
   offFrame();
   offScreenshot();
   pump.stop();
   activeRenderer.dispose();
   activePreview.close();
  };

  post({ kind: 'ready' });
 } catch (error) {
  stopAll();
  const message = error instanceof Error ? error.message : String(error);
  post({ kind: 'initError', message });
 }
}

function disposeWorker() {
 if (stopped) return;
 stopped = true;
 for (const pending of pendingVideoOpens.values()) {
  pending.reject({ code: 'CANCELLED', message: 'Renderer disposed', ids: [] });
 }
 pendingVideoOpens.clear();
 for (const entry of activeVideos.values()) {
  entry.disposed = true;
  entry.texture.dispose();
  entry.current.close();
 }
 activeVideos.clear();
 rpc.rejectAll(new Error('Preview worker disposed'));
 stopAll();
 renderer = null;
 previewClient = null;
}

self.addEventListener('message', (event: MessageEvent<MainToPreviewMessage>) => {
 const msg = event.data;
 switch (msg.kind) {
  case 'init':
   void handleInit(msg);
   return;
  case 'setPreviewEnabled':
   setPreviewEnabled(msg.enabled);
   return;
  case 'dismissLoad':
   renderer?.dismissLoad(msg.entityId);
   return;
  case 'editorSync':
   renderer?.editor?.sync(msg.state);
   return;
  case 'editorCancel':
   renderer?.editor?.cancel();
   return;
  case 'viewportRect':
   surface.setRect(msg.rect);
   return;
  case 'viewportInput':
   dispatchViewportInput(msg.input);
   return;
  case 'rpcReply':
   rpc.settle(msg);
   return;
  case 'videoOpened': {
   const pending = pendingVideoOpens.get(msg.playerId);
   pendingVideoOpens.delete(msg.playerId);
   if (pending) pending.resolve({ width: msg.width, height: msg.height, alpha: msg.alpha, bitmap: msg.bitmap });
   else msg.bitmap.close();
   return;
  }
  case 'videoOpenError': {
   const pending = pendingVideoOpens.get(msg.playerId);
   pendingVideoOpens.delete(msg.playerId);
   pending?.reject({ code: msg.code, message: msg.message, ids: [] });
   return;
  }
  case 'videoFrame': {
   const entry = activeVideos.get(msg.playerId);
   if (!entry || entry.disposed) {
    msg.bitmap.close();
    return;
   }
   const old = entry.current;
   entry.current = msg.bitmap;
   entry.texture.image = msg.bitmap;
   entry.texture.needsUpdate = true;
   old.close();
   return;
  }
  case 'videoWarning': {
   const entry = activeVideos.get(msg.playerId);
   if (entry) entry.warning = msg.warning;
   return;
  }
  case 'videoFailure': {
   const entry = activeVideos.get(msg.playerId);
   if (entry) entry.failure = msg.message;
   return;
  }
  case 'dispose':
   disposeWorker();
   return;
 }
});
