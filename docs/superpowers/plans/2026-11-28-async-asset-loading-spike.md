# Asynchronous Asset Loading Feasibility Spike Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an isolated macOS WKWebView spike harness that profiles baseline asset-load stalls, compares main-thread decomposition/time-slicing (Probe A) against an `OffscreenCanvas` WebGPU Worker (Probe B) on real VRM and GLB fixtures, and produces measured evidence plus a decision record against the 50 ms main-thread stall gate.

**Architecture:** Expose existing renderer helpers through a read-only `@opensekai/renderer/spike` subpath without altering production runtime paths. Build two pure, unit-tested modules (`stall-meter.ts` and `compile-scheduler.ts`), three isolated probes (`baseline.ts`, `probe-timeslice.ts` + `decode-worker.ts`, and `probe-worker.ts` + `preview-worker.ts`), and a dev-only Svelte 5 harness mounted behind `import.meta.env.DEV` and `?spike=async-asset-load` / `VITE_OPENSEKAI_SPIKE=async-asset-load`. Execute the probes in the real macOS Tauri WKWebView against the loopback Rust asset server, archive raw JSON runs, audit `EditorApp.svelte` UI lockouts, and record the go/no-go decision in `spdd/analysis/`.

**Tech Stack:** TypeScript 6.0 (`strict`, `erasableSyntaxOnly`), Svelte 5, `@oshi-connect/ui` (`Button`, `Select`), three.js `0.187.0` (`three/webgpu`), `@pixiv/three-vrm` `3.5.5`, `@mochiya/three-liltoon/webgpu`, Vite 8, Vitest 5, Tauri v2 (macOS WKWebView).

## Global Constraints

- **No production runtime edits:** Do not modify production logic in `packages/renderer/src/renderer.ts`, `packages/renderer/src/assets.ts`, `packages/renderer/src/backend.ts`, `packages/session`, `apps/output`, or `apps/desktop/src/EditorApp.svelte`.
- **Dev-only mount:** Mount the spike harness from `apps/desktop/src/main.ts` only when `import.meta.env.DEV` is true and (`?spike=async-asset-load` or `import.meta.env.VITE_OPENSEKAI_SPIKE === 'async-asset-load'`). Production builds must tree-shake `apps/desktop/src/spike/`.
- **Main-thread stall gate:** At most 50 ms for any single main-thread stall (`maxBlockMs <= 50` and `maxRafGapMs <= 50`).
- **UI kit rule:** Confirm every `@oshi-connect/ui` import against `.local/ui/dist/index.js` (`Button`, `Select` are exported; `Checkbox` is NOT exported — use native `<label><input type="checkbox" ...>` for booleans).
- **TypeScript style:** Prefer functional TypeScript, plain data, and `erasableSyntaxOnly` (no `enum`, no constructor parameter properties). Add comments only when logic is hard to follow.
- **Rust commands:** Run any command that compiles Rust through `direnv exec . <command>` (shared `$HOME/.cache/opensekai/target`).
- **Git hygiene:** Verify `pwd` before Git operations. Never use `git -C` or compound `cd` commands. Never add agent attribution or `Co-Authored-By` trailers to commits.
- **Prose language:** Write evaluation docs and SPDD analysis in ASD-STE100 Simplified Technical English.
- **Baseline check rule:** Check changed packages directly (`pnpm --filter @opensekai/renderer check`, `pnpm --filter @opensekai/desktop check`) and run targeted unit tests via `pnpm vitest run --project unit ...`.

---

## File Structure

| Path | Responsibility |
| --- | --- |
| `packages/renderer/src/spike-internals.ts` | Read-only re-export of existing renderer functions and three.js / VRM / lilToon symbols for the dev-only spike |
| `packages/renderer/package.json` | Add `"./spike": "./src/spike-internals.ts"` to `"exports"` |
| `apps/desktop/src/spike/types.ts` | Plain-data types for stall samples, stage timings, probe options, stability checks, and JSON run reports |
| `apps/desktop/src/spike/stall-meter.ts` | Dual `rAF` + 4 ms timer-drift main-thread stall meter and pure percentile/stage summarizer |
| `apps/desktop/test/spike-stall-meter.test.ts` | Unit tests for `summarizeStalls` and `createStallMeter` |
| `apps/desktop/src/spike/compile-scheduler.ts` | Pure mesh collection and incremental `requestAnimationFrame`-yielding compile scheduler with 8 ms budget and cancellation |
| `apps/desktop/test/spike-compile-scheduler.test.ts` | Unit tests for `collectCompileTargets` and `compileIncrementally` |
| `apps/desktop/src/spike/baseline.ts` | Track 1 probe: current production load + `compileAsync` + first draw instrumented with `stall-meter` |
| `apps/desktop/src/spike/decode-worker.ts` | Probe A Web Worker: off-thread GLB JSON inspection (`inspectContainer`, `materialReport`, `modelInfo`, `materialEntries`) and `createImageBitmap` decode + resize |
| `apps/desktop/src/spike/probe-timeslice.ts` | Track 2 probe: runs `decode-worker.ts`, yields between loader phases, and runs `compileIncrementally` |
| `apps/desktop/src/spike/preview-worker.ts` | Probe B Web Worker: `OffscreenCanvas` `WebGPURenderer` / WebGL 2 backend, VRM/GLB load, continuous render loop, and WKWebView stability checklist |
| `apps/desktop/src/spike/probe-worker.ts` | Track 3 main-thread driver: `transferControlToOffscreen()`, worker RPC, error capture, and main-thread stall recording |
| `apps/desktop/src/spike/AsyncLoadSpike.svelte` | Dev-only WKWebView UI harness: fixture selector, import trigger, probe runner, live UI tick counter, and JSON report export |
| `apps/desktop/src/main.ts` | Dev-only lazy mount of `AsyncLoadSpike.svelte` behind `import.meta.env.DEV` |
| `docs/evaluation/async-asset-loading-spike/*.json` | Raw WKWebView measurement JSON logs |
| `docs/evaluation/async-asset-loading-spike.md` | Evaluation evidence table and `EditorApp.svelte` UI lockout audit |
| `spdd/analysis/2026-11-28-async-asset-loading-spike.md` | Decision record in ASD-STE100 Simplified Technical English |

---

### Task 1: Expose Read-Only `@opensekai/renderer/spike` Re-Exports

**Files:**
- Create: `packages/renderer/src/spike-internals.ts`
- Modify: `packages/renderer/package.json:1-16`

**Interfaces:**
- Consumes: Existing exports from `packages/renderer/src/{assets,avatar-pose,backend,character-lighting-math,character-liltoon,character-mtoon,environment-light,liltoon-binds,material-values,mtoon-shade,pipeline-diagnostics,scene-lights,webkit-shader-modules}.ts`, `three/webgpu`, `three/addons/loaders/GLTFLoader.js`, `three/addons/utils/SkeletonUtils.js`, `@pixiv/three-vrm`, `@mochiya/three-liltoon/webgpu`.
- Produces: `@opensekai/renderer/spike` subpath export consumed by `apps/desktop/src/spike/{baseline,decode-worker,probe-timeslice,preview-worker}.ts`.

- [ ] **Step 1: Create `packages/renderer/src/spike-internals.ts`**

```ts
// Dev-only spike re-exports. Production code must not import `@opensekai/renderer/spike`.
export {
  createAssetLoader,
  disposeObject,
  extensionWarnings,
  inspectContainer,
  liveTextures,
  meshObjects,
} from './assets';
export { createAvatarBinding } from './avatar-pose';
export { initializeBackend } from './backend';
export { normalizeRoom } from './character-lighting-math';
export { CharacterLilToonMaterial } from './character-liltoon';
export { CharacterMToonMaterial, createCharacterShare, setRoomFill } from './character-mtoon';
export { createEnvironmentLight, roomEnvironmentMap, roomIrradiance } from './environment-light';
export { applyLilToonExpressionBinds } from './liltoon-binds';
export { copyUnlitMaterials, createMaterialBinding } from './material-values';
export { applyMissingShadeMultiply } from './mtoon-shade';
export { watchPipelineErrors, type PipelineDevice, type PipelineFailure } from './pipeline-diagnostics';
export { capFileLightShadows, createSceneLights, isLitMaterial } from './scene-lights';
export { createSnow, type SnowAvatar } from './snow';
export type { SnowEntity } from './snow-sky';
export { freshModulePerPipeline, isWebKit } from './webkit-shader-modules';

export {
  Box3,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Texture,
  WebGPURenderer,
  type Material,
  type Mesh,
  type Object3D,
} from 'three/webgpu';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
export { MToonMaterialLoaderPlugin, VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
export { enableLilToonNodeVRM, type LilToonNodeWarning } from '@mochiya/three-liltoon/webgpu';
```

- [ ] **Step 2: Update `packages/renderer/package.json` to add the `./spike` subpath**

Replace `"exports": "./src/index.ts",` with:

```json
  "exports": {
    ".": "./src/index.ts",
    "./spike": "./src/spike-internals.ts"
  },
```

- [ ] **Step 3: Type-check `@opensekai/renderer`**

Run: `pnpm --filter @opensekai/renderer check`
Expected: Exit code 0 with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
pwd && git add packages/renderer/src/spike-internals.ts packages/renderer/package.json && git commit -m "chore(renderer): add read-only spike internals subpath export"
```

---

### Task 2: Main-Thread Stall Meter (`types.ts`, `stall-meter.ts`) + Unit Tests

**Files:**
- Create: `apps/desktop/src/spike/types.ts`
- Create: `apps/desktop/src/spike/stall-meter.ts`
- Test: `apps/desktop/test/spike-stall-meter.test.ts`

**Interfaces:**
- Consumes: `Backend` from `@opensekai/contracts`.
- Produces:
  - `apps/desktop/src/spike/types.ts`: `SpikeTrack`, `CacheState`, `LoadStageName`, `LongBlockSample`, `StageTiming`, `StallSummary`, `WorkerStabilityReport`, `SpikeRunReport`, `ProbeRunOptions`.
  - `apps/desktop/src/spike/stall-meter.ts`: `percentile(values: readonly number[], p: number): number`, `summarizeStalls(rafGapsMs: readonly number[], timerBlocks: readonly LongBlockSample[], stages: Readonly<Record<string, { durationMs: number; maxBlockMs: number }>>): StallSummary`, `createStallMeter(options?: StallMeterClock): StallMeter`.

- [ ] **Step 1: Create `apps/desktop/src/spike/types.ts`**

```ts
import type { Backend, ResourceHost } from '@opensekai/contracts';

export type SpikeTrack = 'baseline' | 'probe-a' | 'probe-b';
export type CacheState = 'cold' | 'warm';
export type LoadStageName = 'importStage' | 'fetch' | 'inspect' | 'parse' | 'prepare' | 'install';
export type ShaderProfile = 'mtoon' | 'liltoon' | 'pbr' | 'unknown';

export interface LongBlockSample {
  readonly stage: string;
  readonly durationMs: number;
  readonly atMs: number;
}

export interface StageTiming {
  readonly durationMs: number;
  readonly maxBlockMs: number;
}

