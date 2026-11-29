import { describe, expect, it, vi } from 'vitest';
import {
  collectCompileTargets,
  compileIncrementally,
  type CompileMeshTarget,
} from '../src/spike/compile-scheduler';

function fakeMesh(name: string, materialNames: string[], frustumCulled = true): CompileMeshTarget & { culled: boolean } {
  const target = {
    name,
    materialNames,
    culled: frustumCulled,
    get frustumCulled() { return target.culled; },
    setFrustumCulled(value: boolean) { target.culled = value; },
  };
  return target;
}

describe('spike incremental compile scheduler', () => {
  it('collects mesh nodes and reads single or array material names', () => {
    const nodes = [
      { isMesh: false, name: 'Group' },
      { isMesh: true, name: 'Body', frustumCulled: true, material: { name: 'BodyMat' } },
      { isMesh: true, name: 'Face', frustumCulled: false, material: [{ name: 'Skin' }, { name: 'Eyes' }] },
    ];
    const root = { traverse: (fn: (node: unknown) => void) => { for (const node of nodes) fn(node); } };

    const targets = collectCompileTargets(root);
    expect(targets.map(t => ({ name: t.name, materials: t.materialNames, culled: t.frustumCulled }))).toEqual([
      { name: 'Body', materials: ['BodyMat'], culled: true },
      { name: 'Face', materials: ['Skin', 'Eyes'], culled: false },
    ]);
  });

  it('yields via requestFrame whenever a compile slice exceeds budgetMs and restores frustumCulled', async () => {
    let time = 0;
    const yields: number[] = [];
    const targets = [
      fakeMesh('M1', ['Mat1'], true),
      fakeMesh('M2', ['Mat2'], true),
      fakeMesh('M3', ['Mat3'], false),
    ];

    const stats = await compileIncrementally(
      targets,
      async target => {
        expect(target.frustumCulled).toBe(false);
        // First mesh takes 5 ms (under 8 ms budget), second takes 6 ms (triggers yield), third takes 10 ms.
        time += target.name === 'M1' ? 5 : target.name === 'M2' ? 6 : 10;
      },
      {
        budgetMs: 8,
        now: () => time,
        yieldFrame: () => { yields.push(time); return Promise.resolve(); },
      },
    );

    expect(stats).toHaveLength(3);
    // Yield occurred after M1+M2 exceeded 8 ms, before M3.
    expect(yields).toEqual([11]);
    // frustumCulled is restored to original values for every mesh.
    expect(targets.map(t => t.culled)).toEqual([true, true, false]);
  });

  it('stops cleanly on cancellation and restores frustumCulled even on error', async () => {
    let cancelled = false;
    const targets = [fakeMesh('M1', ['Mat1'], true), fakeMesh('M2', ['Mat2'], true)];
    const compiled: string[] = [];

    await expect(
      compileIncrementally(
        targets,
        async target => {
          compiled.push(target.name);
          cancelled = true;
        },
        {
          budgetMs: 0,
          now: () => 0,
          yieldFrame: () => Promise.resolve(),
          cancelled: () => cancelled,
        },
      ),
    ).rejects.toThrow('Incremental compile cancelled');

    expect(compiled).toEqual(['M1']);
    expect(targets.map(t => t.culled)).toEqual([true, true]);

    const failing = [fakeMesh('Bad', ['Broken'], true)];
    const onError = vi.fn().mockRejectedValue(new Error('WGSL fail'));
    await expect(
      compileIncrementally(failing, onError, {
        budgetMs: 8,
        now: () => 0,
        yieldFrame: () => Promise.resolve(),
      }),
    ).rejects.toThrow('WGSL fail');
    expect(failing[0]!.culled).toBe(true);
  });
});