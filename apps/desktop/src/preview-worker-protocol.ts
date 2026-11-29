import type { AppError, AssetDebug, ConnectionDescriptor, FpsCounterSettings, ScreenPlayback, Transform } from '@opensekai/contracts';
import type {
 AssetLoadStatus,
 EditorTransformEdit,
 EditorViewportState,
 NavigationEdit,
 ViewportKeyEvent,
 ViewportMouseEvent,
 ViewportPointerEvent,
 ViewportRect,
 ViewportWheelEvent,
 WebLayerSnapshot,
} from '@opensekai/renderer';

export type ViewportInputMessage =
 | { type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture'; event: Omit<ViewportPointerEvent, 'preventDefault'> }
 | { type: 'mousedown' | 'contextmenu'; event: Omit<ViewportMouseEvent, 'preventDefault' | 'stopPropagation'> }
 | { type: 'wheel'; event: Omit<ViewportWheelEvent, 'preventDefault'> }
 | { type: 'keydown' | 'keyup'; event: Omit<ViewportKeyEvent, 'preventDefault'> }
 | { type: 'blur' | 'windowblur' };

export type SurfaceActionMessage =
 | { kind: 'focus' }
 | { kind: 'setPointerCapture'; pointerId: number }
 | { kind: 'releasePointerCapture'; pointerId: number }
 | { kind: 'dispatchContextMenu'; clientX: number; clientY: number };

export type MainToPreviewMessage =
 | {
    kind: 'init';
    canvas: OffscreenCanvas;
    preview: ConnectionDescriptor;
    rendererMode: 'auto' | 'force-webgl2';
    hasEditor: boolean;
    initialRect: ViewportRect;
   }
 | { kind: 'setPreviewEnabled'; enabled: boolean }
 | { kind: 'dismissLoad'; entityId: string }
 | { kind: 'editorSync'; state: EditorViewportState }
 | { kind: 'editorCancel' }
 | { kind: 'viewportRect'; rect: ViewportRect }
 | { kind: 'viewportInput'; input: ViewportInputMessage }
 | { kind: 'rpcReply'; id: number; ok: true; value: unknown }
 | { kind: 'rpcReply'; id: number; ok: false; message: string }
 | { kind: 'videoOpened'; playerId: number; width: number; height: number; alpha: boolean; bitmap: ImageBitmap }
 | { kind: 'videoOpenError'; playerId: number; code: AppError['code']; message: string }
 | { kind: 'videoFrame'; playerId: number; bitmap: ImageBitmap }
 | { kind: 'videoWarning'; playerId: number; warning: AppError | null }
 | { kind: 'videoFailure'; playerId: number; message: string }
 | { kind: 'dispose' };

export type PreviewToMainMessage =
 | { kind: 'ready' }
 | { kind: 'initError'; message: string }
 | { kind: 'loadStatus'; entries: AssetLoadStatus[] }
 | { kind: 'playback'; entries: [string, boolean][] }
 | { kind: 'frameApplied'; counter: FpsCounterSettings | null }
 | { kind: 'webLayerSnapshot'; snapshot: WebLayerSnapshot }
 | { kind: 'modelInfo'; assetId: string; debug: AssetDebug }
 | { kind: 'surfaceAction'; action: SurfaceActionMessage }
 | { kind: 'editorSelect'; id: string | null }
 | { kind: 'editorDraft'; draft: { entityId: string; transform: Transform } | null }
 | { kind: 'editorGestureEnd' }
 | { kind: 'editorNavigateEnd' }
 | { kind: 'editorCycleCamera'; direction: 1 | -1 }
 | { kind: 'editorRpc'; id: number; method: 'commit'; edit: EditorTransformEdit }
 | { kind: 'editorRpc'; id: number; method: 'navigate'; edit: NavigationEdit }
 | { kind: 'editorRpc'; id: number; method: 'inspect'; sceneId: string }
 | { kind: 'videoOpen'; playerId: number; assetId: string; loop: boolean; volume: number }
 | { kind: 'videoSync'; playerId: number; entry?: Pick<ScreenPlayback, 'playing' | 'positionMs'>; content: { loop: boolean; volume: number }; visible: boolean }
 | { kind: 'videoPause'; playerId: number }
 | { kind: 'videoDispose'; playerId: number };

export function serializePointerEvent(event: Pick<PointerEvent, 'pointerId' | 'button' | 'pointerType' | 'clientX' | 'clientY'>): Omit<ViewportPointerEvent, 'preventDefault'> {
 return {
  pointerId: event.pointerId,
  button: event.button,
  pointerType: event.pointerType,
  clientX: event.clientX,
  clientY: event.clientY,
 };
}

export function serializeWheelEvent(event: Pick<WheelEvent, 'deltaY' | 'deltaMode'>): Omit<ViewportWheelEvent, 'preventDefault'> {
 return { deltaY: event.deltaY, deltaMode: event.deltaMode };
}

export function serializeKeyEvent(event: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>): Omit<ViewportKeyEvent, 'preventDefault'> {
 return {
  key: event.key,
  code: event.code,
  shiftKey: event.shiftKey,
  ctrlKey: event.ctrlKey,
  altKey: event.altKey,
  metaKey: event.metaKey,
 };
}

export function serializeMouseEvent(event: Pick<MouseEvent, 'button' | 'clientX' | 'clientY' | 'isTrusted'>): Omit<ViewportMouseEvent, 'preventDefault' | 'stopPropagation'> {
 return {
  button: event.button,
  clientX: event.clientX,
  clientY: event.clientY,
  isTrusted: event.isTrusted,
 };
}

export interface RpcTracker {
 nextId(): number;
 register<T>(id: number): Promise<T>;
 settle(msg: Extract<MainToPreviewMessage, { kind: 'rpcReply' }>): void;
 rejectAll(reason: Error): void;
}

export function createRpcTracker(): RpcTracker {
 let seq = 1;
 const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
 return {
  nextId() {
   return seq++;
  },
  register<T>(id: number) {
   return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
   });
  },
  settle(msg) {
   const entry = pending.get(msg.id);
   if (!entry) return;
   pending.delete(msg.id);
   if (msg.ok) entry.resolve(msg.value);
   else entry.reject(new Error(msg.message));
  },
  rejectAll(reason) {
   for (const entry of pending.values()) entry.reject(reason);
   pending.clear();
  },
 };
}
