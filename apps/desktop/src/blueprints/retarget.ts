import { nodeDefinition, type BlueprintGraph, type BlueprintOp, type Id, type SceneView } from '@opensekai/contracts';

type Node = BlueprintGraph['nodes'][number];
// The settings of a node that can name a character: a Character field, or a field that takes any asset of the scene.
const entityKeys = (node: Node): string[] => nodeDefinition(node.type).fields.flatMap(field => field.kind === 'avatar' || field.kind === 'entity' ? [field.key] : []);
const named = (node: Node): unknown[] => { const settings = node.settings as Record<string, unknown>; return entityKeys(node).map(key => settings[key]); };

/** The characters of the scene that the nodes of the graph name, in scene order. */
export function graphCharacters(graph: BlueprintGraph | null, scene: SceneView | null): Id[] {
 const ids = new Set(graph?.nodes.flatMap(named) ?? []);
 return (scene?.entities ?? []).flatMap(entity => entity.kind === 'avatar' && ids.has(entity.id) ? [entity.id] : []);
}

/** The one character that the graph works on. Null when its nodes name no character, or more than one. */
export function graphCharacter(graph: BlueprintGraph | null, scene: SceneView | null): Id | null {
 const ids = graphCharacters(graph, scene);
 return ids.length === 1 ? ids[0]! : null;
}

/**
 * The edits that point the graph at another character: each node setting that names `from` names `to`.
 * The other settings stay, so an expression or a mesh name that `to` does not have fails as it does on one node.
 */
export function retargetOps(graph: BlueprintGraph, from: Id, to: Id): BlueprintOp[] {
 if (from === to) return [];
 return graph.nodes.flatMap(node => {
  const settings = node.settings as Record<string, unknown>;
  const keys = entityKeys(node).filter(key => settings[key] === from);
  return keys.length ? [{ kind: 'setNodeSettings' as const, graphId: graph.id, nodeId: node.id, settings: { ...settings, ...Object.fromEntries(keys.map(key => [key, to])) } }] : [];
 });
}
