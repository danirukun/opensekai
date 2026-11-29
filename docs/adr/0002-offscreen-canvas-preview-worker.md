# 0002. OffscreenCanvas WebGPU Preview Worker

Status: Accepted
Date: 2026-11-30
Owner: danirukun
Related: [PR #372](https://github.com/danirukun/opensekai/pull/372), [spike design](../superpowers/specs/2026-11-28-async-asset-loading-spike-design.md), [spike analysis](../../spdd/analysis/2026-11-28-async-asset-loading-spike.md), [spike evidence](../evaluation/async-asset-loading-spike.md), [implementation design](../superpowers/specs/2026-11-30-async-asset-loading-implementation-design.md), [SPDD contract](../../spdd/prompt/2026-11-30-async-asset-loading-implementation.md)

## Context

Loading a large VRM avatar or GLB stage blocks the OpenSekai Editor main thread on macOS WKWebView. The spike measured `695–1,348 ms` main-thread stalls during cold Metal shader compilation (`13,735 ms` with active snow) and `63–107 ms` stalls on a warm Metal cache.

Time-slicing `renderer.compileAsync` on the main thread (Probe A) failed the `50 ms` frame gate on both MToon and lilToon VRMs and on both GLB stages (`52–104 ms`, and `163 ms` with snow). Synchronous `GLTFLoader` parsing, first-frame texture upload, and snow recompiles remain on the main thread if `WebGPURenderer` stays on the main thread.

Running `WebGPURenderer` inside a dedicated module Worker on a transferred `OffscreenCanvas` (Probe B) kept `maxBlock < 20 ms` and `maxRaf = 18 ms` with `0` WebGPU pipeline errors across all five required fixtures on macOS WKWebView, both cold and warm, and on `force-webgl2`.

Constraints:

- `SessionWorker` remains the single scene authority.
- `apps/output` (OBS Browser Source) stays on its own page and does not change.
- No continuous pixel readback, JPEG encode, or image stream crosses Tauri IPC.
- Platform code stays behind adapters; Windows WebView2 parity is an open verification gate.

## Decision

Move the Editor preview renderer (`preview_main`) into a dedicated module Worker (`apps/desktop/src/preview-worker.ts`) backed by `canvas.transferControlToOffscreen()`.

### Thread boundary and data path

1. **Direct loopback ownership in the preview worker.** The preview worker calls `connectClient(info.preview)` directly against the local Rust host loopback service. `RuntimeFrame` decoding, `GET /assets/{id}` fetches, `/capture` WebCodecs streams, `createRenderer`, `createPreviewPump`, and `cameraScreenshot` execution run inside the preview worker.
2. **Typed worker protocol.** `apps/desktop/src/bootstrap.ts` communicates with `preview-worker.ts` through a typed message protocol (`apps/desktop/src/preview-worker-protocol.ts`). No mutable Three.js object or raw asset buffer crosses the main-thread boundary for normal rendering.
3. **Graceful fallback.** If `transferControlToOffscreen` is unavailable or worker initialization fails, `bootstrapDesktop` remounts a fresh `<canvas>` element and falls back to main-thread `createRenderer`.

### Five boundary adapters

1. **Editor viewport input and gizmos (`editor-viewport.ts`, `viewport-navigation.ts`, `viewport-surface.ts`).** The main-thread `<canvas>` captures pointer, wheel, keyboard, context menu, blur, and resize events and sends compact plain-data messages to a `ViewportSurface` proxy inside the worker. Inside the worker, `createEditorViewport` constructs `new TransformControls(camera, null)` and forwards normalized device coordinates directly to `controls.pointerHover`, `controls.pointerDown`, `controls.pointerMove`, and `controls.pointerUp`. No `document` global shim is installed in the worker. Editor callbacks (`onSelect`, `onCommit`, `onDraft`, `onGestureEnd`, `onNavigate`, `onNavigateEnd`, `onInspect`, `onCycleCamera`) cross the worker boundary as typed RPC messages to the main-thread editor model.
2. **Web screens (`web-screen.ts`).** The 3D depth-hole and pick quads stay in the worker Three.js scene (`createWebQuad`). DOM `<iframe>` elements and `CSS3DRenderer` stay on the main thread (`createWebLayers`). After each rendered frame, the worker posts a small `WebLayerSnapshot` (active plans, camera projection matrix, camera inverse world matrix, camera near plane, per-screen world matrices and visibility, logical size, selected ID) so the main thread positions `#web-back` and `#web-front` without touching the worker scene.
3. **Video screens (`video-screen.ts`, `preview-video-host.ts`).** In `preview_main`, `HTMLVideoElement` instances stay on the main thread (always muted) because dedicated Workers do not have `HTMLVideoElement`. The worker sends playback and content state per video screen; the main-thread `preview-video-host.ts` decodes frames, calls `createImageBitmap`, and transfers each `ImageBitmap` to the worker with zero-copy transferables for Three.js `Texture` upload. `apps/output` keeps direct `HTMLVideoElement` playback with no change.
4. **Screenshots and diagnostic capture (`screenshot.ts`, `capture.ts`).** `screenshot.ts` already uses `RenderTarget`, `readRenderTargetPixelsAsync`, and `CompressionStream("deflate")` with no DOM dependency, so `cameraScreenshot` runs fully inside the preview worker and sends its reply over the worker WebSocket. `capture.ts` (`readPng`) uses `OffscreenCanvas.convertToBlob({ type: "image/png" })` when given an `OffscreenCanvas`.
5. **Canvas lifecycle (`ScenePane.svelte`).** `transferControlToOffscreen()` succeeds only once per `<canvas>` element. `ScenePane.svelte` mounts `<canvas>` inside a keyed block (`{#key canvasKey}`) so fallback or renderer recreation mounts a fresh `<canvas>` element cleanly.

### Editor UI pairing

Move per-entity import state in `EditorApp.svelte` to a `Set<string>` so native file dialogs and Rust asset staging disable only the target entity's import control, never `Hierarchy`, `StartScreen`, or unrelated `Inspector` controls. Move `LoadOverlay.svelte` from a centered viewport card to a compact bottom-right corner strip.

## Options considered

1. **Selected: Worker-hosted `createRenderer` with direct loopback WebSocket and three DOM bridges.** Keeps all WebGPU setup, GLTF/VRM parsing, shader compilation, asset fetch, capture decode, and screenshot PNG encoding off the main thread. Reuses `createRenderer` with minimal adapter seams and zero changes to `apps/output`.
2. **Rejected: Main-thread time-sliced `compileAsync` with worker texture decode (Probe A).** Failed the `50 ms` gate (`52–104 ms`, `163 ms` with snow) in real macOS WKWebView measurements because `GLTFLoader` parsing, first-frame upload, and snow recompiles remained on the main thread.
3. **Rejected: Main-thread WebSocket relay to the preview worker.** Adds message relay overhead and keeps 60 Hz JSON frame parsing and 70+ MiB asset fetch buffers on the main thread when Workers support `WebSocket` and `fetch` directly.
4. **Rejected: Main-thread `TransformControls` with mirrored scene boxes.** Risks selection and gizmo drift and drops mesh-accurate raycasting. `TransformControls(camera, null)` runs directly in the worker with its public pointer methods.

## Consequences

### Positive

- Heavy VRM and GLB loads no longer freeze the Svelte Editor UI on macOS WKWebView (`maxBlock < 20 ms`, `maxRaf <= 18 ms` on the five spike fixtures).
- `apps/output` (OBS Browser Source) keeps its exact existing code path and alpha behavior.
- `packages/renderer` gains clean, testable adapter seams (`ViewportSurface`, `WebLayerSnapshot`, `VideoScreenHost`) with no global DOM shims in worker code.

### Negative

- Pointer, wheel, keyboard, and editor commit callbacks cross one asynchronous `postMessage` boundary in `preview_main`.
- Video screens in `preview_main` transfer one `ImageBitmap` per decoded video frame from main thread to worker.
- Canvas disposal requires remounting `<canvas>` before calling `transferControlToOffscreen()` again.

## Open questions

- **Large-avatar cold `rAF` gap:** The 58.0 MiB lilToon stress avatar (`vrm-liltoon-rem`) showed one `67 ms` cold `rAF` gap (`maxBlock < 20 ms`, `46 ms` warm). Profile WebKit GPU-process texture upload if this reproduces during production loads.
- **Repeated recreate GPU memory check:** Measure WebKit GPU process memory across repeated preview worker dispose/recreate cycles.
- **Windows WebView2 parity:** Verify WebGPU and WebGL 2 on `OffscreenCanvas` in Windows WebView2 before treating worker mode as verified on Windows (fallback to main-thread `createRenderer` protects startup if WebView2 rejects `OffscreenCanvas`).

## Sources

- [Spike design spec](../superpowers/specs/2026-11-28-async-asset-loading-spike-design.md)
- [Spike evaluation evidence](../evaluation/async-asset-loading-spike.md)
- [Spike decision analysis](../../spdd/analysis/2026-11-28-async-asset-loading-spike.md)
- [Architecture map](../../ARCHITECTURE.md)
