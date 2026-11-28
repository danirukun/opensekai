import type { Component } from 'svelte';
import { ClassicPreset, NodeEditor, type GetSchemes } from 'rete';
import { AreaExtensions, AreaPlugin, Drag } from 'rete-area-plugin';
import { ConnectionPlugin, Presets as ConnectionPresets } from 'rete-connection-plugin';
import { Presets, SveltePlugin, type SvelteArea2D } from 'rete-svelte-plugin/5';
import { BLUEPRINT_LABELS, blueprintPorts, connectionType, DATA_TYPE_LABELS, DATA_TYPES, ownPort, withInlineInput, type BlueprintConnection, type BlueprintGraph, type BlueprintNode, type BlueprintOp, type PortType, type ScalarValue } from '@opensekai/contracts';
import { graphPatch } from './graph-patch';
import { applyBlueprintOps, type BlueprintComment } from '@opensekai/contracts';
import { attachBoxSelect } from './box-gesture';
import { boxSelection, type Box, type Rect } from './box-select';
import { createCommentLayer, type CommentLayer, type DragPhase } from './comment-layer';
import { commentMoveOps, nodesInComment } from './comments';
import { DEFAULT_NODE_SIZE, type LayoutSize } from './layout';
import { createSignalLayer, type CanvasTransform, type ViewportSize } from './signal-layer';
import { createSocketPositionWatcher } from './socket-positions';

export { graphPatch } from './graph-patch';
export type BlueprintKind = BlueprintNode['type'];

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 2.5;
export const ZOOM_STEP = 1.25;

// Zooms around the center of the viewport so the node under the screen center stays fixed.
export function zoomStep(
 transform: CanvasTransform,
 viewport: ViewportSize,
 factor: number,
 limits: { min: number; max: number } = { min: ZOOM_MIN, max: ZOOM_MAX },
): { zoom: number; ox: number; oy: number } {
 const k = transform.k || 1;
 const zoom = Math.min(limits.max, Math.max(limits.min, k * factor));
 const delta = zoom / k - 1;
 return {
  zoom,
  ox: (transform.x - viewport.width / 2) * delta,
  oy: (transform.y - viewport.height / 2) * delta,
 };
}

// The socket view reads `kind` for its appearance and `name` for its title.
class TypedSocket extends ClassicPreset.Socket {
 kind: PortType;
 constructor(kind: PortType) { super(kind === 'flow' ? 'Flow' : DATA_TYPE_LABELS[kind]); this.kind = kind; }
}
const sockets = Object.fromEntries((['flow', ...DATA_TYPES] as const).map(kind => [kind, new TypedSocket(kind)])) as Record<PortType, TypedSocket>;

export type InlineEdit = (port: string, value: ScalarValue | null) => void;
export interface DebugText { text: string; time: string }
class GraphNode extends ClassicPreset.Node {
 data: BlueprintNode;
 // The wire count of each input with a wire; the node view shows an inline editor on the other scalar data inputs.
 wired = new Map<string, number>();
 // False while the panel is disabled: inline editors are disabled and send nothing.
 editable = true;
 // The latest Debug Value text and the session time it changed (slice F R14).
 debug: DebugText | null = null;
 setInput: InlineEdit;
 // Writes several inline inputs as one edit (one undo step).
 setInputs: (values: Record<string, ScalarValue>) => void;
 // The values that Use current value writes, by input port, or null when the button is disabled.
 current: () => Record<string, ScalarValue> | null;
 // The button values at the last redraw for a scene change.
 shownCurrent = '';
 constructor(data: BlueprintNode, setInput: InlineEdit, setInputs: (values: Record<string, ScalarValue>) => void, current: (node: GraphNode) => Record<string, ScalarValue> | null) {
  super(BLUEPRINT_LABELS[data.type]);
  this.id = data.id;
  this.data = data;
  this.setInput = setInput;
  this.setInputs = setInputs;
  this.current = () => current(this);
  this.syncPorts();
 }
 // Flow inputs take many wires and flow outputs one; data inputs take one wire and data outputs many.
 syncPorts() {
  const ports = blueprintPorts(this.data);
  // A port whose type changed is removed here and added again below with its new socket.
  for (const name of Object.keys(this.inputs)) { const type = ownPort(ports, 'inputs', name); if (!type || this.inputs[name]!.socket !== sockets[type]) this.removeInput(name); }
  for (const name of Object.keys(this.outputs)) { const type = ownPort(ports, 'outputs', name); if (!type || this.outputs[name]!.socket !== sockets[type]) this.removeOutput(name); }
  for (const [name, type] of Object.entries(ports.inputs)) if (!Object.hasOwn(this.inputs, name)) this.addInput(name, new ClassicPreset.Input(sockets[type], name, type === 'flow'));
  for (const [name, type] of Object.entries(ports.outputs)) if (!Object.hasOwn(this.outputs, name)) this.addOutput(name, new ClassicPreset.Output(sockets[type], name, type !== 'flow'));
  // Ports keep the definition's order, also when a settings change adds one (a new Switch case goes before default).
  Object.keys(ports.inputs).forEach((name, index) => { this.inputs[name]!.index = index; });
  Object.keys(ports.outputs).forEach((name, index) => { this.outputs[name]!.index = index; });
 }
}
type Schemes = GetSchemes<ClassicPreset.Node, ClassicPreset.Connection<ClassicPreset.Node, ClassicPreset.Node>>;
type AreaExtra = SvelteArea2D<Schemes>;

