import { expect, it } from 'vitest';
import { BlueprintNodeSchema, LAUNCH_BONES, LAUNCH_SPEED_DEFAULT, LAUNCH_SPEED_MAX, LAUNCH_SPEED_MIN, blueprintNodeCatalog, exportBlueprint, importBlueprint, makeSmokeScene, nodeDefinition, type BlueprintGraph, type DefaultRefs, type SceneView } from '../src';

// Physics slice 4 R8, R9: the Launch Prop node.
const keystroke = { code: 'KeyH', control: false, alt: false, shift: false, meta: false };
const refs: DefaultRefs = { avatarId: 'a', dynamicPropId: 'ball', propId: 'room', keystroke };
const settings = { entityId: 'ball', avatarId: 'a', bone: 'head', speed: 8 };
const node = (value: unknown) => ({ id: 'n', version: 1, type: 'prop.launch', settings: value, position: { x: 0, y: 0 } });

it('lists Launch Prop in Scene with one flow input, the flow output, and its four fields', () => {
 const entry = blueprintNodeCatalog().find(item => item.type === 'prop.launch')!;
 expect(entry).toMatchObject({ label: 'Launch Prop', category: 'Scene', portsDependOnSettings: false, ports: { inputs: { flow: 'flow' }, outputs: { exit: 'flow' } }, inputDefaults: {} });
 for (const keyword of ['launch', 'throw', 'ball', 'hit', 'physics']) expect(entry.keywords).toContain(keyword);
 expect(entry.settings).toMatchObject({ required: ['entityId', 'avatarId', 'bone', 'speed'], additionalProperties: false, properties: { bone: { enum: ['head', 'chest', 'hips'] }, speed: { minimum: 1, maximum: 30 } } });
 expect(nodeDefinition('prop.launch').fields).toEqual([
  { key: 'entityId', label: 'Prop', kind: 'dynamicProp' },
  { key: 'avatarId', label: 'Character', kind: 'avatar' },
  { key: 'bone', label: 'Bone', kind: 'choice', options: [{ value: 'head', label: 'Head' }, { value: 'chest', label: 'Chest' }, { value: 'hips', label: 'Hips' }] },
  { key: 'speed', label: 'Speed (m/s)', kind: 'number', min: 1, max: 30 },
 ]);
 expect([LAUNCH_BONES, LAUNCH_SPEED_MIN, LAUNCH_SPEED_MAX, LAUNCH_SPEED_DEFAULT]).toEqual([['head', 'chest', 'hips'], 1, 30, 8]);
});

it('defaults to the first Dynamic prop, the default character, Head, and 8 m/s, and needs both IDs', () => {
 const defaults = nodeDefinition('prop.launch').defaults;
 expect(defaults(refs)).toEqual(settings);
 expect(defaults({ ...refs, dynamicPropId: undefined })).toBeNull();
 expect(defaults({ ...refs, avatarId: undefined })).toBeNull();
});

it('accepts only the strict settings: two IDs, a bone of the list, and a finite speed in the range', () => {
 const accepts = (value: unknown) => BlueprintNodeSchema.safeParse(node(value)).success;
 expect(accepts(settings)).toBe(true);
 for (const bone of LAUNCH_BONES) expect(accepts({ ...settings, bone })).toBe(true);
 for (const speed of [1, 30, 12.5]) expect(accepts({ ...settings, speed })).toBe(true);
 for (const speed of [0.99, 30.01, -8, Number.NaN, Number.POSITIVE_INFINITY, '8', null]) expect(accepts({ ...settings, speed }), String(speed)).toBe(false);
 for (const bone of ['neck', 'Head', '', 1]) expect(accepts({ ...settings, bone }), String(bone)).toBe(false);
 expect(accepts({ ...settings, entityId: '' })).toBe(false);
 expect(accepts({ ...settings, avatarId: 5 })).toBe(false);
 expect(accepts({ ...settings, weight: 1 })).toBe(false);
 for (const key of Object.keys(settings)) { const { [key as keyof typeof settings]: _removed, ...rest } = settings; expect(accepts(rest), key).toBe(false); }
});

// R9: the two entity references follow the rules of the Look At references in a Blueprint file.
const graph = (entityId: string, avatarId: string): BlueprintGraph => ({ schemaVersion: 1, id: 'g', name: 'G', enabled: true, variables: [], nodes: [node({ ...settings, entityId, avatarId })], connections: [] } as BlueprintGraph);
const rename = (scene: SceneView, id: string, next: { id?: string; name?: string }): SceneView => ({ ...scene, entities: scene.entities.map(entity => entity.id === id ? { ...entity, ...next } : entity) } as SceneView);

it('exports the prop and the character as references, and remaps each one by name to an entity of its kind', () => {
 const scene = makeSmokeScene();
 const file = exportBlueprint(graph('marker', 'performer'), scene);
 expect(file.references).toEqual([{ id: 'marker', kind: 'mesh', name: 'marker' }, { id: 'performer', kind: 'avatar', name: 'performer' }]);
 const other = rename(rename(scene, 'marker', { id: 'ball_2' }), 'performer', { id: 'performer_2' });
 const imported = importBlueprint(file, other, () => 'new');
 if (!imported.ok) throw new Error(imported.error.message);
 expect(imported.data.graph.nodes[0]!.settings).toEqual({ ...settings, entityId: 'ball_2', avatarId: 'performer_2' });
 expect(imported.data.report).toMatchObject({ enabled: true, missing: [] });
 // A prop field does not take a character, and a character field does not take a prop.
 const swapped = importBlueprint(exportBlueprint(graph('performer', 'marker'), scene), scene, () => 'new');
 if (!swapped.ok) throw new Error(swapped.error.message);
 expect(swapped.data.report.missing.map(item => item.id)).toEqual(['performer', 'marker']);
});
