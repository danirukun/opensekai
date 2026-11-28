# Blueprint node viewer performance investigation

Date: 2026-11-28. Baseline commit: `2fd4a250`. Scope: GitHub issue #333 (related to #326). Platform: macOS development host. Measurement target: built desktop editor (`apps/desktop/dist`) in headless Chromium (`1440×900`, `deviceScaleFactor: 2`) connected to the real WebSocket host and session worker. Scene renderer backend: not changed; measurements cover the Blueprint editor DOM, Rete canvas, and sync pipeline.

## Graph and actions profiled

The profile ran on the **Face-Only Body Motion** template (65 nodes, 117 connections, 190 sockets, 10 variables, span `2080 × 5900 px`) and a 2-node reference graph:

- Open and mount the graph from the Blueprints panel.
- Pan the canvas across 120 pointer steps (and a 60-frame continuous pan burst).
- Drag one node across 60 pointer steps.
- Leave the editor idle for 2.2 seconds during the 500 ms poll interval.
- Switch between the small graph and Face-Only Body Motion 4 times with forced GC to test for retained memory leaks.

## Root-cause findings (baseline)

1. **Rendering and paint: giant wire SVGs.**
   `apps/desktop/src/app.css` gave every `.bp-wire` `<svg>` a fixed size of `9999px × 9999px` with `overflow: visible !important`. At ~1.2× zoom, all 117 wire SVGs overlapped the viewport even when only 17 wires crossed the visible area. A 120-step pan triggered 13,379 `Paint` events (`50.7 ms`), 2,426 `RasterTask`s (`553.0 ms`), `41.5 ms` of `Layerize`, and saturated `16777215 × 16777215` paint clips. In macOS WKWebView (#326), 117 overlapping `9999 × 9999` SVG surfaces create severe backing-store and tile-memory pressure during pan and zoom.

2. **Reactivity, sync, and serialization: per-pixel drag storm.**
   `apps/desktop/src/blueprints/rete-editor.ts` called `handlers.onOps([{ kind: 'moveNode' }])` on every `nodetranslated` pointermove event. Each pointermove ran `sync.edit()`, `applyBlueprintOps()` (`structuredClone` plus full `BlueprintSetSchema.safeParse` across all 65 nodes and 117 wires), `undo.record()` (`JSON.stringify` of full graphs plus two `diffOps` passes), `editor.show()`, `graphPatch()` (`JSON.stringify` per node and wire), and WebSocket `blueprintEdit` / `blueprintInspect` RPCs. One 60-step drag triggered 90 `blueprintEdit` RPCs, 93 `blueprintInspect` RPCs, 209,668 `JSON.stringify` calls (`21.9 MB` serialized), 136 `structuredClone` calls, `170.9 ms` `ScriptDuration`, `609.3 ms` `TaskDuration`, `169.9 ms` `FireAnimationFrame`, and 18 `MinorGC` pauses.

3. **Layout: synchronous layout thrashing and redundant node redraws on mount.**
   `rete-render-utils` `getDOMSocketPosition()` read `offsetLeft` and `offsetTop` synchronously on every socket `rendered` event while `apply()` added nodes one by one. Mounting Face-Only Body Motion caused 185 synchronous `Layout` events (`23.6 ms`), 204 `RecalcStyle` events, and 1,614 `offsetLeft` reads. `rete-render-utils` also flattened all socket maps on every lookup and notified every listener on `listen()` and `nodetranslated`. Adding 117 wires then called `countWire()` → `area.update('node', id)` ~100 times during initial load, and `BlueprintNodeView.svelte` created new socket callback closures on each update.

4. **Idle reactivity: unnecessary rebuilds on empty polls.**
   `apps/desktop/src/blueprints/blueprint-sync.ts` called `rebuild()` and notified subscribers on every 500 ms `blueprintInspect` poll even when the delta had 0 batches, the same revision, and identical errors. A 2.2-second idle window ran 4,335 `JSON.stringify` calls (`383 KB`) and 31 `structuredClone` calls.

5. **Areas checked and ruled out.**
   - `formatLayout()` (`apps/desktop/src/blueprints/layout.ts`) took `0.40 ms` on Face-Only Body Motion and runs only on explicit format requests.
   - `editor-memory.ts` holds plain references only; serialization cost came from `undo.ts` and `graph-patch.ts`.
   - Switching graphs 4 times with GC returned JS heap to baseline (`-5.5 MB` to `-16.4 MB` delta); no retained JS heap leak appeared.

## Implemented fixes

1. **Tight per-wire SVG bounds** (`apps/desktop/src/blueprints/wire-bounds.ts`, `apps/desktop/src/components/BlueprintConnectionView.svelte`, `apps/desktop/src/app.css`).
   Compute the tight padded bounding box from the cubic Bézier path coordinates and set `left`, `top`, `width`, `height`, and `viewBox` on each `<svg class="bp-wire">`. Remove `width: 9999px; height: 9999px; overflow: visible !important`.

2. **Batched O(1) socket position watcher** (`apps/desktop/src/blueprints/socket-positions.ts`, `apps/desktop/src/blueprints/rete-editor.ts`).
   Replace `getDOMSocketPosition()` with a watcher that indexes sockets in a `Map`, indexes listeners per node, batches DOM offset reads inside `beginBatch()` / `endBatch()` and a microtask queue, notifies only listeners on moved nodes, and remeasures a node after inline-input layout shifts (`remeasureNode`).

3. **Drag commit on drop and mount batching** (`apps/desktop/src/blueprints/rete-editor.ts`, `apps/desktop/src/components/BlueprintNodeView.svelte`).
   Record pointer drag positions between `nodepicked` and `nodedragged` and emit one batched `moveNode` edit on `nodedragged` (while keeping immediate emits for programmatic `area.translate()`). Pre-populate `GraphNode.wired` counts before mounting freshly added nodes so wire insertion does not force ~100 immediate node redraws. Cache socket `<Ref>` `init` callbacks per port in `BlueprintNodeView.svelte`. Short-circuit `apply()` when the graph reference is unchanged.

4. **Structural equality and quiet idle polls** (`apps/desktop/src/blueprints/graph-patch.ts`, `apps/desktop/src/blueprints/undo.ts`, `apps/desktop/src/blueprints/blueprint-sync.ts`).
   Replace `JSON.stringify` comparisons with reference fast paths and `deepEqual`. Skip `rebuild()` and subscriber notifications in `adopt()` when an idle delta has no batches, no revision change, no pruned pending batches, no error change, and no outage recovery.

## Measured impact (Face-Only Body Motion, 65 nodes / 117 wires)

| Action / Metric | Baseline | After fixes | Change |
| --- | --- | --- | --- |
| Mount `Layout` count / time | 185 (`23.6 ms`) | 5–8 (`3.2–5.4 ms`) | -96% layouts |
| Mount `RecalcStyle` count | 204 | 17–24 | -90% |
| Mount `offsetLeft` reads | 1,614 | 380 | -76% |
| Mount `JSON.stringify` calls (bytes) | 2,131 (`172 KB`) | 161 (`3.0 KB`) | -92% calls |
| Mount wall time | `183.2 ms` (trace `375 ms`) | `137.4 ms` (trace `316.6 ms`) | -25% |
| Wire SVGs overlapping viewport (~1.2× zoom) | 117 / 117 | 17 / 117 | -85% |
| Pan `Paint` count / time (120 steps) | 13,379 (`50.7 ms`) | 350 (`16.2 ms`) | -97.4% paints |
| Pan burst `Paint` count / time (60 frames) | 6,471 (`25.6 ms`) | 394 (`10.7 ms`) | -93.9% paints |
| Drag `blueprintEdit` RPCs (60 steps) | 90 (+93 inspect) | 1 (+3 idle inspect) | -98.9% RPCs |
| Drag `JSON.stringify` calls (bytes) | 209,668 (`21.9 MB`) | 49 (`1.3 KB`) | -99.98% |
| Drag `structuredClone` calls | 136 | 19 | -86% |
| Drag `ScriptDuration` | `170.9 ms` | `40.0 ms` | -77% |
| Drag `TaskDuration` | `609.3 ms` | `284.7 ms` | -53% |
| Drag burst `FireAnimationFrame` | `169.9 ms` | `16.0 ms` | -90.6% |
| Drag burst `MinorGC` pauses | 18 (`12.5 ms`) | 1 (`0.58 ms`) | -94% |
| Idle 2.2 s `JSON.stringify` calls (bytes) | 4,335 (`383 KB`) | 36 (`1.0 KB`) | -99.2% |

### Trade-off tested and rejected

Adding `will-change: transform` to Rete's `holder` reduced pan `Paint` events to 0, but Chromium promoted 76 separate overlapping composited layers (`95.5M px` total area) because long wire wrappers overlapped nodes (`Overlap` compositing reason). That raised `Layerize` to `92.4 ms` and increased 120-step pan wall time from `2033 ms` to `3622 ms`. Without `will-change: transform`, layer count stays at 7 (`6.5M px`). We kept `will-change` off `holder`.

## Proposed follow-up fixes (separate scope)

1. **Single shared `<svg>` (or `<canvas>`) wire layer.**
   Replace 117 separate Rete `ConnectionView` Svelte roots and positioned `<svg>` elements with one shared wire layer under all nodes. Expected impact: removes per-wire Svelte mount overhead on graph open, prevents overlap-driven layer promotion so GPU compositing on pan becomes safe, cuts the remaining pan tile rasterization work, and lowers WKWebView backing-store pressure for #326.
2. **Canvas retention or viewport culling for 200+ node graphs.**
   Keep the Rete canvas mounted while switching editor rails (or cull offscreen node views) if future templates exceed 150–200 nodes and mount latency becomes noticeable.

## Verification

- **Unit tests:** 7 files, 50 / 50 passed (`wire-bounds.test.ts`, `socket-positions.test.ts`, `signal-layer.test.ts`, `rete-patch.test.ts`, `rete-editor.test.ts`, `blueprint-sync.test.ts`, `undo.test.ts`).
- **Headless Chromium check (Face-Only Body Motion):** Verified all 117 wire SVGs have tight `viewBox` bounds (0 invalid). All 234 wire endpoints align within `0.07–0.11 px` of their socket centers across initial mount, node drag, `Cmd+Z` undo, and wire right-click `Delete` (116 remaining wires, `0.11 px` max error). Confirmed 0 mid-drag `blueprintEdit` RPCs, 1 commit RPC on drop, and 0 console or page errors.
- **Live macOS Tauri WKWebView check (`e794ae43`, macOS 27.2.1 build 26B131, `pnpm dev:desktop`, `preview_main` WebGPU):**
  - Imported Face-Only Body Motion (65 nodes, 117 wires), zoomed to ~1.2×, ran 9 long pan sweeps across the graph, dragged `Offset Bones` (`lean-spine`) and `Get Number Variable` (`pendulum-intensity`), and pressed `Cmd+Z` undo.
  - **Process stability (#326):** `com.apple.WebKit.WebContent` (PID `69192`) and `com.apple.WebKit.GPU` (PID `69180`) stayed alive across all actions with no crash, no reload, and 0 app warnings or console errors.
  - **WebKit RSS:** Empty Blueprints tab: WebContent `442.9 MB`, GPU `70.1 MB`. Right after mount: WebContent `499.5 MB`, GPU `89.6 MB`. After zoom, pan sweeps, node drags, and undo: WebContent settled at `425.7–435.2 MB` (`428.8 MB` final), GPU settled at `64.8–69.3 MB` (`69.3 MB` final).
  - **Drop-commit batching and undo:** Each node drag sent 1 `blueprintEdit` batch (`revision 1 → 2`, `2 → 3`), and `Cmd+Z` restored `pendulum-intensity` to `(780, 2340)` in 1 batch (`revision 3 → 4`). All visible wires stayed attached to their sockets with no clipping.
- **Live macOS Tauri WKWebView check (canvas controls and animated edge signals, macOS 27.2.1, `pnpm dev:desktop`):**
  - Verified all four bottom-right canvas controls (`Zoom out`, `Zoom in`, `Center view`, `Organize node tree`) and tooltips on Face-Only Body Motion (65 nodes, 117 wires) and a 5-node signal graph (`Signal Demo`).
  - Verified `Organize node tree` formats the graph into a left-to-right tree and fits the view cleanly, and verified tooltips remain unclipped at the right window edge.
  - Verified the single viewport-sized `<canvas class="bp-signals">` layer animates flow and data pulses cleanly along cubic Bézier wires, stays crisp at both overview (`~0.11×`) and `1:1` zoom, stays occluded behind nodes, and stops cleanly when a blueprint is disabled.
  - WebKit processes stayed stable across all actions (`opensekai-desktop` `124 MB`, `WebKit.GPU` `81 MB`, `WebKit.WebContent` `808 MB`, 0 console errors).
