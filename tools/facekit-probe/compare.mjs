#!/usr/bin/env node
// Compares probe recordings of the same video frame by frame against a baseline recording.
// Usage: node compare.mjs baseline.jsonl other.jsonl [...]
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const load = (path) =>
  new Map(
    readFileSync(path, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((r) => Number.isInteger(r.frame))
      .map((r) => [r.frame, r]),
  );

const pct = (values, q) => {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

// Angle of R_a^T R_b in degrees: the rotation that takes one head pose to the other.
const angle = (a, b) => {
  let trace = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) trace += a[k][i] * b[k][i];
  return (Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180) / Math.PI;
};

const meanAbs = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
const maxAbs = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

const [basePath, ...others] = process.argv.slice(2);
if (!basePath || !others.length) {
  console.error('usage: node compare.mjs baseline.jsonl other.jsonl [...]');
  process.exit(1);
}
const base = load(basePath);
// A face counts only with a pose, as in the product adapter: FaceKit can keep an entry without one.
const tracked = (r) => Boolean(r?.face && r.rot);
const faceRate = (rows) => [...rows.values()].filter(tracked).length / rows.size;
const visionRate = (rows) => [...rows.values()].filter((r) => r.vision).length / rows.size;

const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : 'n/a');
console.log(`baseline ${basename(basePath)}: ${base.size} frames, face ${fmt(100 * faceRate(base), 1)}%, vision ${fmt(100 * visionRate(base), 0)}%`);
// `raw_*` is what the product adapter sends; `bs` and `rot` are FaceKit's smoothed copy.
console.log('recording | frames | face % | vision % | only base | only this | longest only run | raw bs mean | raw bs p95 | raw bs max p95 | raw rot° p50 | raw rot° p95 | raw rot° max | smooth rot° max');
for (const path of others) {
  const rows = load(path);
  const bs = [], bsMax = [], rot = [], smooth = [];
  let onlyBase = 0, onlyThis = 0, run = 0, longest = 0;
  for (const frame of new Set([...base.keys(), ...rows.keys()])) {
    const b = base.get(frame), r = rows.get(frame);
    if (!b || !r) continue;
    const inBase = tracked(b), inThis = tracked(r);
    if (inBase !== inThis) {
      if (inBase) onlyBase++; else onlyThis++;
      longest = Math.max(longest, ++run);
      continue;
    }
    run = 0;
    if (!inBase) continue;
    if (b.raw_bs?.length && b.raw_bs.length === r.raw_bs?.length) {
      bs.push(meanAbs(b.raw_bs, r.raw_bs));
      bsMax.push(maxAbs(b.raw_bs, r.raw_bs));
    }
    if (b.raw_rot && r.raw_rot) rot.push(angle(b.raw_rot, r.raw_rot));
    if (b.rot && r.rot) smooth.push(angle(b.rot, r.rot));
  }
  const mean = bs.reduce((s, v) => s + v, 0) / bs.length;
  console.log(
    [basename(path), rows.size, fmt(100 * faceRate(rows), 1), fmt(100 * visionRate(rows), 0), onlyBase, onlyThis, longest, fmt(mean, 4), fmt(pct(bs, 0.95), 4),
      fmt(pct(bsMax, 0.95), 3), fmt(pct(rot, 0.5)), fmt(pct(rot, 0.95)), fmt(pct(rot, 1)), fmt(pct(smooth, 1))].join(' | '),
  );
}
