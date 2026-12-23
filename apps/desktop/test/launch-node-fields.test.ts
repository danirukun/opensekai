import { expect, it } from 'vitest';
import { makeSmokeScene, type SceneEntity, type SceneView } from '@opensekai/contracts';
import { dynamicPropOptions } from '../src/blueprints/fields';

// Physics slice 4 R9: the Prop choices of a Launch Prop node, and the default prop of the node.
const transform = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } as SceneEntity['transform'];
const mesh = (id: string, name: string, source: object, body?: 'dynamic' | 'fixed'): SceneEntity =>
 ({ id, name, visible: true, transform, kind: 'mesh', source, ...(body ? { physics: { body, shape: 'box', mass: 1, bounce: 0.3, friction: 0.5 } } : {}) }) as SceneEntity;
const sceneWith = (...entities: SceneEntity[]): SceneView => { const scene = makeSmokeScene(); scene.entities.push(...entities); return scene; };

it('lists each prop whose Body is Dynamic, with a model or without, in scene order', () => {
 const scene = sceneWith(mesh('shelf', 'Shelf', { kind: 'box' }, 'fixed'), mesh('ball', 'Ball', { kind: 'asset', assetId: 'fixture_glb_1' }, 'dynamic'), mesh('plain', 'Plain', { kind: 'box' }), mesh('crate', 'Crate', { kind: 'box' }, 'dynamic'));
 expect(dynamicPropOptions(scene)).toEqual([{ value: 'ball', label: 'Ball' }, { value: 'crate', label: 'Crate' }]);
});

it('lists nothing for a scene without a Dynamic prop, and for no scene', () => {
 expect(dynamicPropOptions(makeSmokeScene())).toEqual([]);
 expect(dynamicPropOptions(null)).toEqual([]);
});
