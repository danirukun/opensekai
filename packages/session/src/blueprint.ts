import type { OverrideWrite } from './overrides';
import type { OrbitWrite } from './tweens';
import type { ExpressionEffect } from './expressions';
import type { BoneLayerEffect } from './bone-offsets';
import type { BlendShapeEffect } from './blend-shapes';
import type { LookAtEffect } from './look-at';
import type { PlayOneShotOverlayEffect } from './one-shot-overlays';
import type { LaunchPropEffect } from './physics/launch';
import { DEBUG_EFFECT_KINDS, type DebugEffect, type DebugValueSample } from './debug-log';
import { BlueprintLimitError, checkBlueprintValue, clearNodeState, cloneState, EVALUATORS, NO_ENV, type BlueprintValue, type Evaluator, type NodeRequest, type RunEnv, type RunState } from './blueprint-eval';
import { BlueprintGraphSchema, blueprintPorts, nodeDefinition, connectionType, ownPort, unconnectedInputValue, type AvatarAnimation, type BlueprintConnection, type BlueprintGraph, type BlueprintNode, type Id, type PortShape, type Reply } from '@opensekai/contracts';

export type SceneEffect =
 | { kind: 'setVisibility'; entityId: Id; visible: boolean }
 | { kind: 'toggleVisibility'; entityId: Id }
 | { kind: 'toggleMeshes'; entityId: Id; names: string[] }
 | { kind: 'setMeshesVisible'; entityId: Id; names: string[]; visible: boolean }
 | { kind: 'setAvatarAnimation'; entityId: Id; animation: AvatarAnimation }
 | { kind: 'selectCamera'; outputId: Id; cameraId: Id };
export type CharacterLayerEffect = BlendShapeEffect | LookAtEffect;
export type BlueprintEffect = SceneEffect | OverrideWrite | OrbitWrite | ExpressionEffect | BoneLayerEffect | CharacterLayerEffect | PlayOneShotOverlayEffect | LaunchPropEffect | DebugEffect;
export const isOverrideEffect = (effect: BlueprintEffect): effect is OverrideWrite => effect.kind === 'setProperty' || effect.kind === 'moveEntity' || effect.kind === 'setMaterial';
export const isOrbitEffect = (effect: BlueprintEffect): effect is OrbitWrite => effect.kind === 'orbitCamera';
export const isExpressionEffect = (effect: BlueprintEffect): effect is ExpressionEffect => effect.kind === 'setExpression' || effect.kind === 'toggleExpression';
export const isOneShotEffect = (effect: BlueprintEffect): effect is PlayOneShotOverlayEffect => effect.kind === 'playOneShotOverlay';
export const isBoneOffsetEffect = (effect: BlueprintEffect): effect is BoneLayerEffect => effect.kind === 'offsetBone' || effect.kind === 'offsetBoneTranslation' || effect.kind === 'offsetBoneScale';
export const isCharacterLayerEffect = (effect: BlueprintEffect): effect is CharacterLayerEffect => effect.kind === 'setBlendShape' || effect.kind === 'lookAt';
// A launch changes no saved value (physics slice 4 R16), so it is not a scene effect.
export const isLaunchEffect = (effect: BlueprintEffect): effect is LaunchPropEffect => effect.kind === 'launchProp';
export const isDebugEffect = (effect: BlueprintEffect): effect is DebugEffect => DEBUG_EFFECT_KINDS.has(effect.kind);
export const isSceneEffect = (effect: BlueprintEffect): effect is SceneEffect => !isOverrideEffect(effect) && !isOrbitEffect(effect) && !isExpressionEffect(effect) && !isOneShotEffect(effect) && !isBoneOffsetEffect(effect) && !isCharacterLayerEffect(effect) && !isLaunchEffect(effect) && !isDebugEffect(effect);
export interface CompiledBlueprint { graph: BlueprintGraph; nodes: Map<Id, BlueprintNode>; ports: Map<Id, PortShape>; dataIn: Map<string, BlueprintConnection>; flowNext: Map<string, BlueprintConnection> }
export interface PendingDelay { nodeId: Id; dueMs: number }
export interface FlowBudget { visits: number; effects: number }
// `debug` holds the Debug Value samples of the run; they are not effects.
export interface FlowResult { effects: BlueprintEffect[]; delays: PendingDelay[]; state: RunState; requests: NodeRequest[]; debug: DebugValueSample[] }

