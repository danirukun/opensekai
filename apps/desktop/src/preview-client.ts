import PreviewWorker from './preview-worker?worker';
import { connectClient } from '@opensekai/browser-client';
import { QUALITY_PROFILES, type AppError, type AssetDebug, type ConnectionDescriptor, type RuntimeFrame } from '@opensekai/contracts';
import {
 createFpsCounterOverlay,
 createWebLayers,
 type AssetLoadStatus,
 type EditorHandle,
 type EditorOptions,
 type WebLayerSnapshot,
} from '@opensekai/renderer';
import { createPreviewPump } from './preview-pump';
import { playbackState, samePlayback, type PlaybackState } from './editor/screen';
import { createPreviewVideoHost } from './preview-video-host';
import {
 serializeKeyEvent,
 serializeMouseEvent,
 serializePointerEvent,
 serializeWheelEvent,
 type MainToPreviewMessage,
 type PreviewToMainMessage,
} from './preview-worker-protocol';

export interface PreviewFrameProbe { begin(): boolean; end(): void }

export interface PreviewRuntimeOptions {
 canvas: HTMLCanvasElement;
 remountCanvas?: () => Promise<HTMLCanvasElement>;
 preview: ConnectionDescriptor;
 rendererMode: 'auto' | 'force-webgl2';
 editorOptions?: EditorOptions;
 previewProbe?: PreviewFrameProbe;
 counterHost?: HTMLElement;
 webLayers?: { back: HTMLElement; front: HTMLElement };
}

export interface PreviewRuntime {
 editor?: EditorHandle;
 onLoadStatus(listener: (entries: AssetLoadStatus[]) => void): () => void;
 onPlayback(listener: (state: PlaybackState) => void): () => void;
 dismissLoad(entityId: string): void;
 modelInfo(assetId: string): AssetDebug | null;
 setPreviewEnabled(enabled: boolean): void;
 dispose(): void;
}

const WORKER_INIT_TIMEOUT_MS = 15_000;
const RIGHT_CLICK_PX = 4;

