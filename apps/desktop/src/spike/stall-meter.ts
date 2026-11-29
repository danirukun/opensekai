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
        {
          durationMs: round1(value.durationMs),
          maxBlockMs: value.maxBlockMs === null ? null : round1(value.maxBlockMs),
        },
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
  const stageStack: string[] = [];
  let lastEndedStage: string | null = null;
  let lastEndedAt = 0;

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

  const stageForTimerDrift = (now: number): string => {
    if (activeStage !== 'idle') return activeStage;
    if (lastEndedStage !== null && lastEndedAt >= lastTimerAt) return lastEndedStage;
    return 'idle';
  };

  const onTimer = () => {
    if (!running) return;
    const now = clock.now();
    const drift = Math.max(0, now - lastTimerAt - TIMER_INTERVAL_MS);
    if (drift >= LONG_BLOCK_RECORD_THRESHOLD_MS) {
      pushBlock(stageForTimerDrift(now), drift, now - startedAt);
    }
    lastEndedStage = null;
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
      stageStack.push(activeStage);
      activeStage = name;
      ensureStage(name);
      stageStarts.set(name, clock.now());
    },
    endStage(name: string) {
      const now = clock.now();
      const start = stageStarts.get(name);
      if (start !== undefined) {
        const stat = ensureStage(name);
        stat.durationMs += Math.max(0, now - start);
        stageStarts.delete(name);
      }
      lastEndedStage = name;
      lastEndedAt = now;
      if (activeStage === name) {
        const parent = stageStack.pop();
        activeStage = parent ?? 'idle';
      }
    },
    recordBlock(stage: string, durationMs: number) {
      pushBlock(stage, Math.max(0, durationMs), Math.max(0, clock.now() - startedAt));
    },
    stop(): StallSummary {
      if (running) {
        const now = clock.now();
        if (lastRafAt !== null) {
          const trailingRafGap = Math.max(0, now - lastRafAt);
          if (trailingRafGap > 0) rafGaps.push(trailingRafGap);
        }
        const drift = Math.max(0, now - lastTimerAt - TIMER_INTERVAL_MS);
        if (drift >= LONG_BLOCK_RECORD_THRESHOLD_MS) {
          pushBlock(stageForTimerDrift(now), drift, now - startedAt);
        }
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
