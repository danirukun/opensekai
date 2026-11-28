import { expect, it } from 'vitest';
import fixture from '../../../fixtures/protocol/blueprint-set.json';
import { applyBlueprintOps, BlueprintSetSchema } from '@opensekai/contracts';
import { deepEqual, graphPatch } from '../src/blueprints/graph-patch';

it('computes the minimal canvas patch between two graph versions', () => {
 const [before] = BlueprintSetSchema.parse(fixture.blueprints).slice(1);
 const after = applyBlueprintOps([before!], [
  { kind: 'moveNode', graphId: 'flash-marker', nodeId: 'wait', position: { x: 1, y: 2 } },
  { kind: 'setNodeSettings', graphId: 'flash-marker', nodeId: 'wait', settings: { seconds: 3 } },
  { kind: 'removeNode', graphId: 'flash-marker', nodeId: 'off' },
 ]);
 if (!after.ok) throw new Error();
 expect(graphPatch(before, after.data[0])).toEqual({
  removeConnections: ['w5'], removeNodes: ['off'], addNodes: [],
  updateNodes: [expect.objectContaining({ id: 'wait', settings: { seconds: 3 } })],
  moveNodes: [{ id: 'wait', position: { x: 1, y: 2 } }], addConnections: [],
 });
});

it('redraws a node whose inline values changed', () => {
 const [before] = BlueprintSetSchema.parse(fixture.blueprints).slice(1);
 const after = applyBlueprintOps([before!], [{ kind: 'setNodeInput', graphId: 'flash-marker', nodeId: 'show', port: 'visible', value: true }]);
 if (!after.ok) throw new Error();
 expect(graphPatch(before, after.data[0]).updateNodes).toEqual([expect.objectContaining({ id: 'show', inputs: { visible: true } })]);
});

it('short-circuits identical graph references and compares nested values structurally', () => {
 const [before] = BlueprintSetSchema.parse(fixture.blueprints).slice(1);
 expect(graphPatch(before, before)).toEqual({
  removeConnections: [], removeNodes: [], addNodes: [], updateNodes: [], moveNodes: [], addConnections: [],
 });
 expect(deepEqual({ a: 1, b: [2, { c: 3 }] }, { b: [2, { c: 3 }], a: 1 })).toBe(true);
 expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
 expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
 expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
 expect(deepEqual({ a: 1 }, [1])).toBe(false);
});