const MAX_EVENT_VISITS = 512;
const MAX_LOOP_ITERATIONS = 64;
class LoopLimit extends Error {}
type Frame = { kind: 'enter'; nodeId: Id; port: string } | { kind: 'loop'; nodeId: Id; index: number; last: number; clear: boolean };
const evaluator = (node: BlueprintNode) => EVALUATORS[node.type] as Evaluator<BlueprintNode>;
// Debug Value nodes that the run read, with the value that the run read. Each other Debug Value node (a watch) reads the
// outputs that the run computed (the last value of each), and evaluates the rest on one copy of the state at the start of the
// run, never on the state after the run, where Random has moved on. A watch that fails has no value.
const debugValues = (compiled: CompiledBlueprint, initial: () => RunState, env: RunEnv, observed: ReadonlyMap<Id, BlueprintValue>, computed: ReadonlyMap<string, BlueprintValue>): DebugValueSample[] => {
 let scratch: RunState | undefined;
 return compiled.graph.nodes.flatMap(node => {
  if (node.type !== 'debug.value') return [];
  let value = observed.get(node.id);
  if (value === undefined) try { value = readInput(compiled, scratch ??= initial(), node.id, 'value', env, undefined, computed); } catch { return []; }
  return [{ nodeId: node.id, valueType: node.settings.valueType, value }];
 });
};
export const fail = (message: string, ids: string[] = []): Reply<never> => ({ ok: false, error: { code: 'INVALID_INPUT', message, ids } });
const key = (nodeId: string, port: string) => `${nodeId}\0${port}`;

const cycleIn = (ids: Id[], edges: Map<Id, Id[]>): Id | null => {
 const visiting = new Set<Id>(), done = new Set<Id>();
 const visit = (id: Id): boolean => {
  if (visiting.has(id)) return false;
  if (done.has(id)) return true;
  visiting.add(id);
  for (const next of edges.get(id) ?? []) if (!visit(next)) return false;
  visiting.delete(id); done.add(id);
  return true;
 };
 return ids.find(id => !visit(id)) ?? null;
};

export function compileBlueprint(input: unknown): Reply<CompiledBlueprint> {
 const parsed = BlueprintGraphSchema.safeParse(input);
 if (!parsed.success) return fail('Invalid Blueprint document');
 const graph = parsed.data;
 const variables = new Map(graph.variables.map(variable => [variable.id, variable.type]));
 for (const node of graph.nodes) {
  const field = nodeDefinition(node.type).fields.find(item => item.kind === 'variable' || item.kind === 'typedVariable');
  const settings = node.settings as Record<string, unknown>;
  const expected = field?.kind === 'variable' ? field.variableType : field?.kind === 'typedVariable' ? settings[field.typeKey] : undefined;
  if (field && variables.get(settings[field.key] as string) !== expected) return fail('Blueprint variable is missing', [node.id]);
 }
 const nodes = new Map(graph.nodes.map(node => [node.id, node]));
 const dataIn = new Map<string, BlueprintConnection>();
 const flowNext = new Map<string, BlueprintConnection>();
 const dataEdges = new Map<Id, Id[]>(), flowEdges = new Map<Id, Id[]>();
 const push = (edges: Map<Id, Id[]>, from: Id, to: Id) => edges.set(from, [...(edges.get(from) ?? []), to]);
 for (const connection of graph.connections) {
  const source = nodes.get(connection.sourceNodeId), target = nodes.get(connection.targetNodeId);
  if (!source || !target) return fail('Blueprint connection references a missing node', [connection.sourceNodeId, connection.targetNodeId]);
  const type = connectionType(source, connection.sourcePort, target, connection.targetPort);
  if (!type) return fail('Blueprint ports do not match', [source.id, target.id]);
  if (type === 'flow') {
   if (flowNext.has(key(source.id, connection.sourcePort))) return fail('Blueprint flow output has multiple connections', [source.id]);
   flowNext.set(key(source.id, connection.sourcePort), connection);
   // The exit of Delay and Debounce and the On Transition End of Set Asset Property and Camera Orbit Character run in a later run, so they are not an immediate cycle.
   if (source.type !== 'flow.delay' && source.type !== 'flow.debounce' && !((source.type === 'property.set' || source.type === 'camera.orbitCharacter') && connection.sourcePort === 'transitionEnd')) push(flowEdges, source.id, target.id);
  } else {
   if (dataIn.has(key(target.id, connection.targetPort))) return fail('Blueprint input has multiple connections', [target.id]);
   dataIn.set(key(target.id, connection.targetPort), connection);
   push(dataEdges, source.id, target.id);
  }
 }
 const ids = graph.nodes.map(node => node.id);
 const cycle = cycleIn(ids, dataEdges) ?? cycleIn(ids, flowEdges);
 if (cycle) return fail('Blueprint has an immediate cycle', [cycle]);
 return { ok: true, data: { graph, nodes, ports: new Map(graph.nodes.map(node => [node.id, blueprintPorts(node)])), dataIn, flowNext } };
}

// A data input reads its wire, else the inline value on the node, else the default of its type.
// `record` sees each data output that the read computes; `known` holds outputs that the read takes as computed.
const readInput = (compiled: CompiledBlueprint, state: RunState, nodeId: Id, port: string, env: RunEnv, record?: (nodeId: Id, output: string, value: BlueprintValue) => void, known?: ReadonlyMap<string, BlueprintValue>): BlueprintValue => {
 const cache = new Map<string, BlueprintValue>(known ?? []);
 const input = (id: Id, name: string): BlueprintValue => {
  const wire = compiled.dataIn.get(key(id, name));
  return wire ? evaluate(wire.sourceNodeId, wire.sourcePort) : unconnectedInputValue(compiled.nodes.get(id)!, name, compiled.ports.get(id)!);
 };
 const evaluate = (id: Id, out: string): BlueprintValue => {
  const cached = cache.get(key(id, out));
  if (cached !== undefined) return cached;
  const node = compiled.nodes.get(id)!;
  const data = evaluator(node).data;
  const type = ownPort(compiled.ports.get(id)!, 'outputs', out);
  if (!data || !type || type === 'flow') throw new Error('Blueprint has an invalid data source');
  const result = data(node, out, name => input(id, name), state, env);
  checkBlueprintValue(type, result);
  record?.(id, out, result);
  cache.set(key(id, out), result);
  return result;
 };
 return input(nodeId, port);
};

