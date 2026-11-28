import { blueprintPorts, type BlueprintConnection, type BlueprintNode } from '@opensekai/contracts';

export interface LayoutSize { width: number; height: number }
type Point = { x: number; y: number };
export const DEFAULT_NODE_SIZE: LayoutSize = { width: 180, height: 100 };
const GAP_X = 80, DENSE_GAP_X = 120, DENSE_WIRE_THRESHOLD = 10;
const GAP_Y = 40, STACK_FLOW_GAP_Y = 56, GAP_GROUP = 80;
const LANE_HEIGHT = 28, LANE_GAP_Y = 16;
const MAX_FLOW_COLUMNS = 6, MAX_PURE_FLOW_STACK = 8;

const byIdCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byPosition = (a: BlueprintNode, b: BlueprintNode) => a.position.y - b.position.y || a.position.x - b.position.x || byIdCmp(a.id, b.id);

// Weakly connected groups, each in its current vertical order; the groups also keep that order.
function groups(nodes: readonly BlueprintNode[], wires: readonly BlueprintConnection[]): BlueprintNode[][] {
 const parent = new Map(nodes.map(node => [node.id, node.id] as const));
 const root = (id: string): string => { const up = parent.get(id)!; if (up === id) return id; const top = root(up); parent.set(id, top); return top; };
 for (const wire of wires) parent.set(root(wire.sourceNodeId), root(wire.targetNodeId));
 const sets = new Map<string, BlueprintNode[]>();
 for (const node of [...nodes].sort(byPosition)) { const key = root(node.id); sets.set(key, [...(sets.get(key) ?? []), node]); }
 return [...sets.values()];
}

// Removes back edges from directed edges via deterministic DFS so layering always terminates cleanly.
function acyclicEdges(order: readonly string[], edges: readonly [string, string][]): [string, string][] {
 const out = new Map<string, string[]>();
 for (const [from, to] of edges) out.set(from, [...(out.get(from) ?? []), to]);
 const state = new Map<string, 'open' | 'done'>();
 const kept: [string, string][] = [];
 const visit = (id: string) => {
  state.set(id, 'open');
  for (const next of out.get(id) ?? []) {
   if (state.get(next) === 'open') continue;
   kept.push([id, next]);
   if (!state.has(next)) visit(next);
  }
  state.set(id, 'done');
 };
 for (const id of order) if (!state.has(id)) visit(id);
 return kept;
}

interface FlowPlan {
 layer: Map<string, number>;
 stackRank: Map<string, number>;
 stackedFollows: Set<string>;
}

