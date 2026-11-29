<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { Button, Select } from '@oshi-connect/ui';
  import { connectClient, type RendererClient } from '@opensekai/browser-client';
  import {
    AssetRecordSchema,
    QUALITY_PROFILES,
    type AssetRecord,
    type ResourceHost,
  } from '@opensekai/contracts';
  import type { NativeBootstrap } from '../bootstrap';
  import { runBaselineProbe } from './baseline';
  import { runTimeSliceProbe } from './probe-timeslice';
  import { runWorkerProbe } from './probe-worker';
  import type { CacheState, ProbeRunOptions, SpikeRunReport, SpikeTrack } from './types';

  type BackendMode = 'auto' | 'force-webgl2';
  type AssetKind = 'avatar' | 'environment';

  interface ImportTimingRecord {
    readonly command: 'import_avatar' | 'import_scene';
    readonly assetId: string;
    readonly name: string;
    readonly durationMs: number;
    readonly timestampUtc: string;
  }

  interface RunOverrides {
    readonly assetId?: string;
    readonly mode?: BackendMode;
    readonly cacheState?: CacheState;
    readonly withSnow?: boolean;
  }

  interface MatrixOptions {
    readonly assetIds?: readonly string[];
    readonly tracks?: readonly SpikeTrack[];
    readonly modes?: readonly BackendMode[];
    readonly cacheState?: CacheState;
    readonly withSnow?: boolean;
  }

  interface SpikeHarnessApi {
    readonly isReady: () => boolean;
    readonly getState: () => {
      readonly ready: boolean;
      readonly busy: boolean;
      readonly bootError: string | null;
      readonly progress: string;
      readonly assetOrigin: string;
      readonly assets: readonly AssetRecord[];
      readonly selectedId: string;
      readonly mode: BackendMode;
      readonly cacheState: CacheState;
      readonly withSnow: boolean;
      readonly useCustomAsset: boolean;
      readonly importTimingMs: number | null;
      readonly importTimings: readonly ImportTimingRecord[];
      readonly reports: readonly SpikeRunReport[];
      readonly uiTicks: number;
      readonly clickCount: number;
      readonly lastClickLatencyMs: number | null;
      readonly maxClickLatencyMs: number | null;
    };
    readonly setConfig: (config: RunOverrides) => void;
    readonly importAsset: (
      command: 'import_avatar' | 'import_scene',
    ) => Promise<{ readonly record: AssetRecord; readonly durationMs: number } | null>;
    readonly runTrack: (track: SpikeTrack, overrides?: RunOverrides) => Promise<SpikeRunReport | null>;
    readonly runMatrix: (options?: MatrixOptions) => Promise<readonly SpikeRunReport[]>;
    readonly clearReports: () => void;
    readonly exportJson: () => string;
    readonly triggerUiClick: () => Promise<number>;
  }

  const CANVAS_WIDTH = 1280;
  const CANVAS_HEIGHT = 720;
  const ALL_TRACKS: readonly SpikeTrack[] = ['baseline', 'probe-a', 'probe-b'];

  const nextFrame = (): Promise<void> =>
    new Promise(resolve => {
      requestAnimationFrame(() => resolve());
    });

  const formatMs = (value: number | null | undefined): string =>
    value === null || value === undefined ? '—' : `${value} ms`;

  const formatStages = (stages: SpikeRunReport['stalls']['stages']): string =>
    Object.entries(stages)
      .map(([name, stat]) => `${name}: ${stat.durationMs} ms (max ${formatMs(stat.maxBlockMs)})`)
      .join(' · ');

  let client = $state.raw<RendererClient | null>(null);
  let assetOrigin = $state('');
  let assetToken = $state('');
  let assets = $state.raw<AssetRecord[]>([]);
  let selectedId = $state('');
  let mode = $state<BackendMode>('auto');
  let cacheState = $state<CacheState>('cold');
  let withSnow = $state(false);
  let useCustomAsset = $state(false);
  let customAssetId = $state('');
  let customKind = $state<AssetKind>('avatar');
  let customFile = $state.raw<File | null>(null);
  let busy = $state(false);
  let progress = $state('Connecting…');
  let bootError = $state<string | null>(null);
  let importTimingMs = $state<number | null>(null);
  let importTimings = $state.raw<ImportTimingRecord[]>([]);
  let reports = $state.raw<SpikeRunReport[]>([]);
  let canvasGeneration = $state(0);
  let activeCanvas: HTMLCanvasElement | null = null;

  const attachCanvas = (node: HTMLCanvasElement) => {
    activeCanvas = node;
    return () => {
      if (activeCanvas === node) activeCanvas = null;
    };
  };

  let uiTicks = $state(0);
  let clickCount = $state(0);
  let lastClickLatencyMs = $state<number | null>(null);
  let maxClickLatencyMs = $state<number | null>(null);

  const loadableAssets = $derived(
    assets.filter(asset => asset.format === 'vrm' || asset.format === 'glb'),
  );
  const selectedAsset = $derived(loadableAssets.find(asset => asset.id === selectedId) ?? null);
  const assetOptions = $derived(
    loadableAssets.map(asset => ({
      value: asset.id,
      label: `${asset.name} (${asset.format.toUpperCase()})`,
    })),
  );
  const canRunMainThread = $derived(
    !busy && (useCustomAsset ? customFile !== null || (customAssetId.trim().length > 0 && client !== null) : selectedAsset !== null && client !== null),
  );
  const canRunWorker = $derived(
    !busy &&
      client !== null &&
      (useCustomAsset ? customFile === null && customAssetId.trim().length > 0 : selectedAsset !== null),
  );
  const reportsJson = $derived(JSON.stringify(reports, null, 2));

  async function freshCanvas(): Promise<HTMLCanvasElement> {
    canvasGeneration += 1;
    await tick();
    if (!activeCanvas) throw new Error('Canvas is not mounted');
    return activeCanvas;
  }

  function measureUiClick(): Promise<number> {
    const clickedAt = performance.now();
    clickCount += 1;
    return new Promise(resolve => {
      requestAnimationFrame(() => {
        const latency = Math.round((performance.now() - clickedAt) * 10) / 10;
        lastClickLatencyMs = latency;
        if (maxClickLatencyMs === null || latency > maxClickLatencyMs) {
          maxClickLatencyMs = latency;
        }
        resolve(latency);
      });
    });
  }

  function handleCustomFileChange(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0] ?? null;
    customFile = file;
    if (file) {
      customKind = file.name.toLowerCase().endsWith('.vrm') ? 'avatar' : 'environment';
      progress = `Selected local file: ${file.name}`;
    }
  }

  async function importAsset(command: 'import_avatar' | 'import_scene') {
    if (busy) return null;
    busy = true;
    progress = `Importing via ${command}…`;
    const start = performance.now();
    try {
      const result = await invoke<{ record: AssetRecord; name: string } | null>(command);
      if (!result) {
        progress = 'Import cancelled';
        return null;
      }
      const durationMs = Math.round((performance.now() - start) * 10) / 10;
      importTimingMs = durationMs;
      const record = AssetRecordSchema.parse(result.record);
      assets = [...assets.filter(item => item.id !== record.id), record];
      selectedId = record.id;
      useCustomAsset = false;
      importTimings = [
        {
          command,
          assetId: record.id,
          name: record.name,
          durationMs,
          timestampUtc: new Date().toISOString(),
        },
        ...importTimings,
      ];
      progress = `Imported ${record.name} in ${durationMs} ms`;
      return { record, durationMs };
    } catch (error) {
      progress = error instanceof Error ? error.message : String(error);
      return null;
    } finally {
      busy = false;
    }
  }

  function resolveProbeTarget(
    track: SpikeTrack,
    overrides?: RunOverrides,
  ): {
    readonly resources: ResourceHost;
    readonly assetId: string;
    readonly assetName: string;
    readonly kind: AssetKind;
  } | null {
    if (overrides?.assetId) {
      if (!client) return null;
      const found = loadableAssets.find(asset => asset.id === overrides.assetId);
      const kind: AssetKind = found
        ? found.format === 'vrm'
          ? 'avatar'
          : 'environment'
        : customKind;
      return {
        resources: client,
        assetId: overrides.assetId,
        assetName: found?.name ?? overrides.assetId,
        kind,
      };
    }

    if (useCustomAsset) {
      if (customFile) {
        if (track === 'probe-b') {
          progress = 'Probe B requires a host asset (use Import VRM / Import GLB)';
          return null;
        }
        const file = customFile;
        const localResources: ResourceHost = {
          readAsset: async () => file.arrayBuffer(),
        };
        return {
          resources: localResources,
          assetId: `local:${file.name}`,
          assetName: file.name,
          kind: customKind,
        };
      }
      const trimmedId = customAssetId.trim();
      if (!trimmedId || !client) return null;
      return {
        resources: client,
        assetId: trimmedId,
        assetName: trimmedId,
        kind: customKind,
      };
    }

    if (!selectedAsset || !client) return null;
    return {
      resources: client,
      assetId: selectedAsset.id,
      assetName: selectedAsset.name,
      kind: selectedAsset.format === 'vrm' ? 'avatar' : 'environment',
    };
  }

  async function executeTrack(
    track: SpikeTrack,
    overrides?: RunOverrides,
  ): Promise<SpikeRunReport | null> {
    const target = resolveProbeTarget(track, overrides);
    if (!target) return null;

    const canvas = await freshCanvas();
    const opts: ProbeRunOptions = {
      canvas,
      resources: target.resources,
      assetOrigin,
      assetToken,
      assetId: target.assetId,
      assetName: target.assetName,
      kind: target.kind,
      mode: overrides?.mode ?? mode,
      cacheState: overrides?.cacheState ?? cacheState,
      withSnow: overrides?.withSnow ?? withSnow,
      maxTextureSize: QUALITY_PROFILES.preview_v1.maxTextureSize,
      onProgress: (message: string) => {
        progress = message;
      },
    };

    const report =
      track === 'baseline'
        ? await runBaselineProbe(opts)
        : track === 'probe-a'
          ? await runTimeSliceProbe(opts)
          : await runWorkerProbe(opts);

    reports = [report, ...reports];
    progress = `${track} ${report.status} — maxBlock ${formatMs(report.stalls.maxBlockMs)}, maxRaf ${formatMs(report.stalls.maxRafGapMs)}`;
    return report;
  }

  async function runTrack(
    track: SpikeTrack,
    overrides?: RunOverrides,
  ): Promise<SpikeRunReport | null> {
    if (busy) return null;
    busy = true;
    try {
      return await executeTrack(track, overrides);
    } finally {
      busy = false;
    }
  }

  async function runMatrix(options?: MatrixOptions): Promise<readonly SpikeRunReport[]> {
    if (busy) return [];
    const tracks = options?.tracks ?? ALL_TRACKS;
    const modes = options?.modes ?? [mode];
    const targetAssetIds = options?.assetIds ?? (selectedId && !useCustomAsset ? [selectedId] : [undefined]);
    const collected: SpikeRunReport[] = [];

    busy = true;
    try {
      const total = targetAssetIds.length * modes.length * tracks.length;
      let step = 0;
      for (const assetId of targetAssetIds) {
        for (const runMode of modes) {
          for (const track of tracks) {
            step += 1;
            progress = `Matrix ${step}/${total}: ${track} (${runMode})…`;
            const report = await executeTrack(track, {
              assetId,
              mode: runMode,
              cacheState: options?.cacheState ?? cacheState,
              withSnow: options?.withSnow ?? withSnow,
            });
            if (report) collected.push(report);
            await nextFrame();
          }
        }
      }
      progress = `Matrix complete (${collected.length}/${total} runs)`;
      return collected;
    } finally {
      busy = false;
    }
  }

  async function copyReports() {
    try {
      await navigator.clipboard.writeText(reportsJson);
      progress = `Copied ${reports.length} report(s)`;
    } catch (error) {
      progress = error instanceof Error ? error.message : 'Clipboard write failed';
    }
  }

  function downloadReports() {
    const blob = new Blob([reportsJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\..+/, '');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `async-load-spike-${stamp}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    progress = `Downloaded ${reports.length} report(s)`;
  }

  function clearReports() {
    reports = [];
    progress = 'Cleared reports';
  }

  onMount(() => {
    let disposed = false;
    let rafId = 0;

    const tick = () => {
      if (disposed) return;
      uiTicks += 1;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const api: SpikeHarnessApi = {
      isReady: () => client !== null && bootError === null,
      getState: () => ({
        ready: client !== null && bootError === null,
        busy,
        bootError,
        progress,
        assetOrigin,
        assets,
        selectedId,
        mode,
        cacheState,
        withSnow,
        useCustomAsset,
        importTimingMs,
        importTimings,
        reports,
        uiTicks,
        clickCount,
        lastClickLatencyMs,
        maxClickLatencyMs,
      }),
      setConfig: config => {
        if (config.assetId !== undefined) {
          selectedId = config.assetId;
          useCustomAsset = false;
        }
        if (config.mode !== undefined) mode = config.mode;
        if (config.cacheState !== undefined) cacheState = config.cacheState;
        if (config.withSnow !== undefined) withSnow = config.withSnow;
      },
      importAsset,
      runTrack,
      runMatrix,
      clearReports,
      exportJson: () => reportsJson,
      triggerUiClick: measureUiClick,
    };

    const hostWindow = window as Window & { __spikeHarness?: SpikeHarnessApi };
    hostWindow.__spikeHarness = api;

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
        if (!disposed) progress = 'Ready';
      } catch (error) {
        if (!disposed) {
          bootError = error instanceof Error ? error.message : String(error);
        }
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      delete hostWindow.__spikeHarness;
      client?.close();
      void invoke('shutdown_session').catch(() => {});
    };
  });
</script>

<main class="spike-shell">
  <header class="spike-bar">
    <h1>Async Asset Loading Spike</h1>
    <div class="controls">
      <Select
        label="Asset"
        value={selectedId}
        options={assetOptions}
        disabled={busy || useCustomAsset || assetOptions.length === 0}
        onchange={event => {
          selectedId = event.currentTarget.value;
        }}
      />
      <Select
        label="Backend"
        value={mode}
        options={[
          { value: 'auto', label: 'WebGPU (auto)' },
          { value: 'force-webgl2', label: 'WebGL 2' },
        ]}
        disabled={busy}
        onchange={event => {
          mode = event.currentTarget.value as BackendMode;
        }}
      />
      <Select
        label="Cache"
        value={cacheState}
        options={[
          { value: 'cold', label: 'Cold' },
          { value: 'warm', label: 'Warm' },
        ]}
        disabled={busy}
        onchange={event => {
          cacheState = event.currentTarget.value as CacheState;
        }}
      />
      <label class="visibility-control">
        <input type="checkbox" bind:checked={withSnow} disabled={busy} />
        Active snow
      </label>
      <label class="visibility-control">
        <input type="checkbox" bind:checked={useCustomAsset} disabled={busy} />
        Custom asset
      </label>
    </div>

    {#if useCustomAsset}
      <div class="controls custom-row">
        <Select
          label="Kind"
          value={customKind}
          options={[
            { value: 'avatar', label: 'Avatar (VRM)' },
            { value: 'environment', label: 'Environment (GLB)' },
          ]}
          disabled={busy}
          onchange={event => {
            customKind = event.currentTarget.value as AssetKind;
          }}
        />
        <label class="field-group">
          <span>Local file</span>
          <input
            type="file"
            accept=".vrm,.glb"
            disabled={busy}
            onchange={handleCustomFileChange}
          />
        </label>
        <label class="field-group">
          <span>Host asset ID</span>
          <input
            type="text"
            class="text-input"
            bind:value={customAssetId}
            disabled={busy || customFile !== null}
            placeholder="fixture_vrm_1"
          />
        </label>
      </div>
    {/if}

    <div class="actions">
      <Button
        variant="secondary"
        disabled={busy}
        onclick={() => {
          void importAsset('import_avatar');
        }}>Import VRM</Button
      >
      <Button
        variant="secondary"
        disabled={busy}
        onclick={() => {
          void importAsset('import_scene');
        }}>Import GLB</Button
      >
      <Button
        variant="primary"
        disabled={!canRunMainThread}
        onclick={() => {
          void runTrack('baseline');
        }}>Run Baseline</Button
      >
      <Button
        variant="primary"
        disabled={!canRunMainThread}
        onclick={() => {
          void runTrack('probe-a');
        }}>Run Probe A</Button
      >
      <Button
        variant="primary"
        disabled={!canRunWorker}
        onclick={() => {
          void runTrack('probe-b');
        }}>Run Probe B</Button
      >
      <Button
        variant="secondary"
        disabled={!canRunWorker}
        onclick={() => {
          void runMatrix();
        }}>Run Matrix</Button
      >
      <Button
        variant="ghost"
        disabled={reports.length === 0}
        onclick={() => {
          void copyReports();
        }}>Copy JSON</Button
      >
      <Button
        variant="ghost"
        disabled={reports.length === 0}
        onclick={downloadReports}>Download JSON</Button
      >
      <Button
        variant="ghost"
        disabled={busy || reports.length === 0}
        onclick={clearReports}>Clear</Button
      >
    </div>
  </header>

  <section class="status-row">
    <span class={{ 'error-text': bootError !== null }}>{bootError ?? progress}</span>
    <span class="mono">RAF: {uiTicks}</span>
    <Button
      variant="ghost"
      size="sm"
      onclick={() => {
        void measureUiClick();
      }}>UI click check ({clickCount})</Button
    >
    {#if lastClickLatencyMs !== null}
      <span class="mono">Click paint: {lastClickLatencyMs} ms (max {formatMs(maxClickLatencyMs)})</span>
    {/if}
    {#if importTimingMs !== null}
      <span class="mono">Last import: {importTimingMs} ms</span>
    {/if}
  </section>

  <section class="workspace">
    <div class="preview-column">
      <div class="canvas-box">
        {#key canvasGeneration}
          <canvas
            class="spike-canvas"
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            {@attach attachCanvas}
          ></canvas>
        {/key}
      </div>
      {#if reports.length > 0}
        <div class="summary-scroll">
          <table class="summary-table">
            <thead>
              <tr>
                <th>Track</th>
                <th>Fixture</th>
                <th>Backend</th>
                <th>Status</th>
                <th>Total</th>
                <th>Max block</th>
                <th>Max RAF</th>
                <th>Stages</th>
              </tr>
            </thead>
            <tbody>
              {#each reports as report, index (`${report.timestampUtc}-${index}`)}
                <tr>
                  <td class="mono">{report.track}</td>
                  <td>{report.fixture.name}</td>
                  <td class="mono">{report.backend}</td>
                  <td class={{ 'error-text': report.status === 'fail' }}>{report.status}</td>
                  <td class="mono">{formatMs(report.totalMs)}</td>
                  <td class="mono">{formatMs(report.stalls.maxBlockMs)}</td>
                  <td class="mono">{formatMs(report.stalls.maxRafGapMs)}</td>
                  <td class="mono stages-cell">{formatStages(report.stalls.stages)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
    <pre class="report-json">{reportsJson}</pre>
  </section>
</main>

<style>
  .spike-shell {
    display: grid;
    grid-template-rows: auto auto 1fr;
    gap: 12px;
    height: 100vh;
    padding: 14px;
    box-sizing: border-box;
    background: var(--ds-color-bg);
    color: var(--ds-color-text);
  }
  .spike-bar {
    display: grid;
    gap: 10px;
  }
  .spike-bar h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  .controls,
  .actions,
  .status-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px;
  }
  .controls :global(.visibility-control) {
    margin-bottom: 8px;
  }
  .custom-row {
    padding-top: 6px;
    border-top: 1px solid var(--ds-color-border);
  }
  .field-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
  }
  .text-input {
    padding: 7px 10px;
    border: 1px solid var(--ds-color-border);
    border-radius: 6px;
    background: var(--ds-color-input);
    color: var(--ds-color-text);
    font-size: 13px;
    font-weight: 400;
  }
  .status-row {
    align-items: center;
    font-size: 13px;
    color: var(--ds-color-text-muted);
  }
  .error-text {
    color: var(--ds-color-error);
  }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-variant-numeric: tabular-nums;
  }
  .workspace {
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
    gap: 12px;
    min-height: 0;
  }
  .preview-column {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }
  .canvas-box {
    flex: none;
    background: #14161a;
    border: 1px solid var(--ds-color-border);
    border-radius: 6px;
    overflow: hidden;
    aspect-ratio: 16 / 9;
  }
  .spike-canvas {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .summary-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    border: 1px solid var(--ds-color-border);
    border-radius: 6px;
    background: var(--ds-color-surface);
  }
  .summary-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
  }
  .summary-table th,
  .summary-table td {
    padding: 6px 8px;
    text-align: left;
    border-bottom: 1px solid var(--ds-color-border);
    vertical-align: top;
  }
  .summary-table th {
    position: sticky;
    top: 0;
    background: var(--ds-color-toolbar);
    color: var(--ds-color-text-muted);
    font-weight: 600;
  }
  .stages-cell {
    max-width: 300px;
    white-space: normal;
    word-break: break-word;
  }
  .report-json {
    margin: 0;
    padding: 12px;
    overflow: auto;
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    background: var(--ds-color-surface);
    border: 1px solid var(--ds-color-border);
    border-radius: 6px;
  }
</style>
