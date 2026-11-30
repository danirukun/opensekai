# Asynchronous Asset Loading Spike — macOS WKWebView Evaluation

Date: 2026-11-28. Related: [spike design](../superpowers/specs/2026-11-28-async-asset-loading-spike-design.md), [decision analysis](../../spdd/analysis/2026-11-28-async-asset-loading-spike.md).

## Environment

| Property | Value |
| --- | --- |
| Operating system | macOS 27.2.1 (Build `26B131`) |
| Hardware | Apple M3 Pro, 36 GiB memory (`38,654,705,664` bytes) |
| WebView user agent | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)` |
| Measured commit | `9d1b851adbaa5461f548c0afb733820fc42fe62e` |
| Quality profile | `preview_v1` |
| Backends | `webgpu` (primary), `webgl2` (`force-webgl2` check) |
| Committed raw logs | `docs/evaluation/async-asset-loading-spike/*.json` (46 JSON files) |

Each cold run started a new `opensekai-desktop` process against the Vite dev server (`VITE_OPENSEKAI_SPIKE=async-asset-load`). Each warm run ran immediately after the cold run in the same process. Because each probe disposes its `WebGPURenderer` at the end of a run, a warm run creates a new renderer inside the same process and does not reuse three.js in-memory pipeline caches. The production Editor keeps one long-lived renderer, so a production warm load can differ.

## Measurement notes and limits

1. **macOS Metal persistent disk shader cache:** macOS stores compiled Metal shader binaries on disk across process restarts. The initial `Baseline` runs hit a cold Metal cache (`2,842–9,910 ms` total; `695–1,348 ms` `maxBlock`). After each process exited, later runs on the same fixture hit the disk cache and compiled much faster. To make `Baseline` and `Probe A` equal on Metal cache state, we ran warm-Metal `Baseline` controls in new processes on all five required fixtures. We also ran `Probe A` first on `vrm-liltoon-catboy` and `Probe B` first on `vrm-liltoon-rem`. Their `prepare` times (`650 ms` and `681 ms`) show that shared lilToon pipelines from the earlier `vrm-liltoon-20mat` runs were already in the Metal cache. Therefore, no `Probe A` run was measured on a fully cold Metal cache.
2. **Timer-drift threshold (`< 20 ms`):** `stall-meter.ts` records timer drift only when drift is at least `20 ms`. A logged `0` in `maxBlockMs` means `< 20 ms` (no drift at or above `20 ms`), not literally zero milliseconds.
3. **Trailing `rAF` gap in committed JSON logs:** The 46 JSON files ran before `stall-meter.ts` flushed a pending `now - lastRafAt` gap on `stop()`. Because of this, `maxRaf` in those logs under-reports trailing `install`-stage stalls (for example, `Baseline` + snow recorded a `13,735 ms` `install` block but `81 ms` `maxRaf`; `Probe A` `vrm0-arkit` recorded `67 ms` `install` block but `32 ms` `maxRaf`). `maxBlock` caught all of those stalls. `stall-meter.ts` was updated after measurement to flush the trailing `rAF` gap on `stop()`.
4. **Timer-to-frame probe (`timerToFrameMax`):** The automated runner ran a `250 ms` `setInterval` callback that measured time to the next `requestAnimationFrame` (`clickProbe.maxClickLatencyMs` in the raw JSON). This is timer-to-frame latency, not a DOM click event. Because a timer cannot fire during a synchronous main-thread block, this value under-reports blocking (for example, `16 ms` during the `13,735 ms` snow freeze).
5. **Baseline `fetch` and `parse` overlap:** In `baseline.ts`, `fetch` runs inside `createAssetLoader` during the `parse` stage. Baseline `parse` duration therefore includes `fetch` duration, and stage totals sum to more than `totalMs`.
6. **Probe B extra work in `totalMs`:** Probe B `totalMs` includes 5 `renderAsync` frames plus a resize render and a dispose/recreate cycle inside the worker. `Baseline` and `Probe A` draw 1 frame and do not resize or recreate.
7. **Unlogged manual observations:** Two manual runs on the 73.0 MiB `Nina` avatar (cold Metal and warm Metal) and one manual visual run of `vrm-liltoon-20mat` were observed directly in the macOS WKWebView window without saving JSON files. They are listed separately from the 46 committed JSON runs.
8. **Spec alignment:** `apps/desktop/src/main.ts` enables the dev harness through either `?spike=async-asset-load` or `VITE_OPENSEKAI_SPIKE=async-asset-load`, both behind `import.meta.env.DEV`. Per-run JSON logs omit OS version and commit SHA; both are recorded in the environment table above.

## Test fixtures

Sizes use binary mebibytes (`1 MiB = 1,048,576 bytes`). Source material counts come from glTF JSON. Rendered material counts come from `countSceneGeometry` after VRM outline passes and scene cloning. All three lilToon VRMs came from the local desktop asset library.

| Fixture slug | Asset name | Format | Size (MiB) | Meshes | Source mats | Rendered mats | Shader profile |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | `VRM1_Constraint_Twist_Sample` | VRM 1.0 | 10.3 | 13 | 13 | 20 | `mtoon` |
| `vrm0-arkit` | `Catboy with black hoodie` (MToon) | VRM 0.x | 21.7 | 74 | 16 | 82 | `mtoon` |
| `vrm-liltoon-20mat` | `RORO_vrm_arkit_02` | VRM | 26.5 | 21 | 20 | 38 | `liltoon` |
| `vrm-liltoon-catboy` | `Catboy with black hoodie` (lilToon) | VRM | 17.5 | 74 | 16 | 24 | `liltoon` |
| `vrm-liltoon-rem` | `Rem Kanashibari` (stress) | VRM | 58.0 | 15 | 11 | 19 | `liltoon` |
| `test-stage-glb` | `OpenSekai Test Stage` | GLB | 14.7 | 30 | 12 | 13 | `pbr` |
| `tv01-stage-glb` | `TV01 Stage` | GLB | 3.9 | 25 | 25 | 25 | `pbr` |

## WebGPU results across fixtures

The stall gate is `maxBlock <= 50 ms` and `maxRaf <= 50 ms`. Bold values exceed `50 ms`. `< 20` means the stall meter recorded no timer drift at or above `20 ms`.

### Primary 5 fixtures (committed JSON logs)

| Fixture | Track | Cache | Total (ms) | maxBlock (ms) | maxRaf (ms) | p95Raf (ms) | Blocks > 50 ms | timerToFrameMax (ms) | Stage durations (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | Baseline (cold Metal) | cold | 7865 | **1316** | **1319** | 367 | 11 | **1008** | fetch 121, parse 328, prepare 7099, install 432 |
| `vrm1-mtoon` | Baseline (cold Metal) | warm | 7647 | **1315** | **1319** | 367 | 10 | **965** | fetch 118, parse 291, prepare 6927, install 428 |
| `vrm1-mtoon` | Baseline (warm Metal) | cold | 616 | 42 | **54** | 45 | 0 | 7 | fetch 122, parse 313, prepare 286, install 13 |
| `vrm1-mtoon` | Baseline (warm Metal) | warm | 543 | 41 | 46 | 46 | 0 | 7 | fetch 119, parse 287, prepare 246, install 9 |
| `vrm1-mtoon` | Probe A | cold | 1023 | 31 | 40 | 18 | 0 | 10 | fetch 120, inspect 455, parse 23, prepare 376, install 14 |
| `vrm1-mtoon` | Probe A | warm | 907 | `< 20` | 22 | 18 | 0 | 15 | fetch 120, inspect 418, parse 17, prepare 306, install 8 |
| `vrm1-mtoon` | Probe B | cold | 888 | `< 20` | 18 | 18 | 0 | 16 | wFetch 122, wParse 182, wPrepare 301, wInstall 85 |
| `vrm1-mtoon` | Probe B | warm | 842 | `< 20` | 18 | 18 | 0 | 17 | wFetch 118, wParse 182, wPrepare 298, wInstall 81 |
| `vrm0-arkit` | Baseline (cold Metal) | cold | 7726 | **1347** | **1350** | 376 | 8 | **375** | fetch 243, parse 446, prepare 6738, install 537 |
| `vrm0-arkit` | Baseline (cold Metal) | warm | 7645 | **1348** | **1351** | 371 | 8 | **370** | fetch 237, parse 440, prepare 6677, install 527 |
| `vrm0-arkit` | Baseline (warm Metal) | cold | 955 | **68** | **65** | 46 | 2 | 25 | fetch 244, parse 467, prepare 416, install 68 |
| `vrm0-arkit` | Probe A | cold | 1313 | **67** | 32 | 20 | 1 | 41 | fetch 243, inspect 458, parse 33, prepare 490, install 68 |
| `vrm0-arkit` | Probe A | warm | 1211 | **60** | 22 | 19 | 1 | 15 | fetch 239, inspect 411, parse 20, prepare 435, install 64 |
| `vrm0-arkit` | Probe B | cold | 1251 | `< 20` | 18 | 17 | 0 | 16 | wFetch 241, wParse 207, wPrepare 442, wInstall 159 |
| `vrm0-arkit` | Probe B | warm | 1190 | `< 20` | 18 | 18 | 0 | 16 | wFetch 238, wParse 196, wPrepare 427, wInstall 154 |
| `vrm-liltoon-20mat` | Baseline (cold Metal) | cold | 9910 | **1080** | **1085** | 707 | 17 | **383** | fetch 298, parse 895, prepare 8488, install 522 |
| `vrm-liltoon-20mat` | Baseline (cold Metal) | warm | 9816 | **1081** | **1085** | 705 | 19 | **1085** | fetch 294, parse 896, prepare 8413, install 506 |
| `vrm-liltoon-20mat` | Baseline (warm Metal) | cold | 1412 | **77** | **98** | 61 | 4 | 14 | fetch 324, parse 919, prepare 476, install 13 |
| `vrm-liltoon-20mat` | Probe A | cold | 1762 | 34 | 36 | 18 | 0 | 25 | fetch 299, inspect 911, parse 36, prepare 471, install 13 |
| `vrm-liltoon-20mat` | Probe A | warm | 1677 | 22 | 38 | 18 | 0 | 9 | fetch 296, inspect 857, parse 22, prepare 456, install 8 |
| `vrm-liltoon-20mat` | Probe B | cold | 1668 | `< 20` | 18 | 17 | 0 | 17 | wFetch 298, wParse 592, wPrepare 507, wInstall 81 |
| `vrm-liltoon-20mat` | Probe B | warm | 1653 | `< 20` | 18 | 17 | 0 | 17 | wFetch 292, wParse 623, wPrepare 492, wInstall 80 |
| `test-stage-glb` | Baseline (cold Metal) | cold | 3856 | **699** | **704** | 692 | 7 | **411** | fetch 158, parse 406, prepare 3331, install 114 |
| `test-stage-glb` | Baseline (cold Metal) | warm | 3314 | **695** | **698** | 680 | 6 | 21 | fetch 161, parse 394, prepare 2820, install 99 |
| `test-stage-glb` | Baseline (warm Metal) | cold | 636 | **107** | **108** | 43 | 1 | 8 | fetch 156, parse 402, prepare 224, install 5 |
| `test-stage-glb` | Probe A | cold | 919 | **53** | **52** | 18 | 1 | 17 | fetch 156, inspect 477, parse 7, prepare 242, install 9 |
| `test-stage-glb` | Probe A | warm | 775 | 24 | 23 | 18 | 0 | 7 | fetch 154, inspect 446, parse 3, prepare 141, install 3 |
| `test-stage-glb` | Probe B | cold | 946 | `< 20` | 18 | 18 | 0 | 15 | wFetch 157, wParse 245, wPrepare 275, wInstall 80 |
| `test-stage-glb` | Probe B | warm | 853 | `< 20` | 18 | 18 | 0 | 16 | wFetch 153, wParse 248, wPrepare 217, wInstall 80 |
| `tv01-stage-glb` | Baseline (cold Metal) | cold | 2908 | **1119** | **1123** | 1123 | 5 | 16 | fetch 46, parse 72, prepare 2688, install 144 |
| `tv01-stage-glb` | Baseline (cold Metal) | warm | 2842 | **1116** | **1119** | 1119 | 4 | 8 | fetch 45, parse 61, prepare 2655, install 125 |
| `tv01-stage-glb` | Baseline (warm Metal) | cold | 261 | **63** | **77** | 77 | 1 | unknown | fetch 48, parse 72, prepare 171, install 13 |
| `tv01-stage-glb` | Probe A | cold | 526 | **52** | **51** | 18 | 1 | 23 | fetch 45, inspect 198, parse 9, prepare 218, install 13 |
| `tv01-stage-glb` | Probe A | warm | 392 | 26 | 24 | 18 | 0 | 8 | fetch 46, inspect 156, parse 4, prepare 140, install 8 |
| `tv01-stage-glb` | Probe B | cold | 554 | `< 20` | 18 | 18 | 0 | 10 | wFetch 49, wParse 24, wPrepare 206, wInstall 84 |
| `tv01-stage-glb` | Probe B | warm | 495 | `< 20` | 18 | 17 | 0 | 17 | wFetch 44, wParse 22, wPrepare 182, wInstall 88 |

### Extra lilToon runs and active snow runs (committed JSON logs)

| Fixture | Track | Condition | Total (ms) | maxBlock (ms) | maxRaf (ms) | p95Raf (ms) | Blocks > 50 ms | timerToFrameMax (ms) | Key stage durations (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm-liltoon-catboy` | Probe A | cold | 1533 | **59** | **104** | 18 | 1 | **62** | fetch 223, inspect 508, parse 104 (max 59), prepare 650 (max 31), install 22 |
| `vrm-liltoon-catboy` | Probe A | warm | 1373 | **66** | **70** | 18 | 1 | 9 | fetch 220, inspect 489, parse 70 (max 66), prepare 535, install 18 |
| `vrm-liltoon-catboy` | Probe B | cold | 1401 | `< 20` | 18 | 18 | 0 | 16 | wFetch 223, wParse 316, wPrepare 573, wInstall 95 |
| `vrm-liltoon-rem` (58.0 MiB) | Probe B | cold | 3153 | `< 20` | **67** | 18 | 0 | 16 | wFetch 620, wParse 1574, wPrepare 681, wInstall 93 |
| `vrm-liltoon-rem` (58.0 MiB) | Probe B | warm | 2852 | `< 20` | 46 | 18 | 0 | 24 | wFetch 626, wParse 1312, wPrepare 658, wInstall 89 |
| `vrm-liltoon-20mat` | Baseline | cold + active snow | 15104 | **13735** | **81** | 59 | 6 | 16 | parse 899, prepare 463 (max 78), install 13738 (max 13735) |
| `vrm-liltoon-20mat` | Probe A | cold + active snow | 1927 | **163** | 36 | 18 | 1 | 27 | inspect 914, parse 36, prepare 476 (max 35), install 165 (max 163) |

### Manual observations (no committed JSON file)

- `Nina` (73.0 MiB MToon VRM, 22 meshes, 29 rendered materials), `Probe B`, cold Metal (first run on machine): `totalMs = 12,045 ms` (`wFetch = 768 ms`, `wParse = 413 ms`, `wPrepare = 9,679 ms`, `wInstall = 671 ms`), `maxBlock = < 20 ms`, `maxRaf = 18 ms`, manual UI button click paint `2 ms`, visually verified on screen.
- `Nina`, `Probe B`, second run after Metal disk cache warmed: `totalMs = 2,353 ms` (`wFetch = 894 ms`, `wParse = 439 ms`, `wPrepare = 664 ms`, `wInstall = 146 ms`), `maxBlock = < 20 ms`, `maxRaf = 18 ms`, visually verified on screen.
- `vrm-liltoon-20mat` (`RORO_vrm_arkit_02`), `Probe B`, manual visual run: `totalMs = 1,811 ms`, `maxBlock = < 20 ms`, `maxRaf = 18 ms`, textures and lilToon outlines verified on screen.

### WebGL 2 check (`force-webgl2` on `vrm1-mtoon`, cold, committed JSON logs)

| Track | Backend | Total (ms) | maxBlock (ms) | maxRaf (ms) | p95Raf (ms) | Blocks > 50 ms | timerToFrameMax (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | `webgl2` | 759 | **54** | **54** | 45 | 1 | 1 |
| Probe A | `webgl2` | 1259 | 46 | 47 | 18 | 0 | 14 |
| Probe B | `webgl2` | 1011 | `< 20` | 18 | 17 | 0 | 12 |

### Probe A worst single-mesh compile times

The table lists the mesh with the worst synchronous slice (`syncMs`) and the mesh with the worst total compile time (`totalMs`) separately, because they are different meshes on most fixtures.

| Fixture | Cache | Worst `syncMs` mesh | Worst `syncMs` (ms) | Worst `totalMs` mesh | Worst `totalMs` (ms) | Dominant stall stage in Probe A |
| --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | cold | `Face_1` | 7 | `Body_1` | 40 | `prepare` (31 ms) |
| `vrm0-arkit` | cold | `Facebaked_custom` | 17 | `Facebaked_custom_3` | 43 | `install` (67 ms block) |
| `vrm-liltoon-20mat` | cold | `Face` | 6 | `发卡001` | 36 | `parse` (34 ms) |
| `vrm-liltoon-catboy` | cold | `Facebaked_custom` | 11 | `Facebaked_custom_3` | 50 | `parse` (59 ms block, 104 ms `rAF` gap) |
| `test-stage-glb` | cold | `back_wall` | 5 | `pbr_swatch` | 30 | `prepare` (53 ms block) |
| `tv01-stage-glb` | cold | `Object_32` | 7 | `Object_45` | 24 | `prepare` (52 ms block) |
| `vrm-liltoon-20mat` + snow | cold | `Face` | 6 | `Face` | 35 | `install` (163 ms snow recompile block) |

### Probe B WKWebView stability checklist (14 committed JSON runs: 13 WebGPU, 1 WebGL 2)

What each automated flag checks:

- `webgpuInitOk`: `WebGPURenderer` initialized with `isWebGPUBackend === true` on `OffscreenCanvas`.
- `renderOk`: 5 `renderAsync` calls finished with `0` WebGPU pipeline errors (or no thrown exception on WebGL 2, where `watchPipelineErrors` is not attached). The probe has no automated blank-frame pixel check.
- `resizeOk`: `renderer.setSize` and `renderAsync` ran inside the worker and matched `canvas.width`/`canvas.height`. Resize through a main-to-worker message was not tested.
- `disposeRecreateOk`: A second renderer initialized on the same `OffscreenCanvas` with the same backend and drew an empty scene with `0` new pipeline errors. GPU memory leak measurement is `unknown`.
- `webgl2FallbackOk`: An isolated `force-webgl2` `OffscreenCanvas` worker ran the asset without throwing.
- Check 6 (`<= 50 ms` gate): Both `maxBlock <= 50 ms` and `maxRaf <= 50 ms`.

| Fixture | Committed JSON runs | `webgpuInitOk` | `renderOk` | `resizeOk` | `disposeRecreateOk` | `webgl2FallbackOk` | Check 6 (`<= 50 ms`) | Visual check | GPU leak check |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | 2 WebGPU (cold, warm) | `true` | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | unknown | unknown |
| `vrm1-mtoon` | 1 WebGL 2 (cold) | n/a | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | unknown | unknown |
| `vrm0-arkit` | 2 WebGPU (cold, warm) | `true` | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | unknown | unknown |
| `vrm-liltoon-20mat` | 2 WebGPU (cold, warm) | `true` | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | Verified (manual run) | unknown |
| `vrm-liltoon-catboy` | 1 WebGPU (cold) | `true` | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | unknown | unknown |
| `vrm-liltoon-rem` (58.0 MiB) | 2 WebGPU (cold, warm) | `true` | `true` | `true` | `true` | `true` | **Fail on cold** (`maxRaf 67 ms`); Pass on warm (`46 ms`) | unknown | unknown |
| `test-stage-glb` | 2 WebGPU (cold, warm) | `true` | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | unknown | unknown |
| `tv01-stage-glb` | 2 WebGPU (cold, warm) | `true` | `true` | `true` | `true` | `true` | Pass (`< 20` / `18 ms`) | unknown | unknown |

### Rust staging check (`import_avatar` / `import_scene`)

In `apps/desktop/src-tauri/src/service/mod.rs:769-805`, `import_avatar` and `import_scene` stage, hash, pack, and write files on `tokio::task::spawn_blocking` outside the asset registry lock. The existing Rust integration suite (`cargo test --test import_integration`) passed 4/4 tests in `0.13 s`. End-to-end GUI `importTimingMs` through the native macOS `NSOpenPanel` chooser is `unknown` because the automated harness did not drive the native file dialog.

## Editor UI lockout audit

Two UI mechanisms block the Editor independently of WebGPU rendering:

1. **Global `importing` lockout (`apps/desktop/src/EditorApp.svelte`):**
   - `EditorApp.svelte:80`: Declares one global `importingId` string and derives `importing = importingId !== null`.
   - `EditorApp.svelte:142-207`: `chooseModel`, `chooseScene`, `chooseImage`, `chooseHdr`, `chooseVideo`, and `chooseAnimation` set `importingId = entityId` before `invoke('import_*')` and clear it in `finally`. Because each Rust command opens the native file picker and then stages the file, `importing` stays true across both file browsing and staging.
   - `EditorApp.svelte:314`: Disables the full `Hierarchy` (`disabled={!canEdit||!available||importing||livePending||fieldPending}`).
   - `EditorApp.svelte:318`: Disables `StartScreen` actions (`disabled=...||importing`).
   - `EditorApp.svelte:321`: Disables the full `Inspector` (`disabled={!canEdit||!available||importing}`).
2. **Centered viewport load card (`apps/desktop/src/components/LoadOverlay.svelte`):**
   - `LoadOverlay.svelte:7-24`: Places a centered card (`position: absolute; inset: 0; align-items: center; justify-content: center`) over the preview canvas while `loads.length > 0`. `Hierarchy.svelte` already displays a per-entity spinner, and `Inspector.svelte` already displays per-field progress.

### Target non-blocking UX contract

- Replace the single global `importingId` with a per-entity `importingIds: Set<string>` state. Disable only the import trigger for that entity while its file dialog or staging call runs. Keep `Hierarchy`, `Inspector` controls for other entities, camera controls, and rail tab switches enabled.
- Replace the centered card in `LoadOverlay.svelte` with a compact bottom-right corner status strip that shows active asset load progress and dismissal on failure without covering the viewport center.