// Flow wires give layers by longest path; when a flow graph is wider than MAX_FLOW_COLUMNS,
// long 1-to-1 sequential runs stack vertically in columns so data wires do not cut across dozens of nodes.
function planFlowLayers(nodes: readonly BlueprintNode[], flow: readonly BlueprintConnection[], hasData: boolean): FlowPlan {
 const layer = new Map<string, number>();
 const stackRank = new Map<string, number>();
 const stackedFollows = new Set<string>();
 if (flow.length === 0) return { layer, stackRank, stackedFollows };

 const flowIds = new Set(flow.flatMap(wire => [wire.sourceNodeId, wire.targetNodeId]));
 const inDegRaw = new Map<string, number>();
 for (const wire of flow) inDegRaw.set(wire.targetNodeId, (inDegRaw.get(wire.targetNodeId) ?? 0) + 1);
 const starts = [...nodes]
  .filter(node => flowIds.has(node.id))
  .sort((a, b) => ((inDegRaw.get(a.id) ?? 0) === 0 ? 0 : 1) - ((inDegRaw.get(b.id) ?? 0) === 0 ? 0 : 1) || a.position.x - b.position.x || byPosition(a, b));
 const kept = acyclicEdges(starts.map(node => node.id), flow.map(wire => [wire.sourceNodeId, wire.targetNodeId]));

 const raw = new Map<string, number>(starts.map(node => [node.id, 0] as const));
 for (let changed = true, rounds = 0; changed && rounds <= starts.length; rounds++) {
  changed = false;
  for (const [from, to] of kept) {
   const next = raw.get(from)! + 1;
   if (next > raw.get(to)!) { raw.set(to, next); changed = true; }
  }
 }

 const span = Math.max(...raw.values()) - Math.min(...raw.values()) + 1;
 if (span <= MAX_FLOW_COLUMNS) return { layer: raw, stackRank, stackedFollows };

 const outMap = new Map<string, string[]>(), inMap = new Map<string, string[]>();
 for (const [from, to] of kept) {
  outMap.set(from, [...(outMap.get(from) ?? []), to]);
  inMap.set(to, [...(inMap.get(to) ?? []), from]);
 }

 // Trace maximal sequential runs (outFlow === 1 and inFlow === 1 along internal edges).
 const runHead = new Map<string, string>();
 const runs = new Map<string, string[]>();
 const topo = [...starts].sort((a, b) => raw.get(a.id)! - raw.get(b.id)! || byPosition(a, b));
 for (const node of topo) {
  if (runHead.has(node.id)) continue;
  const chain = [node.id];
  let cur = node.id;
  while (true) {
   const outs = outMap.get(cur) ?? [];
   if (outs.length !== 1) break;
   const next = outs[0]!;
   if ((inMap.get(next)?.length ?? 0) !== 1 || runHead.has(next)) break;
   chain.push(next);
   cur = next;
  }
  for (const id of chain) runHead.set(id, chain[0]!);
  runs.set(chain[0]!, chain);
 }

 // For pure flow graphs with no data feeders, wrap very tall runs into balanced vertical columns.
 const stepDelta = new Map<string, number>();
 for (const chain of runs.values()) {
  if (chain.length < 2) continue;
  const chunkLimit = !hasData && chain.length > MAX_PURE_FLOW_STACK
   ? Math.ceil(chain.length / Math.ceil(chain.length / MAX_PURE_FLOW_STACK))
   : chain.length;
  for (let i = 0; i < chain.length; i++) {
   const id = chain[i]!;
   stackRank.set(id, i);
   if (i > 0) {
    const wraps = i % chunkLimit === 0;
    stepDelta.set(id, wraps ? 1 : 0);
    if (!wraps) stackedFollows.add(id);
   }
  }
 }

 for (const node of starts) layer.set(node.id, 0);
 for (let changed = true, rounds = 0; changed && rounds <= starts.length; rounds++) {
  changed = false;
  for (const [from, to] of kept) {
   const delta = stepDelta.get(to) ?? 1;
   const next = layer.get(from)! + delta;
   if (next > layer.get(to)!) { layer.set(to, next); changed = true; }
  }
 }
 return { layer, stackRank, stackedFollows };
}

// Topological data layering: feeders sit as close left of their earliest consumer as possible,
// while sibling consumers of the same producer stay in the same column instead of drifting apart.
function assignDataLayers(nodes: readonly BlueprintNode[], data: readonly BlueprintConnection[], layer: Map<string, number>) {
 if (nodes.every(node => layer.has(node.id))) return;
 const inDeg = new Map<string, number>();
 for (const wire of data) inDeg.set(wire.targetNodeId, (inDeg.get(wire.targetNodeId) ?? 0) + 1);
 const order = [...nodes]
  .sort((a, b) => ((inDeg.get(a.id) ?? 0) === 0 ? 0 : 1) - ((inDeg.get(b.id) ?? 0) === 0 ? 0 : 1) || byPosition(a, b))
  .map(node => node.id);
 const kept = acyclicEdges(order, data.map(wire => [wire.sourceNodeId, wire.targetNodeId]));

 const fixed = new Set(layer.keys());
 const consumersOf = new Map<string, string[]>();
 const producersOf = new Map<string, string[]>();
 for (const [from, to] of kept) {
  consumersOf.set(from, [...(consumersOf.get(from) ?? []), to]);
  producersOf.set(to, [...(producersOf.get(to) ?? []), from]);
 }

 // 1. Pull data feeders left of fixed (flow) nodes by min(consumer) - 1.
 for (let changed = true, rounds = 0; changed && rounds <= nodes.length; rounds++) {
  changed = false;
  for (const node of nodes) {
   if (fixed.has(node.id)) continue;
   const knownConsumers = (consumersOf.get(node.id) ?? []).map(id => layer.get(id)).filter((v): v is number => v !== undefined);
   if (knownConsumers.length === 0) continue;
   const next = Math.min(...knownConsumers) - 1;
   const cur = layer.get(node.id);
   if (cur === undefined || next < cur) { layer.set(node.id, next); changed = true; }
  }
 }

 // 2. Place remaining pure-data nodes forward from sources (or right of already-layered producers).
 const remaining = nodes.filter(node => !layer.has(node.id));
 if (remaining.length > 0) {
  const remSet = new Set(remaining.map(node => node.id));
  for (const node of remaining) {
   const layeredProds = (producersOf.get(node.id) ?? []).map(id => layer.get(id)).filter((v): v is number => v !== undefined);
   if (layeredProds.length > 0) {
    layer.set(node.id, Math.max(...layeredProds) + 1);
   } else if ((producersOf.get(node.id) ?? []).every(id => !remSet.has(id))) {
    layer.set(node.id, 0);
   }
  }
  for (let changed = true, rounds = 0; changed && rounds <= remaining.length; rounds++) {
   changed = false;
   for (const [from, to] of kept) {
    if (!remSet.has(to)) continue;
    const fromLayer = layer.get(from);
    if (fromLayer === undefined) continue;
    const next = fromLayer + 1;
    const cur = layer.get(to);
    if (cur === undefined || next > cur) { layer.set(to, next); changed = true; }
   }
  }
  for (const node of remaining) if (!layer.has(node.id)) layer.set(node.id, 0);

  // Pull remaining sources rightward so they sit adjacent to their nearest consumer.
  for (let changed = true, rounds = 0; changed && rounds <= remaining.length; rounds++) {
   changed = false;
   for (const node of remaining) {
    const prods = producersOf.get(node.id) ?? [];
    if (prods.length > 0) continue;
    const cons = (consumersOf.get(node.id) ?? []).map(id => layer.get(id)).filter((v): v is number => v !== undefined);
    if (cons.length === 0) continue;
    const next = Math.min(...cons) - 1;
    if (next > layer.get(node.id)!) { layer.set(node.id, next); changed = true; }
   }
  }
 }
}

