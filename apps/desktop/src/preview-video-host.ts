import type { AppError, ConnectionDescriptor, ScreenPlayback } from '@opensekai/contracts';
import {
 VIDEO_LOAD_FAILED,
 VIDEO_LOAD_TIMEOUT_MS,
 VIDEO_PLAYBACK_BLOCKED,
 createScreenImagePool,
 decidePlayback,
 loadVideoSource,
 videoCodecMessage,
 type VideoSource,
} from '@opensekai/renderer';

const HAVE_METADATA = 1;
const SEEK_REFRESH_FRAMES = 6;

export interface PreviewVideoHostCallbacks {
 onOpened(playerId: number, info: { width: number; height: number; alpha: boolean; bitmap: ImageBitmap }): void;
 onOpenError(playerId: number, code: AppError['code'], message: string): void;
 onFrame(playerId: number, bitmap: ImageBitmap): void;
 onWarning(playerId: number, warning: AppError | null): void;
 onFailure(playerId: number, message: string): void;
}

interface ActivePlayer {
 sync(entry: Pick<ScreenPlayback, 'playing' | 'positionMs'> | undefined, content: { loop: boolean; volume: number }, visible: boolean): void;
 pause(): void;
 dispose(): void;
}

export function createPreviewVideoHost(descriptor: ConnectionDescriptor, callbacks: PreviewVideoHostCallbacks) {
 const readAsset = async (assetId: string): Promise<ArrayBuffer> => {
  const response = await fetch(new URL(`/assets/${encodeURIComponent(assetId)}`, descriptor.httpOrigin), {
   headers: { Authorization: `Bearer ${descriptor.token}` },
  });
  if (!response.ok) throw new Error(`Asset fetch failed (${response.status})`);
  return response.arrayBuffer();
 };

 const pool = createScreenImagePool<VideoSource>(id => loadVideoSource(() => readAsset(id)));
 const players = new Map<number, ActivePlayer>();
 const cancelled = new Set<number>();
 let disposed = false;

 const open = async (playerId: number, assetId: string, loop: boolean) => {
  cancelled.delete(playerId);
  let lease: { image: VideoSource; release(): void } | null = null;
  try {
   lease = await pool.acquire(assetId);
   if (disposed || cancelled.has(playerId)) {
    lease.release();
    return;
   }
   const source = lease.image;
   const element = document.createElement('video');
   element.playsInline = true;
   element.preload = 'auto';
   element.loop = loop;
   element.muted = true;
   element.volume = 0;

   const detach: (() => void)[] = [];
   const listen = (type: string, handler: () => void) => {
    element.addEventListener(type, handler);
    detach.push(() => element.removeEventListener(type, handler));
   };
   const releaseElement = () => {
    for (const off of detach.splice(0)) off();
    element.pause();
    element.removeAttribute('src');
    element.load();
   };
   const elementMessage = () => {
    const code = element.error?.code;
    return code === 3 || code === 4 ? videoCodecMessage(source.header.codec) : VIDEO_LOAD_FAILED;
   };

   try {
    await new Promise<void>((resolve, reject) => {
     const timer = setTimeout(() => {
      reject(
       element.readyState >= HAVE_METADATA
        ? { code: 'UNSUPPORTED' as const, message: videoCodecMessage(source.header.codec) }
        : { code: 'TIMEOUT' as const, message: VIDEO_LOAD_FAILED },
      );
     }, VIDEO_LOAD_TIMEOUT_MS);
     listen('loadeddata', () => { clearTimeout(timer); resolve(); });
     listen('error', () => { clearTimeout(timer); reject({ code: 'UNSUPPORTED' as const, message: elementMessage() }); });
     element.src = source.url;
    });
   } catch (error) {
    releaseElement();
    throw error;
   }
   for (const off of detach.splice(0)) off();

   if (disposed || cancelled.has(playerId)) {
    releaseElement();
    lease.release();
    return;
   }

   const initial = await createImageBitmap(element).catch(() => {
    releaseElement();
    throw { code: 'UNAVAILABLE' as const, message: VIDEO_LOAD_FAILED };
   });

   if (disposed || cancelled.has(playerId)) {
    initial.close();
    releaseElement();
    lease.release();
    return;
   }

   let playerDisposed = false;
   let playing = false;
   let blocked = false;
   let lastBlocked = false;
   let frameCallback = 0;
   let refreshFrames = 0;
   let busy = false;
   let again = false;

   const sendFrame = () => {
    if (playerDisposed || disposed) return;
    if (busy) { again = true; return; }
    busy = true;
    void createImageBitmap(element)
     .then(bitmap => {
      if (playerDisposed || disposed) { bitmap.close(); return; }
      callbacks.onFrame(playerId, bitmap);
     }, () => {})
     .finally(() => {
      busy = false;
      if (again && !playerDisposed && !disposed) { again = false; sendFrame(); }
     });
   };

   const onFrame = () => {
    if (playerDisposed || disposed) return;
    sendFrame();
    frameCallback = element.requestVideoFrameCallback?.(onFrame) ?? 0;
   };
   frameCallback = element.requestVideoFrameCallback?.(onFrame) ?? 0;
   listen('seeked', () => { if (!playerDisposed && !disposed) { refreshFrames = SEEK_REFRESH_FRAMES; sendFrame(); } });
   listen('error', () => { if (!playerDisposed && !disposed) callbacks.onFailure(playerId, elementMessage()); });

   const play = () => {
    if (playing) return;
    playing = true;
    void element.play().then(
     () => { blocked = false; },
     (error: unknown) => {
      playing = false;
      if ((error as { name?: string } | null)?.name !== 'AbortError') blocked = true;
     },
    );
   };
   const pause = () => { playing = false; if (!element.paused) element.pause(); };

   const ownedLease = lease;
   lease = null;
   players.set(playerId, {
    sync(entry, content, visible) {
     if (playerDisposed || disposed) return;
     element.loop = content.loop;
     if (refreshFrames > 0 && !element.seeking) { refreshFrames--; sendFrame(); }
     if (!visible || !entry) {
      pause();
      if (lastBlocked) { lastBlocked = false; callbacks.onWarning(playerId, null); }
      return;
     }
     const decision = decidePlayback(entry, content.loop, element.duration * 1000, element.currentTime * 1000);
     if (decision.seek && !element.seeking) element.currentTime = decision.targetMs / 1000;
     if (decision.run) { if (element.paused) playing = false; play(); }
     else pause();
     const nextBlocked = decision.run && blocked;
     if (nextBlocked !== lastBlocked) {
      lastBlocked = nextBlocked;
      callbacks.onWarning(playerId, nextBlocked ? { code: 'UNSUPPORTED', message: VIDEO_PLAYBACK_BLOCKED, ids: [] } : null);
     }
    },
    pause,
    dispose() {
     if (playerDisposed) return;
     playerDisposed = true;
     if (frameCallback) element.cancelVideoFrameCallback?.(frameCallback);
     releaseElement();
     ownedLease.release();
    },
   });

   callbacks.onOpened(playerId, {
    width: element.videoWidth,
    height: element.videoHeight,
    alpha: source.header.alpha,
    bitmap: initial,
   });
  } catch (error) {
   lease?.release();
   if (disposed || cancelled.has(playerId)) return;
   const e = error as Partial<AppError>;
   callbacks.onOpenError(playerId, e.code ?? 'UNAVAILABLE', e.message ?? VIDEO_LOAD_FAILED);
  }
 };

 return {
  open(playerId: number, assetId: string, loop: boolean) {
   void open(playerId, assetId, loop);
  },
  sync(playerId: number, entry: Pick<ScreenPlayback, 'playing' | 'positionMs'> | undefined, content: { loop: boolean; volume: number }, visible: boolean) {
   players.get(playerId)?.sync(entry, content, visible);
  },
  pause(playerId: number) {
   players.get(playerId)?.pause();
  },
  disposePlayer(playerId: number) {
   cancelled.add(playerId);
   const player = players.get(playerId);
   if (player) {
    players.delete(playerId);
    player.dispose();
   }
  },
  dispose() {
   disposed = true;
   for (const player of players.values()) player.dispose();
   players.clear();
   cancelled.clear();
   pool.dispose();
  },
 };
}