export type MenuTarget = { kind: 'canvas' } | { kind: 'node'; nodeId: string } | { kind: 'wire'; connectionId: string } | { kind: 'comment'; commentId: string };
export interface ReteBlueprintEditor {
 selected(): string[];
 selectMany(ids: string[]): void;
 pointer(): { x: number; y: number };
 center(): { x: number; y: number };
 show(graph: BlueprintGraph): Promise<void>;
 select(nodeId: string | null): void;
 setEditable(editable: boolean): void;
 // Redraws the nodes with Use current value after a scene change, so the button state follows the scene.
 refreshCurrent(): void;
 // Debug Value text by node ID; a node without an entry shows none.
 setDebugValues(values: ReadonlyMap<string, DebugText>): void;
 zoomIn(): Promise<void>;
 zoomOut(): Promise<void>;
 zoomToFit(): Promise<void>;
 destroy(): void;
 selectedComments(): string[];
 selectComments(ids: string[]): void;
 // Node boxes in canvas units, measured from the rendered views.
 boxes(): Box[];
 sizes(): Map<string, LayoutSize>;
}
// Svelte components for nodes and sockets; the panel passes them so this module stays free of .svelte imports.
export interface BlueprintViews { node: Component<any>; socket: Component<any>; connection: Component<any> }
export interface ReteBlueprintHandlers {
 onSelect(id: string | null): void; onOps(ops: BlueprintOp[]): void;
 onContextMenu?(target: MenuTarget, client: { x: number; y: number }): void;
 onWireDrop?(from: { nodeId: string; port: string; side: 'input' | 'output' }, client: { x: number; y: number }): void;
 onCommentSelect?(ids: string[]): void;
 onCommentOpen?(id: string): void;
 // The committed scene values for Use current value (Set Asset Property, Camera Orbit Character), by input port.
 currentValue?(node: BlueprintNode, wired: ReadonlySet<string>): Record<string, ScalarValue> | null;
}