export interface StallSummary {
  readonly maxRafGapMs: number;
  readonly p95RafGapMs: number;
  readonly rafGapsOver50Ms: number;
  readonly rafGapsOver100Ms: number;
  readonly maxBlockMs: number;
  readonly blocksOver50Ms: number;
  readonly blocksOver100Ms: number;
  readonly longBlocks: readonly LongBlockSample[];
  readonly stages: Readonly<Record<string, StageTiming>>;
}

export interface MaterialCompileStat {
  readonly meshName: string;
  readonly materialNames: readonly string[];
  readonly syncMs: number;
  readonly totalMs: number;
}

export interface WorkerStabilityReport {
  readonly webgpuInitOk: boolean;
  readonly renderOk: boolean;
  readonly resizeOk: boolean;
  readonly disposeRecreateOk: boolean;
  readonly webgl2FallbackOk: boolean;
  readonly pipelineErrors: readonly string[];
  readonly failureReason: string | null;
}

export interface SpikeRunReport {
  readonly track: SpikeTrack;
  readonly status: 'pass' | 'fail';
  readonly error: string | null;
  readonly timestampUtc: string;
  readonly userAgent: string;
  readonly backend: Backend | 'unknown';
  readonly qualityProfile: 'preview_v1';
  readonly cacheState: CacheState;
  readonly withSnow: boolean;
  readonly fixture: {
    readonly assetId: string;
    readonly name: string;
    readonly kind: 'avatar' | 'environment';
    readonly bytes: number;
    readonly meshCount: number;
    readonly materialCount: number;
    readonly shaderProfile: ShaderProfile;
  };
  readonly totalMs: number;
  readonly stalls: StallSummary;
  readonly perMaterialCompile?: readonly MaterialCompileStat[];
  readonly workerStability?: WorkerStabilityReport;
}

export interface ProbeRunOptions {
  readonly canvas: HTMLCanvasElement;
  readonly resources: ResourceHost;
  readonly assetOrigin: string;
  readonly assetToken: string;
  readonly assetId: string;
  readonly assetName: string;
  readonly kind: 'avatar' | 'environment';
  readonly mode: 'auto' | 'force-webgl2';
  readonly cacheState: CacheState;
  readonly withSnow: boolean;
  readonly maxTextureSize: 1024 | 2048;
  readonly onProgress?: (message: string) => void;
}
```

- [ ] **Step 2: Write the failing unit test `apps/desktop/test/spike-stall-meter.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createStallMeter, percentile, summarizeStalls } from '../src/spike/stall-meter';

