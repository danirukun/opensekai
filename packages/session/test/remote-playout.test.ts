import { describe, expect, it } from 'vitest';
import type { Quat } from '@opensekai/contracts';
import { bufferDelayMs, EXTRAPOLATE_MS, JITTER_MAX_MS, JITTER_MIN_MS, playRemote, STALE_AFTER_MS, type RemotePoseFrame } from '../src/remote-playout';

const yaw = (degrees: number): Quat => [0, Math.sin(degrees * Math.PI / 360), 0, Math.cos(degrees * Math.PI / 360)];

function frame(seq: number, sendAtMs: number, arrivedAtMs: number, degrees: number, expression = 0): RemotePoseFrame {
  return {
    seq,
    sendAtMs,
    arrivedAtMs,
    bones: { head: { rotation: yaw(degrees), position: [0, degrees / 90, 0] } },
    expressions: { jawOpen: expression },
    root: { position: [degrees / 90, 0, 0], rotation: yaw(degrees) },
  };
}

describe('remote playout', () => {
  it('keeps the jitter delay inside 30 to 100 ms', () => {
    expect(bufferDelayMs([frame(1, 0, 0, 0)])).toBe(JITTER_MIN_MS);
    expect(bufferDelayMs([frame(1, 0, 0, 0), frame(2, 16, 16, 0)])).toBe(JITTER_MIN_MS);
    expect(bufferDelayMs([frame(1, 0, 0, 0), frame(2, 16, 96, 0)])).toBe(80);
    expect(bufferDelayMs([frame(1, 0, 0, 0), frame(2, 16, 400, 0)])).toBe(JITTER_MAX_MS);
  });

  it('holds the first pose in the buffer and does not show it early', () => {
    const early = playRemote([frame(1, 0, 1000, 0)], 1010, 0);
    expect(early.phase).toBe('buffer');
    const due = playRemote([frame(1, 0, 1000, 0)], 1000 + JITTER_MIN_MS, 0);
    expect(due.phase).toBe('show');
    if (due.phase === 'show') expect(due.pose.bones.head?.rotation[3]).toBeCloseTo(1, 6);
  });

  it('adds the host offset after the buffer and does not treat that wait as stale', () => {
    const offset = 500;
    const arrived = 1000;
    const waiting = playRemote([frame(1, 0, arrived, 10)], arrived + JITTER_MIN_MS + offset - 1, offset);
    expect(waiting.phase).toBe('buffer');
    const shown = playRemote([frame(1, 0, arrived, 10)], arrived + JITTER_MIN_MS + offset, offset);
    expect(shown.phase).toBe('show');
    const still = playRemote([frame(1, 0, arrived, 10)], arrived + offset + 500, offset);
    expect(still.phase).not.toBe('stale');
    const stale = playRemote([frame(1, 0, arrived, 10)], arrived + JITTER_MIN_MS + offset + STALE_AFTER_MS, offset);
    expect(stale.phase).toBe('stale');
  });

  it('interpolates a missing sequence and does not wait for it', () => {
    const poses = [frame(1, 0, 0, 0, 0), frame(3, 100, 100, 90, 1)];
    const shown = playRemote(poses, JITTER_MIN_MS + 50, 0);
    expect(shown.phase).toBe('show');
    if (shown.phase !== 'show') return;
    expect(shown.mode).toBe('interpolate');
    expect(shown.pose.bones.head?.rotation[1]).toBeCloseTo(Math.sin(Math.PI / 8), 5);
    expect(shown.pose.expressions.jawOpen).toBeCloseTo(0.5, 5);
    expect(shown.pose.bones.head?.position?.[1]).toBeCloseTo(0.5, 5);
  });

  it('extrapolates bones for 100 ms, holds expressions, then holds the last pose', () => {
    const poses = [frame(1, 0, 0, 0, 0.2), frame(2, 20, 20, 20, 0.8)];
    const moving = playRemote(poses, 20 + JITTER_MIN_MS + 40, 0);
    expect(moving.phase).toBe('show');
    if (moving.phase !== 'show') return;
    expect(moving.mode).toBe('extrapolate');
    expect(moving.pose.expressions.jawOpen).toBe(0.8);
    expect(moving.pose.bones.head?.rotation[1]).not.toBeCloseTo(yaw(20)[1], 5);
    const held = playRemote(poses, 20 + JITTER_MIN_MS + EXTRAPOLATE_MS + 20, 0);
    expect(held.phase).toBe('show');
    if (held.phase !== 'show') return;
    expect(held.mode).toBe('hold');
    expect(held.pose.bones.head?.rotation[1]).toBeCloseTo(yaw(20)[1], 5);
    expect(held.pose.expressions.jawOpen).toBe(0.8);
  });

  it('stays in the buffer when arrival is Unix time and the clock is the session clock', () => {
    const sessionNow = 800_000
    const stuck = playRemote([frame(1, 1_200, 1_700_000_000_000, 0)], sessionNow + 5_000, 0)
    expect(stuck.phase).toBe('buffer')
    const shown = playRemote([frame(1, 1_200, sessionNow, 0)], sessionNow + JITTER_MIN_MS, 0)
    expect(shown.phase).toBe('show')
  })

  it('rejects a negative offset', () => {
    expect(() => playRemote([frame(1, 0, 0, 0)], 0, -1)).toThrow(RangeError);
  });
});
