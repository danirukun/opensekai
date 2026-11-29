# Asynchronous Asset Loading — Production Implementation Design

Date: 2026-11-30
Status: Approved
ADR: [0002 — OffscreenCanvas WebGPU Preview Worker](../adr/0002-offscreen-canvas-preview-worker.md)
SPDD: [2026-11-30-async-asset-loading-implementation](../../spdd/prompt/2026-11-30-async-asset-loading-implementation.md)
Spike evidence: [async-asset-loading-spike.md](../evaluation/async-asset-loading-spike.md)

## Goal

Eliminate main-thread Editor UI freezes during VRM, GLB, image, HDR, video, and animation imports and loads in `apps/desktop` by shipping all three follow-up slices from the spike decision in PR #372, and removing the temporary dev-only spike harness while keeping the evaluation evidence.

## Scope

1. **Slice 1 — Non-blocking Editor UI import and compact corner load status.**
2. **Slice 2 — Accepted ADR 0002 (`docs/adr/0002-offscreen-canvas-preview-worker.md`).**
3. **Slice 3 — Production `OffscreenCanvas` preview worker for `preview_main`, `ARCHITECTURE.md` / parity / SPDD updates, spike harness removal, and live macOS WKWebView + OBS verification.**

Out of scope:
- Changes to `apps/output` (OBS Browser Source).
- Changes to the Rust host protocol, asset registry, or Tauri IPC commands.
- New npm packages or UI kit primitives.

## Slice 1 Design — Editor UI Import State and Corner Load Overlay

### Per-entity import state

- Add pure helper module `apps/desktop/src/editor/import-state.ts`:
  - `startImport(ids: ReadonlySet<string>, entityId: string): ReadonlySet<string>`
  - `finishImport(ids: ReadonlySet<string>, entityId: string): ReadonlySet<string>`
  - `isEntityImporting(ids: ReadonlySet<string>, entityId: string): boolean`
- In `apps/desktop/src/EditorApp.svelte`:
  - Replace `importingId: string | null` and `importing = importingId !== null` with `importingIds = $state<ReadonlySet<string>>(new Set())` and a `dialogOpen` guard (because each Tauri `import_*` command combines the native `NSOpenPanel` dialog and Rust staging, `importingIds.has(entityId)` prevents duplicate clicks on the same entity and `dialogOpen` prevents opening two native file dialogs at once without disabling `Hierarchy`, `StartScreen`, or unrelated `Inspector` controls).
  - Remove `importing` from `Hierarchy`, `StartScreen`, and `Inspector` `disabled` props.
  - Pass `importingIds` (or `importing={importingIds.has(selected.id)}` / `importingIds={importingIds}`) to `Inspector.svelte` so only the active entity's import control shows `Importing…` and disables its own import trigger.
  - `StartScreen` keeps `disabled={!canEdit||!available||showBusy||view.pending}` so the user can dismiss it or pick another action while an import runs.

### Compact corner `LoadOverlay.svelte`