async function startWorkerPreview(options: PreviewRuntimeOptions): Promise<PreviewRuntime> {
 const { canvas, preview, rendererMode, editorOptions, previewProbe, counterHost, webLayers } = options;
 if (typeof canvas.transferControlToOffscreen !== 'function') {
  throw new Error('OffscreenCanvas transferControlToOffscreen unavailable');
 }

 const offscreen = canvas.transferControlToOffscreen();
 const worker = new PreviewWorker();
 const post = (msg: MainToPreviewMessage, transfer?: Transferable[]) => {
  if (transfer?.length) worker.postMessage(msg, transfer);
  else worker.postMessage(msg);
 };

 let disposed = false;
 let loads: AssetLoadStatus[] = [];
 const loadListeners = new Set<(entries: AssetLoadStatus[]) => void>();
 let playback: PlaybackState = new Map();
 const playbackListeners = new Set<(state: PlaybackState) => void>();
 const debugs = new Map<string, AssetDebug>();
 const fpsCounter = counterHost ? createFpsCounterOverlay({ host: counterHost, canvas }) : null;
 const webLayerSet = webLayers ? createWebLayers({ ...webLayers, interactive: false }) : null;
 let lastWebSnapshot: WebLayerSnapshot | null = null;

 const videoHost = createPreviewVideoHost(preview, {
  onOpened(playerId, info) {
   if (disposed) { info.bitmap.close(); return; }
   post({ kind: 'videoOpened', playerId, width: info.width, height: info.height, alpha: info.alpha, bitmap: info.bitmap }, [info.bitmap]);
  },
  onOpenError(playerId, code, message) {
   if (!disposed) post({ kind: 'videoOpenError', playerId, code, message });
  },
  onFrame(playerId, bitmap) {
   if (disposed) { bitmap.close(); return; }
   post({ kind: 'videoFrame', playerId, bitmap }, [bitmap]);
  },
  onWarning(playerId, warning) {
   if (!disposed) post({ kind: 'videoWarning', playerId, warning });
  },
  onFailure(playerId, message) {
   if (!disposed) post({ kind: 'videoFailure', playerId, message });
  },
 });

 const readRect = () => {
  const box = canvas.getBoundingClientRect();
  return { left: box.left, top: box.top, width: box.width, height: box.height };
 };

 let rightPress: { pointerId: number; x: number; y: number; moved: boolean } | null = null;
 let suppressMenu = false;
 let menuTimer: ReturnType<typeof setTimeout> | null = null;
 const detachDom: (() => void)[] = [];

 const listen = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
  canvas.addEventListener(type, handler, opts);
  detachDom.push(() => canvas.removeEventListener(type, handler, opts));
 };

 const syncRect = () => {
  if (disposed) return;
  post({ kind: 'viewportRect', rect: readRect() });
  if (lastWebSnapshot && webLayerSet) webLayerSet.renderSnapshot(lastWebSnapshot, canvas.clientWidth, canvas.clientHeight);
 };

 const attachDomBridge = () => {
  const resizeObserver = new ResizeObserver(syncRect);
  resizeObserver.observe(canvas);
  detachDom.push(() => resizeObserver.disconnect());

  const onWindowResize = () => syncRect();
  const onWindowScroll = () => syncRect();
  const onWindowBlur = () => {
   rightPress = null;
   post({ kind: 'viewportInput', input: { type: 'windowblur' } });
  };
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('scroll', onWindowScroll, true);
  window.addEventListener('blur', onWindowBlur);
  detachDom.push(() => {
   window.removeEventListener('resize', onWindowResize);
   window.removeEventListener('scroll', onWindowScroll, true);
   window.removeEventListener('blur', onWindowBlur);
  });

  if (!editorOptions) return;

  listen('pointerdown', event => {
   if (event.button === 2) {
    rightPress = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    suppressMenu = true;
    event.preventDefault();
   } else if (event.button === 1) {
    event.preventDefault();
   }
   post({ kind: 'viewportRect', rect: readRect() });
   post({ kind: 'viewportInput', input: { type: 'pointerdown', event: serializePointerEvent(event) } });
  });
  listen('pointermove', event => {
   if (rightPress && event.pointerId === rightPress.pointerId && !rightPress.moved) {
    if (Math.hypot(event.clientX - rightPress.x, event.clientY - rightPress.y) > RIGHT_CLICK_PX) rightPress.moved = true;
   }
   post({ kind: 'viewportInput', input: { type: 'pointermove', event: serializePointerEvent(event) } });
  });
  listen('pointerup', event => {
   if (rightPress && event.pointerId === rightPress.pointerId) {
    rightPress = null;
    if (menuTimer !== null) clearTimeout(menuTimer);
    menuTimer = setTimeout(() => { suppressMenu = false; menuTimer = null; }, 300);
   }
   post({ kind: 'viewportInput', input: { type: 'pointerup', event: serializePointerEvent(event) } });
  });
  listen('pointercancel', event => {
   if (rightPress && event.pointerId === rightPress.pointerId) rightPress = null;
   post({ kind: 'viewportInput', input: { type: 'pointercancel', event: serializePointerEvent(event) } });
  });
  listen('lostpointercapture', event => {
   if (rightPress && event.pointerId === rightPress.pointerId) rightPress = null;
   post({ kind: 'viewportInput', input: { type: 'lostpointercapture', event: serializePointerEvent(event) } });
  });
  listen('mousedown', event => {
   if (event.button === 1) event.preventDefault();
   post({ kind: 'viewportInput', input: { type: 'mousedown', event: serializeMouseEvent(event) } });
  });
  listen('contextmenu', event => {
   if (event.isTrusted && suppressMenu) {
    event.preventDefault();
    event.stopPropagation();
   }
   post({ kind: 'viewportInput', input: { type: 'contextmenu', event: serializeMouseEvent(event) } });
  });
  listen('wheel', event => {
   event.preventDefault();
   post({ kind: 'viewportInput', input: { type: 'wheel', event: serializeWheelEvent(event) } });
  }, { passive: false });
  listen('keydown', event => {
   if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.metaKey) event.preventDefault();
   if (rightPress && (event.code === 'KeyW' || event.code === 'KeyA' || event.code === 'KeyS' || event.code === 'KeyD' || event.code === 'KeyQ' || event.code === 'KeyE' || event.key === 'Shift')) {
    event.preventDefault();
   }
   post({ kind: 'viewportInput', input: { type: 'keydown', event: serializeKeyEvent(event) } });
  });
  listen('keyup', event => {
   post({ kind: 'viewportInput', input: { type: 'keyup', event: serializeKeyEvent(event) } });
  });
  listen('blur', () => {
   rightPress = null;
   post({ kind: 'viewportInput', input: { type: 'blur' } });
  });
 };

 const handleMessage = (msg: PreviewToMainMessage) => {
  if (disposed) return;
  switch (msg.kind) {
   case 'loadStatus':
    loads = msg.entries;
    for (const listener of loadListeners) listener(loads);
    return;
   case 'playback':
    playback = new Map(msg.entries);
    for (const listener of playbackListeners) listener(playback);
    return;
   case 'frameApplied':
    if (previewProbe?.begin()) previewProbe.end();
    fpsCounter?.applyCounter(msg.counter);
    return;
   case 'webLayerSnapshot':
    lastWebSnapshot = msg.snapshot;
    webLayerSet?.renderSnapshot(msg.snapshot, canvas.clientWidth, canvas.clientHeight);
    return;
   case 'modelInfo':
    debugs.delete(msg.assetId);
    debugs.set(msg.assetId, msg.debug);
    for (const id of [...debugs.keys()].slice(0, -8)) debugs.delete(id);
    return;
   case 'surfaceAction':
    if (msg.action.kind === 'focus') canvas.focus();
    else if (msg.action.kind === 'setPointerCapture') { try { canvas.setPointerCapture(msg.action.pointerId); } catch {} }
    else if (msg.action.kind === 'releasePointerCapture') { try { canvas.releasePointerCapture(msg.action.pointerId); } catch {} }
    else if (msg.action.kind === 'dispatchContextMenu') {
     canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: msg.action.clientX, clientY: msg.action.clientY, button: 2 }));
    }
    return;
   case 'editorSelect':
    editorOptions?.onSelect(msg.id);
    return;
   case 'editorDraft':
    editorOptions?.onDraft?.(msg.draft);
    return;
   case 'editorGestureEnd':
    editorOptions?.onGestureEnd?.();
    return;
   case 'editorNavigateEnd':
    editorOptions?.onNavigateEnd?.();
    return;
   case 'editorCycleCamera':
    editorOptions?.onCycleCamera?.(msg.direction);
    return;
   case 'editorRpc': {
    const run = async () => {
     if (msg.method === 'commit') return editorOptions!.onCommit(msg.edit);
     if (msg.method === 'navigate') return editorOptions!.onNavigate!(msg.edit);
     return editorOptions!.onInspect!(msg.sceneId);
    };
    void run().then(
     value => { if (!disposed) post({ kind: 'rpcReply', id: msg.id, ok: true, value }); },
     error => { if (!disposed) post({ kind: 'rpcReply', id: msg.id, ok: false, message: error instanceof Error ? error.message : String(error) }); },
    );
    return;
   }
   case 'videoOpen':
    videoHost.open(msg.playerId, msg.assetId, msg.loop);
    return;
   case 'videoSync':
    videoHost.sync(msg.playerId, msg.entry, msg.content, msg.visible);
    return;
   case 'videoPause':
    videoHost.pause(msg.playerId);
    return;
   case 'videoDispose':
    videoHost.disposePlayer(msg.playerId);
    return;
  }
 };

 try {
  await new Promise<void>((resolve, reject) => {
   const timer = setTimeout(() => reject(new Error('Preview worker init timeout')), WORKER_INIT_TIMEOUT_MS);
   const onError = (event: ErrorEvent) => {
    clearTimeout(timer);
    worker.removeEventListener('message', onInitMessage);
    worker.removeEventListener('error', onError);
    reject(new Error(event.message || 'Preview worker error'));
   };
   const onInitMessage = (event: MessageEvent<PreviewToMainMessage>) => {
    const msg = event.data;
    if (msg.kind === 'ready') {
     clearTimeout(timer);
     worker.removeEventListener('message', onInitMessage);
     worker.removeEventListener('error', onError);
     resolve();
    } else if (msg.kind === 'initError') {
     clearTimeout(timer);
     worker.removeEventListener('message', onInitMessage);
     worker.removeEventListener('error', onError);
     reject(new Error(msg.message));
    } else {
     handleMessage(msg);
    }
   };
   worker.addEventListener('message', onInitMessage);
   worker.addEventListener('error', onError);
   post(
    {
     kind: 'init',
     canvas: offscreen,
     preview,
     rendererMode,
     hasEditor: Boolean(editorOptions),
     initialRect: readRect(),
    },
    [offscreen],
   );
  });
 } catch (error) {
  disposed = true;
  if (menuTimer !== null) clearTimeout(menuTimer);
  for (const off of detachDom) off();
  videoHost.dispose();
  webLayerSet?.dispose();
  fpsCounter?.dispose();
  worker.terminate();
  throw error;
 }

 worker.addEventListener('message', (event: MessageEvent<PreviewToMainMessage>) => handleMessage(event.data));
 attachDomBridge();

 const editor: EditorHandle | undefined = editorOptions
  ? {
     sync(state) { if (!disposed) post({ kind: 'editorSync', state }); },
     cancel() { if (!disposed) post({ kind: 'editorCancel' }); },
    }
  : undefined;

 return {
  editor,
  onLoadStatus(listener) {
   loadListeners.add(listener);
   listener(loads);
   return () => { loadListeners.delete(listener); };
  },
  onPlayback(listener) {
   playbackListeners.add(listener);
   listener(playback);
   return () => { playbackListeners.delete(listener); };
  },
  dismissLoad(entityId) {
   if (!disposed) post({ kind: 'dismissLoad', entityId });
  },
  modelInfo(assetId) {
   return debugs.get(assetId) ?? null;
  },
  setPreviewEnabled(enabled) {
   if (!disposed) post({ kind: 'setPreviewEnabled', enabled });
  },
  dispose() {
   if (disposed) return;
   disposed = true;
   if (menuTimer !== null) clearTimeout(menuTimer);
   for (const off of detachDom) off();
   loadListeners.clear();
   playbackListeners.clear();
   debugs.clear();
   videoHost.dispose();
   webLayerSet?.dispose();
   fpsCounter?.dispose();
   post({ kind: 'dispose' });
   worker.terminate();
  },
 };
}

