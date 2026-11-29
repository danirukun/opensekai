# Asynchronous Asset Loading Spike — macOS WKWebView Evaluation

Date: 2026-11-28. Related: [spike design](../superpowers/specs/2026-11-28-async-asset-loading-spike-design.md), [decision analysis](../../spdd/analysis/2026-11-28-async-asset-loading-spike.md).

## Environment

| Property | Value |
| --- | --- |
| Operating system | macOS 27.2.1 (Build `26B131`) |
| Hardware | Apple M3 Pro, 36 GB memory (`38,654,705,664` bytes) |
| WebView user agent | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)` |
| Git commit | `fb8e929f106edc6a7b1b5ce9f2a8940096e091eb` |
| Quality profile | `preview_v1` |
| Backends | `webgpu` (primary), `webgl2` (`force-webgl2` check) |
| Raw logs | `docs/evaluation/async-asset-loading-spike/*.json` (46 JSON files) |

Each cold run started a new `opensekai-desktop` process against the live Vite dev server (`VITE_OPENSEKAI_SPIKE=async-asset-load`). Each warm run executed immediately after the cold run in the same process. A 250 ms timer called `triggerUiClick()` during each run to measure real click-to-paint latency (`clickMax`).

## Method note: macOS Metal persistent shader cache

During measurement, macOS cached compiled Metal shader binaries on disk across process restarts:

- The first run on any uncompiled fixture incurred full WGSL-to-Metal compilation (`2,908–9,910 ms` total in `Baseline`; `9,679 ms` worker prepare on the 76.5 MB `Nina` avatar in `Probe B`).
- After the process exited and Metal flushed its disk cache, later processes for the same fixture compiled 6x to 15x faster.

To remove order bias from the comparison, we added two controlled checks:

1. **Warm-Metal-cache `Baseline` controls:** We re-ran `Baseline` in fresh processes on all five required fixtures after the Metal disk cache was warm.
2. **True cold-Metal-cache `Probe A` and `Probe B` runs:** We ran `Probe A` first on an uncompiled 16-material lilToon VRM (`Catboy with black hoodie`, 74 meshes) and ran `Probe B` first on two uncompiled avatars (`Nina`, 76.5 MB MToon; `Rem Kanashibari`, 60.8 MB lilToon).

All three lilToon VRMs came from the local desktop asset library, so lilToon coverage is complete.

## Test fixtures

| Fixture slug | Asset name | Format | Size | Meshes | Materials | Shader profile |
| --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | `VRM1_Constraint_Twist_Sample` | VRM 1.0 | 10.3 MB | 13 | 20 | `mtoon` |
| `vrm0-arkit` | `Catboy with black hoodie` (MToon) | VRM 0.x | 21.7 MB | 74 | 82 | `mtoon` |
| `vrm-liltoon-20mat` | `RORO_vrm_arkit_02` | VRM | 26.5 MB | 21 | 38 | `liltoon` |
| `vrm-liltoon-catboy` | `Catboy with black hoodie` (lilToon) | VRM | 17.5 MB | 74 | 24 | `liltoon` |
| `vrm-liltoon-rem` | `Rem Kanashibari` (extra stress) | VRM | 58.0 MB | 15 | 19 | `liltoon` |
| `test-stage-glb` | `OpenSekai Test Stage` | GLB | 14.7 MB | 30 | 13 | `pbr` |
| `tv01-stage-glb` | `TV01 Stage` | GLB | 3.9 MB | 25 | 25 | `pbr` |

Material counts come from `countSceneGeometry` after VRM outline generation and scene cloning, so outline passes add to the source glTF material count.

## WebGPU results across fixtures

The gate is `maxBlockMs <= 50` and `maxRafGapMs <= 50`. Bold values exceed 50 ms.

### Primary 5 fixtures (cold process and warm process)

| Fixture | Track | Cache | Total (ms) | maxBlock (ms) | maxRaf (ms) | p95Raf (ms) | Blocks > 50 ms | clickMax (ms) | Stage durations (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | Baseline (cold Metal) | cold | 7865 | **1316** | **1319** | 367 | 11 | **1008** | fetch 121, parse 328, prepare 7099, install 432 |
| `vrm1-mtoon` | Baseline (cold Metal) | warm | 7647 | **1315** | **1319** | 367 | 10 | **965** | fetch 118, parse 291, prepare 6927, install 428 |
| `vrm1-mtoon` | Baseline (warm Metal) | cold | 616 | 42 | **54** | 45 | 0 | 7 | fetch 122, parse 313, prepare 286, install 13 |
| `vrm1-mtoon` | Baseline (warm Metal) | warm | 543 | 41 | 46 | 46 | 0 | 7 | fetch 119, parse 287, prepare 246, install 9 |
| `vrm1-mtoon` | Probe A | cold | 1023 | 31 | 40 | 18 | 0 | 10 | fetch 120, inspect 455, parse 23, prepare 376, install 14 |
| `vrm1-mtoon` | Probe A | warm | 907 | 0 | 22 | 18 | 0 | 15 | fetch 120, inspect 418, parse 17, prepare 306, install 8 |
| `vrm1-mtoon` | Probe B | cold | 888 | 0 | 18 | 18 | 0 | 16 | wFetch 122, wParse 182, wPrepare 301, wInstall 85 |
| `vrm1-mtoon` | Probe B | warm | 842 | 0 | 18 | 18 | 0 | 17 | wFetch 118, wParse 182, wPrepare 298, wInstall 81 |
| `vrm0-arkit` | Baseline (cold Metal) | cold | 7726 | **1347** | **1350** | 376 | 8 | **375** | fetch 243, parse 446, prepare 6738, install 537 |
| `vrm0-arkit` | Baseline (cold Metal) | warm | 7645 | **1348** | **1351** | 371 | 8 | **370** | fetch 237, parse 440, prepare 6677, install 527 |
| `vrm0-arkit` | Baseline (warm Metal) | cold | 955 | **68** | **65** | 46 | 2 | 25 | fetch 244, parse 467, prepare 416, install 68 |
| `vrm0-arkit` | Probe A | cold | 1313 | **67** | 32 | 20 | 1 | 41 | fetch 243, inspect 458, parse 33, prepare 490, install 68 |
| `vrm0-arkit` | Probe A | warm | 1211 | **60** | 22 | 19 | 1 | 15 | fetch 239, inspect 411, parse 20, prepare 435, install 64 |
| `vrm0-arkit` | Probe B | cold | 1251 | 0 | 18 | 17 | 0 | 16 | wFetch 241, wParse 207, wPrepare 442, wInstall 159 |
| `vrm0-arkit` | Probe B | warm | 1190 | 0 | 18 | 18 | 0 | 16 | wFetch 238, wParse 196, wPrepare 427, wInstall 154 |
| `vrm-liltoon-20mat` | Baseline (cold Metal) | cold | 9910 | **1080** | **1085** | 707 | 17 | **383** | fetch 298, parse 895, prepare 8488, install 522 |
| `vrm-liltoon-20mat` | Baseline (cold Metal) | warm | 9816 | **1081** | **1085** | 705 | 19 | **1085** | fetch 294, parse 896, prepare 8413, install 506 |
| `vrm-liltoon-20mat` | Baseline (warm Metal) | cold | 1412 | **77** | **98** | 61 | 4 | 14 | fetch 324, parse 919, prepare 476, install 13 |
| `vrm-liltoon-20mat` | Probe A | cold | 1762 | 34 | 36 | 18 | 0 | 25 | fetch 299, inspect 911, parse 36, prepare 471, install 13 |
| `vrm-liltoon-20mat` | Probe A | warm | 1677 | 22 | 38 | 18 | 0 | 9 | fetch 296, inspect 857, parse 22, prepare 456, install 8 |
| `vrm-liltoon-20mat` | Probe B | cold | 1668 | 0 | 18 | 17 | 0 | 17 | wFetch 298, wParse 592, wPrepare 507, wInstall 81 |
| `vrm-liltoon-20mat` | Probe B | warm | 1653 | 0 | 18 | 17 | 0 | 17 | wFetch 292, wParse 623, wPrepare 492, wInstall 80 |
| `test-stage-glb` | Baseline (cold Metal) | cold | 3856 | **699** | **704** | 692 | 7 | **411** | fetch 158, parse 406, prepare 3331, install 114 |
| `test-stage-glb` | Baseline (cold Metal) | warm | 3314 | **695** | **698** | 680 | 6 | 21 | fetch 161, parse 394, prepare 2820, install 99 |
| `test-stage-glb` | Baseline (warm Metal) | cold | 636 | **107** | **108** | 43 | 1 | 8 | fetch 156, parse 402, prepare 224, install 5 |
| `test-stage-glb` | Probe A | cold | 919 | **53** | **52** | 18 | 1 | 17 | fetch 156, inspect 477, parse 7, prepare 242, install 9 |
| `test-stage-glb` | Probe A | warm | 775 | 24 | 23 | 18 | 0 | 7 | fetch 154, inspect 446, parse 3, prepare 141, install 3 |
| `test-stage-glb` | Probe B | cold | 946 | 0 | 18 | 18 | 0 | 15 | wFetch 157, wParse 245, wPrepare 275, wInstall 80 |
| `test-stage-glb` | Probe B | warm | 853 | 0 | 18 | 18 | 0 | 16 | wFetch 153, wParse 248, wPrepare 217, wInstall 80 |
| `tv01-stage-glb` | Baseline (cold Metal) | cold | 2908 | **1119** | **1123** | 1123 | 5 | 16 | fetch 46, parse 72, prepare 2688, install 144 |
| `tv01-stage-glb` | Baseline (cold Metal) | warm | 2842 | **1116** | **1119** | 1119 | 4 | 8 | fetch 45, parse 61, prepare 2655, install 125 |
| `tv01-stage-glb` | Baseline (warm Metal) | cold | 261 | **63** | **77** | 77 | 1 | unknown | fetch 48, parse 72, prepare 171, install 13 |
| `tv01-stage-glb` | Probe A | cold | 526 | **52** | **51** | 18 | 1 | 23 | fetch 45, inspect 198, parse 9, prepare 218, install 13 |
| `tv01-stage-glb` | Probe A | warm | 392 | 26 | 24 | 18 | 0 | 8 | fetch 46, inspect 156, parse 4, prepare 140, install 8 |
| `tv01-stage-glb` | Probe B | cold | 554 | 0 | 18 | 18 | 0 | 10 | wFetch 49, wParse 24, wPrepare 206, wInstall 84 |
| `tv01-stage-glb` | Probe B | warm | 495 | 0 | 18 | 17 | 0 | 17 | wFetch 44, wParse 22, wPrepare 182, wInstall 88 |

### Uncompiled lilToon controls and active snow check

| Fixture | Track | Condition | Total (ms) | maxBlock (ms) | maxRaf (ms) | p95Raf (ms) | Blocks > 50 ms | clickMax (ms) | Key stage breakdown (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm-liltoon-catboy` | Probe A | cold (first run) | 1533 | **59** | **104** | 18 | 1 | **62** | fetch 223, inspect 508, parse 104 (max 59), prepare 650 (max 31), install 22 |
| `vrm-liltoon-catboy` | Probe A | warm | 1373 | **66** | **70** | 18 | 1 | 9 | fetch 220, inspect 489, parse 70 (max 66), prepare 535, install 18 |
| `vrm-liltoon-catboy` | Probe B | cold | 1401 | 0 | 18 | 18 | 0 | 16 | wFetch 223, wParse 316, wPrepare 573, wInstall 95 |
| `vrm-liltoon-rem` (58 MB) | Probe B | cold (first run) | 3153 | 0 | **67** | 18 | 0 | 16 | wFetch 620, wParse 1574, wPrepare 681, wInstall 93 |
| `vrm-liltoon-rem` (58 MB) | Probe B | warm | 2852 | 0 | 46 | 18 | 0 | 24 | wFetch 626, wParse 1312, wPrepare 658, wInstall 89 |
| `Nina` (76.5 MB, manual check) | Probe B | cold Metal (first run) | 12045 | 0 | 18 | 18 | 0 | 2 | wFetch 768, wParse 413, wPrepare 9679, wInstall 671 |
| `vrm-liltoon-20mat` | Baseline | cold + active snow | 15104 | **13735** | **81** | 59 | 6 | 16 | parse 899, prepare 463 (max 78), install 13738 (max 13735) |
| `vrm-liltoon-20mat` | Probe A | cold + active snow | 1927 | **163** | 36 | 18 | 1 | 27 | inspect 914, parse 36, prepare 476 (max 35), install 165 (max 163) |

### WebGL 2 check (`force-webgl2` on `vrm1-mtoon`, cold)

| Track | Backend | Total (ms) | maxBlock (ms) | maxRaf (ms) | p95Raf (ms) | Blocks > 50 ms | clickMax (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | `webgl2` | 759 | **54** | **54** | 45 | 1 | 1 |
| Probe A | `webgl2` | 1259 | 46 | 47 | 18 | 0 | 14 |
| Probe B | `webgl2` | 1011 | 0 | 18 | 17 | 0 | 12 |

### Probe A worst single-mesh compile times

| Fixture | Cache | Worst mesh | Worst `syncMs` (ms) | Worst `totalMs` (ms) | Dominant stall stage in Probe A |
| --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | cold | `Body_1` | 7 | 40 | `prepare` (31 ms) |
| `vrm0-arkit` | cold | `Facebaked_custom_3` | 17 | 43 | `install` (67 ms sync block) |
| `vrm-liltoon-20mat` | cold | `发卡001` | 6 | 36 | `parse` (34 ms) |
| `vrm-liltoon-catboy` | cold | `Facebaked_custom_3` | 11 | 50 | `parse` (59 ms block, 104 ms rAF gap) |
| `test-stage-glb` | cold | `pbr_swatch` | 5 | 30 | `prepare` (53 ms block) |
| `tv01-stage-glb` | cold | `Object_45` | 7 | 24 | `prepare` (52 ms block) |
| `vrm-liltoon-20mat` + snow | cold | `Face` | 6 | 35 | `install` (163 ms snow recompile block) |

### Probe B WKWebView stability checklist

Every WebGPU run of Probe B passed all six stability checks with zero pipeline errors:

| Fixture | Runs (WebGPU) | `webgpuInitOk` | `renderOk` | `resizeOk` | `disposeRecreateOk` | `webgl2FallbackOk` | `pipelineErrors` | Visual render check |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vrm1-mtoon` | 2 (cold, warm) | `true` | `true` | `true` | `true` | `true` | `0` | Passed |
| `vrm0-arkit` | 2 (cold, warm) | `true` | `true` | `true` | `true` | `true` | `0` | Passed |
| `vrm-liltoon-20mat` | 2 + visual run | `true` | `true` | `true` | `true` | `true` | `0` | Verified visually (textures + outlines) |
| `vrm-liltoon-catboy` | 1 (cold) | `true` | `true` | `true` | `true` | `true` | `0` | Passed |
| `vrm-liltoon-rem` | 2 (cold, warm) | `true` | `true` | `true` | `true` | `true` | `0` | Passed |
| `test-stage-glb` | 2 (cold, warm) | `true` | `true` | `true` | `true` | `true` | `0` | Passed |
| `tv01-stage-glb` | 2 (cold, warm) | `true` | `true` | `true` | `true` | `true` | `0` | Passed |
| `Nina` (76.5 MB) | 2 (cold, warm) | `true` | `true` | `true` | `true` | `true` | `0` | Verified visually (MToon + outlines) |

The dedicated `force-webgl2` run on `vrm1-mtoon` also passed (`renderOk: true`, `resizeOk: true`, `disposeRecreateOk: true`, `webgl2FallbackOk: true`, `pipelineErrors: 0`).

### Rust staging check (`import_avatar` / `import_scene`)

In `apps/desktop/src-tauri/src/service/mod.rs:769-805`, `import_avatar` and `import_scene` stage, hash, pack, and write files on `tokio::task::spawn_blocking` outside the asset registry lock. The existing Rust integration suite (`cargo test --test import_integration`) passed 4/4 tests in `0.13 s`. End-to-end GUI `importTimingMs` through the native macOS `NSOpenPanel` chooser is `unknown` because the automated measurement harness did not drive the native file dialog.

## Editor UI lockout audit

Two UI mechanisms block the Editor independently of WebGPU rendering:

1. **Global `importing` lockout (`apps/desktop/src/EditorApp.svelte`):**
   - `EditorApp.svelte:80`: Declares one global `importingId` string and derives `importing = importingId !== null`.
   - `EditorApp.svelte:142-207`: `chooseModel`, `chooseScene`, `chooseImage`, `chooseHdr`, `chooseVideo`, and `chooseAnimation` set `importingId = entityId` before invoking `import_*` and clear it in `finally`. Because each Rust command opens the native file dialog and then stages the file, `importing` stays true for the entire time the user browses the file chooser plus staging.
   - `EditorApp.svelte:314`: Disables the entire `Hierarchy` component (`disabled={!canEdit||!available||importing||livePending||fieldPending}`).
   - `EditorApp.svelte:318`: Disables `StartScreen` actions (`disabled=...||importing`).
   - `EditorApp.svelte:321`: Disables the entire `Inspector` component (`disabled={!canEdit||!available||importing}`).
2. **Centered viewport load card (`apps/desktop/src/components/LoadOverlay.svelte`):**
   - `LoadOverlay.svelte:7-24`: Renders a centered modal-style card (`position: absolute; inset: 0; align-items: center; justify-content: center`) over the preview canvas whenever `loads.length > 0`. `Hierarchy.svelte` already displays a per-entity spinner (`loading={new Set(...)}`), and `Inspector.svelte` already shows per-field progress.

### Target non-blocking UX contract

- Replace the single global `importingId` with a per-entity `importingIds: Set<string>` state. Disable only the import trigger for that entity while its file dialog or staging call runs. Keep `Hierarchy`, `Inspector` controls for other entities, camera controls, and rail tab switches enabled.
- Replace the centered card in `LoadOverlay.svelte` with a compact bottom-right corner status strip that shows active asset load progress and dismissal on failure without obscuring the viewport center.
