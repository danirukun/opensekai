# Asynchronous Asset Loading Spike — Decision Analysis

Date: 2026-11-28. Related: [spike design](../../docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md), [evaluation evidence](../../docs/evaluation/async-asset-loading-spike.md), [architecture](../../ARCHITECTURE.md).

## Problem

Adding or loading a heavy VRM avatar or GLB stage blocks the OpenSekai Editor user interface on macOS WKWebView. Two separate layers cause this freeze:

1. Global UI lockout state in `EditorApp.svelte` and a centered viewport card in `LoadOverlay.svelte`.
2. Main-thread CPU and WebGPU pipeline compilation bursts in `packages/renderer`. On a cold macOS Metal shader cache, `Baseline` freezes the main thread for `699–1,348 ms` per burst (`2,908–9,910 ms` total) and `13,735 ms` when an active snow entity triggers a shader recompile. Even on a warm Metal cache, `Baseline` stalls for `63–107 ms` on multi-material VRMs and GLB stages.

## Decision gate evaluation

The approved gate in [the spike design](../../docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md) requires `maxBlockMs <= 50` and `maxRafGapMs <= 50` on MToon and lilToon VRMs, plus full WKWebView stability for an off-thread worker.

### Why Outcome 1 (Probe A — Main-thread time-slicing) fails the gate

Probe A moves GLB JSON inspection and `createImageBitmap` decode/resize to a Worker and compiles one mesh per 8 ms `requestAnimationFrame` slice. This cuts cold stalls sharply compared to `Baseline`, but Probe A still fails the `50 ms` gate on both MToon and lilToon VRMs and on both GLB stages:

- `vrm0-arkit` (MToon VRM 0.x, 74 meshes, 82 materials): `maxBlockMs = 67 ms` (cold) and `60 ms` (warm) inside `install`. First-frame `scene.add` and `renderAsync` texture upload remain one indivisible block.
- `vrm-liltoon-catboy` (lilToon VRM, 74 meshes, 24 materials): `maxBlockMs = 59 ms` and `maxRafGapMs = 104 ms` (cold), `maxBlockMs = 66 ms` and `maxRafGapMs = 70 ms` (warm), with `clickMax = 62 ms`. Even with all textures pre-decoded in the Worker, `GLTFLoader.parseAsync`, `VRMLoaderPlugin`, `enableLilToonNodeVRM`, and `VRMUtils.rotateVRM0` run synchronously on the main thread for over 50 ms.
- `test-stage-glb` and `tv01-stage-glb` (PBR GLBs): `maxBlockMs = 53 ms` (`maxRafGapMs = 52 ms`) and `maxBlockMs = 52 ms` (`maxRafGapMs = 51 ms`) on cold `prepare`.
- `vrm-liltoon-20mat` with active snow: `maxBlockMs = 163 ms` in `install` because `snow.update` and `snow.render` trigger a synchronous material recompile.

Slicing `compileAsync` cannot fix synchronous `GLTFLoader` scene construction, first-frame `renderAsync` uploads, or active-snow material recompilation while the renderer stays on the Editor main thread.

### Why Outcome 2 (Probe B — `OffscreenCanvas` WebGPU Preview Worker) wins

Probe B transfers the preview `<canvas>` with `transferControlToOffscreen()` to `preview-worker.ts` and runs WebGPU initialization, asset fetch, glTF/VRM parsing, shader compilation, and rendering off the Editor main thread.

1. **Full stability pass on macOS WKWebView:** Across 8 distinct assets (MToon VRMs, 16-material and 20-material lilToon VRMs, 58 MB and 76.5 MB stress VRMs, PBR GLBs) and 15 runs (14 WebGPU, 1 WebGL 2), Probe B passed every checklist item:
   - `webgpuInitOk: true` (14/14 WebGPU runs)
   - `renderOk: true` (15/15 runs, visually verified on MToon and 20-material lilToon avatars)
   - `resizeOk: true` (15/15 runs)
   - `disposeRecreateOk: true` (15/15 runs, matching backend with 0 new pipeline errors)
   - `webgl2FallbackOk: true` (15/15 runs)
   - `pipelineErrors: []` (0 errors across all runs)
