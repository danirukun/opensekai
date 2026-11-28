import type { BlueprintConnection, BlueprintGraph, BlueprintNode, Id } from '@opensekai/contracts';

export interface GraphPatch {
 removeConnections: Id[]; removeNodes: Id[]; addNodes: BlueprintNode[];
 updateNodes: BlueprintNode[]; moveNodes: { id: Id; position: BlueprintNode['position'] }[]; addConnections: BlueprintConnection[];
}

export function deepEqual(a: unknown, b: unknown): boolean {
 if (a === b) return true;
 if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
 if (Array.isArray(a)) {
  if (!Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
  return true;
 }
 if (Array.isArray(b)) return false;
 const oa = a as Record<string, unknown>, ob = b as Record<string, unknown>;
 const keysA = Object.keys(oa), keysB = Object.keys(ob);
 let countA = 0, countB = 0;
 for (const key of keysA) {
  if (oa[key] === undefined) continue;
  countA++;
  if (!Object.hasOwn(ob, key) || !deepEqual(oa[key], ob[key])) return false;
 }
 for (const key of keysB) if (ob[key] !== undefined) countB++;
 return countA === countB;
}

const sameWire = (a: BlueprintConnection | undefined, b: BlueprintConnection | undefined) =>
 a === b || (a !== undefined && b !== undefined && a.id === b.id && a.sourceNodeId === b.sourceNodeId && a.sourcePort === b.sourcePort && a.targetNodeId === b.targetNodeId && a.targetPort === b.targetPort);

export function graphPatch(previous: BlueprintGraph | undefined, next: BlueprintGraph | undefined): GraphPatch {
 const patch: GraphPatch = { removeConnections: [], removeNodes: [], addNodes: [], updateNodes: [], moveNodes: [], addConnections: [] };
 if (previous === next) return patch;
 const oldNodes = new Map((previous?.nodes ?? []).map(node => [node.id, node] as const));
 const newNodes = new Map((next?.nodes ?? []).map(node => [node.id, node] as const));
 const oldWires = new Map((previous?.connections ?? []).map(wire => [wire.id, wire] as const));
 const newWires = new Map((next?.connections ?? []).map(wire => [wire.id, wire] as const));
 // A changed wire keeps its ID only when every end matches; otherwise it is removed and added again.
 for (const [id, wire] of oldWires) if (!sameWire(wire, newWires.get(id))) patch.removeConnections.push(id);
 for (const id of oldNodes.keys()) if (!newNodes.has(id)) patch.removeNodes.push(id);
 for (const node of next?.nodes ?? []) {
  const old = oldNodes.get(node.id);
  if (!old) { patch.addNodes.push(node); continue; }
  if (old === node) continue;
  if (old.type !== node.type || !deepEqual(old.settings, node.settings) || !deepEqual(old.inputs ?? {}, node.inputs ?? {})) patch.updateNodes.push(node);
  if (old.position.x !== node.position.x || old.position.y !== node.position.y) patch.moveNodes.push({ id: node.id, position: node.position });
 }
 for (const wire of next?.connections ?? []) if (!sameWire(wire, oldWires.get(wire.id))) patch.addConnections.push(wire);
 return patch;
}
