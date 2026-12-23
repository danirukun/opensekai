// Usage: node rest-shape.mjs <model.glb or model.vrm> ['<bounds JSON>']
// Without the second argument, the script reads the bounds from the library record with the same name (.json).
//
// It gives the rest shape of a GLB as three and the glTF rule give it, and compares it with the record bounds.
// For a skinned node, each vertex is sum(weight_k · jointWorld_k · inverseBind_k) · vertex.
// For a node without a skin, it is nodeWorld · vertex.
// It reads the vertex data, the joints, and the weights. The host does not (slice 1 contract, decision D2).
import { readFileSync } from 'node:fs';
const path = process.argv[2], b = readFileSync(path);
const jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8')), bin0 = 20 + jl + 8;
const mul = (a, c) => { const o = new Array(16).fill(0); for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) o[col * 4 + row] += a[k * 4 + row] * c[col * 4 + k]; return o; };
const local = n => {
  if (n.matrix) return n.matrix;
  const [tx, ty, tz] = n.translation ?? [0, 0, 0], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
};
const parent = new Map(); j.nodes.forEach((n, i) => (n.children ?? []).forEach(c => parent.set(c, i)));
const worlds = new Map();
const world = i => { if (!worlds.has(i)) { const p = parent.get(i); worlds.set(i, p === undefined ? local(j.nodes[i]) : mul(world(p), local(j.nodes[i]))); } return worlds.get(i); };
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const reader = index => {
  const a = j.accessors[index], v = j.bufferViews[a.bufferView], n = COUNT[a.type], size = SIZE[a.componentType];
  if (a.sparse) throw new Error('sparse accessor');
  const off = bin0 + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? n * size;
  const one = at => a.componentType === 5126 ? b.readFloatLE(at) : a.componentType === 5121 ? b.readUInt8(at) / (a.normalized ? 255 : 1) : a.componentType === 5123 ? b.readUInt16LE(at) / (a.normalized ? 65535 : 1) : a.componentType === 5125 ? b.readUInt32LE(at) : NaN;
  return { count: a.count, get: k => Array.from({ length: n }, (_, e) => one(off + k * stride + e * size)) };
};
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
let vertices = 0, skinnedPrimitives = 0, plainPrimitives = 0;
const inScene = new Set(); const mark = i => { inScene.add(i); (j.nodes[i].children ?? []).forEach(mark); };
j.scenes[j.scene ?? 0].nodes.forEach(mark);
for (const index of inScene) {
  const n = j.nodes[index]; if (n.mesh === undefined) continue;
  let joint = null;
  if (n.skin !== undefined) { const skin = j.skins[n.skin], ibm = reader(skin.inverseBindMatrices); joint = skin.joints.map((node, k) => mul(world(node), ibm.get(k))); }
  for (const p of j.meshes[n.mesh].primitives) {
    const position = reader(p.attributes.POSITION);
    const joints = joint && reader(p.attributes.JOINTS_0), weights = joint && reader(p.attributes.WEIGHTS_0);
    joint ? skinnedPrimitives++ : plainPrimitives++;
    for (let k = 0; k < position.count; k++) {
      const [x, y, z] = position.get(k); let m;
      if (joint) {
        const js = joints.get(k), ws = weights.get(k), sum = ws.reduce((s, w) => s + w, 0) || 1; m = new Array(16).fill(0);
        for (let e = 0; e < 4; e++) if (ws[e] > 0) for (let c = 0; c < 16; c++) m[c] += joint[js[e]][c] * ws[e] / sum;
      } else m = world(index);
      for (let r = 0; r < 3; r++) { const q = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; lo[r] = Math.min(lo[r], q); hi[r] = Math.max(hi[r], q); }
    }
    vertices += position.count;
  }
}
const rec = process.argv[3] ? JSON.parse(process.argv[3]) : JSON.parse(readFileSync(path.replace(/\.(glb|vrm)$/, '.json'), 'utf8')).bounds;
const f = v => v.map(x => +x.toFixed(4));
console.log(path.split('/').pop().slice(0, 20), 'vertices', vertices, 'skinned primitives', skinnedPrimitives, 'other primitives', plainPrimitives);
console.log(' rest shape:    min', f(lo), 'max', f(hi), 'size', f(hi.map((v, r) => v - lo[r])));
console.log(' record bounds: min', f(rec.min), 'max', f(rec.max), 'size', f(rec.max.map((v, r) => v - rec.min[r])));
console.log(' largest difference', Math.max(...lo.map((v, r) => Math.abs(v - rec.min[r])), ...hi.map((v, r) => Math.abs(v - rec.max[r]))).toExponential(2));
