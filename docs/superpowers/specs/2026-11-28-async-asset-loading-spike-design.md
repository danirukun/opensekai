# Asynchronous Asset Loading Feasibility Spike

Date: 2026-11-28. Status: design approved by the owner; spike not yet run. Related: [architecture](../../../ARCHITECTURE.md), [asset registry concurrency analysis](../../../spdd/analysis/2026-10-15-asset-registry-concurrency.md), [lilToon warm stall analysis](../../../spdd/analysis/2026-11-21-liltoon-stall.md).

## Intent

Find out if the Editor can add and load heavy assets, such as VRM characters and GLB environments, without blocking the Editor user interface. Measure where main-thread stalls occur in macOS WKWebView today, compare two non-blocking architectures on real assets, and write a decision record before changing production paths.

## Decisions (owner, 2026-11-28)

| Topic | Decision |
| --- | --- |
| Primary target | Editor user interface responsiveness first. A brief scene hitch is acceptable while the Editor stays responsive. |
| Spike deliverable | Isolated prototype, measurements on real VRM and GLB assets, and a decision record before production changes. |
| Main-thread stall bar | At most 50 ms for any single main-thread stall during an asset load. |
| Spike approach | Head-to-head spike: measure baseline stalls, then test both main-thread time-slicing (Probe A) and an `OffscreenCanvas` WebGPU Worker (Probe B) in macOS WKWebView. |

## Current state

The Rust host and the session simulation already run off the Editor main thread:

- `import_avatar`, `import_scene`, `import_image`, and `import_video` (`apps/desktop/src-tauri/src/service/mod.rs`) stage, hash, and write files on `tokio::task::spawn_blocking` outside the registry lock.
- `GET /assets/{id}` reads and validates files on `tokio::task::spawn_blocking` outside the registry lock.
- `packages/session` runs in `SessionWorker`, so the 60 Hz simulation clock continues to tick during asset loads.
- `createLoadJobs` (`packages/renderer/src/load-jobs.ts`) starts asset loads outside `applyFrame`, so existing entities keep their pose until the new asset is ready.

Two separate layers still block the Editor during an asset add and load:

1. **Editor UI lockout (`apps/desktop/src/EditorApp.svelte`, `LoadOverlay.svelte`).**
   - `importing` (`importingId !== null`) disables the full `Hierarchy`, the full `Inspector`, and `StartScreen` during `import_*` commands. This lock covers both the native file picker and the post-picker Rust staging time.
   - `LoadOverlay.svelte` places a centered card (`inset: 0`) over the preview canvas while assets load, although `Hierarchy.svelte` already displays a per-entity spinner and the Inspector already displays per-field load progress.
2. **Main-thread CPU and shader stalls (`packages/renderer/src/assets.ts`, `renderer.ts`).**
   - `preview_main` runs on the same JavaScript main thread as the Svelte Editor UI in the Tauri WKWebView.
   - `inspectContainer`, `materialReport`, `modelInfo`, and `materialEntries` parse and walk the GLB JSON synchronously on that thread.
   - `GLTFLoader.parseAsync` builds geometries, skeletons, `VRMLoaderPlugin` state, `MToonMaterialLoaderPlugin` or `enableLilToonNodeVRM` materials, `VRMUtils.rotateVRM0`, `createAvatarBinding`, and `meshBounds` on that thread.
   - `renderer.compileAsync(root, camera, scene)` builds TSL node graphs (`NodeBuilder.build()`) and generates WGSL synchronously on that thread for every material, outline, and shadow pass in one burst.
   - First-frame install runs `scene.add`, `loadRoomFill` (on the first avatar), GPU texture uploads, and `snow.update` (which attaches snow hooks and triggers a second material compile when a snow entity is active).

## Scope and probes

The spike has three measurement tracks and one UI audit.

### Track 1: Baseline profile (`baseline.ts`)

Run the current `createAssetLoader` and `createRenderer` code against a live `<canvas>` inside the macOS Tauri WKWebView. Record the main-thread stalls and the duration of each load stage without changing the load pipeline.

### Track 2: Probe A — Main-thread decomposition and time-slicing (`probe-timeslice.ts`, `decode-worker.ts`)

Keep `WebGPURenderer` on the Editor main thread and break up the synchronous bursts:

- Move `inspectContainer`, `materialReport`, `modelInfo`, `materialEntries`, and `createImageBitmap` decode and resize into `decode-worker.ts`. Transfer `ImageBitmap` objects back to the main thread with zero copy.
- Yield to the main event loop between parse phases where the loader exposes async boundaries.
- Replace the single `renderer.compileAsync(root, camera, scene)` call with an incremental compiler. The incremental compiler compiles one mesh or unique material batch at a time in a hidden precompile staging group and yields through `requestAnimationFrame` whenever the current slice exceeds an 8 ms budget.
- Measure both the sliced `maxBlockMs` and the largest indivisible single-material build time (especially on lilToon materials with outlines).

