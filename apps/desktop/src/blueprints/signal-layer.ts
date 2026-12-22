import type { PortType } from '@opensekai/contracts';

export interface SignalPoint {
 x: number;
 y: number;
}

export interface SamplePoint extends SignalPoint {
 s: number;
}

export interface SampledCurve {
 points: readonly SamplePoint[];
 length: number;
 minX: number;
 minY: number;
 maxX: number;
 maxY: number;
}

export interface SignalWireInput {
 id: string;
 source: string;
 target: string;
 kind: PortType;
 start: SignalPoint;
 end: SignalPoint;
 isLoop?: boolean;
}

export interface CanvasTransform {
 x: number;
 y: number;
 k: number;
}

export interface ViewportSize {
 width: number;
 height: number;
}

export interface SignalLayer {
 readonly element: HTMLCanvasElement;
 setWire(wire: SignalWireInput): void;
 removeWire(id: string): void;
 clear(): void;
 setEnabled(enabled: boolean): void;
 syncTransform(transform: CanvasTransform): void;
 destroy(): void;
}

export const FLOW_SIGNAL_SPEED = 200;
export const FLOW_SIGNAL_SPACING = 180;
export const DATA_SIGNAL_SPEED = 135;
export const DATA_SIGNAL_SPACING = 220;

const CURVATURE = 0.3;
const LOOP_SIZE = 120;
const TAU = Math.PI * 2;
const TRAIL_STEPS = 4;

const evalCubic = (
 p0x: number, p0y: number,
 p1x: number, p1y: number,
 p2x: number, p2y: number,
 p3x: number, p3y: number,
 t: number,
): SignalPoint => {
 const u = 1 - t;
 const uu = u * u;
 const tt = t * t;
 const uuu = uu * u;
 const ttt = tt * t;
 return {
  x: uuu * p0x + 3 * uu * t * p1x + 3 * u * tt * p2x + ttt * p3x,
  y: uuu * p0y + 3 * uu * t * p1y + 3 * u * tt * p2y + ttt * p3y,
 };
};

// Matches rete-render-utils classicConnectionPath and loopConnectionPath so signals track the rendered SVG wire.
export function sampleWireCurve(start: SignalPoint, end: SignalPoint, isLoop = false, segments = 16): SampledCurve {
 const steps = Math.max(2, segments);
 const raw: SignalPoint[] = [];
 if (isLoop) {
  const dir = end.y > start.y ? 1 : -1;
  const scale = LOOP_SIZE + Math.abs(start.x - end.x) / (LOOP_SIZE / 2);
  const midX = (start.x + end.x) / 2;
  const midY = start.y - dir * scale;
  const vertical = (end.y - start.y) * CURVATURE;
  const half = Math.max(2, Math.ceil(steps / 2));
  for (let i = 0; i <= half; i++) {
   raw.push(evalCubic(start.x, start.y, start.x + scale, start.y, start.x + scale, midY - vertical, midX, midY, i / half));
  }
  for (let i = 1; i <= half; i++) {
   raw.push(evalCubic(midX, midY, end.x - scale, midY + vertical, end.x - scale, end.y, end.x, end.y, i / half));
  }
 } else {
  const vertical = Math.abs(start.y - end.y);
  const spread = Math.max(vertical / 2, Math.abs(end.x - start.x)) * CURVATURE;
  const hx1 = start.x + spread;
  const hx2 = end.x - spread;
  for (let i = 0; i <= steps; i++) {
   raw.push(evalCubic(start.x, start.y, hx1, start.y, hx2, end.y, end.x, end.y, i / steps));
  }
 }

 const points: SamplePoint[] = [];
 let total = 0;
 let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
 for (let i = 0; i < raw.length; i++) {
  const pt = raw[i]!;
  if (i > 0) {
   const prev = raw[i - 1]!;
   total += Math.hypot(pt.x - prev.x, pt.y - prev.y);
  }
  if (pt.x < minX) minX = pt.x;
  if (pt.x > maxX) maxX = pt.x;
  if (pt.y < minY) minY = pt.y;
  if (pt.y > maxY) maxY = pt.y;
  points.push({ x: pt.x, y: pt.y, s: total });
 }
 return { points, length: total, minX, minY, maxX, maxY };
}