- Position `.load-overlay` at the bottom-right corner of `.preview-surface` (`position: absolute; right: 12px; bottom: 12px; pointer-events: none; z-index: 3; max-width: min(280px, calc(100% - 24px))`).
- Remove full-viewport centering (`inset: 0; align-items: center; justify-content: center`).
- Keep compact rows: entity title, stage label, thin progress bar (or `Dismiss` button when `entry.stage === 'failed'`). No extra helper text, badges, or decorative gradients (Constitution #1, #2).

## Slice 3 Design — Production `OffscreenCanvas` Preview Worker

### `packages/renderer` adapters

1. **`backend.ts` and `capture.ts`:**
   - Widen `canvas` parameter from `HTMLCanvasElement` to `HTMLCanvasElement | OffscreenCanvas`.
   - In `capture.ts` (`readPng`), call `canvas.convertToBlob({ type: "image/png" })` when `typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas`, and keep `canvas.toBlob` for `HTMLCanvasElement`.
2. **`viewport-surface.ts`:**
   - Define `ViewportSurface` interface with plain-data pointer, wheel, keyboard, mouse, focus, capture, rect, and frame-callback hooks, plus `isDomSurface: boolean`.
   - Implement `createDomViewportSurface(canvas: HTMLCanvasElement): ViewportSurface` (zero behavior change for main-thread callers and tests).
   - Implement `createProxyViewportSurface(actions)` for worker callers: accepts `dispatch(event)` and `setRect(rect)` from the worker message handler, uses `self.requestAnimationFrame` (with `setTimeout(16)` fallback), and routes `focus`, `setPointerCapture`, `releasePointerCapture`, `dispatchContextMenu` back to the main thread.
   - Pure helper `clientToNdc(clientX, clientY, rect)` converts pointer coordinates to `[-1, 1]` NDC for gizmo and raycast picking.
3. **`editor-viewport.ts` and `viewport-navigation.ts`:**
   - Accept `HTMLCanvasElement | ViewportSurface` (wrapping `HTMLCanvasElement` via `createDomViewportSurface`).
   - When `surface.isDomSurface` is `true`, keep `new TransformControls(camera, domCanvas)` unchanged.
   - When `surface.isDomSurface` is `false` (worker mode), construct `new TransformControls(camera, null)` and route `pointermove` (hover + drag), `pointerdown`, and `pointerup` to `controls.pointerHover`, `controls.pointerDown`, `controls.pointerMove`, and `controls.pointerUp` with `{ x, y, button }`, issuing pointer capture on gizmo drag through `surface.setPointerCapture` / `surface.releasePointerCapture`.
   - `viewport-navigation.ts` reads `surface.rect()` instead of `canvas.getBoundingClientRect()` and uses `surface.requestFrame` / `surface.cancelFrame` instead of `window.requestAnimationFrame`.
4. **`web-screen.ts`:**
   - Export `WebLayerSnapshot`:
     ```ts
     export interface WebLayerScreenMatrix { entityId: Id; matrixWorld: number[]; visible: boolean }
     export interface WebLayerSnapshot {
       plans: WebScreenPlan[];
       screens: WebLayerScreenMatrix[];
       projectionMatrix: number[];
       matrixWorldInverse: number[];
       near: number;
       width: number;
       height: number;
       selectedId: Id | null;
     }
     ```
   - Add pure helper `captureWebLayerSnapshot(input)` to serialize matrices from the renderer scene.
   - Add `renderSnapshot(snapshot, cssWidth, cssHeight)` on `createWebLayers` so the main thread renders `#web-back` and `#web-front` from the snapshot with the exact same `CSS3DRenderer` math.
5. **`video-screen.ts` and `renderer.ts`:**
   - Export `VideoScreenHost` interface:
     ```ts
     export interface VideoScreenHost {
       open(entityId: Id, assetId: Id, options: { loop: boolean; volume: number }): Promise<ScreenVideoPlayer>;
     }
     ```
   - In `renderer.ts`, when `options.videoHost` is provided, `ensureVideo` calls `options.videoHost.open(...)` instead of calling `videos.acquire` + `openScreenVideo` directly in the worker.
   - Add `onWebLayerFrame?: (snapshot: WebLayerSnapshot) => void`, `onModelInfo?: (assetId: string, debug: AssetDebug) => void`, `viewportSurface?: ViewportSurface`, and `videoHost?: VideoScreenHost` to `RendererOptions`.
   - `apps/output` passes none of the worker options and runs identically to before.

### `apps/desktop` preview worker and host bridges

1. **`apps/desktop/src/preview-worker-protocol.ts`:**
   - Pure, strongly typed discriminated unions `MainToPreviewMessage` and `PreviewToMainMessage`, plus pure helper `serializePointerEvent`, `serializeWheelEvent`, `serializeKeyEvent`.
   - Covers:
     - Lifecycle: `init` (transfers `OffscreenCanvas`), `ready`, `initError`, `dispose`, `setPreviewEnabled`, `dismissLoad`.
     - Editor state & input: `editorSync`, `editorCancel`, `viewportRect`, `viewportEvent`, `surfaceAction` (`focus` | `capturePointer` | `releasePointer` | `contextMenu`).
     - Editor callbacks (RPC with `requestId` for async calls): `editorSelect`, `editorDraft`, `editorGestureEnd`, `editorNavigateEnd`, `editorCycleCamera`, `editorCommit` ↔ `rpcReply`, `editorNavigate` ↔ `rpcReply`, `editorInspect` ↔ `rpcReply`.
     - Renderer outputs: `loadStatus`, `playback`, `frameApplied` (for main-thread `fpsCounter` and `stats.js` `previewProbe`), `webLayerSnapshot`, `modelInfo`.
     - Video bridge: `videoOpen` ↔ `videoOpened`/`videoOpenError`, `videoSync`, `videoPause`, `videoDispose`, `videoFrame` (transfers `ImageBitmap`), `videoWarning`, `videoFailure`.
2. **`apps/desktop/src/preview-video-host.ts`:**
   - Main-thread video manager for `preview_main` (always muted). Uses `readAsset` over the operator/preview descriptor or `createScreenImagePool` + `openScreenVideo` with `upload: "bitmap"` and a custom callback that posts transferred `ImageBitmap` frames to the worker on each new video frame and seek.
3. **`apps/desktop/src/preview-worker.ts`:**
   - Dedicated module Worker.
   - On `init`: calls `connectClient(msg.preview)`, creates `createProxyViewportSurface`, creates worker-side `VideoScreenHost` backed by transferred `ImageBitmap` textures, calls `createRenderer({ canvas: msg.canvas, outputId: 'preview_main', ... })`, runs `createPreviewPump`, handles `preview.onScreenshot`, forwards `loadStatus`, `playback`, `frameApplied`, `webLayerSnapshot`, `modelInfo`, and editor callbacks to main thread.
4. **`apps/desktop/src/preview-client.ts`:**
   - Main-thread controller wrapping the `preview-worker.ts` lifecycle, DOM canvas event listeners + `ResizeObserver` (`viewportRect`), `createWebLayers`, `createFpsCounterOverlay`, `preview-video-host`, and editor callback dispatch.
   - If `typeof canvas.transferControlToOffscreen !== 'function'` or worker `init` rejects, calls `remountCanvas()` to get a fresh `<canvas>` and falls back to main-thread `createRenderer`.
5. **`apps/desktop/src/components/ScenePane.svelte` and `apps/desktop/src/EditorApp.svelte`:**
   - Mount `<canvas>` inside `{#key canvasKey}` so `remountCanvas()` replaces the `<canvas>` node cleanly if fallback or recovery is needed.
   - Remove dev-only spike files:
     - `apps/desktop/src/spike/` (all files)
     - `apps/desktop/test/spike-stall-meter.test.ts`
     - `apps/desktop/test/spike-compile-scheduler.test.ts`
     - `packages/renderer/src/spike-internals.ts`
     - `"./spike"` export from `packages/renderer/package.json`
     - spike branch in `apps/desktop/src/main.ts`
   - Keep `docs/evaluation/async-asset-loading-spike.md`, `docs/evaluation/async-asset-loading-spike/*.json`, and `spdd/analysis/2026-11-28-async-asset-loading-spike.md`.

## Verification Plan

1. **Unit tests (`pnpm` + `tsx --test`):**
   - `packages/renderer/test/viewport-surface.test.ts`: NDC coordinate conversion, proxy surface dispatch, and `TransformControls(camera, null)` pointer forwarding.
   - `packages/renderer/test/web-screen-snapshot.test.ts`: `captureWebLayerSnapshot` serialization and matrix equivalence.
   - `apps/desktop/test/import-state.test.ts`: per-entity `Set<string>` add/remove/isolation behavior.
   - `apps/desktop/test/preview-worker-protocol.test.ts`: event serialization and RPC correlation helpers.
2. **Typechecks and builds:**
   - `pnpm --filter @opensekai/renderer check`
   - `pnpm --filter @opensekai/desktop check`
   - `pnpm --filter @opensekai/desktop build`
   - `pnpm --filter @opensekai/output build && pnpm tsx scripts/prepare-output.ts`
3. **Live macOS Tauri WKWebView + OBS verification:**
   - Run the real Editor (`direnv exec . pnpm --filter @opensekai/desktop tauri dev`) without any spike flag.
   - Import and load VRM and GLB fixtures while clicking `Hierarchy`, editing another entity in `Inspector`, orbiting camera, and verifying `LoadOverlay` appears in the bottom-right corner and does not freeze the UI.
   - Verify gizmo move/rotate/scale, viewport entity picking, camera orbit/zoom, `cameraScreenshot`, `web-screen`, `video-screen`, `modelInfo` Debug section, and transparent OBS Browser Source (`ws://127.0.0.1:4455`) with zero regressions.
4. **Documentation updates:**
   - Update `ARCHITECTURE.md` (add preview worker to process/data path).
   - Update `docs/warudo-parity.md` with verified behavior only.
