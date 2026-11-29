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
    worker.onmessageerror = () => {
      cleanup();
      reject(new Error('Preview worker message error'));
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

function workerChecklistPass(options: ProbeRunOptions, primary: WorkerDone, webgl2FallbackOk: boolean): boolean {
  if (options.mode === 'auto') {
    return (
      primary.webgpuInitOk
      && primary.renderOk
      && primary.resizeOk
      && primary.disposeRecreateOk
      && webgl2FallbackOk
    );
  }
  return primary.renderOk && primary.resizeOk && primary.disposeRecreateOk;
}

function workerFailureDetail(
  options: ProbeRunOptions,
  primary: WorkerDone,
  webgl2FallbackOk: boolean,
  caughtError: string | null,
): string {
  const parts: string[] = [];
  if (caughtError) parts.push(caughtError);
  if (primary.error) parts.push(primary.error);
  if (options.mode === 'auto') {
    if (!primary.webgpuInitOk) parts.push('WebGPU init failed');
    if (!primary.renderOk) parts.push('Render failed');
    if (!primary.resizeOk) parts.push('Resize verification failed');
    if (!primary.disposeRecreateOk) parts.push('Dispose/recreate verification failed');
    if (!webgl2FallbackOk) parts.push('WebGL2 OffscreenCanvas fallback failed');
  } else {
    if (!primary.renderOk) parts.push('Render failed');
    if (!primary.resizeOk) parts.push('Resize verification failed');
    if (!primary.disposeRecreateOk) parts.push('Dispose/recreate verification failed');
  }
  return parts.length ? parts.join('; ') : 'Worker probe checklist failed';
}

export async function runWorkerProbe(options: ProbeRunOptions): Promise<SpikeRunReport> {
  const startedAt = performance.now();
  const meter = createStallMeter();
  meter.start();

  try {
    meter.beginStage('prepare');
    const primary = await executeOnOffscreenCanvas(options.canvas, options, options.mode, true);
    meter.endStage('prepare');

    const stalls = meter.stop();
    const totalMs = Math.round((performance.now() - startedAt) * 10) / 10;

    let webgl2FallbackOk = primary.backend === 'webgl2' && primary.renderOk;
    let fallbackError: string | null = null;
    if (options.mode === 'auto') {
      options.onProgress?.('Probe B: verifying WebGL 2 fallback on OffscreenCanvas…');
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = 320;
      fallbackCanvas.height = 180;
      try {
        const fallback = await executeOnOffscreenCanvas(fallbackCanvas, options, 'force-webgl2', false);
        webgl2FallbackOk = fallback.ok && fallback.backend === 'webgl2';
        if (!webgl2FallbackOk) {
          fallbackError = fallback.error ?? 'WebGL2 fallback probe returned fail';
        }
      } catch (error) {
        webgl2FallbackOk = false;
        fallbackError = error instanceof Error ? error.message : String(error);
      }
    }

    const pass = workerChecklistPass(options, primary, webgl2FallbackOk);
    const status = pass ? 'pass' : 'fail';
    const error = status === 'fail'
      ? workerFailureDetail(options, primary, webgl2FallbackOk, fallbackError)
      : null;

    const stability: WorkerStabilityReport = {
      webgpuInitOk: primary.webgpuInitOk,
      renderOk: primary.renderOk,
      resizeOk: primary.resizeOk,
      disposeRecreateOk: primary.disposeRecreateOk,
      webgl2FallbackOk,
      pipelineErrors: primary.pipelineErrors,
      failureReason: error ?? primary.error,
    };

    return {
      track: 'probe-b',
      status,
      error,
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
      totalMs,
      stalls: {
        ...stalls,
        stages: {
          ...stalls.stages,
          workerFetch: { durationMs: primary.workerStagesMs.fetch, maxBlockMs: null },
          workerParse: { durationMs: primary.workerStagesMs.parse, maxBlockMs: null },
          workerPrepare: { durationMs: primary.workerStagesMs.prepare, maxBlockMs: null },
          workerInstall: { durationMs: primary.workerStagesMs.install, maxBlockMs: null },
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
