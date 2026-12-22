# Asynchronous Asset Loading Spike — Decision Analysis

Date: 2026-11-28. Related: [spike design](../../docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md), [evaluation evidence](../../docs/evaluation/async-asset-loading-spike.md), [architecture](../../ARCHITECTURE.md).

## Problem

Adding or loading a heavy VRM avatar or GLB stage blocks the OpenSekai Editor UI on macOS WKWebView. Two layers cause this freeze:

1. Global UI lockout state in `EditorApp.svelte` and a centered viewport card in `LoadOverlay.svelte`.
2. Main-thread CPU and WebGPU compile bursts in `packages/renderer`. On a cold Metal shader cache, `Baseline` froze the main thread for `695–1,348 ms` per burst (`2,842–9,910 ms` total across cold and warm runs) and `13,735 ms` when active snow triggered a shader recompile. Even on a warm Metal cache, `Baseline` stalled for `63–107 ms` on multi-material VRMs and GLB stages.

## Decision gate evaluation

The approved gate in [the spike design](../../docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md) requires `maxBlock <= 50 ms` and `maxRaf <= 50 ms` on MToon and lilToon VRMs, plus `totalMs <= 2x baseline` for Probe A or full WKWebView stability for Probe B.

### Why Outcome 1 (Probe A — Main-thread time-slicing) fails the gate

Probe A moves GLB JSON inspection and `createImageBitmap` decode to a Worker and compiles one mesh per 8 ms `requestAnimationFrame` slice. Probe A reduces stalls relative to `Baseline`, but it fails the gate on both MToon and lilToon VRMs and on both GLB stages:

- `vrm0-arkit` (MToon VRM 0.x, 74 meshes, 82 rendered materials): `maxBlock = 67 ms` (cold) and `60 ms` (warm) inside `install`. First-frame `scene.add` and `renderAsync` texture upload stay one block.
- `vrm-liltoon-catboy` (lilToon VRM, 74 meshes, 24 rendered materials): `maxBlock = 59 ms` and `maxRaf = 104 ms` (cold), `maxBlock = 66 ms` and `maxRaf = 70 ms` (warm). Even with pre-decoded textures, `GLTFLoader.parseAsync`, `VRMLoaderPlugin`, `enableLilToonNodeVRM`, and `VRMUtils.rotateVRM0` run on the main thread for over `50 ms`.
- `test-stage-glb` and `tv01-stage-glb` (PBR GLBs): `maxBlock = 53 ms` (`maxRaf = 52 ms`) and `maxBlock = 52 ms` (`maxRaf = 51 ms`) on cold `prepare`. On `tv01-stage-glb`, cold Probe A total time (`526 ms`) also exceeds `2x` warm-Metal Baseline (`261 ms`, `2.02x`).
- `vrm-liltoon-20mat` with active snow: `maxBlock = 163 ms` in `install` because `snow.update` and `snow.render` recompile materials on the main thread.

All Probe A runs hit a warm Metal shader cache (shared pipelines were already cached on disk). A fully cold Metal compile on the main thread would increase these stalls further. Time-slicing `compileAsync` cannot remove synchronous `GLTFLoader` parse bursts, first-frame `renderAsync` uploads, or snow recompiles while the renderer stays on the Editor main thread.

### Why Outcome 2 (Probe B — `OffscreenCanvas` WebGPU Preview Worker) is selected

Probe B transfers the preview `<canvas>` with `transferControlToOffscreen()` to `preview-worker.ts` and runs WebGPU setup, fetch, parse, compile, and draw calls off the Editor main thread.

