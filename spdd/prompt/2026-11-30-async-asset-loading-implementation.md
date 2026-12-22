# REASONS: Asynchronous Asset Loading Implementation

Analysis: [async asset loading spike analysis](../analysis/2026-11-28-async-asset-loading-spike.md). ADR: [0002 — OffscreenCanvas WebGPU Preview Worker](../../docs/adr/0002-offscreen-canvas-preview-worker.md). Design: [implementation design](../../docs/superpowers/specs/2026-11-30-async-asset-loading-implementation-design.md).

## R — Requirements

- R1. Importing an asset for one entity disables only that entity's import control. `Hierarchy`, `StartScreen`, rail navigation, camera navigation, and unrelated `Inspector` controls remain enabled while a native file dialog or Rust asset staging runs.
- R2. `LoadOverlay` renders as a compact bottom-right corner strip over the preview surface instead of a centered card. It keeps per-entity load progress and the failure `Dismiss` control.
- R3. `preview_main` in `apps/desktop` runs inside a dedicated module Worker (`preview-worker.ts`) using `canvas.transferControlToOffscreen()`. The preview worker connects directly to the host loopback service (`connectClient(info.preview)`), runs `createRenderer` and `createPreviewPump`, and answers `cameraScreenshot` requests.
- R4. If `transferControlToOffscreen` is unavailable or preview worker startup fails, `bootstrapDesktop` remounts a fresh `<canvas>` element and falls back to main-thread `createRenderer`.
- R5. Viewport entity picking, `TransformControls` (move, rotate, scale), and camera navigation (orbit, pan, zoom, free-look, `Tab`/`Ctrl+Tab` camera cycle, `Escape` cancel) work in worker mode without a `document` global shim in the worker.
- R6. Web screens (`CSS3DRenderer` `#web-back` and `#web-front` iframes) stay on the main thread and update their CSS 3D transforms from worker-posted `WebLayerSnapshot` matrices each applied frame.
- R7. Video screens in `preview_main` decode on the main thread (muted) and transfer `ImageBitmap` frames to the preview worker for Three.js texture upload, pausing when preview pauses.
- R8. Avatar `modelInfo(assetId)` stays available in the Editor Inspector Debug section when `preview_main` runs in the worker.
- R9. `apps/output` (OBS Browser Source) keeps its existing main-thread renderer path and transparent alpha output without changes.
- R10. Dev-only spike harness files (`apps/desktop/src/spike/`, `apps/desktop/test/spike-*.test.ts`, `packages/renderer/src/spike-internals.ts`, `@opensekai/renderer/spike`, and the `main.ts` spike gate) are removed; evaluation evidence and decision records remain committed.

## E — Entities

- `ViewportSurface` (`packages/renderer/src/viewport-surface.ts`): adapter for DOM or worker-proxied canvas pointer, wheel, key, rect, and frame callbacks.
- `WebLayerSnapshot` (`packages/renderer/src/web-screen.ts`): serializable camera and per-screen transform snapshot sent from worker to main thread.
- `VideoScreenHost` (`packages/renderer/src/video-screen.ts`): injectable video player factory so worker mode receives transferred `ImageBitmap` frames from main thread.
- `preview-worker-protocol.ts`, `preview-worker.ts`, `preview-video-host.ts`, `preview-client.ts` (`apps/desktop/src/`): worker boundary and main-thread bridges.
- `import-state.ts` (`apps/desktop/src/editor/`): pure per-entity import `Set<string>` transitions.

## A — Approach

Slice 1 removes the global `importing` UI lockout in `EditorApp.svelte` / `Inspector.svelte` and moves `LoadOverlay.svelte` to the bottom-right corner. Slice 2 records ADR 0002 as `Accepted`. Slice 3 adds minimal DOM-decoupling adapters to `packages/renderer` (`ViewportSurface`, `TransformControls(camera, null)`, `WebLayerSnapshot`, `VideoScreenHost`, `OffscreenCanvas` in `backend.ts` and `capture.ts`), moves `preview_main` into `preview-worker.ts`, removes the dev-only spike harness, updates `ARCHITECTURE.md` and `docs/warudo-parity.md`, and verifies the running macOS app and OBS output.

## S — Structure

- `docs/adr/0002-offscreen-canvas-preview-worker.md`, `docs/adr/README.md`
- `apps/desktop/src/editor/import-state.ts`, `apps/desktop/test/import-state.test.ts`
- `apps/desktop/src/EditorApp.svelte`, `apps/desktop/src/components/Inspector.svelte`, `apps/desktop/src/components/LoadOverlay.svelte`, `apps/desktop/src/components/ScenePane.svelte`
- `packages/renderer/src/backend.ts`, `packages/renderer/src/capture.ts`, `packages/renderer/src/viewport-surface.ts`, `packages/renderer/src/editor-viewport.ts`, `packages/renderer/src/viewport-navigation.ts`, `packages/renderer/src/web-screen.ts`, `packages/renderer/src/video-screen.ts`, `packages/renderer/src/renderer.ts`, `packages/renderer/src/index.ts`
- `packages/renderer/test/viewport-surface.test.ts`, `packages/renderer/test/web-screen-snapshot.test.ts`
- `apps/desktop/src/preview-worker-protocol.ts`, `apps/desktop/src/preview-video-host.ts`, `apps/desktop/src/preview-worker.ts`, `apps/desktop/src/preview-client.ts`, `apps/desktop/src/bootstrap.ts`, `apps/desktop/src/main.ts`
- `apps/desktop/test/preview-worker-protocol.test.ts`
- `ARCHITECTURE.md`, `docs/warudo-parity.md`

## O — Operations

1. Commit ADR 0002, design spec, and SPDD contract.
2. Implement Slice 1 (per-entity import state + corner `LoadOverlay`) with unit tests and typecheck.
3. Implement `packages/renderer` adapters (`backend`, `capture`, `viewport-surface`, `editor-viewport`, `viewport-navigation`, `web-screen`, `video-screen`, `renderer`) with unit tests and typecheck.
4. Implement `apps/desktop` preview worker (`preview-worker-protocol`, `preview-video-host`, `preview-worker`, `preview-client`, `bootstrap`, `ScenePane` keyed canvas) with unit tests.
5. Remove dev-only spike harness files and `@opensekai/renderer/spike` export; verify clean production build.
6. Update `ARCHITECTURE.md` and `docs/warudo-parity.md`.
7. Verify live in macOS Tauri WKWebView and OBS (`ws://127.0.0.1:4455`).

## N — Norms

Functional TypeScript and plain data. Unit tests for new pure logic and state transitions. Validate all `.svelte` changes with Svelte MCP `svelte-autofixer`. Zero agent attribution trailers in commits. ASD-STE100 Simplified Technical English in docs and ADRs.

## S — Safeguards

- Do not modify `apps/output` or Rust host asset/IPC routes.
- Do not add a global `document` shim in the preview worker.
- Do not send preview pixel streams through Tauri IPC.
- Keep `docs/evaluation/async-asset-loading-spike.md`, `docs/evaluation/async-asset-loading-spike/*.json`, and `spdd/analysis/2026-11-28-async-asset-loading-spike.md` intact.
