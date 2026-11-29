import { expect, it } from 'vitest';
import { applyBlueprintOps, cameraSwayTemplate, importBlueprint, makeSmokeScene, upperBodyRotationTemplate, type SceneEntity } from '@opensekai/contracts';
import { boneOptions } from '../src/blueprints/fields';
import { availableTemplates, cameraSway, templateAvatar, templateCamera, templatesEnabled, faceOnlyBodyMotion } from '../src/blueprints/templates';
import { currentInputValues, currentPropertyValue } from '../src/blueprints/current-value';
import { graphCharacter, graphCharacters, retargetOps } from '../src/blueprints/retarget';

const twoAvatars = () => {
 const scene = makeSmokeScene();
 const performer = scene.entities.find(entity => entity.id === 'performer')!;
 scene.entities.push({ ...structuredClone(performer), id: 'second', name: 'Second' } as SceneEntity);
 return scene;
};

it('targets the selected character, else the first avatar, and is unavailable with no avatar or 8 graphs', () => {
 const scene = twoAvatars();
 expect(templateAvatar(scene, 'second')).toEqual({ id: 'second', name: 'Second' });
 expect(templateAvatar(scene, 'marker')).toEqual({ id: 'performer', name: 'performer' });
 expect(templateAvatar(scene, null)).toEqual({ id: 'performer', name: 'performer' });
 const empty = { ...scene, entities: scene.entities.filter(entity => entity.kind !== 'avatar') };
 expect(templateAvatar(empty, null)).toBeNull();
 // A scene without an avatar still offers Camera Sway.
 expect(availableTemplates(empty).map(item => item.label)).toEqual(['Camera Sway']);
 expect(availableTemplates(scene).map(item => item.label)).toEqual(['Face-Only Body Motion', 'Camera Sway']);
 expect(templatesEnabled(empty, 0)).toBe(true);
 expect(templatesEnabled({ ...empty, entities: [] }, 0)).toBe(false);
 expect(templatesEnabled(scene, 7)).toBe(true);
 expect(templatesEnabled(scene, 8)).toBe(false);
});

it('imports an enabled Face-Only Body Motion graph for the target character, and keeps Upper Body Rotation for old graphs', () => {
 const reply = faceOnlyBodyMotion(twoAvatars(), 'second', () => 'g');
 if (!reply.ok) throw new Error(reply.error.message);
 expect(reply.data.report).toEqual({ graphId: 'g', enabled: true, remapped: [], missing: [] });
 expect(reply.data.graph.name).toBe('Face-Only Body Motion');
 const targets = reply.data.graph.nodes.flatMap(node => 'entityId' in node.settings ? [(node.settings as { entityId: string }).entityId] : []);
 expect(targets.length).toBeGreaterThan(0);
 expect(new Set(targets)).toEqual(new Set(['second']));
 expect(faceOnlyBodyMotion({ ...twoAvatars(), entities: [] }, null, () => 'g').ok).toBe(false);
 expect(upperBodyRotationTemplate({ id: 'second', name: 'Second' }).graph.name).toBe('Upper Body Rotation');
});

it('points a graph at another character: each node that names the old character names the new one', () => {
 const scene = twoAvatars();
 const reply = faceOnlyBodyMotion(scene, 'performer', () => 'g');
 if (!reply.ok) throw new Error(reply.error.message);
 const graph = reply.data.graph;
 expect(graphCharacter(graph, scene)).toBe('performer');
 const ops = retargetOps(graph, 'performer', 'second');
 // One edit for each node that names the character, and no edit for the math and variable nodes.
 const naming = graph.nodes.filter(node => 'entityId' in node.settings);
 expect(ops).toHaveLength(naming.length);
 expect(ops.length).toBeLessThanOrEqual(64);
 const applied = applyBlueprintOps([graph], ops);
 if (!applied.ok) throw new Error(applied.error.message);
 const moved = applied.data[0]!;
 expect(graphCharacter(moved, scene)).toBe('second');
 expect(JSON.stringify(moved)).not.toContain('"performer"');
 // Only the character changes: the same nodes, wires, variables, and other settings.
 expect(moved.connections).toEqual(graph.connections);
 expect(moved.variables).toEqual(graph.variables);
 expect(JSON.stringify(moved.nodes).replaceAll('"second"', '"performer"')).toBe(JSON.stringify(graph.nodes));
 expect(retargetOps(moved, 'second', 'second')).toEqual([]);
 expect(retargetOps(moved, 'performer', 'second')).toEqual([]);
});