async function startMainThreadPreview(options: PreviewRuntimeOptions, canvas: HTMLCanvasElement): Promise<PreviewRuntime> {
 const { preview: descriptor, rendererMode, editorOptions, previewProbe, counterHost, webLayers } = options;
 const { createRenderer } = await import('@opensekai/renderer');
 const preview = await connectClient(descriptor);
 let disposed = false;
 try {
  const renderer = await createRenderer({
   canvas,
   outputId: 'preview_main',
   mode: rendererMode,
   resources: preview,
   diagnostics: false,
   quality: QUALITY_PROFILES.preview_v1,
   editor: editorOptions,
   webLayers: webLayers ? { ...webLayers, interactive: false } : undefined,
   capture: {
    onStatus: listener => preview.onCaptureStatus(listener),
    open: (streamId, handlers) => preview.openCapture(streamId, handlers),
   },
  });
  const previewEpoch = crypto.randomUUID();
  let decoderReported = false;
  const fpsCounter = counterHost ? createFpsCounterOverlay({ host: counterHost, canvas }) : null;
  const pump = createPreviewPump<RuntimeFrame>(async frame => {
   const measuring = previewProbe?.begin() ?? false;
   try {
    const applied = await renderer.applyFrame(frame);
    if (!disposed) {
     fpsCounter?.frameApplied(frame.scene);
     preview.sendApplied(applied);
     if (!decoderReported) {
      const report = renderer.decoderReport(previewEpoch);
      if (report) {
       decoderReported = true;
       preview.sendDiagnostics?.(report);
      }
     }
    }
   } finally {
    if (measuring) previewProbe?.end();
   }
  }, error => {
   const code = (error as { code?: string })?.code;
   if (code !== 'CANCELLED') console.error('Preview submission failed', code ?? 'UNAVAILABLE');
  });

  let playback: PlaybackState = new Map();
  const playbackListeners = new Set<(state: PlaybackState) => void>();
  const offFrame = preview.onFrame(frame => {
   const next = playbackState(frame);
   if (!samePlayback(playback, next)) {
    playback = next;
    for (const listener of playbackListeners) listener(next);
   }
   pump.offer(frame);
  });

  let previewEnabled = true;
  const pauseVideos = () => renderer.pauseVideos();
  const offScreenshot = preview.onScreenshot(async params => {
   const release = pump.wake();
   try {
    return { ok: true, data: await renderer.screenshot(params.cameraId, params.expectedRevision) };
   } catch (error) {
    const e = error as Partial<AppError>;
    return { ok: false, error: { code: e.code ?? 'UNAVAILABLE', message: e.code ? e.message ?? 'Screenshot failed' : 'Screenshot failed', ids: e.ids ?? [] } };
   } finally {
    release();
    if (!previewEnabled) pauseVideos();
   }
  });

  return {
   editor: renderer.editor,
   onLoadStatus: renderer.onLoadStatus,
   onPlayback(listener) {
    playbackListeners.add(listener);
    listener(playback);
    return () => { playbackListeners.delete(listener); };
   },
   dismissLoad: renderer.dismissLoad,
   modelInfo: renderer.modelInfo,
   setPreviewEnabled(enabled) {
    previewEnabled = enabled;
    pump.setEnabled(enabled);
    if (!enabled) pauseVideos();
   },
   dispose() {
    if (disposed) return;
    disposed = true;
    offFrame();
    playbackListeners.clear();
    offScreenshot();
    pump.stop();
    fpsCounter?.dispose();
    renderer.dispose();
    preview.close();
   },
  };
 } catch (error) {
  preview.close();
  throw error;
 }
}

export async function createPreviewRuntime(options: PreviewRuntimeOptions): Promise<PreviewRuntime> {
 try {
  return await startWorkerPreview(options);
 } catch (workerError) {
  console.warn('OffscreenCanvas preview worker unavailable, falling back to main thread:', workerError);
  const canvas = options.remountCanvas ? await options.remountCanvas() : options.canvas;
  return startMainThreadPreview(options, canvas);
 }
}