### Track 3: Probe B — `OffscreenCanvas` WebGPU Worker (`probe-worker.ts`, `preview-worker.ts`)

Move the preview renderer off the Editor main thread in an isolated Worker:

- Call `canvas.transferControlToOffscreen()` and transfer the `OffscreenCanvas` to `preview-worker.ts`.
- Inside `preview-worker.ts`, initialize `initializeBackend` (WebGPU with `webkit-shader-modules.ts`, and a separate `force-webgl2` check), run `createAssetLoader`, assign `sceneLights`, run `compileAsync`, and render continuous frames on a worker animation loop.
- Run a macOS WKWebView stability checklist:
  1. WebGPU initialization succeeds on `OffscreenCanvas` in the Worker.
  2. MToon and lilToon VRM avatars render correctly with no blank output and no WebGPU validation or pipeline errors.
  3. Dynamic canvas resize works through Worker messages.
  4. Dispose and recreate succeeds without leaking GPU resources or crashing the WebKit GPU process.
  5. WebGL 2 fallback (`force-webgl2`) renders on `OffscreenCanvas`.
  6. Editor main-thread `maxBlockMs` and `maxRafGapMs` stay at or below 50 ms throughout the load.

### UI lockout audit (independent of Probe A and Probe B)

Catalog every `importing` lockout site in `EditorApp.svelte` and the overlay behavior in `LoadOverlay.svelte`. Define the follow-up UX contract:

- Replace the single global `importingId` lockout with per-entity import state (`Set<string>`) so importing an asset for one entity does not disable `Hierarchy`, `Inspector` controls for other entities, or tab switches.
- Replace the centered canvas card in `LoadOverlay.svelte` with a compact, non-obstructive corner status strip while keeping the per-entity `Hierarchy` spinner and Inspector field progress.

## Harness architecture and isolation

### Dev-only mount in real macOS WKWebView

- Mount the spike harness (`apps/desktop/src/spike/AsyncLoadSpike.svelte`) from `apps/desktop/src/main.ts` only when `import.meta.env.DEV` is true and the URL query includes `?spike=async-asset-load`.
- Keep all spike files under `apps/desktop/src/spike/`. Production Tauri builds exclude the directory through tree-shaking.
- Do not modify production code paths in `packages/renderer`, `packages/session`, `apps/output`, or `EditorApp.svelte`.
- Run measurements inside the real macOS Tauri WKWebView (not headless Chromium) so the numbers reflect JavaScriptCore, WebKit `createImageBitmap`, WebKit WebGPU/Metal shader compilation, and `webkit-shader-modules.ts`.
- Fetch fixtures from the running Rust host (`bootstrap_session`) over loopback `GET /assets/{id}` with bearer auth, plus an optional `import_avatar` / `import_scene` trigger to time Rust staging separately.

### Main-thread stall meter (`apps/desktop/src/spike/stall-meter.ts`)

Because WebKit does not reliably expose `PerformanceLongTaskTiming`, the meter combines two independent main-thread probes during each load window:

- **`rAF` gap tracker:** Records every `requestAnimationFrame` frame delta and computes `maxRafGapMs`, `p95RafGapMs`, count of gaps above 50 ms, and count of gaps above 100 ms.
- **Timer drift probe:** Runs a 4 ms timer loop (`setTimeout` self-rescheduling) during the load window to measure synchronous main-thread blocks regardless of vsync alignment. Records `maxBlockMs` and logs every block above 20 ms with the active stage label.
- **Stage profiler:** Records total wall time and worst synchronous main-thread block for each stage:
  - `importStage` (Rust staging, measured separately)
  - `fetch` (`resources.readAsset`)
  - `inspect` (`inspectContainer`, `materialReport`, `modelInfo`, `materialEntries`)
  - `parse` (`GLTFLoader.parseAsync`, including image decode/resize, VRM plugin, MToon/lilToon setup, `rotateVRM0`, `createAvatarBinding`, `meshBounds`)
  - `prepare` (`loadRoomFill`, `renderer.compileAsync`, and per-material worst slice in Probe A)
  - `install` (`scene.add` and first `renderAsync` draw, with and without an active `snow` entity)
- **Live UI check:** The harness renders a continuous CSS/JS tick counter and interactive controls so the operator can verify click and scroll responsiveness during a load.