describe('spike stall meter', () => {
  it('computes p95 and max for sorted and unsorted values', () => {
    expect(percentile([], 95)).toBe(0);
    expect(percentile([16], 95)).toBe(16);
    const samples = [16, 17, 16, 120, 16, 16, 17, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 62];
    expect(percentile(samples, 95)).toBe(62);
    expect(percentile(samples, 100)).toBe(120);
  });

  it('summarizes rAF gaps, timer blocks, thresholds, and stage max blocks', () => {
    const summary = summarizeStalls(
      [16.5, 17.0, 54.2, 112.4],
      [
        { stage: 'parse', durationMs: 28, atMs: 100 },
        { stage: 'prepare', durationMs: 65, atMs: 220 },
        { stage: 'prepare', durationMs: 140, atMs: 360 },
      ],
      {
        fetch: { durationMs: 20, maxBlockMs: 0 },
        parse: { durationMs: 90, maxBlockMs: 28 },
        prepare: { durationMs: 210, maxBlockMs: 140 },
      },
    );

    expect(summary.maxRafGapMs).toBeCloseTo(112.4, 1);
    expect(summary.rafGapsOver50Ms).toBe(2);
    expect(summary.rafGapsOver100Ms).toBe(1);
    expect(summary.maxBlockMs).toBe(140);
    expect(summary.blocksOver50Ms).toBe(2);
    expect(summary.blocksOver100Ms).toBe(1);
    expect(summary.longBlocks).toHaveLength(3);
    expect(summary.stages.prepare?.maxBlockMs).toBe(140);
  });

  it('attributes timer drift blocks and rAF gaps to the active stage', () => {
    let time = 0;
    let nextRafId = 1;
    let nextTimerId = 1;
    const rafs = new Map<number, (ts: number) => void>();
    const timers = new Map<number, () => void>();

    const meter = createStallMeter({
      now: () => time,
      requestFrame: cb => { const id = nextRafId++; rafs.set(id, cb); return id; },
      cancelFrame: id => { rafs.delete(id); },
      scheduleTimer: cb => { const id = nextTimerId++; timers.set(id, cb); return id; },
      clearTimer: id => { timers.delete(id); },
    });

    const fireAll = () => {
      for (const [id, cb] of [...rafs]) { rafs.delete(id); cb(time); }
      for (const [id, cb] of [...timers]) { timers.delete(id); cb(); }
    };

    meter.start();
    // Initial tick at t = 16 ms (normal)
    time = 16;
    fireAll();

    meter.beginStage('parse');
    // Simulate a 72 ms synchronous stall during parse
    time = 88;
    fireAll();
    meter.endStage('parse');

    meter.beginStage('prepare');
    // Normal 12 ms tick
    time = 100;
    fireAll();
    // Simulate a 130 ms synchronous stall during prepare
    time = 230;
    fireAll();
    meter.endStage('prepare');

    const result = meter.stop();
    expect(result.maxRafGapMs).toBe(130);
    expect(result.rafGapsOver50Ms).toBe(2);
    expect(result.rafGapsOver100Ms).toBe(1);
    expect(result.blocksOver50Ms).toBe(2);
    expect(result.blocksOver100Ms).toBe(1);
    expect(result.stages.parse?.durationMs).toBe(72);
    expect(result.stages.parse?.maxBlockMs).toBeGreaterThanOrEqual(64);
    expect(result.stages.prepare?.durationMs).toBe(142);
    expect(result.stages.prepare?.maxBlockMs).toBeGreaterThanOrEqual(122);
    expect(rafs.size).toBe(0);
    expect(timers.size).toBe(0);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm vitest run --project unit apps/desktop/test/spike-stall-meter.test.ts`
Expected: FAIL because `../src/spike/stall-meter` does not exist.

- [ ] **Step 4: Implement `apps/desktop/src/spike/stall-meter.ts`**

```ts
import type { LongBlockSample, StageTiming, StallSummary } from './types';

export interface StallMeterClock {
  readonly now: () => number;
  readonly requestFrame: (cb: (timestamp: number) => void) => number;
  readonly cancelFrame: (id: number) => void;
  readonly scheduleTimer: (cb: () => void, ms: number) => number;
  readonly clearTimer: (id: number) => void;
}

export interface StallMeter {
  start(): void;
  beginStage(name: string): void;
  endStage(name: string): void;
  recordBlock(stage: string, durationMs: number): void;
  stop(): StallSummary;
}

const TIMER_INTERVAL_MS = 4;
const LONG_BLOCK_RECORD_THRESHOLD_MS = 20;

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[rank]!;
}

export function summarizeStalls(
  rafGapsMs: readonly number[],
  timerBlocks: readonly LongBlockSample[],
  stages: Readonly<Record<string, StageTiming>>,
): StallSummary {
  const maxRafGapMs = rafGapsMs.length ? Math.max(...rafGapsMs) : 0;
  const maxBlockMs = timerBlocks.length ? Math.max(...timerBlocks.map(b => b.durationMs)) : 0;
  return {
    maxRafGapMs: round1(maxRafGapMs),
    p95RafGapMs: round1(percentile(rafGapsMs, 95)),
    rafGapsOver50Ms: rafGapsMs.filter(gap => gap > 50).length,
    rafGapsOver100Ms: rafGapsMs.filter(gap => gap > 100).length,
    maxBlockMs: round1(maxBlockMs),
    blocksOver50Ms: timerBlocks.filter(block => block.durationMs > 50).length,
    blocksOver100Ms: timerBlocks.filter(block => block.durationMs > 100).length,
    longBlocks: timerBlocks.map(block => ({
      stage: block.stage,
      durationMs: round1(block.durationMs),
      atMs: round1(block.atMs),
    })),
    stages: Object.fromEntries(
      Object.entries(stages).map(([key, value]) => [
        key,
        { durationMs: round1(value.durationMs), maxBlockMs: round1(value.maxBlockMs) },
      ]),
    ),
  };
}

const defaultClock = (): StallMeterClock => ({
  now: () => performance.now(),
  requestFrame: cb => requestAnimationFrame(cb),
  cancelFrame: id => cancelAnimationFrame(id),
  scheduleTimer: (cb, ms) => window.setTimeout(cb, ms),
  clearTimer: id => window.clearTimeout(id),
});

export function createStallMeter(clock: StallMeterClock = defaultClock()): StallMeter {
  let running = false;
  let startedAt = 0;
  let lastRafAt: number | null = null;
  let lastTimerAt = 0;
  let rafId: number | null = null;
  let timerId: number | null = null;
  let activeStage = 'idle';

  const rafGaps: number[] = [];
  const blocks: LongBlockSample[] = [];
  const stageStarts = new Map<string, number>();
  const stageStats = new Map<string, { durationMs: number; maxBlockMs: number }>();

  const ensureStage = (name: string) => {
    let stat = stageStats.get(name);
    if (!stat) {
      stat = { durationMs: 0, maxBlockMs: 0 };
      stageStats.set(name, stat);
    }
    return stat;
  };

  const pushBlock = (stage: string, durationMs: number, atMs: number) => {
    const stat = ensureStage(stage);
    if (durationMs > stat.maxBlockMs) stat.maxBlockMs = durationMs;
    if (durationMs >= LONG_BLOCK_RECORD_THRESHOLD_MS) {
      blocks.push({ stage, durationMs, atMs });
    }
  };

  const onRaf = () => {
    if (!running) return;
    const now = clock.now();
    if (lastRafAt !== null) {
      rafGaps.push(Math.max(0, now - lastRafAt));
    }
    lastRafAt = now;
    rafId = clock.requestFrame(onRaf);
  };

  const onTimer = () => {
    if (!running) return;
    const now = clock.now();
    const drift = Math.max(0, now - lastTimerAt - TIMER_INTERVAL_MS);
    if (drift >= LONG_BLOCK_RECORD_THRESHOLD_MS) {
      pushBlock(activeStage, drift, now - startedAt);
    }
    lastTimerAt = now;
    timerId = clock.scheduleTimer(onTimer, TIMER_INTERVAL_MS);
  };

  return {
    start() {
      if (running) return;
      running = true;
      startedAt = clock.now();
      lastRafAt = startedAt;
      lastTimerAt = startedAt;
      rafId = clock.requestFrame(onRaf);
      timerId = clock.scheduleTimer(onTimer, TIMER_INTERVAL_MS);
    },
    beginStage(name: string) {
      activeStage = name;
      ensureStage(name);
      stageStarts.set(name, clock.now());
    },
    endStage(name: string) {
      const start = stageStarts.get(name);
      if (start !== undefined) {
        const stat = ensureStage(name);
        stat.durationMs += Math.max(0, clock.now() - start);
        stageStarts.delete(name);
      }
      if (activeStage === name) activeStage = 'idle';
    },
    recordBlock(stage: string, durationMs: number) {
      pushBlock(stage, Math.max(0, durationMs), Math.max(0, clock.now() - startedAt));
    },
    stop(): StallSummary {
      if (running) {
        running = false;
        if (rafId !== null) { clock.cancelFrame(rafId); rafId = null; }
        if (timerId !== null) { clock.clearTimer(timerId); timerId = null; }
      }
      const stages: Record<string, StageTiming> = {};
      for (const [name, stat] of stageStats) stages[name] = { ...stat };
      return summarizeStalls(rafGaps, blocks, stages);
    },
  };
}
```

- [ ] **Step 5: Run unit tests to verify they pass**

Run: `pnpm vitest run --project unit apps/desktop/test/spike-stall-meter.test.ts`
Expected: PASS (3 tests passing).

- [ ] **Step 6: Commit**

```bash
pwd && git add apps/desktop/src/spike/types.ts apps/desktop/src/spike/stall-meter.ts apps/desktop/test/spike-stall-meter.test.ts && git commit -m "feat(spike): add main-thread stall meter and unit tests"
```

---

### Task 3: Incremental Compile Scheduler (`compile-scheduler.ts`) + Unit Tests

**Files:**
- Create: `apps/desktop/src/spike/compile-scheduler.ts`
- Test: `apps/desktop/test/spike-compile-scheduler.test.ts`

**Interfaces:**
- Consumes: `MaterialCompileStat` from `./types`.
- Produces:
  - `CompileMeshTarget`: `{ readonly name: string; readonly frustumCulled: boolean; readonly materialNames: readonly string[]; setFrustumCulled(value: boolean): void }`
  - `collectCompileTargets(root: { traverse(fn: (node: unknown) => void): void }): CompileMeshTarget[]`
  - `compileIncrementally<T extends CompileMeshTarget>(targets: readonly T[], compileOne: (target: T) => Promise<void>, options?: IncrementalCompileOptions): Promise<MaterialCompileStat[]>`

- [ ] **Step 1: Write the failing unit test `apps/desktop/test/spike-compile-scheduler.test.ts`**

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  collectCompileTargets,
  compileIncrementally,
  type CompileMeshTarget,
} from '../src/spike/compile-scheduler';

function fakeMesh(name: string, materialNames: string[], frustumCulled = true): CompileMeshTarget & { culled: boolean } {
  const target = {
    name,
    materialNames,
    culled: frustumCulled,
    get frustumCulled() { return target.culled; },
    setFrustumCulled(value: boolean) { target.culled = value; },
  };
  return target;
}

describe('spike incremental compile scheduler', () => {
  it('collects mesh nodes and reads single or array material names', () => {
    const nodes = [
      { isMesh: false, name: 'Group' },
      { isMesh: true, name: 'Body', frustumCulled: true, material: { name: 'BodyMat' } },
      { isMesh: true, name: 'Face', frustumCulled: false, material: [{ name: 'Skin' }, { name: 'Eyes' }] },
    ];
    const root = { traverse: (fn: (node: unknown) => void) => { for (const node of nodes) fn(node); } };

    const targets = collectCompileTargets(root);
    expect(targets.map(t => ({ name: t.name, materials: t.materialNames, culled: t.frustumCulled }))).toEqual([
      { name: 'Body', materials: ['BodyMat'], culled: true },
      { name: 'Face', materials: ['Skin', 'Eyes'], culled: false },
    ]);
  });

  it('yields via requestFrame whenever a compile slice exceeds budgetMs and restores frustumCulled', async () => {
    let time = 0;
    const yields: number[] = [];
    const targets = [
      fakeMesh('M1', ['Mat1'], true),
      fakeMesh('M2', ['Mat2'], true),
      fakeMesh('M3', ['Mat3'], false),
    ];

    const stats = await compileIncrementally(
      targets,
      async target => {
        expect(target.frustumCulled).toBe(false);
        // First mesh takes 5 ms (under 8 ms budget), second takes 6 ms (triggers yield), third takes 10 ms.
        time += target.name === 'M1' ? 5 : target.name === 'M2' ? 6 : 10;
      },
      {
        budgetMs: 8,
        now: () => time,
        yieldFrame: () => { yields.push(time); return Promise.resolve(); },
      },
    );

    expect(stats).toHaveLength(3);
    // Yield occurred after M1+M2 exceeded 8 ms, before M3.
    expect(yields).toEqual([11]);
    // frustumCulled is restored to original values for every mesh.
    expect(targets.map(t => t.culled)).toEqual([true, true, false]);
  });

  it('stops cleanly on cancellation and restores frustumCulled even on error', async () => {
    let cancelled = false;
    const targets = [fakeMesh('M1', ['Mat1'], true), fakeMesh('M2', ['Mat2'], true)];
    const compiled: string[] = [];

    await expect(
      compileIncrementally(
        targets,
        async target => {
          compiled.push(target.name);
          cancelled = true;
        },
        {
          budgetMs: 0,
          now: () => 0,
          yieldFrame: () => Promise.resolve(),
          cancelled: () => cancelled,
        },
      ),
    ).rejects.toThrow('Incremental compile cancelled');

    expect(compiled).toEqual(['M1']);
    expect(targets.map(t => t.culled)).toEqual([true, true]);

    const failing = [fakeMesh('Bad', ['Broken'], true)];
    const onError = vi.fn().mockRejectedValue(new Error('WGSL fail'));
    await expect(
      compileIncrementally(failing, onError, {
        budgetMs: 8,
        now: () => 0,
        yieldFrame: () => Promise.resolve(),
      }),
    ).rejects.toThrow('WGSL fail');
    expect(failing[0]!.culled).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run --project unit apps/desktop/test/spike-compile-scheduler.test.ts`
Expected: FAIL because `../src/spike/compile-scheduler` does not exist.

- [ ] **Step 3: Implement `apps/desktop/src/spike/compile-scheduler.ts`**

```ts
import type { MaterialCompileStat } from './types';

export interface CompileMeshTarget {
  readonly name: string;
  readonly frustumCulled: boolean;
  readonly materialNames: readonly string[];
  setFrustumCulled(value: boolean): void;
  readonly mesh?: unknown;
}

export interface IncrementalCompileOptions {
  readonly budgetMs?: number;
  readonly now?: () => number;
  readonly yieldFrame?: () => Promise<void>;
  readonly cancelled?: () => boolean;
  readonly onItem?: (done: number, total: number, stat: MaterialCompileStat) => void;
}

const nextAnimationFrame = (): Promise<void> =>
  new Promise(resolve => { requestAnimationFrame(() => resolve()); });

const readMaterialNames = (material: unknown): string[] => {
  const list = Array.isArray(material) ? material : material ? [material] : [];
  return list.map((item, index) => {
    const name = (item as { name?: unknown } | null)?.name;
    return typeof name === 'string' && name.length > 0 ? name : `material_${index}`;
  });
};

export function collectCompileTargets(root: { traverse(fn: (node: unknown) => void): void }): CompileMeshTarget[] {
  const targets: CompileMeshTarget[] = [];
  root.traverse(node => {
    const candidate = node as {
      isMesh?: boolean;
      name?: string;
      frustumCulled?: boolean;
      material?: unknown;
    };
    if (!candidate.isMesh) return;
    targets.push({
      name: candidate.name || `mesh_${targets.length}`,
      get frustumCulled() { return candidate.frustumCulled !== false; },
      materialNames: readMaterialNames(candidate.material),
      setFrustumCulled(value: boolean) { candidate.frustumCulled = value; },
      mesh: candidate,
    });
  });
  return targets;
}

export async function compileIncrementally<T extends CompileMeshTarget>(
  targets: readonly T[],
  compileOne: (target: T) => Promise<void>,
  options: IncrementalCompileOptions = {},
): Promise<MaterialCompileStat[]> {
  const budgetMs = options.budgetMs ?? 8;
  const now = options.now ?? (() => performance.now());
  const yieldFrame = options.yieldFrame ?? nextAnimationFrame;
  const cancelled = options.cancelled ?? (() => false);

  const stats: MaterialCompileStat[] = [];
  let sliceStart = now();

  for (let i = 0; i < targets.length; i++) {
    if (cancelled()) throw new Error('Incremental compile cancelled');
    const target = targets[i]!;
    const wasCulled = target.frustumCulled;
    const itemStart = now();
    let syncEnd = itemStart;
    target.setFrustumCulled(false);
    try {
      const pending = compileOne(target);
      syncEnd = now();
      await pending;
    } finally {
      target.setFrustumCulled(wasCulled);
    }
    const itemEnd = now();
    const stat: MaterialCompileStat = {
      meshName: target.name,
      materialNames: target.materialNames,
      syncMs: Math.round(Math.max(0, syncEnd - itemStart) * 10) / 10,
      totalMs: Math.round(Math.max(0, itemEnd - itemStart) * 10) / 10,
    };
    stats.push(stat);
    options.onItem?.(i + 1, targets.length, stat);

    if (cancelled()) throw new Error('Incremental compile cancelled');
    const isLast = i === targets.length - 1;
    if (!isLast && now() - sliceStart >= budgetMs) {
      await yieldFrame();
      if (cancelled()) throw new Error('Incremental compile cancelled');
      sliceStart = now();
    }
  }

  return stats;
}
```

- [ ] **Step 4: Run unit tests to verify they pass**

Run: `pnpm vitest run --project unit apps/desktop/test/spike-compile-scheduler.test.ts`
Expected: PASS (3 tests passing).

- [ ] **Step 5: Commit**

```bash
pwd && git add apps/desktop/src/spike/compile-scheduler.ts apps/desktop/test/spike-compile-scheduler.test.ts && git commit -m "feat(spike): add incremental compile scheduler and unit tests"
```

---

### Task 4: Track 1 Baseline Probe (`baseline.ts`)

**Files:**
- Create: `apps/desktop/src/spike/baseline.ts`

**Interfaces:**
- Consumes: `@opensekai/renderer/spike` (`initializeBackend`, `createAssetLoader`, `createAvatarBinding`, `createSceneLights`, `createCharacterShare`, `setRoomFill`, `roomIrradiance`, `normalizeRoom`, `createEnvironmentLight`, `roomEnvironmentMap`, `copyUnlitMaterials`, `capFileLightShadows`, `isLitMaterial`, `freshModulePerPipeline`, `isWebKit`, `watchPipelineErrors`, `Scene`, `PerspectiveCamera`, `cloneSkinned`, `disposeObject`), `createStallMeter` from `./stall-meter`, `ProbeRunOptions` and `SpikeRunReport` from `./types`.
- Produces: `runBaselineProbe(options: ProbeRunOptions): Promise<SpikeRunReport>`, `countSceneGeometry(root: Object3D): { meshCount: number; materialCount: number; shaderProfile: ShaderProfile }`.

- [ ] **Step 1: Implement `apps/desktop/src/spike/baseline.ts`**

```ts
import {
  PerspectiveCamera,
  Scene,
  capFileLightShadows,
  cloneSkinned,
  copyUnlitMaterials,
  createAssetLoader,
  createAvatarBinding,
  createCharacterShare,
  createEnvironmentLight,
  createSceneLights,
  createSnow,
  disposeObject,
  freshModulePerPipeline,
  initializeBackend,
  isLitMaterial,
  isWebKit,
  normalizeRoom,
  roomEnvironmentMap,
  roomIrradiance,
  setRoomFill,
  watchPipelineErrors,
  type Material,
  type Mesh,
  type Object3D,
  type PipelineDevice,
  type SnowEntity,
} from '@opensekai/renderer/spike';
import { DEFAULT_SNOW } from '@opensekai/contracts';
import { createStallMeter } from './stall-meter';
import type { ProbeRunOptions, ShaderProfile, SpikeRunReport } from './types';

export function countSceneGeometry(root: Object3D): {
  meshCount: number;
  materialCount: number;
  shaderProfile: ShaderProfile;
} {
  let meshCount = 0;
  const materials = new Set<unknown>();
  let hasLilToon = false;
  let hasMToon = false;
  root.traverse(node => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of list) {
      if (!mat) continue;
      materials.add(mat);
      const name = mat.constructor?.name ?? '';
      if (name.includes('LilToon')) hasLilToon = true;
      else if (name.includes('MToon')) hasMToon = true;
    }
  });
  const shaderProfile: ShaderProfile = hasLilToon
    ? 'liltoon'
    : hasMToon
      ? 'mtoon'
      : materials.size > 0
        ? 'pbr'
        : 'unknown';
  return { meshCount, materialCount: materials.size, shaderProfile };
}

export async function runBaselineProbe(options: ProbeRunOptions): Promise<SpikeRunReport> {
  const startedAt = performance.now();
  const meter = createStallMeter();
  let bytes = 0;
  let meshCount = 0;
  let materialCount = 0;
  let shaderProfile: ShaderProfile = 'unknown';
  let backendName: SpikeRunReport['backend'] = 'unknown';
  let disposeAsset: (() => void) | null = null;
  let disposeMaterials: (() => void) | null = null;
  let unwatchPipelines: (() => void) | null = null;
  let restoreModules: (() => void) | null = null;
  let renderer: Awaited<ReturnType<typeof initializeBackend>>['renderer'] | null = null;

  try {
    options.onProgress?.('Baseline: initializing renderer…');
    const init = await initializeBackend(options.canvas, options.mode, 0);
    renderer = init.renderer;
    backendName = init.backend;
    renderer.setSize(options.canvas.width, options.canvas.height, false);

    const device = backendName === 'webgpu'
      ? (renderer.backend as unknown as { device?: PipelineDevice }).device
      : undefined;
    const pipelineErrors: string[] = [];
    if (device) {
      unwatchPipelines = watchPipelineErrors(device, failure => { pipelineErrors.push(failure.message); });
      if (isWebKit(navigator.userAgent)) restoreModules = freshModulePerPipeline(device);
    }

    const scene = new Scene();
    scene.background = null;
    const camera = new PerspectiveCamera(35, options.canvas.width / Math.max(1, options.canvas.height), 0.1, 100);
    camera.position.set(0, 1.35, 3.0);
    camera.lookAt(0, 1.2, 0);

    const sceneLights = createSceneLights(scene, renderer);
    sceneLights.apply([]);
    const environmentLight = createEnvironmentLight(renderer, roomEnvironmentMap(renderer));
    const characterShare = createCharacterShare();

    // Measure fetch separately by wrapping ResourceHost.readAsset.
    const meteredResources = {
      async readAsset(id: string, onProgress?: (loaded: number, total: number | null) => void) {
        meter.beginStage('fetch');
        try {
          const buffer = await options.resources.readAsset(id, onProgress);
          bytes = buffer.byteLength;
          return buffer;
        } finally {
          meter.endStage('fetch');
        }
      },
    };
    const loadAsset = createAssetLoader(meteredResources, { maxTextureSize: options.maxTextureSize });

    meter.start();
    options.onProgress?.('Baseline: loading asset…');
    meter.beginStage('parse');
    const asset = await loadAsset(options.assetId);
    disposeAsset = asset.dispose;
    meter.endStage('parse');

    let root: Object3D;
    let avatarMaterials: readonly Material[] = [];
    meter.beginStage('prepare');
    options.onProgress?.('Baseline: compiling pipelines…');
    if (options.kind === 'avatar') {
      if (!asset.vrm) throw new Error('Avatar asset has no VRM');
      const binding = createAvatarBinding(asset.vrm);
      avatarMaterials = binding.characters;
      const coefficients = await roomIrradiance(renderer).catch(() => null);
      if (coefficients) setRoomFill(characterShare, normalizeRoom(coefficients));
      for (const mat of binding.characters) mat.characterShare = characterShare;
      sceneLights.assign(binding.root, 'characters');
      root = binding.root;
    } else {
      root = cloneSkinned(asset.scene);
      const unlit = copyUnlitMaterials(root, isLitMaterial);
      const lit = environmentLight.apply(root);
      disposeMaterials = () => { lit.dispose(); unlit.dispose(); disposeObject(root); };
      capFileLightShadows(root);
      sceneLights.assign(root, 'environment');
    }

    const counts = countSceneGeometry(root);
    meshCount = counts.meshCount;
    materialCount = counts.materialCount;
    shaderProfile = counts.shaderProfile;

    const culled: Object3D[] = [];
    root.traverse(obj => { if (obj.frustumCulled) { culled.push(obj); obj.frustumCulled = false; } });
    try {
      await renderer.compileAsync(root, camera, scene);
    } finally {
      for (const obj of culled) obj.frustumCulled = true;
    }
    meter.endStage('prepare');

    meter.beginStage('install');
    options.onProgress?.('Baseline: drawing first frame…');
    scene.add(root);
    const activeSnow = options.withSnow
      ? createSnow({ tint: characterShare.fill, compute: backendName === 'webgpu' })
      : null;
    if (activeSnow) {
      scene.add(activeSnow.flakes);
      const snowEntity: SnowEntity = {
        id: 'spike_snow',
        kind: 'snow',
        name: 'Snow',
        visible: true,
        transform: { position: [0, 2, 0], rotation: [0, 0, 0, 1], scale: [6, 4, 6] },
        snow: { ...DEFAULT_SNOW },
      };
      const avatars = options.kind === 'avatar'
        ? [{ id: options.assetId, root, materials: avatarMaterials, clock: { sessionId: 'spike', tick: 1, elapsedMs: 16, resets: 0 } }]
        : [];
      activeSnow.update(snowEntity, 0.016, 0.5, avatars, [root]);
      await activeSnow.render(renderer, scene);
    }
    await renderer.renderAsync(scene, camera);
    meter.endStage('install');

    const stalls = meter.stop();
    activeSnow?.dispose();
    environmentLight.dispose();
    sceneLights.dispose();

    return {
      track: 'baseline',
      status: pipelineErrors.length === 0 ? 'pass' : 'fail',
      error: pipelineErrors.length ? pipelineErrors.join('; ') : null,
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: backendName,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
    };
  } catch (error) {
    const stalls = meter.stop();
    return {
      track: 'baseline',
      status: 'fail',
      error: error instanceof Error ? error.message : String(error),
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: backendName,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
    };
  } finally {
    disposeMaterials?.();
    disposeAsset?.();
    restoreModules?.();
    unwatchPipelines?.();
    renderer?.dispose();
  }
}
```

- [ ] **Step 2: Type-check `@opensekai/desktop`**

Run: `pnpm --filter @opensekai/desktop check`
Expected: Exit code 0 with no TypeScript errors.

- [ ] **Step 3: Commit**

```bash
pwd && git add apps/desktop/src/spike/baseline.ts && git commit -m "feat(spike): add track 1 baseline asset load probe"
```

---

### Task 5: Track 2 Probe A — Off-Thread Decode Worker + Time-Sliced Compile (`decode-worker.ts`, `probe-timeslice.ts`)

**Files:**
- Create: `apps/desktop/src/spike/decode-worker.ts`
- Create: `apps/desktop/src/spike/probe-timeslice.ts`

**Interfaces:**
- Consumes: `inspectContainer` and three/VRM/lilToon exports from `@opensekai/renderer/spike`, `materialEntries`, `materialReport`, `materialWarning`, `modelInfo` from `@opensekai/contracts`, `collectCompileTargets` and `compileIncrementally` from `./compile-scheduler`, `createStallMeter` from `./stall-meter`, `countSceneGeometry` from `./baseline`.
- Produces:
  - `decode-worker.ts`: handles `DecodeRequest` (`{ bytes: ArrayBuffer; maxTextureSize: 1024 | 2048 }`) and replies with `DecodeResponse` (`{ ok: true; bytes: ArrayBuffer; extensions: string[]; materialWarningText: string | null; bitmaps: (ImageBitmap | null)[]; workerInspectMs: number; workerDecodeMs: number } | { ok: false; error: string }`), transferring `bytes` and all non-null `ImageBitmap` objects zero-copy.
  - `runTimeSliceProbe(options: ProbeRunOptions): Promise<SpikeRunReport>`.

- [ ] **Step 1: Create `apps/desktop/src/spike/decode-worker.ts`**

```ts
import { materialEntries, materialReport, materialWarning, modelInfo } from '@opensekai/contracts';
import { inspectContainer } from '@opensekai/renderer/spike';

export interface DecodeRequest {
  readonly bytes: ArrayBuffer;
  readonly maxTextureSize: 1024 | 2048;
}

export type DecodeResponse =
  | {
      readonly ok: true;
      readonly bytes: ArrayBuffer;
      readonly extensions: readonly string[];
      readonly materialWarningText: string | null;
      readonly bitmaps: readonly (ImageBitmap | null)[];
      readonly workerInspectMs: number;
      readonly workerDecodeMs: number;
    }
  | { readonly ok: false; readonly error: string };

interface GlbJson {
  images?: Array<{ bufferView?: number; mimeType?: string }>;
  bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
}

function locateBinChunk(bytes: ArrayBuffer): Uint8Array | null {
  const view = new DataView(bytes);
  if (view.byteLength < 20) return null;
  const jsonLen = view.getUint32(12, true);
  const binHeaderOffset = 20 + jsonLen;
  if (binHeaderOffset + 8 > view.byteLength) return null;
  const binLen = view.getUint32(binHeaderOffset, true);
  const binType = view.getUint32(binHeaderOffset + 4, true);
  if (binType !== 0x004e4942 || binHeaderOffset + 8 + binLen > view.byteLength) return null;
  return new Uint8Array(bytes, binHeaderOffset + 8, binLen);
}

async function decodeAndResize(slice: Uint8Array, mimeType: string, maxTextureSize: 1024 | 2048): Promise<ImageBitmap> {
  const copy = slice.slice();
  const blob = new Blob([copy], { type: mimeType });
  const bitmap = await createImageBitmap(blob);
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= maxTextureSize) return bitmap;
  try {
    const resized = await createImageBitmap(bitmap, {
      resizeWidth: Math.max(1, Math.round((bitmap.width * maxTextureSize) / longest)),
      resizeHeight: Math.max(1, Math.round((bitmap.height * maxTextureSize) / longest)),
      resizeQuality: 'high',
    });
    bitmap.close();
    return resized;
  } catch (error) {
    bitmap.close();
    throw error;
  }
}

self.onmessage = async (event: MessageEvent<DecodeRequest>) => {
  const { bytes, maxTextureSize } = event.data;
  try {
    const inspectStart = performance.now();
    const { extensions, json } = inspectContainer(bytes);
    const materialWarningText = materialWarning(materialReport(json));
    // Run the same metadata scans off the main thread that assets.ts runs on the main thread.
    modelInfo(json);
    materialEntries(json);
    const workerInspectMs = Math.round((performance.now() - inspectStart) * 10) / 10;

    const decodeStart = performance.now();
    const glb = json as GlbJson;
    const bin = locateBinChunk(bytes);
    const images = glb.images ?? [];
    const views = glb.bufferViews ?? [];
    const bitmaps: (ImageBitmap | null)[] = new Array(images.length).fill(null);

    // Match production createImageResizePolicy concurrency (2 active decodes).
    let cursor = 0;
    const workerCount = Math.min(2, images.length);
    const runQueue = async () => {
      while (cursor < images.length) {
        const index = cursor++;
        const img = images[index];
        if (!bin || img?.bufferView === undefined) continue;
        const bv = views[img.bufferView];
        if (!bv) continue;
        const offset = bv.byteOffset ?? 0;
        const slice = bin.subarray(offset, offset + bv.byteLength);
        bitmaps[index] = await decodeAndResize(slice, img.mimeType ?? 'image/png', maxTextureSize);
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => runQueue()));
    const workerDecodeMs = Math.round((performance.now() - decodeStart) * 10) / 10;

    const transferables: Transferable[] = [bytes];
    for (const bmp of bitmaps) if (bmp) transferables.push(bmp);

    const reply: DecodeResponse = {
      ok: true,
      bytes,
      extensions,
      materialWarningText,
      bitmaps,
      workerInspectMs,
      workerDecodeMs,
    };
    (self as unknown as Worker).postMessage(reply, transferables);
  } catch (error) {
    const reply: DecodeResponse = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    (self as unknown as Worker).postMessage(reply);
  }
};
```

- [ ] **Step 2: Create `apps/desktop/src/spike/probe-timeslice.ts`**

```ts
import {
  CharacterLilToonMaterial,
  CharacterMToonMaterial,
  GLTFLoader,
  MToonMaterialLoaderPlugin,
  PerspectiveCamera,
  Scene,
  Texture,
  VRMLoaderPlugin,
  VRMUtils,
  applyLilToonExpressionBinds,
  applyMissingShadeMultiply,
  capFileLightShadows,
  cloneSkinned,
  copyUnlitMaterials,
  createAvatarBinding,
  createCharacterShare,
  createEnvironmentLight,
  createSceneLights,
  createSnow,
  disposeObject,
  enableLilToonNodeVRM,
  freshModulePerPipeline,
  initializeBackend,
  isLitMaterial,
  isWebKit,
  normalizeRoom,
  roomEnvironmentMap,
  roomIrradiance,
  setRoomFill,
  watchPipelineErrors,
  type Material,
  type Object3D,
  type PipelineDevice,
  type SnowEntity,
  type VRM,
} from '@opensekai/renderer/spike';
import { DEFAULT_SNOW } from '@opensekai/contracts';
import DecodeWorker from './decode-worker?worker';
import type { DecodeRequest, DecodeResponse } from './decode-worker';
import { countSceneGeometry } from './baseline';
import { collectCompileTargets, compileIncrementally } from './compile-scheduler';
import { createStallMeter } from './stall-meter';
import type { MaterialCompileStat, ProbeRunOptions, ShaderProfile, SpikeRunReport } from './types';

const nextFrame = (): Promise<void> => new Promise(resolve => { requestAnimationFrame(() => resolve()); });

function runDecodeWorker(bytes: ArrayBuffer, maxTextureSize: 1024 | 2048): Promise<Extract<DecodeResponse, { ok: true }>> {
  return new Promise((resolve, reject) => {
    const worker = new DecodeWorker();
    const cleanup = () => { worker.terminate(); };
    worker.onmessage = (event: MessageEvent<DecodeResponse>) => {
      cleanup();
      if (event.data.ok) resolve(event.data);
      else reject(new Error(event.data.error));
    };
    worker.onerror = error => {
      cleanup();
      reject(new Error(error.message || 'Decode worker error'));
    };
    const request: DecodeRequest = { bytes, maxTextureSize };
    worker.postMessage(request, [bytes]);
  });
}

export async function runTimeSliceProbe(options: ProbeRunOptions): Promise<SpikeRunReport> {
  const startedAt = performance.now();
  const meter = createStallMeter();
  let bytesLen = 0;
  let meshCount = 0;
  let materialCount = 0;
  let shaderProfile: ShaderProfile = 'unknown';
  let backendName: SpikeRunReport['backend'] = 'unknown';
  let perMaterialCompile: MaterialCompileStat[] = [];
  let loadedScene: Object3D | null = null;
  let disposeMaterials: (() => void) | null = null;
  let unwatchPipelines: (() => void) | null = null;
  let restoreModules: (() => void) | null = null;
  let renderer: Awaited<ReturnType<typeof initializeBackend>>['renderer'] | null = null;
  let preDecodedBitmaps: readonly (ImageBitmap | null)[] = [];

  try {
    options.onProgress?.('Probe A: initializing renderer…');
    const init = await initializeBackend(options.canvas, options.mode, 0);
    renderer = init.renderer;
    backendName = init.backend;
    renderer.setSize(options.canvas.width, options.canvas.height, false);

    const device = backendName === 'webgpu'
      ? (renderer.backend as unknown as { device?: PipelineDevice }).device
      : undefined;
    const pipelineErrors: string[] = [];
    if (device) {
      unwatchPipelines = watchPipelineErrors(device, failure => { pipelineErrors.push(failure.message); });
      if (isWebKit(navigator.userAgent)) restoreModules = freshModulePerPipeline(device);
    }

    const scene = new Scene();
    scene.background = null;
    const camera = new PerspectiveCamera(35, options.canvas.width / Math.max(1, options.canvas.height), 0.1, 100);
    camera.position.set(0, 1.35, 3.0);
    camera.lookAt(0, 1.2, 0);

    const sceneLights = createSceneLights(scene, renderer);
    sceneLights.apply([]);
    const environmentLight = createEnvironmentLight(renderer, roomEnvironmentMap(renderer));
    const characterShare = createCharacterShare();

    meter.start();

    // Stage 1: fetch
    options.onProgress?.('Probe A: fetching asset…');
    meter.beginStage('fetch');
    const fetched = await options.resources.readAsset(options.assetId);
    bytesLen = fetched.byteLength;
    meter.endStage('fetch');

    // Stage 2: off-thread GLB JSON inspect + ImageBitmap decode/resize
    options.onProgress?.('Probe A: decoding JSON & images in worker…');
    meter.beginStage('inspect');
    const decoded = await runDecodeWorker(fetched, options.maxTextureSize);
    preDecodedBitmaps = decoded.bitmaps;
    meter.endStage('inspect');

    await nextFrame();

    // Stage 3: GLTFLoader parse using zero-copy pre-decoded ImageBitmaps
    options.onProgress?.('Probe A: parsing scene graph…');
    meter.beginStage('parse');
    const loader = new GLTFLoader();
    loader.register(parser => {
      const originalLoad = parser.loadImageSource.bind(parser);
      parser.loadImageSource = (index, imageLoader) => {
        const bitmap = preDecodedBitmaps[index];
        if (!bitmap) return originalLoad(index, imageLoader);
        const texture = new Texture(bitmap);
        texture.flipY = false;
        texture.needsUpdate = true;
        return Promise.resolve(texture);
      };
      return { name: 'OPENSEKAI_spike_predecoded_images' };
    });
    loader.register(parser => {
      const plugin = new VRMLoaderPlugin(parser, {
        mtoonMaterialPlugin: new MToonMaterialLoaderPlugin(parser, { materialType: CharacterMToonMaterial }),
      });
      const used: unknown[] = parser.json.extensionsUsed ?? [];
      return used.includes('VRMC_vrm') || used.includes('VRM')
        ? enableLilToonNodeVRM(plugin, { materialType: CharacterLilToonMaterial })
        : plugin;
    });

    const gltf = await loader.parseAsync(decoded.bytes, '');
    loadedScene = gltf.scene;
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (vrm) {
      await nextFrame();
      VRMUtils.rotateVRM0(vrm);
      applyLilToonExpressionBinds(vrm);
    }
    applyMissingShadeMultiply(gltf.scene);
    meter.endStage('parse');

    await nextFrame();

    // Stage 4: incremental per-mesh compileAsync (8 ms budget per rAF)
    options.onProgress?.('Probe A: time-sliced pipeline compile…');
    meter.beginStage('prepare');
    let root: Object3D;
    let avatarMaterials: readonly Material[] = [];
    if (options.kind === 'avatar') {
      if (!vrm) throw new Error('Avatar asset has no VRM');
      const binding = createAvatarBinding(vrm);
      avatarMaterials = binding.characters;
      await nextFrame();
      const coefficients = await roomIrradiance(renderer).catch(() => null);
      if (coefficients) setRoomFill(characterShare, normalizeRoom(coefficients));
      for (const mat of binding.characters) mat.characterShare = characterShare;
      sceneLights.assign(binding.root, 'characters');
      root = binding.root;
    } else {
      root = cloneSkinned(gltf.scene);
      const unlit = copyUnlitMaterials(root, isLitMaterial);
      const lit = environmentLight.apply(root);
      disposeMaterials = () => { lit.dispose(); unlit.dispose(); disposeObject(root); };
      capFileLightShadows(root);
      sceneLights.assign(root, 'environment');
    }

    const counts = countSceneGeometry(root);
    meshCount = counts.meshCount;
    materialCount = counts.materialCount;
    shaderProfile = counts.shaderProfile;

    await nextFrame();
    const targets = collectCompileTargets(root);
    const activeRenderer = renderer;
    perMaterialCompile = await compileIncrementally(
      targets,
      async target => {
        await activeRenderer.compileAsync(target.mesh as Object3D, camera, scene);
      },
      {
        budgetMs: 8,
        onItem: (done, total) => {
          options.onProgress?.(`Probe A: compiling mesh ${done}/${total}…`);
        },
      },
    );
    meter.endStage('prepare');

    await nextFrame();

    // Stage 5: first frame install
    options.onProgress?.('Probe A: drawing first frame…');
    meter.beginStage('install');
    scene.add(root);
    const activeSnow = options.withSnow
      ? createSnow({ tint: characterShare.fill, compute: backendName === 'webgpu' })
      : null;
    if (activeSnow) {
      scene.add(activeSnow.flakes);
      const snowEntity: SnowEntity = {
        id: 'spike_snow',
        kind: 'snow',
        name: 'Snow',
        visible: true,
        transform: { position: [0, 2, 0], rotation: [0, 0, 0, 1], scale: [6, 4, 6] },
        snow: { ...DEFAULT_SNOW },
      };
      const avatars = options.kind === 'avatar'
        ? [{ id: options.assetId, root, materials: avatarMaterials, clock: { sessionId: 'spike', tick: 1, elapsedMs: 16, resets: 0 } }]
        : [];
      activeSnow.update(snowEntity, 0.016, 0.5, avatars, [root]);
      await activeSnow.render(renderer, scene);
    }
    await renderer.renderAsync(scene, camera);
    meter.endStage('install');

    const stalls = meter.stop();
    activeSnow?.dispose();
    environmentLight.dispose();
    sceneLights.dispose();

    return {
      track: 'probe-a',
      status: pipelineErrors.length === 0 ? 'pass' : 'fail',
      error: pipelineErrors.length ? pipelineErrors.join('; ') : null,
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: backendName,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes: bytesLen,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
      perMaterialCompile,
    };
  } catch (error) {
    const stalls = meter.stop();
    return {
      track: 'probe-a',
      status: 'fail',
      error: error instanceof Error ? error.message : String(error),
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: backendName,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes: bytesLen,
        meshCount,
        materialCount,
        shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
      perMaterialCompile,
    };
  } finally {
    disposeMaterials?.();
    if (loadedScene) disposeObject(loadedScene);
    for (const bmp of preDecodedBitmaps) bmp?.close();
    restoreModules?.();
    unwatchPipelines?.();
    renderer?.dispose();
  }
}
```

- [ ] **Step 3: Type-check `@opensekai/desktop`**

Run: `pnpm --filter @opensekai/desktop check`
Expected: Exit code 0 with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
pwd && git add apps/desktop/src/spike/decode-worker.ts apps/desktop/src/spike/probe-timeslice.ts && git commit -m "feat(spike): add track 2 off-thread decode worker and time-sliced compile probe"
```

---

### Task 6: Track 3 Probe B — `OffscreenCanvas` WebGPU Preview Worker (`preview-worker.ts`, `probe-worker.ts`)

**Files:**
- Create: `apps/desktop/src/spike/preview-worker.ts`
- Create: `apps/desktop/src/spike/probe-worker.ts`

**Interfaces:**
- Consumes: `@opensekai/renderer/spike` (`WebGPURenderer`, `Scene`, `PerspectiveCamera`, `createAssetLoader`, `createAvatarBinding`, `createSceneLights`, `createCharacterShare`, `setRoomFill`, `roomIrradiance`, `normalizeRoom`, `createEnvironmentLight`, `roomEnvironmentMap`, `copyUnlitMaterials`, `capFileLightShadows`, `isLitMaterial`, `freshModulePerPipeline`, `isWebKit`, `watchPipelineErrors`, `cloneSkinned`, `disposeObject`), `createStallMeter` from `./stall-meter`, `countSceneGeometry` from `./baseline`.
- Produces:
  - `preview-worker.ts`: accepts `WorkerCommand` (`init`, `resize`, `recreate`, `dispose`) on transferred `OffscreenCanvas` and reports `WorkerEvent` (`progress`, `result`).
  - `runWorkerProbe(options: ProbeRunOptions): Promise<SpikeRunReport>` (also runs a second isolated canvas check for WebGL 2 fallback so the full 6-item WKWebView stability checklist is measured in one run).

- [ ] **Step 1: Create `apps/desktop/src/spike/preview-worker.ts`**

```ts
import type { Backend, ResourceHost } from '@opensekai/contracts';
import {
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
  capFileLightShadows,
  cloneSkinned,
  copyUnlitMaterials,
  createAssetLoader,
  createAvatarBinding,
  createCharacterShare,
  createEnvironmentLight,
  createSceneLights,
  disposeObject,
  freshModulePerPipeline,
  isLitMaterial,
  isWebKit,
  normalizeRoom,
  roomEnvironmentMap,
  roomIrradiance,
  setRoomFill,
  watchPipelineErrors,
  type Object3D,
  type PipelineDevice,
} from '@opensekai/renderer/spike';
import { countSceneGeometry } from './baseline';
import type { ShaderProfile } from './types';

export interface PreviewWorkerRunCommand {
  readonly kind: 'run';
  readonly canvas: OffscreenCanvas;
  readonly assetOrigin: string;
  readonly assetToken: string;
  readonly assetId: string;
  readonly assetKind: 'avatar' | 'environment';
  readonly mode: 'auto' | 'force-webgl2';
  readonly maxTextureSize: 1024 | 2048;
  readonly userAgent: string;
  readonly verifyResizeAndRecreate: boolean;
}

export type PreviewWorkerMessage =
  | { readonly kind: 'progress'; readonly message: string }
  | {
      readonly kind: 'done';
      readonly ok: boolean;
      readonly backend: Backend | 'unknown';
      readonly bytes: number;
      readonly meshCount: number;
      readonly materialCount: number;
      readonly shaderProfile: ShaderProfile;
      readonly webgpuInitOk: boolean;
      readonly renderOk: boolean;
      readonly resizeOk: boolean;
      readonly disposeRecreateOk: boolean;
      readonly pipelineErrors: readonly string[];
      readonly workerStagesMs: {
        readonly fetch: number;
        readonly parse: number;
        readonly prepare: number;
        readonly install: number;
      };
      readonly error: string | null;
    };

async function initOffscreenRenderer(canvas: OffscreenCanvas, mode: 'auto' | 'force-webgl2') {
  const renderer = new WebGPURenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    alpha: true,
    antialias: false,
    samples: 0,
    forceWebGL: mode === 'force-webgl2',
    trackTimestamp: false,
  });
  try {
    await renderer.init();
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  const flags = renderer.backend as unknown as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean };
  const backend: Backend = flags.isWebGPUBackend ? 'webgpu' : flags.isWebGLBackend ? 'webgl2' : (() => {
    renderer.dispose();
    throw new Error('Unknown OffscreenCanvas backend');
  })();
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  return { renderer, backend };
}

function makeWorkerResources(origin: string, token: string, onBytes: (bytes: number) => void, onFetchMs: (ms: number) => void): ResourceHost {
  return {
    async readAsset(id: string) {
      const start = performance.now();
      const response = await fetch(`${origin}/assets/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Worker fetch failed: HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      onBytes(buffer.byteLength);
      onFetchMs(Math.round((performance.now() - start) * 10) / 10);
      return buffer;
    },
  };
}

const post = (msg: PreviewWorkerMessage) => { (self as unknown as Worker).postMessage(msg); };

self.onmessage = async (event: MessageEvent<PreviewWorkerRunCommand>) => {
  const cmd = event.data;
  if (cmd.kind !== 'run') return;

  let backend: Backend | 'unknown' = 'unknown';
  let bytes = 0;
  let fetchMs = 0;
  let parseMs = 0;
  let prepareMs = 0;
  let installMs = 0;
  let meshCount = 0;
  let materialCount = 0;
  let shaderProfile: ShaderProfile = 'unknown';
  let webgpuInitOk = false;
  let renderOk = false;
  let resizeOk = false;
  let disposeRecreateOk = false;
  const pipelineErrors: string[] = [];

  let renderer: WebGPURenderer | null = null;
  let disposeAsset: (() => void) | null = null;
  let disposeMaterials: (() => void) | null = null;
  let unwatchPipelines: (() => void) | null = null;
  let restoreModules: (() => void) | null = null;

  try {
    post({ kind: 'progress', message: `Probe B (${cmd.mode}): initializing OffscreenCanvas renderer…` });
    const init = await initOffscreenRenderer(cmd.canvas, cmd.mode);
    renderer = init.renderer;
    backend = init.backend;
    webgpuInitOk = backend === 'webgpu';
    renderer.setSize(cmd.canvas.width, cmd.canvas.height, false);

    const device = backend === 'webgpu'
      ? (renderer.backend as unknown as { device?: PipelineDevice }).device
      : undefined;
    if (device) {
      unwatchPipelines = watchPipelineErrors(device, failure => { pipelineErrors.push(failure.message); });
      if (isWebKit(cmd.userAgent)) restoreModules = freshModulePerPipeline(device);
    }

    const scene = new Scene();
    scene.background = null;
    const camera = new PerspectiveCamera(35, cmd.canvas.width / Math.max(1, cmd.canvas.height), 0.1, 100);
    camera.position.set(0, 1.35, 3.0);
    camera.lookAt(0, 1.2, 0);

    const sceneLights = createSceneLights(scene, renderer);
    sceneLights.apply([]);
    const environmentLight = createEnvironmentLight(renderer, roomEnvironmentMap(renderer));
    const characterShare = createCharacterShare();

    const resources = makeWorkerResources(cmd.assetOrigin, cmd.assetToken, b => { bytes = b; }, ms => { fetchMs = ms; });
    const loadAsset = createAssetLoader(resources, { maxTextureSize: cmd.maxTextureSize });

    post({ kind: 'progress', message: `Probe B (${cmd.mode}): fetching and parsing inside worker…` });
    const parseStart = performance.now();
    const asset = await loadAsset(cmd.assetId);
    disposeAsset = asset.dispose;
    parseMs = Math.round((performance.now() - parseStart - fetchMs) * 10) / 10;

    post({ kind: 'progress', message: `Probe B (${cmd.mode}): compiling pipelines inside worker…` });
    const prepareStart = performance.now();
    let root: Object3D;
    if (cmd.assetKind === 'avatar') {
      if (!asset.vrm) throw new Error('Avatar asset has no VRM');
      const binding = createAvatarBinding(asset.vrm);
      const coefficients = await roomIrradiance(renderer).catch(() => null);
      if (coefficients) setRoomFill(characterShare, normalizeRoom(coefficients));
      for (const mat of binding.characters) mat.characterShare = characterShare;
      sceneLights.assign(binding.root, 'characters');
      root = binding.root;
    } else {
      root = cloneSkinned(asset.scene);
      const unlit = copyUnlitMaterials(root, isLitMaterial);
      const lit = environmentLight.apply(root);
      disposeMaterials = () => { lit.dispose(); unlit.dispose(); disposeObject(root); };
      capFileLightShadows(root);
      sceneLights.assign(root, 'environment');
    }

    const counts = countSceneGeometry(root);
    meshCount = counts.meshCount;
    materialCount = counts.materialCount;
    shaderProfile = counts.shaderProfile;

    const culled: Object3D[] = [];
    root.traverse(obj => { if (obj.frustumCulled) { culled.push(obj); obj.frustumCulled = false; } });
    try {
      await renderer.compileAsync(root, camera, scene);
    } finally {
      for (const obj of culled) obj.frustumCulled = true;
    }
    prepareMs = Math.round((performance.now() - prepareStart) * 10) / 10;

    post({ kind: 'progress', message: `Probe B (${cmd.mode}): drawing frames inside worker…` });
    const installStart = performance.now();
    scene.add(root);
    // Render 5 animation ticks inside the worker to prove continuous OffscreenCanvas presentation.
    for (let i = 0; i < 5; i++) {
      root.rotation.y = i * 0.15;
      await renderer.renderAsync(scene, camera);
      await new Promise<void>(resolve => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
        else setTimeout(resolve, 16);
      });
    }
    installMs = Math.round((performance.now() - installStart) * 10) / 10;
    renderOk = pipelineErrors.length === 0;

    if (cmd.verifyResizeAndRecreate) {
      post({ kind: 'progress', message: 'Probe B: verifying OffscreenCanvas resize…' });
      const nextWidth = Math.max(320, Math.round(cmd.canvas.width * 0.75));
      const nextHeight = Math.max(180, Math.round(cmd.canvas.height * 0.75));
      renderer.setSize(nextWidth, nextHeight, false);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      await renderer.renderAsync(scene, camera);
      resizeOk = cmd.canvas.width === nextWidth && cmd.canvas.height === nextHeight;

      post({ kind: 'progress', message: 'Probe B: verifying dispose and recreate…' });
      disposeMaterials?.(); disposeMaterials = null;
      disposeAsset?.(); disposeAsset = null;
      environmentLight.dispose();
      sceneLights.dispose();
      restoreModules?.(); restoreModules = null;
      unwatchPipelines?.(); unwatchPipelines = null;
      renderer.dispose();
      renderer = null;

      // Recreate renderer on the same OffscreenCanvas to verify WebKit GPU process stability.
      const second = await initOffscreenRenderer(cmd.canvas, cmd.mode);
      const emptyScene = new Scene();
      await second.renderer.renderAsync(emptyScene, camera);
      second.renderer.dispose();
      disposeRecreateOk = true;
    } else {
      environmentLight.dispose();
      sceneLights.dispose();
    }

    post({
      kind: 'done',
      ok: renderOk && (!cmd.verifyResizeAndRecreate || (resizeOk && disposeRecreateOk)),
      backend,
      bytes,
      meshCount,
      materialCount,
      shaderProfile,
      webgpuInitOk,
      renderOk,
      resizeOk,
      disposeRecreateOk,
      pipelineErrors,
      workerStagesMs: { fetch: fetchMs, parse: Math.max(0, parseMs), prepare: prepareMs, install: installMs },
      error: pipelineErrors.length ? pipelineErrors.join('; ') : null,
    });
  } catch (error) {
    post({
      kind: 'done',
      ok: false,
      backend,
      bytes,
      meshCount,
      materialCount,
      shaderProfile,
      webgpuInitOk,
      renderOk,
      resizeOk,
      disposeRecreateOk,
      pipelineErrors,
      workerStagesMs: { fetch: fetchMs, parse: Math.max(0, parseMs), prepare: prepareMs, install: installMs },
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    disposeMaterials?.();
    disposeAsset?.();
    restoreModules?.();
    unwatchPipelines?.();
    renderer?.dispose();
  }
};
```

- [ ] **Step 2: Create `apps/desktop/src/spike/probe-worker.ts`**

```ts
import PreviewWorker from './preview-worker?worker';
import type { PreviewWorkerMessage, PreviewWorkerRunCommand } from './preview-worker';
import { createStallMeter } from './stall-meter';
import type { ProbeRunOptions, SpikeRunReport, WorkerStabilityReport } from './types';

type WorkerDone = Extract<PreviewWorkerMessage, { kind: 'done' }>;

function executeOnOffscreenCanvas(
  canvas: HTMLCanvasElement,
  options: ProbeRunOptions,
  mode: 'auto' | 'force-webgl2',
  verifyResizeAndRecreate: boolean,
): Promise<WorkerDone> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.transferControlToOffscreen !== 'function') {
      reject(new Error('HTMLCanvasElement.transferControlToOffscreen is unavailable'));
      return;
    }
    let offscreen: OffscreenCanvas;
    try {
      offscreen = canvas.transferControlToOffscreen();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    const worker = new PreviewWorker();
    const cleanup = () => { worker.terminate(); };

    worker.onmessage = (event: MessageEvent<PreviewWorkerMessage>) => {
      if (event.data.kind === 'progress') {
        options.onProgress?.(event.data.message);
        return;
      }
      cleanup();
      resolve(event.data);
    };
    worker.onerror = error => {
      cleanup();
      reject(new Error(error.message || 'Preview worker crashed'));
    };

    const command: PreviewWorkerRunCommand = {
      kind: 'run',
      canvas: offscreen,
      assetOrigin: options.assetOrigin,
      assetToken: options.assetToken,
      assetId: options.assetId,
      assetKind: options.kind,
      mode,
      maxTextureSize: options.maxTextureSize,
      userAgent: navigator.userAgent,
      verifyResizeAndRecreate,
    };
    worker.postMessage(command, [offscreen]);
  });
}

export async function runWorkerProbe(options: ProbeRunOptions): Promise<SpikeRunReport> {
  const startedAt = performance.now();
  const meter = createStallMeter();
  meter.start();

  try {
    meter.beginStage('prepare');
    const primary = await executeOnOffscreenCanvas(options.canvas, options, options.mode, true);
    meter.endStage('prepare');

    // Run a separate WebGL 2 OffscreenCanvas fallback check on a fresh offscreen canvas element.
    let webgl2FallbackOk = primary.backend === 'webgl2' && primary.renderOk;
    if (options.mode === 'auto') {
      options.onProgress?.('Probe B: verifying WebGL 2 fallback on OffscreenCanvas…');
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = 320;
      fallbackCanvas.height = 180;
      try {
        const fallback = await executeOnOffscreenCanvas(fallbackCanvas, options, 'force-webgl2', false);
        webgl2FallbackOk = fallback.ok && fallback.backend === 'webgl2';
      } catch {
        webgl2FallbackOk = false;
      }
    }

    const stalls = meter.stop();
    const stability: WorkerStabilityReport = {
      webgpuInitOk: primary.webgpuInitOk,
      renderOk: primary.renderOk,
      resizeOk: primary.resizeOk,
      disposeRecreateOk: primary.disposeRecreateOk,
      webgl2FallbackOk,
      pipelineErrors: primary.pipelineErrors,
      failureReason: primary.error,
    };

    return {
      track: 'probe-b',
      status: primary.ok ? 'pass' : 'fail',
      error: primary.error,
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: primary.backend,
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes: primary.bytes,
        meshCount: primary.meshCount,
        materialCount: primary.materialCount,
        shaderProfile: primary.shaderProfile,
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls: {
        ...stalls,
        stages: {
          ...stalls.stages,
          workerFetch: { durationMs: primary.workerStagesMs.fetch, maxBlockMs: 0 },
          workerParse: { durationMs: primary.workerStagesMs.parse, maxBlockMs: 0 },
          workerPrepare: { durationMs: primary.workerStagesMs.prepare, maxBlockMs: 0 },
          workerInstall: { durationMs: primary.workerStagesMs.install, maxBlockMs: 0 },
        },
      },
      workerStability: stability,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stalls = meter.stop();
    return {
      track: 'probe-b',
      status: 'fail',
      error: message,
      timestampUtc: new Date().toISOString(),
      userAgent: navigator.userAgent,
      backend: 'unknown',
      qualityProfile: 'preview_v1',
      cacheState: options.cacheState,
      withSnow: options.withSnow,
      fixture: {
        assetId: options.assetId,
        name: options.assetName,
        kind: options.kind,
        bytes: 0,
        meshCount: 0,
        materialCount: 0,
        shaderProfile: 'unknown',
      },
      totalMs: Math.round((performance.now() - startedAt) * 10) / 10,
      stalls,
      workerStability: {
        webgpuInitOk: false,
        renderOk: false,
        resizeOk: false,
        disposeRecreateOk: false,
        webgl2FallbackOk: false,
        pipelineErrors: [],
        failureReason: message,
      },
    };
  }
}
```

- [ ] **Step 3: Type-check `@opensekai/desktop`**

Run: `pnpm --filter @opensekai/desktop check`
Expected: Exit code 0 with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
pwd && git add apps/desktop/src/spike/preview-worker.ts apps/desktop/src/spike/probe-worker.ts && git commit -m "feat(spike): add track 3 OffscreenCanvas WebGPU worker probe"
```

---

### Task 7: Dev-Only WKWebView Harness UI (`AsyncLoadSpike.svelte`) & Entry Gate (`main.ts`)

**Files:**
- Create: `apps/desktop/src/spike/AsyncLoadSpike.svelte`
- Modify: `apps/desktop/src/main.ts:1-6`

**Interfaces:**
- Consumes: `Button` and `Select` from `@oshi-connect/ui` (confirmed exported in `.local/ui/dist/index.js`), `invoke` from `@tauri-apps/api/core`, `connectClient` from `@opensekai/browser-client`, `AssetRecordSchema`, `QUALITY_PROFILES` from `@opensekai/contracts`, `NativeBootstrap` from `../bootstrap`, `runBaselineProbe` from `./baseline`, `runTimeSliceProbe` from `./probe-timeslice`, `runWorkerProbe` from `./probe-worker`.
- Produces: Dev-only interactive harness mounted in macOS WKWebView when `import.meta.env.DEV` is true and (`?spike=async-asset-load` or `import.meta.env.VITE_OPENSEKAI_SPIKE === 'async-asset-load'`).

- [ ] **Step 1: Create `apps/desktop/src/spike/AsyncLoadSpike.svelte`**

Validate the Svelte 5 component with the Svelte MCP `svelte-autofixer` tool during implementation before finalizing.

```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { Button, Select } from '@oshi-connect/ui';
  import { connectClient, type RendererClient } from '@opensekai/browser-client';
  import { AssetRecordSchema, QUALITY_PROFILES, type AssetRecord } from '@opensekai/contracts';
  import type { NativeBootstrap } from '../bootstrap';
  import { runBaselineProbe } from './baseline';
  import { runTimeSliceProbe } from './probe-timeslice';
  import { runWorkerProbe } from './probe-worker';
  import type { CacheState, SpikeRunReport, SpikeTrack } from './types';

  let client = $state.raw<RendererClient | null>(null);
  let assetOrigin = $state('');
  let assetToken = $state('');
  let assets = $state<AssetRecord[]>([]);
  let selectedId = $state('');
  let mode = $state<'auto' | 'force-webgl2'>('auto');
  let cacheState = $state<CacheState>('cold');
  let withSnow = $state(false);
  let busy = $state(false);
  let progress = $state('Ready');
  let bootError = $state<string | null>(null);
  let importTimingMs = $state<number | null>(null);
  let reports = $state<SpikeRunReport[]>([]);
  let canvasHost: HTMLDivElement;

  // Live UI heartbeat to verify input and paint responsiveness during loads.
  let uiTicks = $state(0);
  let clickCount = $state(0);

  const loadableAssets = $derived(
    assets.filter(asset => asset.format === 'vrm' || asset.format === 'glb'),
  );
  const selectedAsset = $derived(loadableAssets.find(asset => asset.id === selectedId) ?? null);
  const assetOptions = $derived(
    loadableAssets.map(asset => ({ value: asset.id, label: `${asset.name} (${asset.format.toUpperCase()})` })),
  );

  onMount(() => {
    let disposed = false;
    let rafId = 0;
    const tick = () => {
      if (disposed) return;
      uiTicks++;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    void (async () => {
      try {
        const info = await invoke<NativeBootstrap>('bootstrap_session');
        if (disposed) return;
        assetOrigin = info.preview.httpOrigin;
        assetToken = info.preview.token;
        assets = info.assets;
        const first = info.assets.find(asset => asset.format === 'vrm' || asset.format === 'glb');
        if (first) selectedId = first.id;
        client = await connectClient(info.preview);
      } catch (error) {
        if (!disposed) bootError = error instanceof Error ? error.message : String(error);
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      client?.close();
      void invoke('shutdown_session').catch(() => {});
    };
  });

  function freshCanvas(): HTMLCanvasElement {
    canvasHost.replaceChildren();
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvasHost.appendChild(canvas);
    return canvas;
  }

  async function importAsset(command: 'import_avatar' | 'import_scene') {
    if (busy) return;
    busy = true;
    progress = `Importing via ${command}…`;
    const start = performance.now();
    try {
      const result = await invoke<{ record: AssetRecord; name: string } | null>(command);
      if (!result) return;
      importTimingMs = Math.round((performance.now() - start) * 10) / 10;
      const record = AssetRecordSchema.parse(result.record);
      assets = [...assets.filter(item => item.id !== record.id), record];
      selectedId = record.id;
      progress = `Imported ${record.name} in ${importTimingMs} ms`;
    } catch (error) {
      progress = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
    }
  }

  async function runTrack(track: SpikeTrack) {
    if (busy || !client || !selectedAsset) return;
    busy = true;
    try {
      const canvas = freshCanvas();
      const opts = {
        canvas,
        resources: client,
        assetOrigin,
        assetToken,
        assetId: selectedAsset.id,
        assetName: selectedAsset.name,
        kind: (selectedAsset.format === 'vrm' ? 'avatar' : 'environment') as 'avatar' | 'environment',
        mode,
        cacheState,
        withSnow,
        maxTextureSize: QUALITY_PROFILES.preview_v1.maxTextureSize,
        onProgress: (message: string) => { progress = message; },
      };
      const report = track === 'baseline'
        ? await runBaselineProbe(opts)
        : track === 'probe-a'
          ? await runTimeSliceProbe(opts)
          : await runWorkerProbe(opts);
      reports = [report, ...reports];
      progress = `${track} ${report.status} — maxBlock ${report.stalls.maxBlockMs} ms, maxRaf ${report.stalls.maxRafGapMs} ms`;
    } finally {
      busy = false;
    }
  }

  async function copyReports() {
    await navigator.clipboard.writeText(JSON.stringify(reports, null, 2));
    progress = `Copied ${reports.length} report(s) to clipboard`;
  }
</script>

<main class="spike-shell">
  <header class="spike-bar">
    <h1>Async Asset Loading Spike</h1>
    <div class="controls">
      <Select
        label="Asset"
        value={selectedId}
        options={assetOptions}
        disabled={busy || assetOptions.length === 0}
        onchange={event => { selectedId = event.currentTarget.value; }}
      />
      <Select
        label="Backend"
        value={mode}
        options={[{ value: 'auto', label: 'WebGPU (auto)' }, { value: 'force-webgl2', label: 'WebGL 2' }]}
        disabled={busy}
        onchange={event => { mode = event.currentTarget.value as 'auto' | 'force-webgl2'; }}
      />
      <Select
        label="Cache"
        value={cacheState}
        options={[{ value: 'cold', label: 'Cold' }, { value: 'warm', label: 'Warm' }]}
        disabled={busy}
        onchange={event => { cacheState = event.currentTarget.value as CacheState; }}
      />
      <label class="visibility-control">
        <input type="checkbox" bind:checked={withSnow} disabled={busy} />
        Active snow
      </label>
    </div>
    <div class="actions">
      <Button variant="secondary" disabled={busy} onclick={() => { void importAsset('import_avatar'); }}>Import VRM</Button>
      <Button variant="secondary" disabled={busy} onclick={() => { void importAsset('import_scene'); }}>Import GLB</Button>
      <Button variant="primary" disabled={busy || !selectedAsset || !client} onclick={() => { void runTrack('baseline'); }}>Run Baseline</Button>
      <Button variant="primary" disabled={busy || !selectedAsset || !client} onclick={() => { void runTrack('probe-a'); }}>Run Probe A</Button>
      <Button variant="primary" disabled={busy || !selectedAsset || !client} onclick={() => { void runTrack('probe-b'); }}>Run Probe B</Button>
      <Button variant="ghost" disabled={reports.length === 0} onclick={() => { void copyReports(); }}>Copy JSON</Button>
    </div>
  </header>

  <section class="status-row">
    <span>{bootError ?? progress}</span>
    <span>UI ticks: {uiTicks}</span>
    <Button variant="ghost" onclick={() => { clickCount++; }}>UI click check ({clickCount})</Button>
    {#if importTimingMs !== null}<span>Last import: {importTimingMs} ms</span>{/if}
  </section>

  <section class="workspace">
    <div bind:this={canvasHost} class="canvas-box"></div>
    <pre class="report-json">{JSON.stringify(reports, null, 2)}</pre>
  </section>
</main>

<style>
  .spike-shell { display: grid; grid-template-rows: auto auto 1fr; gap: 12px; height: 100vh; padding: 14px; box-sizing: border-box; background: var(--ds-color-bg); color: var(--ds-color-text); }
  .spike-bar { display: grid; gap: 10px; }
  .spike-bar h1 { margin: 0; font-size: 16px; font-weight: 600; }
  .controls, .actions, .status-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .status-row { font-size: 13px; color: var(--ds-color-text-muted); }
  .workspace { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; min-height: 0; }
  .canvas-box { background: #14161a; border: 1px solid var(--ds-color-border); border-radius: 6px; overflow: hidden; aspect-ratio: 16 / 9; }
  .report-json { margin: 0; padding: 12px; overflow: auto; font-size: 11px; background: var(--ds-color-surface); border: 1px solid var(--ds-color-border); border-radius: 6px; }
</style>
```

- [ ] **Step 2: Gate `apps/desktop/src/main.ts` behind `import.meta.env.DEV`**

Replace `apps/desktop/src/main.ts` with:

```ts
import { mount } from 'svelte';
import EditorApp from './EditorApp.svelte';
import './app.css';
import { startTheme } from './editor/theme.svelte';

startTheme();

const target = document.getElementById('app')!;
const isAsyncLoadSpike =
  import.meta.env.DEV &&
  (new URLSearchParams(location.search).get('spike') === 'async-asset-load' ||
    import.meta.env.VITE_OPENSEKAI_SPIKE === 'async-asset-load');

if (isAsyncLoadSpike) {
  void import('./spike/AsyncLoadSpike.svelte').then(({ default: AsyncLoadSpike }) => {
    mount(AsyncLoadSpike, { target });
  });
} else {
  mount(EditorApp, { target });
}
```

- [ ] **Step 3: Type-check and verify production build**

Run:
```bash
pnpm --filter @opensekai/desktop check && pnpm --filter @opensekai/desktop build
```
Expected: Both pass with exit code 0, and `apps/desktop/dist/assets/` contains no spike chunks (tree-shaken out when `import.meta.env.DEV` is false).

- [ ] **Step 4: Run all spike unit tests**

Run: `pnpm vitest run --project unit apps/desktop/test/spike-stall-meter.test.ts apps/desktop/test/spike-compile-scheduler.test.ts`
Expected: PASS (6 tests passing).

- [ ] **Step 5: Commit**

```bash
pwd && git add apps/desktop/src/spike/AsyncLoadSpike.svelte apps/desktop/src/main.ts && git commit -m "feat(spike): add dev-only WKWebView async asset load spike harness"
```

---

### Task 8: Run macOS WKWebView Measurements, Audit UI Lockouts, and Write Evidence & Decision Record

**Files:**
- Create: `docs/evaluation/async-asset-loading-spike/<run>.json` (one file per measured fixture/track/cache combination)
- Create: `docs/evaluation/async-asset-loading-spike.md`
- Create: `spdd/analysis/2026-11-28-async-asset-loading-spike.md`

**Interfaces:**
- Consumes: Dev spike harness (`VITE_OPENSEKAI_SPIKE=async-asset-load`), fixtures from `fixtures/cloud/manifest.json` (`scripts/prepare-fixtures.ts`), `apps/desktop/src/EditorApp.svelte` and `apps/desktop/src/components/LoadOverlay.svelte` for the UI lockout audit.
- Produces: Measured WKWebView evidence and the ASD-STE100 decision record picking Outcome 1, 2, or 3 from `docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md`.

- [ ] **Step 1: Ensure test fixtures are available locally**

Check `local/` and run fixture download if needed:
```bash
pnpm tsx scripts/prepare-fixtures.ts
```
Verify whether a local lilToon VRM is available in the user's app library or QA folder. If not present, note `liltoon: unavailable` for the evidence document.

- [ ] **Step 2: Launch the spike harness inside the real macOS Tauri WKWebView**

Run with `direnv exec .` so Rust compiles into the shared target directory (`$HOME/.cache/opensekai/target`):
```bash
VITE_OPENSEKAI_SPIKE=async-asset-load direnv exec . pnpm --filter @opensekai/desktop tauri dev
```
Expected: The native macOS OpenSekai window opens directly into `AsyncLoadSpike.svelte` with `UI ticks` incrementing smoothly.

- [ ] **Step 3: Execute cold and warm runs for each fixture and save raw JSON**

For each fixture (`vrm1-constraint-twist-sample.vrm`, `vrm0-arkit-avatar.vrm`, local lilToon VRM if present, `test-stage.glb`, `tv01-stage.glb`):
1. **Cold run** (fresh app restart before each track on WebGPU): run `Baseline`, `Probe A`, and `Probe B`. Click `UI click check` during each load to verify live input responsiveness.
2. **Warm run** (second load in the same app session): run `Baseline`, `Probe A`, and `Probe B`.
3. **WebGL 2 sanity run**: run `Baseline`, `Probe A`, and `Probe B` with `Backend = WebGL 2` on `vrm1-constraint-twist-sample.vrm`.
4. **Rust import timing check**: use `Import VRM` and `Import GLB` once to measure end-to-end Rust staging time (`importTimingMs`) separately from JS rendering.
5. Copy JSON reports from the harness and save them under `docs/evaluation/async-asset-loading-spike/`.

- [ ] **Step 4: Write `docs/evaluation/async-asset-loading-spike.md` (ASD-STE100)**

Include:
- Environment metadata: macOS version, hardware, WebKit user-agent string, git commit SHA, quality profile (`preview_v1`), backend (`webgpu` / `webgl2`).
- Summary table comparing `Baseline`, `Probe A`, and `Probe B` across every fixture (cold & warm): `totalMs`, `maxBlockMs`, `maxRafGapMs`, `p95RafGapMs`, `blocksOver50Ms`, per-stage timings (`fetch`, `inspect`, `parse`, `prepare`, `install`), and Probe A worst single-mesh `syncMs` / `totalMs`.
- Probe B WKWebView stability checklist table (`webgpuInitOk`, `renderOk`, `resizeOk`, `disposeRecreateOk`, `webgl2FallbackOk`, `pipelineErrors`).
- `EditorApp.svelte` UI lockout audit citing exact lines (`EditorApp.svelte:80`, `:142-207`, `:314`, `:318`, `:321` and `LoadOverlay.svelte:7-24`) and the target per-entity non-blocking UX contract.
- Explicit `liltoon: unavailable` note if no local lilToon VRM was present.

- [ ] **Step 5: Write `spdd/analysis/2026-11-28-async-asset-loading-spike.md` (ASD-STE100)**

Apply the measured numbers directly to the decision matrix in `docs/superpowers/specs/2026-11-28-async-asset-loading-spike-design.md`:
- State clearly which outcome (Outcome 1: Probe A, Outcome 2: Probe B + ADR, or Outcome 3: Hybrid / platform limit) the data selects.
- List exact numbers supporting the choice, known risks, and the bounded follow-up slices (Slice 1: Editor UI lockout removal + non-obstructive load indicator; Slice 2: winning renderer async path).

- [ ] **Step 6: Verify workspace checks and commit evidence + analysis**

Run:
```bash
pnpm --filter @opensekai/renderer check && pnpm --filter @opensekai/desktop check && pnpm vitest run --project unit apps/desktop/test/spike-stall-meter.test.ts apps/desktop/test/spike-compile-scheduler.test.ts
```
Expected: All checks and tests PASS.

Commit:
```bash
pwd && git add docs/evaluation/async-asset-loading-spike docs/evaluation/async-asset-loading-spike.md spdd/analysis/2026-11-28-async-asset-loading-spike.md && git commit -m "docs(spike): record macOS WKWebView async asset loading measurements and decision"
```
