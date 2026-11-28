export interface WireBounds {
 x: number;
 y: number;
 width: number;
 height: number;
}

const NUMBER_RE = /-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;

// Tight bounding box of an SVG path made of absolute coordinate pairs (M, C, L).
// Cubic Beziers stay inside the convex hull of their endpoints and control points,
// so expanding that hull by `pad` encloses both the visible stroke and the wider hit stroke.
export function wireBounds(path: string, pad = 16): WireBounds | null {
 if (!path) return null;
 let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
 let index = 0;
 NUMBER_RE.lastIndex = 0;
 for (let match = NUMBER_RE.exec(path); match !== null; match = NUMBER_RE.exec(path)) {
  const value = Number(match[0]);
  if (!Number.isFinite(value)) return null;
  if ((index & 1) === 0) {
   if (value < minX) minX = value;
   if (value > maxX) maxX = value;
  } else {
   if (value < minY) minY = value;
   if (value > maxY) maxY = value;
  }
  index++;
 }
 if (index < 2) return null;
 const x = Math.floor(minX) - pad;
 const y = Math.floor(minY) - pad;
 const width = Math.max(1, Math.ceil(maxX) - x + pad);
 const height = Math.max(1, Math.ceil(maxY) - y + pad);
 return { x, y, width, height };
}
