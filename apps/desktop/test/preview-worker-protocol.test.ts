import { describe, expect, it } from 'vitest';
import {
 createRpcTracker,
 serializeKeyEvent,
 serializeMouseEvent,
 serializePointerEvent,
 serializeWheelEvent,
} from '../src/preview-worker-protocol';

describe('preview-worker-protocol', () => {
 it('serializes DOM input events into plain structured-cloneable records', () => {
  expect(serializePointerEvent({ pointerId: 3, button: 0, pointerType: 'mouse', clientX: 120, clientY: 240 })).toEqual({
   pointerId: 3,
   button: 0,
   pointerType: 'mouse',
   clientX: 120,
   clientY: 240,
  });
  expect(serializeWheelEvent({ deltaY: -120, deltaMode: 0 })).toEqual({ deltaY: -120, deltaMode: 0 });
  expect(serializeKeyEvent({ key: 'Tab', code: 'Tab', shiftKey: false, ctrlKey: true, altKey: false, metaKey: false })).toEqual({
   key: 'Tab',
   code: 'Tab',
   shiftKey: false,
   ctrlKey: true,
   altKey: false,
   metaKey: false,
  });
  expect(serializeMouseEvent({ button: 2, clientX: 10, clientY: 20, isTrusted: true })).toEqual({
   button: 2,
   clientX: 10,
   clientY: 20,
   isTrusted: true,
  });
 });

 it('correlates RPC replies and rejects pending calls on shutdown', async () => {
  const rpc = createRpcTracker();
  const id1 = rpc.nextId();
  const id2 = rpc.nextId();
  const p1 = rpc.register<{ ok: true; data: { revision: number } }>(id1);
  const p2 = rpc.register<unknown>(id2);

  rpc.settle({ kind: 'rpcReply', id: id1, ok: true, value: { ok: true, data: { revision: 7 } } });
  await expect(p1).resolves.toEqual({ ok: true, data: { revision: 7 } });

  rpc.rejectAll(new Error('Worker disposed'));
  await expect(p2).rejects.toThrow('Worker disposed');
 });
});
