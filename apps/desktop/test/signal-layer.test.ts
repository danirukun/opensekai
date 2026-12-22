import { describe, expect, it, vi } from 'vitest';
import {
 computeSignalOffsets,
 createSignalLayer,
 DATA_SIGNAL_SPACING,
 DATA_SIGNAL_SPEED,
 FLOW_SIGNAL_SPACING,
 FLOW_SIGNAL_SPEED,
 pointAtDistance,
 sampleWireCurve,
 signalPulses,
 wireIntersectsViewport,
} from '../src/blueprints/signal-layer';

describe('signal-layer geometry and phase math', () => {
 it('samples a cubic Bezier curve from start to end with monotonic arc length', () => {
  const curve = sampleWireCurve({ x: 10, y: 20 }, { x: 210, y: 120 });
  expect(curve.points[0]).toEqual({ x: 10, y: 20, s: 0 });
  const end = curve.points[curve.points.length - 1]!;
  expect(end.x).toBeCloseTo(210, 6);
  expect(end.y).toBeCloseTo(120, 6);
  expect(curve.length).toBeGreaterThan(Math.hypot(200, 100));
  for (let i = 1; i < curve.points.length; i++) {
   expect(curve.points[i]!.s).toBeGreaterThanOrEqual(curve.points[i - 1]!.s);
  }
  expect(pointAtDistance(curve, 0)).toEqual({ x: 10, y: 20 });
  expect(pointAtDistance(curve, curve.length).x).toBeCloseTo(210, 6);
  const mid = pointAtDistance(curve, curve.length / 2);
  expect(mid.x).toBeCloseTo(110, 1);
  expect(mid.y).toBeCloseTo(70, 1);
 });

 it('samples loop curves cleanly from start to end', () => {
  const curve = sampleWireCurve({ x: 100, y: 50 }, { x: 100, y: 80 }, true);
  expect(curve.points[0]).toEqual({ x: 100, y: 50, s: 0 });
  const end = curve.points[curve.points.length - 1]!;
  expect(end.x).toBeCloseTo(100, 6);
  expect(end.y).toBeCloseTo(80, 6);
  expect(curve.length).toBeGreaterThan(200);
 });

 it('cascades signal arrival offsets downstream along chains and tolerates cycles', () => {
  const offsets = computeSignalOffsets([
   { id: 'f1', source: 'a', target: 'b', kind: 'flow', length: 120 },
   { id: 'f2', source: 'b', target: 'c', kind: 'flow', length: 80 },
   { id: 'f3', source: 'c', target: 'a', kind: 'flow', length: 90 },
   { id: 'd1', source: 'v1', target: 'mul', kind: 'number', length: 150 },
   { id: 'd2', source: 'mul', target: 'b', kind: 'number', length: 100 },
  ]);
  expect(offsets.get('f1')).toBe(0);
  expect(offsets.get('f2')).toBe(120);
  expect(offsets.get('f3')).toBe(200);
  // Data edges relax independently of flow edges.
  expect(offsets.get('d1')).toBe(0);
  expect(offsets.get('d2')).toBe(150);
 });

 it('hands off a pulse cleanly from one wire end to the next wire start', () => {
  const t = 120 / FLOW_SIGNAL_SPEED;
  const onFirst = signalPulses(120, t, 0, FLOW_SIGNAL_SPEED, FLOW_SIGNAL_SPACING);
  const onSecond = signalPulses(200, t, 120, FLOW_SIGNAL_SPEED, FLOW_SIGNAL_SPACING);
  expect(onFirst).toEqual([120]);
  expect(onSecond[0]).toBeCloseTo(0, 6);
  expect(signalPulses(4, 1, 0, DATA_SIGNAL_SPEED, DATA_SIGNAL_SPACING)).toEqual([]);
 });

 it('culls wires outside the transformed viewport', () => {
  const curve = sampleWireCurve({ x: 100, y: 100 }, { x: 300, y: 200 });
  expect(wireIntersectsViewport(curve, { x: 0, y: 0, k: 1 }, { width: 800, height: 600 })).toBe(true);
  expect(wireIntersectsViewport(curve, { x: -500, y: 0, k: 1 }, { width: 800, height: 600 })).toBe(false);
  expect(wireIntersectsViewport(curve, { x: 0, y: 0, k: 0.5 }, { width: 100, height: 100 })).toBe(true);
  expect(wireIntersectsViewport(curve, { x: 0, y: 0, k: 1 }, { width: 0, height: 0 })).toBe(false);
 });

 it('does not animate and clears the canvas when disabled, then resumes when enabled', () => {
  const clearRect = vi.fn();
  const ctx = {
   setTransform: vi.fn(),
   clearRect,
   beginPath: vi.fn(),
   moveTo: vi.fn(),
   lineTo: vi.fn(),
   stroke: vi.fn(),
   arc: vi.fn(),
   fill: vi.fn(),
   lineCap: 'round',
   strokeStyle: '',
   fillStyle: '',
   lineWidth: 1,
   globalAlpha: 1,
  };
  let nextId = 1;
  const scheduled = new Map<number, FrameRequestCallback>();
  const cancelAnimationFrame = vi.fn((id: number) => { scheduled.delete(id); });
  const requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
   const id = nextId++;
   scheduled.set(id, cb);
   return id;
  });
  const canvas = {
   className: '',
   width: 0,
   height: 0,
   style: {} as Record<string, string>,
   setAttribute: vi.fn(),
   getContext: vi.fn(() => ctx),
   remove: vi.fn(),
  };
  const doc = {
   hidden: false,
   documentElement: { dataset: { theme: 'dark' } },
   defaultView: { devicePixelRatio: 1, requestAnimationFrame, cancelAnimationFrame },
   createElement: vi.fn(() => canvas),
   addEventListener: vi.fn(),
   removeEventListener: vi.fn(),
  };
  const container = { clientWidth: 800, clientHeight: 600 } as unknown as HTMLElement;
  const holder = { ownerDocument: doc, appendChild: vi.fn() } as unknown as HTMLElement;

  const layer = createSignalLayer(container, holder, () => ({ x: 0, y: 0, k: 1 }));
  layer.setEnabled(false);
  layer.setWire({ id: 'w1', source: 'a', target: 'b', kind: 'flow', start: { x: 0, y: 0 }, end: { x: 200, y: 0 } });
  expect(requestAnimationFrame).not.toHaveBeenCalled();

  layer.setEnabled(true);
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
  expect(scheduled.size).toBe(1);

  clearRect.mockClear();
  layer.setEnabled(false);
  expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
  expect(scheduled.size).toBe(0);
  expect(clearRect).toHaveBeenCalledTimes(1);

  layer.destroy();
 });
});