// `seed` writes into the state copy before the run (an On Event payload), so a failed run leaves the stored state as it was.
export function runFlow(compiled: CompiledBlueprint, start: { nodeId: Id; port: string }, state: RunState, budget: FlowBudget, nowMs: number, env: RunEnv = NO_ENV, seed?: (state: RunState) => void): Reply<FlowResult> {
 const next = cloneState(state);
 seed?.(next);
 const effects: BlueprintEffect[] = [], delays: PendingDelay[] = [], stack: Frame[] = [], requests: NodeRequest[] = [];
 const observed = new Map<Id, BlueprintValue>(), computed = new Map<string, BlueprintValue>();
 const record = (id: Id, output: string, value: BlueprintValue) => {
  computed.set(key(id, output), value);
  if (compiled.nodes.get(id)!.type === 'debug.value') observed.set(id, value);
 };
 // Only a graph with a Debug Value node keeps the outputs of the run.
 const watching = compiled.graph.nodes.some(node => node.type === 'debug.value');
 const initial = () => { const copy = cloneState(state); seed?.(copy); return copy; };
 const follow = (nodeId: Id, ports: string[]) => {
  for (const port of [...ports].reverse()) { const wire = compiled.flowNext.get(key(nodeId, port)); if (wire) stack.push({ kind: 'enter', nodeId: wire.targetNodeId, port: wire.targetPort }); }
 };
 follow(start.nodeId, [start.port]);
 const endLoop = (nodeId: Id, clear: boolean) => {
  if (clear) { next.loops.delete(nodeId); clearNodeState(next, nodeId); }
  follow(nodeId, ['completed']);
 };
 let visits = 0;
 while (stack.length > 0) {
  const frame = stack.pop()!;
  // A loop step is not a node visit; the iteration limit bounds it.
  if (frame.kind === 'loop') {
   if (frame.index > frame.last) { endLoop(frame.nodeId, frame.clear); continue; }
   next.loops.set(frame.nodeId, frame.index);
   // The next iteration waits under the body, so all flow after `body` runs first.
   stack.push({ ...frame, index: frame.index + 1 });
   follow(frame.nodeId, ['body']);
   continue;
  }
  if (++visits > MAX_EVENT_VISITS || --budget.visits < 0) return fail('Blueprint run exceeded its flow limit', [start.nodeId]);
  const node = compiled.nodes.get(frame.nodeId)!;
  const flow = evaluator(node).flow;
  if (!flow) return fail('Blueprint flow reached a data node', [node.id]);
  let failure: Reply<never> | null = null;
  try {
   flow(node, {
    port: frame.port, state: next, nowMs, env,
    read: port => readInput(compiled, next, node.id, port, env, watching ? record : undefined),
    follow: (...ports) => follow(node.id, ports),
    emit: effect => {
     // Debug effects stay outside the effect budget; the visit budget bounds them.
     if (!isDebugEffect(effect) && --budget.effects < 0) { failure ??= fail('Blueprint run exceeded its operation limit', [node.id]); return; }
     effects.push(effect); follow(node.id, ['exit']);
    },
    // One effect unit for each call, not for each effect: the list is bounded by the schema (32 bones), and a unit for each bone would use up the graph's tick budget.
    emitEach: list => {
     if (list.some(effect => !isDebugEffect(effect)) && --budget.effects < 0) { failure ??= fail('Blueprint run exceeded its operation limit', [node.id]); return; }
     effects.push(...list); follow(node.id, ['exit']);
    },
    delay: seconds => { delays.push({ nodeId: node.id, dueMs: nowMs + seconds * 1000 }); },
    request: request => { requests.push({ ...request, nodeId: node.id }); },
    loop: (first, last, options = {}) => {
     if (last - first + 1 > (options.limit ?? MAX_LOOP_ITERATIONS)) throw new LoopLimit();
     if (last < first) endLoop(node.id, options.clear === true);
     else stack.push({ kind: 'loop', nodeId: node.id, index: first, last, clear: options.clear === true });
    },
   });
  } catch (error) { return fail(error instanceof LoopLimit ? 'Blueprint loop exceeded its iteration limit' : error instanceof BlueprintLimitError ? 'Blueprint value exceeds its limit' : 'Blueprint data could not be evaluated', [node.id]); }
  if (failure) return failure;
 }
 return { ok: true, data: { effects, delays, state: next, requests, debug: watching ? debugValues(compiled, initial, env, observed, computed) : [] } };
}
