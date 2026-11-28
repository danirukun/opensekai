import { expect, it, vi } from 'vitest';
import { BaseAreaPlugin } from 'rete-area-plugin';
import { Scope } from 'rete';
import { createSocketPositionWatcher, measureElementCenter } from '../src/blueprints/socket-positions';

const makeBox = (left: number, top: number, width: number, height: number, parent: unknown = null, clientLeft = 0, clientTop = 0) => {
 let reads = 0;
 const el = {
  get offsetLeft() { reads++; return left; },
  offsetTop: top,
  offsetWidth: width,
  offsetHeight: height,
  offsetParent: parent,
  clientLeft,
  clientTop,
  setPosition(nextLeft: number, nextTop: number) { left = nextLeft; top = nextTop; },
  reads: () => reads,
 };
 return el;
};

class FakeArea extends BaseAreaPlugin<any, any> {
 nodeViews = new Map<string, { element: HTMLElement; position: { x: number; y: number } }>();
 constructor() { super('area'); }
}

const mountWatcher = () => {
 const area = new FakeArea();
 const child = new Scope<never, [any]>('render');
 area.use(child);
 const watcher = createSocketPositionWatcher<any>();
 watcher.attach(child);
 return { area, watcher };
};

it('measures element center across nested offsetParents', () => {
 const root = makeBox(0, 0, 200, 100);
 const row = makeBox(10, 20, 180, 20, root, 1, 2);
 const socket = makeBox(4, 6, 18, 18, row);
 expect(measureElementCenter(socket as unknown as HTMLElement, root as unknown as HTMLElement)).toEqual({ x: 24, y: 37 });
 const detached = makeBox(4, 6, 18, 18, null);
 expect(measureElementCenter(detached as unknown as HTMLElement, root as unknown as HTMLElement)).toBeNull();
});

it('batches socket measurements during beginBatch/endBatch and delivers only to matching listeners', async () => {
 const { area, watcher } = mountWatcher();
 const rootA = makeBox(0, 0, 160, 80);
 const rootB = makeBox(0, 0, 160, 80);
 area.nodeViews.set('a', { element: rootA as unknown as HTMLElement, position: { x: 100, y: 50 } });
 area.nodeViews.set('b', { element: rootB as unknown as HTMLElement, position: { x: 400, y: 200 } });
 const sockA = makeBox(150, 10, 18, 18, rootA);
 const sockB = makeBox(0, 10, 18, 18, rootB);

 watcher.beginBatch();
 await area.emit({ type: 'rendered', data: { type: 'socket', nodeId: 'a', side: 'output', key: 'flow', element: sockA } });
 await area.emit({ type: 'rendered', data: { type: 'socket', nodeId: 'b', side: 'input', key: 'flow', element: sockB } });
 // Neither socket was read before endBatch().
 expect(sockA.reads()).toBe(0);
 expect(sockB.reads()).toBe(0);
 watcher.endBatch();
 expect(sockA.reads()).toBe(1);
 expect(sockB.reads()).toBe(1);

 const onA1 = vi.fn(), onA2 = vi.fn(), onB = vi.fn();
 watcher.listen('a', 'output', 'flow', onA1);
 expect(onA1).toHaveBeenCalledTimes(1);
 expect(onA1).toHaveBeenLastCalledWith({ x: 259, y: 69 });

 // Subscribing a second listener on node 'a' only calls the new listener, not existing ones.
 watcher.listen('a', 'output', 'flow', onA2);
 expect(onA1).toHaveBeenCalledTimes(1);
 expect(onA2).toHaveBeenCalledTimes(1);

 watcher.listen('b', 'input', 'flow', onB);
 expect(onB).toHaveBeenCalledTimes(1);
 expect(onB).toHaveBeenLastCalledWith({ x: 409, y: 219 });

 // Translating node 'a' notifies only node 'a' listeners, never node 'b'.
 area.nodeViews.get('a')!.position = { x: 150, y: 80 };
 await area.emit({ type: 'nodetranslated', data: { id: 'a', position: { x: 150, y: 80 }, previous: { x: 100, y: 50 } } });
 expect(onA1).toHaveBeenCalledTimes(2);
 expect(onA1).toHaveBeenLastCalledWith({ x: 309, y: 99 });
 expect(onA2).toHaveBeenCalledTimes(2);
 expect(onB).toHaveBeenCalledTimes(1);

 // Remeasuring node 'a' after a width shift notifies its listeners with the updated offset.
 sockA.setPosition(180, 10);
 watcher.remeasureNode('a');
 await Promise.resolve();
 expect(onA1).toHaveBeenCalledTimes(3);
 expect(onA1).toHaveBeenLastCalledWith({ x: 339, y: 99 });
 expect(onB).toHaveBeenCalledTimes(1);

 watcher.destroy();
});