export function pointAtDistance(curve: SampledCurve, distance: number): SignalPoint {
 const { points, length } = curve;
 if (points.length === 0) return { x: 0, y: 0 };
 if (distance <= 0 || length <= 0) return { x: points[0]!.x, y: points[0]!.y };
 if (distance >= length) {
  const last = points[points.length - 1]!;
  return { x: last.x, y: last.y };
 }
 let lo = 0;
 let hi = points.length - 1;
 while (lo + 1 < hi) {
  const mid = (lo + hi) >> 1;
  if (points[mid]!.s <= distance) lo = mid; else hi = mid;
 }
 const a = points[lo]!;
 const b = points[hi]!;
 const span = b.s - a.s;
 const t = span > 0 ? (distance - a.s) / span : 0;
 return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export interface OffsetWire {
 id: string;
 source: string;
 target: string;
 kind: PortType;
 length: number;
}

// Arrival distance at each wire's source node so pulses cascade seamlessly across chains.
// Flow and data edges are relaxed separately because they travel at different speeds.
export function computeSignalOffsets(wires: readonly OffsetWire[]): Map<string, number> {
 const offsets = new Map<string, number>();
 const relaxGroup = (group: readonly OffsetWire[]) => {
  if (group.length === 0) return;
  const outgoing = new Map<string, OffsetWire[]>();
  const nodes = new Set<string>();
  const inDegree = new Map<string, number>();
  for (const wire of group) {
   nodes.add(wire.source);
   nodes.add(wire.target);
   let list = outgoing.get(wire.source);
   if (!list) { list = []; outgoing.set(wire.source, list); }
   list.push(wire);
   inDegree.set(wire.target, (inDegree.get(wire.target) ?? 0) + 1);
  }
  const state = new Map<string, 'open' | 'done'>();
  const acyclic: OffsetWire[] = [];
  const visit = (id: string) => {
   state.set(id, 'open');
   for (const wire of outgoing.get(id) ?? []) {
    if (state.get(wire.target) === 'open') continue;
    acyclic.push(wire);
    if (!state.has(wire.target)) visit(wire.target);
   }
   state.set(id, 'done');
  };
  const roots = [...nodes].filter(id => (inDegree.get(id) ?? 0) === 0);
  for (const id of roots) if (!state.has(id)) visit(id);
  for (const id of nodes) if (!state.has(id)) visit(id);

  const arrival = new Map<string, number>();
  for (const id of nodes) arrival.set(id, 0);
  for (let round = 0; round < nodes.size; round++) {
   let changed = false;
   for (const wire of acyclic) {
    const next = (arrival.get(wire.source) ?? 0) + wire.length;
    if (next > (arrival.get(wire.target) ?? 0)) {
     arrival.set(wire.target, next);
     changed = true;
    }
   }
   if (!changed) break;
  }
  for (const wire of group) offsets.set(wire.id, arrival.get(wire.source) ?? 0);
 };

 relaxGroup(wires.filter(wire => wire.kind === 'flow'));
 relaxGroup(wires.filter(wire => wire.kind !== 'flow'));
 return offsets;
}

export function signalPulses(length: number, timeSec: number, offset: number, speed: number, spacing: number): number[] {
 if (length < 8 || spacing <= 0 || speed <= 0) return [];
 const phase = (((timeSec * speed - offset) % spacing) + spacing) % spacing;
 const result: number[] = [];
 for (let d = phase; d <= length; d += spacing) result.push(d);
 return result;
}

export function wireIntersectsViewport(curve: SampledCurve, transform: CanvasTransform, viewport: ViewportSize, pad = 16): boolean {
 if (viewport.width <= 0 || viewport.height <= 0) return false;
 const k = transform.k || 1;
 const left = curve.minX * k + transform.x;
 const right = curve.maxX * k + transform.x;
 const top = curve.minY * k + transform.y;
 const bottom = curve.maxY * k + transform.y;
 return right >= -pad && left <= viewport.width + pad && bottom >= -pad && top <= viewport.height + pad;
}

const DARK_COLORS: Record<string, string> = {
 flow: '#c9baff',
 number: '#7da8dc',
 boolean: '#dca453',
 vector3: '#b093dc',
 integer: '#56c2c0',
 string: '#e08496',
 color: '#83e7ff',
};

const LIGHT_COLORS: Record<string, string> = {
 flow: '#5b47b8',
 number: '#3c689c',
 boolean: '#a36d1f',
 vector3: '#6f539e',
 integer: '#237e7c',
 string: '#a84a5e',
 color: '#1f7c99',
};

const baseKind = (kind: PortType) => (kind.endsWith('[]') ? kind.slice(0, -2) : kind);

const signalColor = (kind: PortType, dark: boolean) => {
 const palette = dark ? DARK_COLORS : LIGHT_COLORS;
 return palette[baseKind(kind)] ?? palette.flow!;
};

interface StoredWire {
 id: string;
 source: string;
 target: string;
 kind: PortType;
 startX: number;
 startY: number;
 endX: number;
 endY: number;
 isLoop: boolean;
 curve: SampledCurve;
}

export function createSignalLayer(container: HTMLElement, holder: HTMLElement, getTransform: () => CanvasTransform): SignalLayer {
 const doc = holder.ownerDocument;
 const win = doc.defaultView ?? globalThis;
 const canvas = doc.createElement('canvas');
 canvas.className = 'bp-signals';
 canvas.setAttribute('aria-hidden', 'true');
 holder.appendChild(canvas);

 const ctx = canvas.getContext('2d');
 const wires = new Map<string, StoredWire>();
 let offsets = new Map<string, number>();
 let offsetsDirty = false;
 let enabled = true;
 let destroyed = false;
 let rafId: number | null = null;
 let width = 0;
 let height = 0;
 let dpr = 1;
 let lastTransform: CanvasTransform = { x: 0, y: 0, k: 1 };

 const reducedMedia = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
 let reducedMotion = reducedMedia?.matches ?? false;

 const shouldAnimate = () =>
  !destroyed && enabled && !reducedMotion && !doc.hidden && wires.size > 0 && width > 0 && height > 0 && ctx !== null;

 const applyInverseTransform = (transform: CanvasTransform) => {
  lastTransform = { x: transform.x, y: transform.y, k: transform.k };
  const k = transform.k || 1;
  canvas.style.transform = `translate(${-transform.x / k}px, ${-transform.y / k}px) scale(${1 / k})`;
 };

 const syncSize = () => {
  const nextW = Math.max(0, Math.round(container.clientWidth));
  const nextH = Math.max(0, Math.round(container.clientHeight));
  const nextDpr = Math.min(2, typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0 ? win.devicePixelRatio : 1);
  if (nextW === width && nextH === height && nextDpr === dpr) return;
  width = nextW;
  height = nextH;
  dpr = nextDpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  applyInverseTransform(getTransform());
 };

 const clearCanvas = () => {
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
 };

 const draw = (nowMs: number) => {
  if (!ctx || width <= 0 || height <= 0) return;
  const current = getTransform();
  if (current.x !== lastTransform.x || current.y !== lastTransform.y || current.k !== lastTransform.k) {
   applyInverseTransform(current);
  }
  if (offsetsDirty) {
   offsets = computeSignalOffsets([...wires.values()].map(w => ({ id: w.id, source: w.source, target: w.target, kind: w.kind, length: w.curve.length })));
   offsetsDirty = false;
  }
  const transform = lastTransform;
  const k = transform.k || 1;
  const tx = transform.x;
  const ty = transform.y;
  const timeSec = nowMs / 1000;
  const dark = doc.documentElement?.dataset?.theme === 'dark';
  const flowHeadColor = dark ? '#ffffff' : '#00017f';
  const viewport = { width, height };

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';

  for (const wire of wires.values()) {
   const { curve } = wire;
   if (curve.length < 8) continue;
   if (!wireIntersectsViewport(curve, transform, viewport, 24)) continue;

   const isFlow = wire.kind === 'flow';
   const speed = isFlow ? FLOW_SIGNAL_SPEED : DATA_SIGNAL_SPEED;
   const spacing = isFlow ? FLOW_SIGNAL_SPACING : DATA_SIGNAL_SPACING;
   const pulses = signalPulses(curve.length, timeSec, offsets.get(wire.id) ?? 0, speed, spacing);
   if (pulses.length === 0) continue;

   const color = signalColor(wire.kind, dark);
   const minTailScreen = isFlow ? 14 : 9;
   const baseTail = isFlow ? 34 : 22;
   const tailCanvas = Math.min(Math.max(baseTail, minTailScreen / k), curve.length * 0.45);
   const fadeDist = Math.min(18, curve.length * 0.2);
   const strokeWidth = isFlow ? Math.max(1.8, Math.min(3.4, 2.4 * k)) : Math.max(1.4, Math.min(2.6, 1.9 * k));
   const headRadius = isFlow ? Math.max(1.9, Math.min(3.8, 2.8 * k)) : Math.max(1.4, Math.min(2.8, 2.1 * k));
   const baseAlpha = isFlow ? 0.92 : 0.72;

   for (const headDist of pulses) {
    const edgeFade = fadeDist > 0 ? Math.min(1, headDist / fadeDist, (curve.length - headDist) / fadeDist) : 1;
    if (edgeFade <= 0.02) continue;
    const tailStart = Math.max(0, headDist - tailCanvas);
    const span = headDist - tailStart;

    if (span > 1) {
     ctx.strokeStyle = color;
     ctx.lineWidth = strokeWidth;
     for (let step = 0; step < TRAIL_STEPS; step++) {
      const d0 = tailStart + (span * step) / TRAIL_STEPS;
      const d1 = tailStart + (span * (step + 1)) / TRAIL_STEPS;
      const p0 = pointAtDistance(curve, d0);
      const p1 = pointAtDistance(curve, d1);
      const frac = (step + 1) / TRAIL_STEPS;
      ctx.globalAlpha = baseAlpha * edgeFade * frac * frac;
      ctx.beginPath();
      ctx.moveTo(p0.x * k + tx, p0.y * k + ty);
      ctx.lineTo(p1.x * k + tx, p1.y * k + ty);
      ctx.stroke();
     }
    }

    const head = pointAtDistance(curve, headDist);
    const hx = head.x * k + tx;
    const hy = head.y * k + ty;

    ctx.globalAlpha = (isFlow ? 0.34 : 0.22) * edgeFade;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(hx, hy, headRadius * (isFlow ? 1.9 : 1.7), 0, TAU);
    ctx.fill();

    ctx.globalAlpha = (isFlow ? 0.98 : 0.88) * edgeFade;
    ctx.fillStyle = isFlow ? flowHeadColor : color;
    ctx.beginPath();
    ctx.arc(hx, hy, headRadius, 0, TAU);
    ctx.fill();
   }
  }
  ctx.globalAlpha = 1;
 };

 const stop = () => {
  if (rafId !== null) {
   win.cancelAnimationFrame(rafId);
   rafId = null;
  }
 };

 const tick = (nowMs: number) => {
  rafId = null;
  if (!shouldAnimate()) { clearCanvas(); return; }
  draw(nowMs);
  rafId = win.requestAnimationFrame(tick);
 };

 const ensureLoop = () => {
  if (shouldAnimate()) {
   if (rafId === null) rafId = win.requestAnimationFrame(tick);
  } else {
   stop();
   clearCanvas();
  }
 };

 const onReducedMotion = (event: MediaQueryListEvent) => {
  reducedMotion = event.matches;
  ensureLoop();
 };
 const onVisibility = () => { ensureLoop(); };

 reducedMedia?.addEventListener?.('change', onReducedMotion);
 doc.addEventListener('visibilitychange', onVisibility);

 const resizeObserver = typeof win.ResizeObserver === 'function'
  ? new win.ResizeObserver(() => { syncSize(); ensureLoop(); if (shouldAnimate()) draw(performance.now()); })
  : null;
 resizeObserver?.observe(container);
 syncSize();

 return {
  element: canvas,
  setWire(wire) {
   const prev = wires.get(wire.id);
   if (
    prev &&
    prev.source === wire.source &&
    prev.target === wire.target &&
    prev.kind === wire.kind &&
    prev.isLoop === Boolean(wire.isLoop) &&
    prev.startX === wire.start.x &&
    prev.startY === wire.start.y &&
    prev.endX === wire.end.x &&
    prev.endY === wire.end.y
   ) {
    return;
   }
   const curve = sampleWireCurve(wire.start, wire.end, Boolean(wire.isLoop));
   wires.set(wire.id, {
    id: wire.id,
    source: wire.source,
    target: wire.target,
    kind: wire.kind,
    startX: wire.start.x,
    startY: wire.start.y,
    endX: wire.end.x,
    endY: wire.end.y,
    isLoop: Boolean(wire.isLoop),
    curve,
   });
   offsetsDirty = true;
   ensureLoop();
  },
  removeWire(id) {
   if (!wires.delete(id)) return;
   offsetsDirty = true;
   ensureLoop();
  },
  clear() {
   if (wires.size === 0) return;
   wires.clear();
   offsets.clear();
   offsetsDirty = false;
   ensureLoop();
  },
  setEnabled(next) {
   if (enabled === next) return;
   enabled = next;
   ensureLoop();
  },
  syncTransform(transform) {
   applyInverseTransform(transform);
   if (shouldAnimate()) draw(performance.now());
  },
  destroy() {
   destroyed = true;
   stop();
   resizeObserver?.disconnect();
   reducedMedia?.removeEventListener?.('change', onReducedMotion);
   doc.removeEventListener('visibilitychange', onVisibility);
   wires.clear();
   offsets.clear();
   canvas.remove();
  },
 };
}
