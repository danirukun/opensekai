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

  it('attributes timer drift blocks to the active stage and measures rAF gaps', () => {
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

  it('attributes synchronous stalls that end before the timer fires to the ended stage', () => {
    let time = 0;
    let nextTimerId = 1;
    const timers = new Map<number, () => void>();

    const meter = createStallMeter({
      now: () => time,
      requestFrame: () => 1,
      cancelFrame: () => {},
      scheduleTimer: cb => {
        const id = nextTimerId++;
        timers.set(id, cb);
        return id;
      },
      clearTimer: id => {
        timers.delete(id);
      },
    });

    const fireTimers = () => {
      for (const [id, cb] of [...timers]) {
        timers.delete(id);
        cb();
      }
    };

    meter.start();
    time = 4;
    fireTimers();

    meter.beginStage('parse');
    time += 80;
    meter.endStage('parse');

    time += 4;
    fireTimers();

    const result = meter.stop();
    expect(result.stages.parse?.maxBlockMs).toBeGreaterThanOrEqual(70);
    expect(result.stages.idle?.maxBlockMs ?? 0).toBeLessThan(70);
  });

  it('flushes a pending trailing rAF gap on stop after a final-stage stall', () => {
    let time = 0;
    const meter = createStallMeter({
      now: () => time,
      requestFrame: () => 1,
      cancelFrame: () => {},
      scheduleTimer: () => 1,
      clearTimer: () => {},
    });

    meter.start();
    meter.beginStage('install');
    time = 95;
    meter.endStage('install');

    const result = meter.stop();
    expect(result.maxRafGapMs).toBe(95);
    expect(result.rafGapsOver50Ms).toBe(1);
    expect(result.stages.install?.maxBlockMs).toBeGreaterThanOrEqual(90);
  });
});
