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
  readonly maxBlockMs: number | null;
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