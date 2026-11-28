import type { Scope } from 'rete';
import { BaseAreaPlugin } from 'rete-area-plugin';
import type { SocketPositionWatcher } from 'rete-render-utils';

export type Position = { x: number; y: number };
export type Side = 'input' | 'output';

interface SocketRecord {
 nodeId: string;
 side: Side;
 key: string;
 element: HTMLElement;
 position: Position | null;
}

interface Listener {
 side: Side;
 key: string;
 change: (position: Position) => void;
}

export interface BatchedSocketPositionWatcher<K> extends SocketPositionWatcher<Scope<never, [K]>> {
 beginBatch(): void;
 endBatch(): void;
 remeasureNode(nodeId: string): void;
 destroy(): void;
}

const socketId = (nodeId: string, side: Side, key: string) => `${nodeId}\0${side}\0${key}`;

export function measureElementCenter(child: HTMLElement, parent: HTMLElement): Position | null {
 let current = child.offsetParent as HTMLElement | null;
 if (!current) return null;
 let x = child.offsetLeft;
 let y = child.offsetTop;
 while (current !== null && current !== parent) {
  x += current.offsetLeft + current.clientLeft;
  y += current.offsetTop + current.clientTop;
  current = current.offsetParent as HTMLElement | null;
 }
 return { x: x + child.offsetWidth / 2, y: y + child.offsetHeight / 2 };
}

const MAX_DETACHED_RETRIES = 20;