export async function mountReteBlueprint(container: HTMLElement, initial: BlueprintGraph, handlers: ReteBlueprintHandlers, options: { render?: boolean; inspect?: (area: AreaPlugin<Schemes, AreaExtra>) => void; views?: BlueprintViews } = {}): Promise<ReteBlueprintEditor> {
 const editor = new NodeEditor<Schemes>();
 const area = new AreaPlugin<Schemes, AreaExtra>(container);
 const render = new SveltePlugin<Schemes, AreaExtra>();
 const connections = new ConnectionPlugin<Schemes, AreaExtra>();
 const views = options.views;
 const socketPositions = createSocketPositionWatcher<AreaExtra>();
 // Wires end at the socket center: the custom sockets are small, so the classic 12 px offset would leave a gap.
 render.addPreset(Presets.classic.setup(views ? { socketPositionWatcher: socketPositions, customize: { node: () => views.node, socket: () => views.socket, connection: () => views.connection } } : undefined));
 connections.addPreset(ConnectionPresets.classic.setup());
 connections.addPipe(context => {
  if (context.type === 'connectiondrop' && !context.data.created && context.data.socket === null) {
   const { nodeId, key, side } = context.data.initial;
   const { x, y } = area.area.pointer, { k, x: tx, y: ty } = area.area.transform, box = container.getBoundingClientRect();
   handlers.onWireDrop?.({ nodeId, port: key, side }, { x: box.left + x * k + tx, y: box.top + y * k + ty });
  }
  return context;
 });
 editor.use(area);
 if (options.render !== false) { area.use(render); area.use(connections); }
 const signals = options.render !== false ? createSignalLayer(container, area.area.content.holder, () => area.area.transform) : null;
 if (signals) {
  signals.setEnabled(initial.enabled);
  render.addPipe(context => {
   if (context.type === 'connectionpath') {
    const payload = context.data.payload as ClassicPreset.Connection<ClassicPreset.Node, ClassicPreset.Node> & { isPseudo?: boolean; isLoop?: boolean };
    if (!payload.isPseudo && context.data.points.length === 2) {
     const sourceNode = editor.getNode(payload.source) as GraphNode | undefined;
     const kind = sourceNode ? ownPort(blueprintPorts(sourceNode.data), 'outputs', String(payload.sourceOutput)) ?? 'flow' : 'flow';
     signals.setWire({
      id: payload.id,
      source: payload.source,
      target: payload.target,
      kind,
      start: context.data.points[0]!,
      end: context.data.points[1]!,
      isLoop: payload.isLoop,
     });
    }
   }
   return context;
  });
 }
 // This pipe must stay after `area.use(connections)` so the connection plugin still receives every pointerup.
 // The selection extension clears on any pointerup it sees as a click; only the primary button may reach it.
 area.addPipe(context => (context.type === 'pointerdown' || context.type === 'pointerup') && context.data.event.button !== 0 ? undefined : context);
 const selector = AreaExtensions.selector();
 const accumulating = AreaExtensions.accumulateOnCtrl();
 const selectable = AreaExtensions.selectableNodes(area, selector, { accumulating });
 options.inspect?.(area);
 let shown: BlueprintGraph = { ...initial, nodes: [], connections: [] };
 let debugValues: ReadonlyMap<string, DebugText> = new Map();
 let queue: Promise<void> = Promise.resolve(), destroyed = false, applying = false, silent = false, dirty = false, editable = true;
 let targeted: MouseEvent | null = null;
 // Events that apply() itself causes are named here only while its own awaited call runs, so a user gesture during a patch still counts.
 const ownNodes = new Set<string>(), ownWires = new Set<string>();
 // A user pointer drag moves nodes live on the canvas and commits one batched moveNode op on release (`nodedragged`).
 let dragPicked: string | null = null;
 const draggedPositions = new Map<string, BlueprintNode['position']>();
 let log: ((graph: BlueprintGraph) => BlueprintGraph)[] = [];
 const graphId = initial.id;
 const track = (change: (graph: BlueprintGraph) => BlueprintGraph) => { shown = change(shown); if (applying) log.push(change); };
 const flushDrag = () => {
  dragPicked = null;
  if (draggedPositions.size === 0) return;
  const moves = [...draggedPositions.entries()];
  draggedPositions.clear();
  const byId = new Map(moves);
  track(graph => ({ ...graph, nodes: graph.nodes.map(node => { const position = byId.get(node.id); return position ? { ...node, position: { ...position } } : node; }) }));
  handlers.onOps(moves.map(([nodeId, position]) => ({ kind: 'moveNode', graphId, nodeId, position: { ...position } })));
 };

 // A click on empty canvas (a press with almost no movement) clears the comment selection, as the selection extension does for nodes.
 let press: { moves: number } | null = null;
 // The kit color picker gets its pointer events by delegation from the node element, after the node drag starts.
 // A press that starts in a picker (its swatch or its panel) must not move the node; a placement by the adapter still applies.
 let picking = false;
 const pick = (event: PointerEvent) => { picking = event.target instanceof Element && event.target.closest('.bp-inline-color') !== null; };
 const unpick = () => { picking = false; };
 container.addEventListener('pointerdown', pick, true);
 window.addEventListener('pointerup', unpick);
 window.addEventListener('pointercancel', unpick);
 area.addPipe(context => {
  if (context.type === 'nodetranslate' && picking && !ownNodes.has(context.data.id)) return undefined;
  if (context.type === 'nodepicked') {
   dragPicked = context.data.id;
   draggedPositions.clear();
   if (!accumulating.active()) clearComments();
   handlers.onSelect(context.data.id);
  }
  if (context.type === 'pointerdown') press = context.data.event.target === container || context.data.event.target === area.area.content.holder ? { moves: 0 } : null;
  if (context.type === 'pointermove' && press) press.moves++;
  if (context.type === 'pointerup') { if (press && press.moves < 4) clearComments(); press = null; }
  // New wires go behind the signal overlay and every node, so a wire never covers a node's ports or labels.
  if (context.type === 'connectioncreated') {
   const view = area.connectionViews.get(context.data.id);
   if (view) void area.area.content.reorder(view.element, signals?.element ?? behindNodes());
  }
  if (context.type === 'translated' || context.type === 'zoomed') {
   signals?.syncTransform(area.area.transform);
  }
  if (context.type === 'nodetranslated' && !silent && !ownNodes.has(context.data.id)) {
   const { id, position } = context.data;
   if (dragPicked !== null) {
    draggedPositions.set(id, { ...position });
   } else {
    track(graph => ({ ...graph, nodes: graph.nodes.map(node => node.id === id ? { ...node, position: { ...position } } : node) }));
    handlers.onOps([{ kind: 'moveNode', graphId, nodeId: id, position: { ...position } }]);
   }
  }
  if (context.type === 'nodedragged' && !silent) flushDrag();
  if (context.type === 'contextmenu') {
   const { event, context: hit } = context.data as { event: MouseEvent; context: 'root' | { id: string; source?: string; target?: string } };
   event.preventDefault();
   // A right-click on a node or wire bubbles to the canvas with the same event; report only the first.
   if (hit === 'root' && event === targeted) return context;
   if (hit !== 'root') targeted = event;
   const target: MenuTarget = hit === 'root' ? { kind: 'canvas' } : 'source' in hit && 'target' in hit ? { kind: 'wire', connectionId: hit.id } : { kind: 'node', nodeId: hit.id };
   handlers.onContextMenu?.(target, { x: event.clientX, y: event.clientY });
  }
  return context;
 });
 let batchWired: Set<string> | null = null;
 const precountedWires = new Set<string>();
 editor.addPipe(context => {
  if (context.type === 'connectioncreated') {
   if (!precountedWires.delete(context.data.id)) countWire(context.data.target, String(context.data.targetInput), 1);
  } else if (context.type === 'connectionremoved') {
   signals?.removeWire(context.data.id);
   countWire(context.data.target, String(context.data.targetInput), -1);
  }
  if (silent) return context;
  if (context.type === 'connectioncreated' && !ownWires.has(context.data.id)) {
   const c = context.data;
   const wire: BlueprintConnection = { id: c.id, sourceNodeId: c.source, sourcePort: String(c.sourceOutput), targetNodeId: c.target, targetPort: String(c.targetInput) };
   track(graph => ({ ...graph, connections: [...graph.connections.filter(item => item.id !== wire.id), wire] }));
   handlers.onOps([{ kind: 'connect', graphId, connection: wire }]);
  }
  if (context.type === 'connectionremoved' && !ownWires.has(context.data.id)) {
   const id = context.data.id;
   track(graph => ({ ...graph, connections: graph.connections.filter(item => item.id !== id) }));
   handlers.onOps([{ kind: 'disconnect', graphId, connectionId: id }]);
  }
  return context;
 });

 // NodeView translates to (0,0) on creation, so a node is own from before addNode until after its placement.
 const ownNode = async (id: string, work: () => Promise<unknown>) => {
  const nested = ownNodes.has(id);
  ownNodes.add(id);
  try { await work(); } finally { if (!nested) ownNodes.delete(id); }
 };
 const place = (id: string, position: BlueprintNode['position']) => ownNode(id, () => area.translate(id, position));
 // An inline edit changes the canvas copy first, so the echo of the session needs no redraw.
 const setInputs = (nodeId: string) => (values: Record<string, ScalarValue | null>) => {
  const node = editor.getNode(nodeId) as GraphNode | undefined;
  const entries = Object.entries(values);
  if (destroyed || !node || !editable || entries.length === 0) return;
  const apply = (item: BlueprintNode) => entries.reduce((next, [port, value]) => withInlineInput(next, port, value), item);
  node.data = apply(node.data);
  track(graph => ({ ...graph, nodes: graph.nodes.map(item => item.id === nodeId ? apply(item) : item) }));
  void area.update('node', nodeId);
  socketPositions.remeasureNode(nodeId);
  handlers.onOps(entries.map(([port, value]) => ({ kind: 'setNodeInput', graphId, nodeId, port, value })));
 };
 const setInput = (nodeId: string): InlineEdit => (port, value) => setInputs(nodeId)({ [port]: value });
 // Only the input of the added or removed wire changes; the node redraws when that input gains its first wire or loses its last.
 const countWire = (nodeId: string, port: string, change: 1 | -1) => {
  const node = editor.getNode(nodeId) as GraphNode | undefined;
  if (!node) return;
  const count = (node.wired.get(port) ?? 0) + change;
  if (count > 0) node.wired.set(port, count); else node.wired.delete(port);
  if (count === 0 || (count === 1 && change === 1)) {
   if (batchWired) batchWired.add(nodeId);
   else { void area.update('node', nodeId); socketPositions.remeasureNode(nodeId); }
  }
 };
 const precountWired = (graph: BlueprintGraph, addedNodeIds: ReadonlySet<string>, wires: readonly BlueprintConnection[]) => {
  const byNode = new Map<string, Map<string, number>>();
  if (addedNodeIds.size === 0 || wires.length === 0) return byNode;
  const nodesById = new Map(graph.nodes.map(node => [node.id, node] as const));
  for (const wire of wires) {
   if (!addedNodeIds.has(wire.targetNodeId)) continue;
   const source = nodesById.get(wire.sourceNodeId), target = nodesById.get(wire.targetNodeId);
   if (!source || !target) continue;
   if (!ownPort(blueprintPorts(source), 'outputs', wire.sourcePort) || !ownPort(blueprintPorts(target), 'inputs', wire.targetPort)) continue;
   let counts = byNode.get(wire.targetNodeId);
   if (!counts) { counts = new Map(); byNode.set(wire.targetNodeId, counts); }
   counts.set(wire.targetPort, (counts.get(wire.targetPort) ?? 0) + 1);
   precountedWires.add(wire.id);
  }
  return byNode;
 };
 const addNode = (data: BlueprintNode, initialWired?: ReadonlyMap<string, number>) => ownNode(data.id, async () => {
  const node = new GraphNode(data, setInput(data.id), setInputs(data.id), item => handlers.currentValue?.(item.data, new Set(item.wired.keys())) ?? null);
  if (initialWired) for (const [port, count] of initialWired) node.wired.set(port, count);
  node.editable = editable;
  node.debug = debugValues.get(data.id) ?? null;
  await editor.addNode(node);
  await place(data.id, data.position);
 });
 const addWire = async (wire: BlueprintConnection) => {
  const source = editor.getNode(wire.sourceNodeId), target = editor.getNode(wire.targetNodeId);
  if (!source || !target || !Object.hasOwn(source.outputs, wire.sourcePort) || !Object.hasOwn(target.inputs, wire.targetPort)) {
   precountedWires.delete(wire.id);
   return;
  }
  const connection = new ClassicPreset.Connection(source, wire.sourcePort, target, wire.targetPort);
  connection.id = wire.id;
  ownWires.add(wire.id);
  try { await editor.addConnection(connection); } finally { ownWires.delete(wire.id); }
 };
 const removeWire = async (id: string) => {
  if (!editor.getConnection(id)) return;
  ownWires.add(id);
  try { await editor.removeConnection(id); } finally { ownWires.delete(id); }
 };
 const updateNode = async (data: BlueprintNode) => {
  const node = editor.getNode(data.id) as GraphNode | undefined;
  if (!node) return;
  // A wire on a port that is gone or retyped must leave the canvas before the port does.
  for (const c of editor.getConnections()) {
   if (c.source !== data.id && c.target !== data.id) continue;
   const source = c.source === data.id ? data : (editor.getNode(c.source) as GraphNode | undefined)?.data;
   const target = c.target === data.id ? data : (editor.getNode(c.target) as GraphNode | undefined)?.data;
   if (!source || !target || !connectionType(source, String(c.sourceOutput), target, String(c.targetInput))) await removeWire(c.id);
  }
  node.data = data;
  node.syncPorts();
  await area.update('node', data.id);
  socketPositions.remeasureNode(data.id);
 };
 const rebuild = async (graph: BlueprintGraph) => {
  precountedWires.clear();
  signals?.clear();
  batchWired = new Set();
  socketPositions.beginBatch();
  try {
   await editor.clear();
   const addedIds = new Set(graph.nodes.map(node => node.id));
   const wiredByNode = precountWired(graph, addedIds, graph.connections);
   for (const node of graph.nodes) await addNode(node, wiredByNode.get(node.id));
  } finally {
   socketPositions.endBatch();
  }
  try {
   for (const wire of graph.connections) await addWire(wire);
  } finally {
   precountedWires.clear();
   const dirtyNodes = batchWired;
   batchWired = null;
   for (const id of dirtyNodes) { await area.update('node', id); socketPositions.remeasureNode(id); }
  }
 };
 const apply = async (graph: BlueprintGraph) => {
  if (destroyed) return;
  signals?.setEnabled(graph.enabled);
  if (!dirty && graph === shown) return;
  const patch = graphPatch(shown, graph);
  const oldTypes = new Map(shown.nodes.map(node => [node.id, node.type] as const));
  applying = true; log = [];
  precountedWires.clear();
  batchWired = new Set();
  try {
   if (dirty) throw new Error('canvas out of sync');
   const retyped = new Set<string>(patch.updateNodes.filter(node => oldTypes.get(node.id) !== node.type).map(node => node.id));
   const addedWires = new Set(patch.addConnections.map(wire => wire.id));
   const again = graph.connections.filter(wire => !addedWires.has(wire.id) && (retyped.has(wire.sourceNodeId) || retyped.has(wire.targetNodeId)));
   const wiresToAdd = [...patch.addConnections, ...again];
   const freshNodeIds = new Set<string>([...patch.addNodes.map(node => node.id), ...retyped]);
   const wiredByNode = precountWired(graph, freshNodeIds, wiresToAdd);
   socketPositions.beginBatch();
   try {
    for (const id of patch.removeConnections) await removeWire(id);
    for (const id of patch.removeNodes) if (editor.getNode(id)) await editor.removeNode(id);
    for (const node of patch.addNodes) await addNode(node, wiredByNode.get(node.id));
    for (const node of patch.updateNodes) {
     if (!retyped.has(node.id)) { await updateNode(node); continue; }
     for (const c of editor.getConnections()) if (c.source === node.id || c.target === node.id) await removeWire(c.id);
     await editor.removeNode(node.id);
     await addNode(node, wiredByNode.get(node.id));
    }
    for (const move of patch.moveNodes) {
     if (dragPicked === move.id || draggedPositions.has(move.id)) continue;
     await place(move.id, move.position);
    }
   } finally {
    socketPositions.endBatch();
   }
   for (const wire of wiresToAdd) await addWire(wire);
  } catch {
   // A partial patch leaves the canvas unknown, so rebuild it from the target graph.
   silent = true; log = [];
   try { await rebuild(graph); dirty = false; } catch { dirty = true; } finally { silent = false; }
  } finally {
   applying = false;
   precountedWires.clear();
   const dirtyNodes = batchWired;
   batchWired = null;
   if (dirtyNodes && dirtyNodes.size > 0) {
    for (const id of dirtyNodes) { await area.update('node', id); socketPositions.remeasureNode(id); }
   }
  }
  comments?.sync(graph.comments ?? []);
  signals?.setEnabled(graph.enabled);
  shown = log.reduce((current, change) => change(current), graph);
  log = [];
 };
 const show = (graph: BlueprintGraph) => (queue = queue.then(() => apply(graph)).catch(() => undefined));

 const authoring = mountAuthoring({ container, area, editor, selector, selectable, render: options.render !== false, graphId, handlers, editable: () => editable, shown: () => shown, track, place });
 const { comments } = authoring;
 const behindNodes = () => {
  const children = area.area.content.holder.children;
  if (!children) return null;
  for (let i = 0; i < children.length; i++) {
   const element = children[i];
   if (element && !comments?.owns(element)) return element;
  }
  return null;
 };
 const clearComments = () => { if (comments && comments.selected().length > 0) { comments.select([], false); handlers.onCommentSelect?.([]); } };

 const zoomBy = async (factor: number) => {
  const step = zoomStep(area.area.transform, { width: container.clientWidth, height: container.clientHeight }, factor);
  await area.area.zoom(step.zoom, step.ox, step.oy);
  signals?.syncTransform(area.area.transform);
 };
 const zoomToFit = async () => {
  const nodes = editor.getNodes();
  if (nodes.length === 0) {
   await area.area.translate(0, 0);
   await area.area.zoom(1, 0, 0);
  } else {
   await AreaExtensions.zoomAt(area, nodes);
  }
  signals?.syncTransform(area.area.transform);
 };

 await show(initial);
 await zoomToFit();
 return {
  center() {
   const { x, y, k } = area.area.transform;
   return { x: Math.round((container.clientWidth / 2 - x) / k - 90), y: Math.round((container.clientHeight / 2 - y) / k - 40) };
  },
  show,
  selected: () => [...selector.entities.values()].filter(entity => entity.label === 'node').map(entity => entity.id),
  selectMany(ids) { ids.forEach((id, i) => { if (editor.getNode(id)) selectable.select(id, i > 0); }); },
  pointer: () => ({ x: Math.round(area.area.pointer.x), y: Math.round(area.area.pointer.y) }),
  select(nodeId) {
   if (nodeId === null) { for (const node of editor.getNodes()) selectable.unselect(node.id); clearComments(); return; }
   if (editor.getNode(nodeId)) selectable.select(nodeId, false);
  },
  setEditable(next) {
   if (next === editable) return;
   editable = next;
   for (const node of editor.getNodes() as GraphNode[]) { node.editable = next; void area.update('node', node.id); }
  },
  refreshCurrent() {
   // Only a node whose button values change is drawn again, so a scene change does not disturb an inline edit.
   for (const node of editor.getNodes() as GraphNode[]) {
    if (node.data.type !== 'property.set' && node.data.type !== 'camera.orbitCharacter') continue;
    const shown = JSON.stringify(node.current());
    if (shown === node.shownCurrent) continue;
    node.shownCurrent = shown;
    void area.update('node', node.id);
   }
  },
  setDebugValues(next) {
   debugValues = next;
   for (const node of editor.getNodes() as GraphNode[]) {
    const value = next.get(node.id) ?? null;
    if (value?.text === node.debug?.text && value?.time === node.debug?.time) continue;
    node.debug = value;
    void area.update('node', node.id);
   }
  },
  zoomIn: () => zoomBy(ZOOM_STEP),
  zoomOut: () => zoomBy(1 / ZOOM_STEP),
  zoomToFit,
  destroy() { destroyed = true; dragPicked = null; draggedPositions.clear(); signals?.destroy(); socketPositions.destroy(); container.removeEventListener('pointerdown', pick, true); window.removeEventListener('pointerup', unpick); window.removeEventListener('pointercancel', unpick); authoring.destroy(); accumulating.destroy(); area.destroy(); },
  selectedComments: () => comments?.selected() ?? [],
  selectComments(ids) { comments?.select(ids, false); handlers.onCommentSelect?.(comments?.selected() ?? []); },
  boxes: authoring.boxes,
  sizes: () => new Map(authoring.boxes().map(box => [box.id, { width: box.width, height: box.height }] as const)),
 };
}