it('has one character for a graph only when its nodes name exactly one character of the scene', () => {
 const scene = twoAvatars();
 const face = faceOnlyBodyMotion(scene, 'second', () => 'g');
 if (!face.ok) throw new Error(face.error.message);
 expect(graphCharacters(face.data.graph, scene)).toEqual(['second']);
 // A graph for a camera names no character.
 const main = scene.outputs.find(output => output.id === 'output_main')!.cameraId;
 const camera = scene.entities.find(entity => entity.id === main)!;
 if (camera.kind !== 'camera') throw new Error('fixture');
 const sway = importBlueprint(cameraSwayTemplate({ id: camera.id, name: camera.name, position: camera.transform.position, rotation: camera.transform.rotation, fovDegrees: camera.lens.fovDegrees }), scene, () => 'c');
 if (!sway.ok) throw new Error(sway.error.message);
 expect(graphCharacter(sway.data.graph, scene)).toBeNull();
 // A graph that names two characters has no single one to change.
 const first = face.data.graph.nodes.find(node => 'entityId' in node.settings)!;
 const mixed = { ...face.data.graph, nodes: face.data.graph.nodes.map(node => node.id === first.id ? { ...node, settings: { ...node.settings, entityId: 'performer' } } as typeof node : node) };
 expect(graphCharacters(mixed, scene)).toEqual(['performer', 'second']);
 expect(graphCharacter(mixed, scene)).toBeNull();
 // A character that is no longer in the scene is not a character of the graph.
 expect(graphCharacter(face.data.graph, { ...scene, entities: scene.entities.filter(entity => entity.id !== 'second') })).toBeNull();
 expect(graphCharacter(null, scene)).toBeNull();
 expect(graphCharacter(face.data.graph, null)).toBeNull();
});

it('labels humanoid bones for the bone picker', () => {
 expect(boneOptions().find(option => option.value === 'upperChest')).toEqual({ value: 'upperChest', label: 'Upper Chest' });
 expect(boneOptions()).toHaveLength(55);
});

it('imports Camera Sway for the selected camera, else the camera of the main output', () => {
 const scene = makeSmokeScene();
 const main = scene.outputs.find(output => output.id === 'output_main')!.cameraId;
 expect(templateCamera(scene, 'performer')?.id).toBe(main);
 const other = scene.entities.find(entity => entity.kind === 'camera' && entity.id !== main);
 if (other) expect(templateCamera(scene, other.id)?.id).toBe(other.id);
 const reply = cameraSway(scene, null, () => 'g');
 if (!reply.ok) throw new Error(reply.error.message);
 expect(reply.data.report).toEqual({ graphId: 'g', enabled: true, remapped: [], missing: [] });
 expect(reply.data.graph.name).toBe('Camera Sway');
 expect(reply.data.graph.nodes.filter(node => node.type === 'property.set').every(node => (node.settings as { entityId: string }).entityId === main)).toBe(true);
});

it('reads the committed value for Use current value, and is disabled for a wire, a missing entity, or no scene', () => {
 const scene = makeSmokeScene();
 const set = (property: string, entityId = 'camera_wide') => ({ id: 'n', version: 1 as const, type: 'property.set' as const, settings: { entityId, property }, position: { x: 0, y: 0 } }) as Parameters<typeof currentPropertyValue>[0];
 const camera = scene.entities.find(entity => entity.id === 'camera_wide')!;
 expect(currentPropertyValue(set('position'), false, scene)).toEqual(camera.transform.position);
 expect(currentPropertyValue(set('fovDegrees'), false, scene)).toBe(camera.kind === 'camera' ? camera.lens.fovDegrees : NaN);
 expect(currentPropertyValue(set('position'), true, scene)).toBeNull();
 expect(currentPropertyValue(set('position', 'gone'), false, scene)).toBeNull();
 expect(currentPropertyValue(set('position'), false, null)).toBeNull();
});

it('reads the orbit of the node camera for Use current value, and is disabled for a camera that cannot orbit (B32 R9)', () => {
 const scene = makeSmokeScene();
 const orbit = (cameraId = 'camera_wide') => ({ id: 'n', version: 1 as const, type: 'camera.orbitCharacter' as const, settings: { cameraId }, position: { x: 0, y: 0 } }) as Parameters<typeof currentInputValues>[0];
 // camera_wide is at (0, 1.2, 3); the pivot is the performer root (0, 0, 0) plus (0, 1.3, 0).
 scene.entities = scene.entities.map(entity => entity.id === 'camera_wide' && entity.kind === 'camera' ? { ...entity, navigation: { mode: 'orbitCharacter', sensitivity: 1, targetId: 'performer', pivotOffset: [0, 1.3, 0] } } : entity);
 expect(currentInputValues(orbit(), new Set(), scene)).toEqual({ yaw: 0, pitch: -1.9, distance: 3 });
 expect(currentInputValues(orbit(), new Set(['pitch']), scene)).toEqual({ yaw: 0, distance: 3 });
 expect(currentInputValues(orbit(), new Set(['yaw', 'pitch', 'distance']), scene)).toBeNull();
 expect(currentInputValues(orbit('camera_close'), new Set(), scene)).toBeNull();
 expect(currentInputValues(orbit('gone'), new Set(), scene)).toBeNull();
 expect(currentInputValues(orbit(), new Set(), null)).toBeNull();
 const set = { id: 's', version: 1 as const, type: 'property.set' as const, settings: { entityId: 'camera_wide', property: 'fovDegrees' }, position: { x: 0, y: 0 } } as Parameters<typeof currentInputValues>[0];
 expect(currentInputValues(set, new Set(), scene)).toEqual({ value: currentPropertyValue(set, false, scene) });
});