Each run outputs one structured JSON record containing: macOS version, WebKit user-agent string, backend (`webgpu` or `webgl2`), quality profile (`preview_v1`), fixture ID, byte size, mesh count, material count, shader profile (`mtoon`, `liltoon`, or `pbr`), cache state (`cold` or `warm`), git commit SHA, stage timings, stall summary, and any errors.

### Error handling

- Catch every error in Probe A and Probe B (for example missing `navigator.gpu` in a Worker, `transferControlToOffscreen` failure, null WebGPU adapter, or pipeline compile error).
- Record the exact error message and failing step in the JSON report as a `FAIL` result. Do not leave the harness in a hung state.
- Always dispose temporary renderers, scenes, `ImageBitmap` objects, and Workers on probe completion, cancellation, or error.

## Test fixtures

Measure all three tracks on:

| Fixture | Format | Approximate size | Material profile |
| --- | --- | --- | --- |
| `vrm1-constraint-twist-sample.vrm` | VRM 1.0 | 10.8 MB | MToon |
| `vrm0-arkit-avatar.vrm` | VRM 0.x | 22.8 MB | MToon |
| Local multi-material lilToon VRM (from the local QA library) | VRM 0.x / 1.0 | 16+ materials + outlines | lilToon |
| `test-stage.glb` | GLB | 15.4 MB | PBR |
| `tv01-stage.glb` | GLB | 4.1 MB | PBR |

If no local lilToon VRM is present on the test machine, record `liltoon: unavailable` in the evaluation evidence. Outcome 1 remains open until a lilToon VRM passes the 50 ms gate.

Run each fixture in both **cold** (fresh app launch, uncached pipelines) and **warm** (second load in the same app session) states on macOS WebGPU, plus one `force-webgl2` sanity run.

## Unit tests

Add focused unit tests under `apps/desktop/test/` (run through the existing workspace test runner) for pure spike logic:

- `apps/desktop/test/spike-stall-meter.test.ts`: verifies `rAF` gap and timer-drift percentile calculations, block-to-stage attribution, and threshold counts (> 50 ms, > 100 ms).
- `apps/desktop/test/spike-compile-scheduler.test.ts`: verifies Probe A incremental compile batching, yielding when a slice exceeds the budget, mid-load cancellation, and disposal of partial state.

## Decision gate

Apply the measured macOS WKWebView numbers to this matrix:

| Outcome | Condition | Next step |
| --- | --- | --- |
| **1. Select Probe A** | Probe A keeps `maxBlockMs <= 50` and `maxRafGapMs <= 50` on MToon and lilToon VRMs, and total load time does not exceed 2x baseline. | Implement Worker decode and incremental compile in `packages/renderer` (benefits both Editor preview and OBS output) plus the Editor UI lockout fix. No ADR needed. |
| **2. Select Probe B** | Probe A exceeds 50 ms on MToon or lilToon VRMs, AND Probe B passes the full WKWebView stability checklist with `maxBlockMs <= 50` and `maxRafGapMs <= 50`. | Write an ADR in `docs/adr/` for the `OffscreenCanvas` preview worker boundary (covering `TransformControls`, `web-screen.ts`, `video-screen.ts`, and `screenshot.ts`), then implement in bounded slices alongside the UI lockout fix. |
| **3. Hybrid / platform limit** | Both Probe A and Probe B fail the 50 ms gate or WKWebView stability check. | Record the exact WebKit floor and failing step. Ship the Editor UI lockout fix plus the offloading steps that cut the largest stalls, and document the remaining platform limit. |

## Deliverables

1. This design document at `docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md`.
2. The isolated dev-only spike harness under `apps/desktop/src/spike/` and its two unit test files under `apps/desktop/test/`.
3. Evaluation evidence at `docs/evaluation/async-asset-loading-spike.md` and raw JSON run logs under `docs/evaluation/async-asset-loading-spike/`.
4. Decision analysis at `spdd/analysis/2026-11-28-async-asset-loading-spike.md` written in ASD-STE100 Simplified Technical English.

## Non-goals

- Production edits to `packages/renderer`, `packages/session`, `apps/output`, or `EditorApp.svelte` (only the dev-only `?spike=async-asset-load` gate in `apps/desktop/src/main.ts`).
- Porting `TransformControls`, `web-screen.ts` (`CSS3DRenderer`), `video-screen.ts` (`HTMLVideoElement`), or `screenshot.ts` across a Worker boundary during this spike.
- Forking `GLTFLoader` or `@pixiv/three-vrm`.
- Updating `ARCHITECTURE.md` during the spike, because no production package, process, or thread boundary changes until the follow-up implementation slice.
