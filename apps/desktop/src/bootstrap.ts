import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import SessionWorker from '@opensekai/session/worker?worker';
import { connectClient, type RendererClient } from '@opensekai/browser-client';
import type { EditorOptions, EditorHandle, AssetLoadStatus } from '@opensekai/renderer';
import { makeSmokeScene, AssetRecordSchema, ConnectionDescriptorSchema, TrackingUpdateSchema } from '@opensekai/contracts';
import type { GuestPose } from '@opensekai/session';
import type { AssetDebug, AssetRecord, BrowserClient, ConnectionDescriptor, TrackingUpdate } from '@opensekai/contracts';
import { makeOutputUrl } from './editor/output-url';
import { makeEmptyScene } from './editor/authoring';
import type { PlaybackState } from './editor/screen';
import { createPreviewRuntime, type PreviewFrameProbe } from './preview-client';

export type { PreviewFrameProbe };

export interface NativeBootstrap {
 publisher: ConnectionDescriptor;
 operator: ConnectionDescriptor;
 preview: ConnectionDescriptor;
 output: ConnectionDescriptor;
 operatorDescriptorFile: string;
 rendererDescriptorFile: string;
 assets: AssetRecord[];
 fixtureMode: boolean;
 rendererMode: 'auto' | 'force-webgl2';
}