// Replaces rete-render-utils's DOMSocketPosition:
// - O(1) socket lookup and per-node listener dispatch (no flat/filter scan, no global broadcast)
// - Batches DOM offset reads into a single microtask pass instead of forcing layout per socket
export function createSocketPositionWatcher<K>(): BatchedSocketPositionWatcher<K> {
 type AreaLike = BaseAreaPlugin<any, any> & {
  nodeViews: Map<string, { element: HTMLElement; position: Position }>;
 };
 let area: AreaLike | null = null;
 let destroyed = false;
 let batchDepth = 0;
 let flushScheduled = false;
 let retryTimer: ReturnType<typeof setTimeout> | null = null;
 let retryCount = 0;

 const byElement = new Map<HTMLElement, SocketRecord>();
 const byKey = new Map<string, SocketRecord>();
 const byNode = new Map<string, Set<SocketRecord>>();
 const listenersByNode = new Map<string, Set<Listener>>();
 const pending = new Set<SocketRecord>();

 const deliver = (nodeId: string, record: SocketRecord, listener: Listener) => {
  if (!record.position || !area) return;
  const view = area.nodeViews.get(nodeId);
  if (!view) return;
  listener.change({ x: record.position.x + view.position.x, y: record.position.y + view.position.y });
 };

 const notifySocket = (record: SocketRecord) => {
  const listeners = listenersByNode.get(record.nodeId);
  if (!listeners || !record.position) return;
  for (const listener of listeners) {
   if (listener.side === record.side && listener.key === record.key) deliver(record.nodeId, record, listener);
  }
 };

 const notifyNode = (nodeId: string) => {
  const listeners = listenersByNode.get(nodeId);
  if (!listeners || listeners.size === 0 || !area) return;
  const view = area.nodeViews.get(nodeId);
  if (!view) return;
  for (const listener of listeners) {
   const record = byKey.get(socketId(nodeId, listener.side, listener.key));
   if (record?.position) listener.change({ x: record.position.x + view.position.x, y: record.position.y + view.position.y });
  }
 };

 const flush = () => {
  flushScheduled = false;
  if (destroyed || !area || pending.size === 0) return;
  const batch = [...pending];
  pending.clear();

  // Read phase: measure all queued sockets before any writes/notifications so the browser runs one layout pass.
  const updated: SocketRecord[] = [];
  const detached: SocketRecord[] = [];
  for (const record of batch) {
   if (byElement.get(record.element) !== record) continue;
   const view = area.nodeViews.get(record.nodeId);
   if (!view?.element) continue;
   const next = measureElementCenter(record.element, view.element);
   if (!next) { detached.push(record); continue; }
   const prev = record.position;
   record.position = next;
   if (!prev || prev.x !== next.x || prev.y !== next.y) updated.push(record);
  }

  for (const record of updated) notifySocket(record);

  if (detached.length > 0 && retryCount < MAX_DETACHED_RETRIES) {
   retryCount++;
   for (const record of detached) pending.add(record);
   if (retryTimer === null) {
    retryTimer = setTimeout(() => { retryTimer = null; flush(); }, 0);
   }
  } else if (detached.length === 0) {
   retryCount = 0;
  }
 };

 const scheduleFlush = () => {
  if (flushScheduled || destroyed || batchDepth > 0) return;
  flushScheduled = true;
  queueMicrotask(flush);
 };

 const beginBatch = () => { batchDepth++; };
 const endBatch = () => {
  if (batchDepth > 0) batchDepth--;
  if (batchDepth === 0 && pending.size > 0) flush();
 };

 const registerSocket = (nodeId: string, side: Side, key: string, element: HTMLElement) => {
  const previous = byElement.get(element);
  if (previous) removeElement(element);
  const record: SocketRecord = { nodeId, side, key, element, position: null };
  byElement.set(element, record);
  byKey.set(socketId(nodeId, side, key), record);
  let set = byNode.get(nodeId);
  if (!set) { set = new Set(); byNode.set(nodeId, set); }
  set.add(record);
  pending.add(record);
  scheduleFlush();
 };

 const removeElement = (element: HTMLElement) => {
  const record = byElement.get(element);
  if (!record) return;
  byElement.delete(element);
  pending.delete(record);
  const id = socketId(record.nodeId, record.side, record.key);
  if (byKey.get(id) === record) byKey.delete(id);
  const set = byNode.get(record.nodeId);
  if (set) {
   set.delete(record);
   if (set.size === 0) byNode.delete(record.nodeId);
  }
 };

 const remeasureNode = (nodeId: string) => {
  const set = byNode.get(nodeId);
  if (!set || set.size === 0) return;
  for (const record of set) pending.add(record);
  scheduleFlush();
 };

 return {
  attach(scope: Scope<any, any>) {
   if (area || !scope.hasParent()) return;
   area = scope.parentScope(BaseAreaPlugin) as AreaLike;
   area.addPipe((context: any) => {
    if (!context || typeof context !== 'object') return context;
    if (context.type === 'rendered' && context.data.type === 'socket') {
     const { nodeId, key, side, element } = context.data;
     registerSocket(nodeId, side, key, element);
    } else if (context.type === 'unmount') {
     removeElement(context.data.element);
    } else if (context.type === 'nodetranslated') {
     notifyNode(context.data.id);
    } else if (context.type === 'noderesized') {
     remeasureNode(context.data.id);
    } else if (context.type === 'render' && context.data.type === 'connection') {
     const { source, target } = context.data.payload;
     if (source) notifyNode(source);
     if (target && target !== source) notifyNode(target);
    }
    return context;
   });
  },
  listen(nodeId: string, side: Side, key: string, change: (position: Position) => void) {
   const listener: Listener = { side, key, change };
   let set = listenersByNode.get(nodeId);
   if (!set) { set = new Set(); listenersByNode.set(nodeId, set); }
   set.add(listener);
   const record = byKey.get(socketId(nodeId, side, key));
   if (record?.position) deliver(nodeId, record, listener);
   return () => {
    const current = listenersByNode.get(nodeId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listenersByNode.delete(nodeId);
   };
  },
  beginBatch,
  endBatch,
  remeasureNode,
  destroy() {
   destroyed = true;
   if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null; }
   pending.clear();
   byElement.clear();
   byKey.clear();
   byNode.clear();
   listenersByNode.clear();
  },
 };
}