1. **Passes all five required fixtures on macOS WKWebView:** Across the 10 committed WebGPU runs on the five required fixtures (cold and warm) plus the `force-webgl2` run on `vrm1-mtoon` and the `vrm-liltoon-catboy` run, Probe B recorded `maxBlock < 20 ms` (no drift at or above `20 ms`) and `maxRaf = 18 ms` with `0` WebGPU pipeline errors.
2. **Visual output verified:** Manual macOS WKWebView checks confirmed MToon (`Nina`, 73.0 MiB, including a `9,679 ms` cold Metal compile with `maxBlock < 20 ms` and `maxRaf = 18 ms`) and 20-material lilToon (`RORO_vrm_arkit_02`, textures and outlines intact) rendered on `OffscreenCanvas` WebGPU.
3. **Total load time is within acceptable range:** On warm Metal cache, Probe B total time (`495–1,668 ms`) is faster than Probe A on the avatars and within `30–103 ms` of Probe A on the two GLB stages, even though Probe B includes 5 render frames, a resize render, and a dispose/recreate check.
4. **One stress-fixture check-6 failure to investigate:** On the extra `58.0 MiB` lilToon stress avatar (`Rem Kanashibari`), Probe B kept `maxBlock < 20 ms` and `p95Raf = 18 ms`, but recorded one `67 ms` `rAF` gap on the cold run (`46 ms` on the warm run). The cause is not verified yet; a main-thread paint gap above `50 ms` is a visible hitch and must be tracked in the ADR.

## Decision

**Select Outcome 2: Move the Editor preview renderer into an `OffscreenCanvas` WebGPU Worker, paired with the Editor UI lockout fix.**

- Write an ADR in `docs/adr/` before changing production renderer code, because moving `preview_main` into a Worker changes a thread boundary.
- Keep `apps/output` (OBS Browser Source) untouched in the first slices. `apps/output` runs in its own browser process without the Svelte Editor UI.

## Boundary items and open questions for the ADR

The ADR must define five boundary items and three verification gates:

1. **`TransformControls` (`packages/renderer/src/editor-controls.ts`):** Forward pointer and keyboard input from the main-thread `<canvas>` to the worker, or project gizmo hit-testing through worker RPC.
2. **`web-screen.ts` (`CSS3DRenderer`):** Keep DOM `<iframe>` elements on the main thread and update their CSS 3D transforms from camera and screen matrices posted by the worker each frame.
3. **`video-screen.ts` (`HTMLVideoElement`):** Keep video playback on the main thread and send frames to the worker through `VideoFrame` or `ImageBitmap`, or measure transfer cost per frame.
4. **`screenshot.ts`:** Capture preview frames inside the worker with `OffscreenCanvas.convertToBlob()` and return PNG bytes through `postMessage`.
5. **Canvas lifecycle and worker recovery:** `transferControlToOffscreen()` works only once per `<canvas>` element. Renderer recreation or WebGPU device-loss recovery must mount a new `<canvas>` element.

Open questions for the ADR to resolve before implementation:

- **58 MiB cold `rAF` gap:** Reproduce and profile the single `67 ms` `rAF` gap seen on `vrm-liltoon-rem` cold (`maxBlock < 20 ms`) to find whether WebKit GPU-process texture upload stalls compositor commits.
- **Worker resize messages and GPU memory leaks:** The spike did not test main-to-worker resize messages or measure GPU memory growth across repeated dispose/recreate cycles. Add both checks to the Slice 3 QA plan.
- **Windows WebView2 parity:** Verify WebGPU and WebGL 2 on `OffscreenCanvas` in Windows WebView2 before enabling the worker by default on Windows.

## Bounded follow-up slices

1. **Slice 1 — Editor UI non-blocking import and corner load status (no ADR required):**
   - Replace global `importingId` in `apps/desktop/src/EditorApp.svelte` with per-entity `Set<string>` import state so `Hierarchy`, `Inspector` controls for other entities, `StartScreen`, and tab switches stay active during `import_*` commands.
   - Replace the centered card in `apps/desktop/src/components/LoadOverlay.svelte` with a compact corner status strip.
2. **Slice 2 — Preview Worker ADR (`docs/adr/NNNN-offscreen-canvas-preview-worker.md`):**
   - Define the worker message protocol, the five boundary designs above, and the open-question verification gates.
3. **Slice 3 — Production `OffscreenCanvas` preview worker implementation:**
   - Implement the worker under the accepted ADR, verify gizmos, web screens, video screens, screenshots, memory stability, and OBS output, and update `ARCHITECTURE.md` and `docs/warudo-parity.md`.