export async function bootstrapDesktop(
 canvas: HTMLCanvasElement,
 editorOptions?: EditorOptions,
 previewProbe?: PreviewFrameProbe,
 counterHost?: HTMLElement,
 webLayers?: { back: HTMLElement; front: HTMLElement },
 remountCanvas?: () => Promise<HTMLCanvasElement>,
): Promise<{
 client: BrowserClient;
 outputUrl: string;
 assets: AssetRecord[];
 canEdit: boolean;
 fixtureMode: boolean;
 editor?: EditorHandle;
 tracking: {
  submit(update: TrackingUpdate): void;
  submitRemote(sourceId: string, frame: unknown): void;
  now(): number | null;
  onClock(listener: () => void): () => void;
  onTick(listener: (elapsedMs: number) => void): () => void;
  setGuestSend(avatarId: string | null | undefined): void;
  onGuestPose(listener: (elapsedMs: number, pose: GuestPose) => void): () => void;
 };
 onLoadStatus(listener: (entries: AssetLoadStatus[]) => void): () => void;
 onPlayback(listener: (state: PlaybackState) => void): () => void;
 dismissLoad(entityId: string): void;
 modelInfo(assetId: string): AssetDebug | null;
 setPreviewEnabled(enabled: boolean): void;
 stop(): Promise<void>;
}> {
 const info = await invoke<NativeBootstrap>('bootstrap_session');
 let worker: Worker | undefined;
 const clients: RendererClient[] = [];
 let closePreview = () => {};
 let stopRecords = () => {};
 let stopped = false;
 let clockAnchor: { native: number; local: number } | undefined;
 const clockListeners = new Set<() => void>();
 const tickListeners = new Set<(elapsedMs: number) => void>();
 const guestListeners = new Set<(elapsedMs: number, pose: GuestPose) => void>();
 const tracking = {
  submit(update: TrackingUpdate) { if (!stopped) worker?.postMessage({ kind: 'tracking', update: TrackingUpdateSchema.parse(update) }); },
  submitRemote(sourceId: string, frame: unknown) { if (!stopped) worker?.postMessage({ kind: 'remote', sourceId, frame }); },
  now() { return clockAnchor ? clockAnchor.native + Math.max(0, performance.now() - clockAnchor.local) : null; },
  onClock(listener: () => void) { clockListeners.add(listener); if (clockAnchor) listener(); return () => { clockListeners.delete(listener); }; },
  // One call for each session clock, about 60 each second. It keeps that rate when the window is covered or minimized.
  onTick(listener: (elapsedMs: number) => void) { tickListeners.add(listener); return () => { tickListeners.delete(listener); }; },
  // The character whose final pose the session gives for each clock: an ID, null for the first character, or undefined for no pose.
  setGuestSend(avatarId: string | null | undefined) { if (!stopped) worker?.postMessage(avatarId === undefined ? { kind: 'guestSend' } : { kind: 'guestSend', avatarId }); },
  onGuestPose(listener: (elapsedMs: number, pose: GuestPose) => void) { guestListeners.add(listener); return () => { guestListeners.delete(listener); }; },
 };
 const stop = async () => {
  if (stopped) return;
  stopped = true;
  closePreview();
  stopRecords();
  clockListeners.clear();
  tickListeners.clear();
  guestListeners.clear();
  clockAnchor = undefined;
  for (const client of clients) client.close();
  worker?.postMessage({ kind: 'stop' });
  worker?.terminate();
  await invoke('shutdown_session');
 };
 try {
  worker = new SessionWorker();
  worker.addEventListener('message', event => {
   const value = event.data;
   if (stopped || !value || !Number.isSafeInteger(value.elapsedMs) || value.elapsedMs < 0) return;
   if (value.kind === 'clockTick') { for (const listener of tickListeners) listener(value.elapsedMs); return; }
   if (value.kind === 'guestPose') { if (value.pose && typeof value.pose === 'object') for (const listener of guestListeners) listener(value.elapsedMs, value.pose as GuestPose); return; }
   if (value.kind !== 'clockSync') return;
   if (clockAnchor && value.elapsedMs < clockAnchor.native) return;
   clockAnchor = { native: value.elapsedMs, local: performance.now() };
   for (const listener of clockListeners) listener();
  });
  for (const descriptor of [info.publisher, info.operator, info.preview, info.output]) {
   ConnectionDescriptorSchema.parse(descriptor);
   if (descriptor.sessionId !== info.publisher.sessionId) throw new Error('Bootstrap session mismatch');
  }
  if (
   info.publisher.role !== 'publisher' || info.operator.role !== 'operator' ||
   info.preview.role !== 'renderer' || info.preview.outputId !== 'preview_main' ||
   info.output.role !== 'renderer' || info.output.outputId !== 'output_main'
  ) {
   throw new Error('Bootstrap connection scope mismatch');
  }
  let records = info.assets;
  worker.postMessage({ descriptor: info.publisher, scene: info.fixtureMode ? makeSmokeScene() : makeEmptyScene(), assets: records });
  // The Editor imports models; the host announces each new record so the session knows its expressions.
  const unlisten = listen<unknown>('asset-record', event => {
   const parsed = AssetRecordSchema.safeParse(event.payload);
   if (stopped || !parsed.success) return;
   records = [...records.filter(record => record.id !== parsed.data.id), parsed.data];
   worker?.postMessage({ kind: 'assets', records });
  });
  // The model of a guest goes when the guest goes. The session must not keep its record.
  const unlistenRemoved = listen<unknown>('asset-removed', event => {
   if (stopped || typeof event.payload !== 'string') return;
   const id = event.payload;
   if (!records.some(record => record.id === id)) return;
   records = records.filter(record => record.id !== id);
   worker?.postMessage({ kind: 'assets', records });
  });
  stopRecords = () => { for (const off of [unlisten, unlistenRemoved]) void off.then(stop => stop()).catch(() => {}); };

  const canEdit = info.operator.capabilities.includes('edit');
  const [client, previewRuntime] = await Promise.all([
   connectClient(info.operator).then(c => { clients.push(c); return c; }),
   createPreviewRuntime({
    canvas,
    remountCanvas,
    preview: info.preview,
    rendererMode: info.rendererMode,
    editorOptions: canEdit ? editorOptions : undefined,
    previewProbe,
    counterHost,
    webLayers,
   }),
  ]);
  closePreview = () => { previewRuntime.dispose(); };
  const outputUrl = makeOutputUrl(info.output, info.rendererMode);
  return {
   client,
   outputUrl,
   assets: info.assets,
   canEdit,
   fixtureMode: info.fixtureMode,
   editor: previewRuntime.editor,
   tracking,
   onLoadStatus: previewRuntime.onLoadStatus,
   onPlayback: previewRuntime.onPlayback,
   dismissLoad: previewRuntime.dismissLoad,
   modelInfo: previewRuntime.modelInfo,
   setPreviewEnabled: previewRuntime.setPreviewEnabled,
   stop,
  };
 } catch (error) {
  await stop().catch(() => {});
  throw error;
 }
}