interface AuthoringContext {
 container: HTMLElement; area: AreaPlugin<Schemes, AreaExtra>; editor: NodeEditor<Schemes>;
 selector: ReturnType<typeof AreaExtensions.selector>; selectable: ReturnType<typeof AreaExtensions.selectableNodes>;
 render: boolean; graphId: string; handlers: ReteBlueprintHandlers;
 editable(): boolean; shown(): BlueprintGraph; track(change: (graph: BlueprintGraph) => BlueprintGraph): void; place(id: string, position: BlueprintNode['position']): Promise<void>;
}
// Box select and the comment layer. They send operations like any other user gesture: the change goes into `shown`, then to the handlers.
function mountAuthoring(context: AuthoringContext): { comments: CommentLayer | null; boxes(): Box[]; destroy(): void } {
 const { container, area, editor, selector, selectable, graphId, handlers } = context;
 const send = (ops: BlueprintOp[]) => {
  if (ops.length === 0) return;
  context.track(graph => { const result = applyBlueprintOps([graph], ops); return result.ok ? result.data[0]! : graph; });
  handlers.onOps(ops);
 };
 const boxes = (): Box[] => editor.getNodes().map(node => {
  const view = area.nodeViews.get(node.id), element = view?.element as HTMLElement | undefined;
  return { id: node.id, x: view?.position.x ?? 0, y: view?.position.y ?? 0, width: element?.offsetWidth || DEFAULT_NODE_SIZE.width, height: element?.offsetHeight || DEFAULT_NODE_SIZE.height };
 });
 const unselectNodes = () => { for (const node of editor.getNodes()) selectable.unselect(node.id); };
 // A Shift drag draws the selection rectangle, so the area pans only without Shift.
 area.area.setDragHandler(new Drag({ down: event => !(event.pointerType === 'mouse' && event.button !== 0) && !event.shiftKey, move: () => true }));
 let inside: string[] = [];
 const moveComment = (comment: BlueprintComment, to: { x: number; y: number }, phase: DragPhase) => {
  if (phase === 'start') { selector.release(); inside = nodesInComment(comment, boxes()); return; }
  const dx = to.x - comment.position.x, dy = to.y - comment.position.y;
  for (const nodeId of inside) {
   const node = context.shown().nodes.find(item => item.id === nodeId);
   if (node) void context.place(nodeId, { x: node.position.x + dx, y: node.position.y + dy });
  }
  if (phase === 'end') { send(commentMoveOps(context.shown(), comment.id, to, inside)); inside = []; }
 };
 const comments = context.render ? createCommentLayer(area.area.content.holder, () => area.area.transform.k, {
  select(ids, add) {
   if (!add) { unselectNodes(); handlers.onSelect(null); }
   comments!.select(ids, add);
   handlers.onCommentSelect?.(comments!.selected());
  },
  move(id, to, phase) { const comment = context.shown().comments?.find(item => item.id === id); if (comment) moveComment(comment, to, phase); },
  resize(id, size) { send([{ kind: 'updateComment', graphId, commentId: id, size }]); },
  menu(id, client) { handlers.onContextMenu?.({ kind: 'comment', commentId: id }, client); },
  open(id) { handlers.onCommentOpen?.(id); },
  focus() { container.focus({ preventScroll: true }); },
  editable: () => context.editable(),
 }) : null;
 const toCanvas = (client: { x: number; y: number }) => {
  const { x, y, k } = area.area.transform, box = container.getBoundingClientRect();
  return { x: (client.x - box.left - x) / k, y: (client.y - box.top - y) / k };
 };
 const selectBox = (rect: Rect, add: boolean) => {
  const previous = add ? { nodeIds: [...selector.entities.values()].filter(entity => entity.label === 'node').map(entity => entity.id), commentIds: comments?.selected() ?? [] } : null;
  const chosen = boxSelection(rect, boxes(), comments?.boxes() ?? [], previous);
  if (!add) unselectNodes();
  for (const id of chosen.nodeIds) void selectable.select(id, true);
  comments?.select(chosen.commentIds, false);
  handlers.onSelect(chosen.nodeIds.length === 1 && chosen.commentIds.length === 0 ? chosen.nodeIds[0]! : null);
  handlers.onCommentSelect?.(comments?.selected() ?? []);
 };
 const empty = (target: EventTarget | null) => target === container || target === area.area.content.holder;
 const detach = attachBoxSelect(container, empty, toCanvas, selectBox);
 return { comments, boxes, destroy() { detach(); comments?.destroy(); } };
}