2. **Zero main-thread blocks:** Probe B achieved `maxBlockMs = 0 ms` across all 15 runs and `maxRafGapMs = 18 ms` across all five required fixtures (cold and warm) and on WebGL 2. Even during a `9,679 ms` cold Metal shader compile on the 76.5 MB `Nina` avatar (`12,045 ms` total), the Editor main thread recorded `maxBlockMs = 0 ms`, `maxRafGapMs = 18 ms`, and `2 ms` click-to-paint latency.
3. **Comparable or faster total load time:** On warm Metal cache, Probe B total load time (`495–1,668 ms`) matches or beats Probe A (`392–1,762 ms`) and adds no main-thread framing overhead.

One extra stress fixture (`Rem Kanashibari`, 58.0 MB lilToon VRM) showed a single `67 ms` `rAF` gap on the cold run (`46 ms` warm) while `maxBlockMs` stayed `0 ms`, `p95RafGapMs` stayed `18 ms`, and `clickMax` stayed `16 ms`. This indicates brief WebKit GPU-process compositor contention during a 58 MB texture upload rather than a main-thread JavaScript stall.

## Decision

**Select Outcome 2: Move the Editor preview renderer into an `OffscreenCanvas` WebGPU Worker, paired with the Editor UI lockout fix.**

- Write an ADR in `docs/adr/` before changing production renderer code, because moving `preview_main` into a Worker changes a process and thread boundary.
- Keep `apps/output` (OBS Browser Source) untouched in the first production slices. `apps/output` runs in its own browser process without the Svelte Editor UI. If OBS scene-switch hitches later require smoothing, Probe A's worker decode and incremental compile remain an option for `apps/output`.

## Risks and boundary items for the ADR

The upcoming ADR must specify designs for four DOM-coupled features that currently share the main thread with the preview renderer:

1. **`TransformControls` (`packages/renderer/src/editor-controls.ts`):** Forward pointer and keyboard events from the main-thread `<canvas>` to the worker, or project gizmo hit-testing through worker RPC.
2. **`web-screen.ts` (`CSS3DRenderer`):** Keep DOM `<iframe>` elements on the main thread and drive their CSS 3D transforms from camera and screen matrices posted by the worker each frame.
3. **`video-screen.ts` (`HTMLVideoElement`):** Keep media playback on the main thread and upload video frames to the worker via `VideoFrame` / `ImageBitmap` transfer, or evaluate WebCodecs / off-thread texture update costs.
4. **`screenshot.ts`:** Capture preview frames inside the worker with `OffscreenCanvas.convertToBlob()` and return the PNG bytes over `postMessage`.
5. **Canvas lifecycle and platform matrix:** Because `transferControlToOffscreen()` can be called only once per `<canvas>` element, renderer recreation or WebGPU device-loss recovery must mount a fresh `<canvas>` element. Windows WebView2 WebGPU + `OffscreenCanvas` stability must be verified as a gate before enabling the worker by default on Windows.

## Bounded follow-up slices

1. **Slice 1 — Editor UI non-blocking import and corner load status (no ADR required):**
   - Replace global `importingId` in `apps/desktop/src/EditorApp.svelte` with per-entity `Set<string>` import state so `Hierarchy`, `Inspector` (other entities), `StartScreen`, and tab switches stay interactive during `import_*` commands.
   - Replace the centered card in `apps/desktop/src/components/LoadOverlay.svelte` with a compact corner status strip.
2. **Slice 2 — Preview Worker ADR (`docs/adr/NNNN-offscreen-canvas-preview-worker.md`):**
   - Define the worker message protocol, DOM bridge for `TransformControls`, `web-screen.ts`, `video-screen.ts`, and `screenshot.ts`, canvas replacement lifecycle, and Windows WebView2 fallback rules.
3. **Slice 3 — Production `OffscreenCanvas` preview worker implementation:**
   - Implement the worker behind the accepted ADR, verify zero regressions in Editor gizmos, screens, screenshots, and OBS output, and update `ARCHITECTURE.md` and `docs/warudo-parity.md`.