interface LayoutItem {
 id: string;
 real: boolean;
 height: number;
 flowStacked: boolean;
 stackRank: number | undefined;
}

// Positions for `nodes` in layers from left to right. The top-left corner of the set stays where it is.
export function formatLayout(nodes: readonly BlueprintNode[], connections: readonly BlueprintConnection[], sizes: ReadonlyMap<string, LayoutSize> = new Map()): Map<string, Point> {
 const result = new Map<string, Point>();
 if (nodes.length === 0) return result;
 const byId = new Map(nodes.map(node => [node.id, node] as const));
 const wires = connections.filter(wire => byId.has(wire.sourceNodeId) && byId.has(wire.targetNodeId) && wire.sourceNodeId !== wire.targetNodeId);
 const isFlow = (wire: BlueprintConnection) => blueprintPorts(byId.get(wire.sourceNodeId)!).outputs[wire.sourcePort] === 'flow';
 const size = (id: string) => sizes.get(id) ?? DEFAULT_NODE_SIZE;
 const origin = { x: Math.min(...nodes.map(node => node.position.x)), y: Math.min(...nodes.map(node => node.position.y)) };
 let top = origin.y;

 for (const group of groups(nodes, wires)) {
  const ids = new Set(group.map(node => node.id));
  const mine = wires.filter(wire => ids.has(wire.sourceNodeId));
  const flowWires = mine.filter(isFlow);
  const dataWires = mine.filter(wire => !isFlow(wire));
  const { layer, stackRank, stackedFollows } = planFlowLayers(group, flowWires, dataWires.length > 0);
  assignDataLayers(group, dataWires, layer);

  const low = Math.min(...layer.values());
  const high = Math.max(...layer.values());
  const colOf = (id: string) => layer.get(id)! - low;
  const colCount = high - low + 1;

  const items = new Map<string, LayoutItem>();
  const columns: string[][] = Array.from({ length: colCount }, () => []);
  for (const node of group) {
   const col = colOf(node.id);
   items.set(node.id, {
    id: node.id,
    real: true,
    height: size(node.id).height,
    flowStacked: stackedFollows.has(node.id),
    stackRank: stackRank.get(node.id),
   });
   columns[col]!.push(node.id);
  }

  // Build single-column adjacency, inserting shared virtual routing lanes for wires that skip columns.
  const leftNeighbors = new Map<string, { id: string; flow: boolean }[]>();
  const rightNeighbors = new Map<string, { id: string; flow: boolean }[]>();
  const link = (a: string, b: string, flow: boolean) => {
   rightNeighbors.set(a, [...(rightNeighbors.get(a) ?? []), { id: b, flow }]);
   leftNeighbors.set(b, [...(leftNeighbors.get(b) ?? []), { id: a, flow }]);
  };
  const virtualBuses = new Map<string, string>();
  const colCrossCount = new Array<number>(Math.max(0, colCount - 1)).fill(0);

  for (const wire of mine) {
   const c1 = colOf(wire.sourceNodeId), c2 = colOf(wire.targetNodeId);
   const flow = isFlow(wire);
   if (c1 === c2) continue;
   const step = c2 > c1 ? 1 : -1;
   let prev = wire.sourceNodeId;
   for (let c = c1 + step; c !== c2; c += step) {
    const gapIdx = Math.min(c - step, c);
    colCrossCount[gapIdx] = (colCrossCount[gapIdx] ?? 0) + 1;
    const busKey = `${wire.sourceNodeId}:${wire.sourcePort}:${step}:${c}`;
    let vpId = virtualBuses.get(busKey);
    if (!vpId) {
     vpId = `\0lane:${busKey}`;
     virtualBuses.set(busKey, vpId);
     items.set(vpId, { id: vpId, real: false, height: LANE_HEIGHT, flowStacked: false, stackRank: undefined });
     columns[c]!.push(vpId);
    }
    if (step > 0) link(prev, vpId, flow); else link(vpId, prev, flow);
    prev = vpId;
   }
   const lastGap = Math.min(c2 - step, c2);
   colCrossCount[lastGap] = (colCrossCount[lastGap] ?? 0) + 1;
   if (step > 0) link(prev, wire.targetNodeId, flow); else link(wire.targetNodeId, prev, flow);
  }

  // Deterministic initial column order: vertically stacked flow chains keep their exact execution order.
  for (let c = 0; c < colCount; c++) {
   columns[c]!.sort((a, b) => {
    const ia = items.get(a)!, ib = items.get(b)!;
    if (ia.stackRank !== undefined && ib.stackRank !== undefined) return ia.stackRank - ib.stackRank;
    if (ia.real !== ib.real) return ia.real ? -1 : 1;
    if (ia.real && ib.real) return byPosition(byId.get(a)!, byId.get(b)!);
    return byIdCmp(a, b);
   });
  }

  const mean = (values: number[]) => values.length === 0 ? undefined : values.reduce((sum, v) => sum + v, 0) / values.length;

  // Barycenter crossing-minimization sweeps while preserving stacked flow execution order.
  const orderColumn = (c: number, dir: 'left' | 'right') => {
   const col = columns[c]!;
   if (col.length <= 1) return;
   const refCol = columns[dir === 'left' ? c - 1 : c + 1]!;
   const refPos = new Map(refCol.map((id, idx) => [id, idx] as const));
   const locked = col.filter(id => items.get(id)!.stackRank !== undefined);
   const movable = col.filter(id => items.get(id)!.stackRank === undefined);
   if (movable.length === 0) return;

   const score = (id: string) => {
    const list = dir === 'left' ? leftNeighbors.get(id) : rightNeighbors.get(id);
    if (!list || list.length === 0) return undefined;
    const indices = list.map(edge => refPos.get(edge.id)).filter((v): v is number => v !== undefined);
    return mean(indices);
   };
   const indexed = movable.map((id, idx) => ({ id, idx, want: score(id) }));
   indexed.sort((a, b) => (a.want ?? Infinity) - (b.want ?? Infinity) || a.idx - b.idx);
   if (locked.length === 0) {
    columns[c] = indexed.map(entry => entry.id);
   } else {
    // Keep stacked flow nodes together in execution order; place movable items/lanes cleanly around them.
    columns[c] = [...locked, ...indexed.map(entry => entry.id)];
   }
  };

  for (let pass = 0; pass < 4; pass++) {
   for (let c = 1; c < colCount; c++) orderColumn(c, 'left');
   for (let c = colCount - 2; c >= 0; c--) orderColumn(c, 'right');
  }

  // Horizontal X positions: standard GAP_X = 80, wider for dense multi-wire bundles.
  const colWidth = (c: number) => Math.max(
   DEFAULT_NODE_SIZE.width,
   ...columns[c]!.filter(id => items.get(id)!.real).map(id => size(id).width),
  );
  const xs: number[] = [];
  for (let c = 0; c < colCount; c++) {
   if (c === 0) {
    xs.push(origin.x);
   } else {
    const gap = (colCrossCount[c - 1] ?? 0) >= DENSE_WIRE_THRESHOLD ? DENSE_GAP_X : GAP_X;
    xs.push(xs[c - 1]! + colWidth(c - 1) + gap);
   }
  }

  // Vertical Y placement: align flow tops and data centers without overlap, reserving gaps for virtual wire lanes.
  const y = new Map<string, number>();
  const center = (id: string) => y.get(id)! + items.get(id)!.height / 2;

  const targetY = (id: string, dir: 'left' | 'right') => {
   const list = (dir === 'left' ? leftNeighbors.get(id) : rightNeighbors.get(id)) ?? [];
   const placed = list.filter(edge => y.has(edge.id));
   if (placed.length === 0) return undefined;
   const item = items.get(id)!;
   const flowEnds = placed.filter(edge => edge.flow && items.get(edge.id)!.real);
   if (item.real && flowEnds.length > 0) {
    return mean(flowEnds.map(edge => y.get(edge.id)!));
   }
   const avgCenter = mean(placed.map(edge => center(edge.id)));
   return avgCenter === undefined ? undefined : avgCenter - item.height / 2;
  };

  const stackColumn = (c: number, wantFn: (id: string) => number | undefined, reorder: boolean) => {
   const col = columns[c]!;
   const hasLocked = col.some(id => items.get(id)!.stackRank !== undefined);
   let ordered = col;
   if (reorder && !hasLocked) {
    const keyed = col.map((id, index) => ({ id, index, want: wantFn(id) }));
    keyed.sort((a, b) => (a.want ?? Infinity) - (b.want ?? Infinity) || a.index - b.index);
    ordered = keyed.map(entry => entry.id);
    columns[c] = ordered;
   }
   let cursor = top;
   for (let idx = 0; idx < ordered.length; idx++) {
    const id = ordered[idx]!;
    const item = items.get(id)!;
    const prevItem = idx > 0 ? items.get(ordered[idx - 1]!) : undefined;
    const pad = idx === 0 ? 0
     : (!item.real || !prevItem?.real) ? LANE_GAP_Y
     : item.flowStacked ? STACK_FLOW_GAP_Y
     : GAP_Y;
    const minTop = idx === 0 ? top : cursor + pad;
    const want = item.flowStacked ? undefined : wantFn(id);
    const at = Math.max(minTop, want ?? minTop);
    y.set(id, at);
    cursor = at + item.height;
   }
  };

  const hasFlowStack = [...items.values()].some(item => item.stackRank !== undefined);
  if (hasFlowStack) {
   // Anchor stacked flow columns first, then pull data-feeder columns right-to-left beside their exact consumers.
   for (let c = colCount - 1; c >= 0; c--) {
    stackColumn(c, id => targetY(id, 'right'), true);
   }
   for (let c = 1; c < colCount; c++) {
    stackColumn(c, id => (rightNeighbors.get(id)?.length ?? 0) > 0 ? y.get(id) : targetY(id, 'left') ?? y.get(id), false);
   }
  } else {
   // Forward pass, then backward pull for items without left neighbors.
   for (let c = 0; c < colCount; c++) stackColumn(c, id => targetY(id, 'left'), true);
   for (let c = colCount - 2; c >= 0; c--) {
    stackColumn(c, id => (leftNeighbors.get(id)?.length ?? 0) > 0 ? y.get(id) : targetY(id, 'right') ?? y.get(id), false);
   }
  }

  // Keep the group's top edge at `top` so the top-left corner stays fixed and a second Format changes nothing.
  const realYs = group.map(node => y.get(node.id)!);
  const lift = top - Math.min(...realYs);
  for (let c = 0; c < colCount; c++) {
   for (const id of columns[c]!) {
    if (!items.get(id)!.real) continue;
    result.set(id, { x: Math.round(xs[c]!), y: Math.round(y.get(id)! + lift) });
   }
  }
  top = Math.max(...group.map(node => y.get(node.id)! + lift + size(node.id).height)) + GAP_GROUP;
 }
 return result;
}

// One moveNode for each node whose position changes.
export const formatOps = (graphId: string, nodes: readonly BlueprintNode[], positions: ReadonlyMap<string, Point>) =>
 nodes.flatMap(node => {
  const to = positions.get(node.id);
  return to && (to.x !== node.position.x || to.y !== node.position.y) ? [{ kind: 'moveNode' as const, graphId, nodeId: node.id, position: to }] : [];
 });
