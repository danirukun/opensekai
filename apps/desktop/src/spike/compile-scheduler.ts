import type { MaterialCompileStat } from './types';

export interface CompileMeshTarget {
  readonly name: string;
  readonly frustumCulled: boolean;
  readonly materialNames: readonly string[];
  setFrustumCulled(value: boolean): void;
  readonly mesh?: unknown;
}

export interface IncrementalCompileOptions {
  readonly budgetMs?: number;
  readonly now?: () => number;
  readonly yieldFrame?: () => Promise<void>;
  readonly cancelled?: () => boolean;
  readonly onItem?: (done: number, total: number, stat: MaterialCompileStat) => void;
}

const nextAnimationFrame = (): Promise<void> =>
  new Promise(resolve => { requestAnimationFrame(() => resolve()); });

const readMaterialNames = (material: unknown): string[] => {
  const list = Array.isArray(material) ? material : material ? [material] : [];
  return list.map((item, index) => {
    const name = (item as { name?: unknown } | null)?.name;
    return typeof name === 'string' && name.length > 0 ? name : `material_${index}`;
  });
};

export function collectCompileTargets(root: { traverse(fn: (node: unknown) => void): void }): CompileMeshTarget[] {
  const targets: CompileMeshTarget[] = [];
  root.traverse(node => {
    const candidate = node as {
      isMesh?: boolean;
      name?: string;
      frustumCulled?: boolean;
      material?: unknown;
    };
    if (!candidate.isMesh) return;
    targets.push({
      name: candidate.name || `mesh_${targets.length}`,
      get frustumCulled() { return candidate.frustumCulled !== false; },
      materialNames: readMaterialNames(candidate.material),
      setFrustumCulled(value: boolean) { candidate.frustumCulled = value; },
      mesh: candidate,
    });
  });
  return targets;
}

export async function compileIncrementally<T extends CompileMeshTarget>(
  targets: readonly T[],
  compileOne: (target: T) => Promise<void>,
  options: IncrementalCompileOptions = {},
): Promise<MaterialCompileStat[]> {
  const budgetMs = options.budgetMs ?? 8;
  const now = options.now ?? (() => performance.now());
  const yieldFrame = options.yieldFrame ?? nextAnimationFrame;
  const cancelled = options.cancelled ?? (() => false);

  const stats: MaterialCompileStat[] = [];
  let sliceStart = now();

  for (let i = 0; i < targets.length; i++) {
    if (cancelled()) throw new Error('Incremental compile cancelled');
    const target = targets[i]!;
    const wasCulled = target.frustumCulled;
    const itemStart = now();
    let syncEnd = itemStart;
    target.setFrustumCulled(false);
    try {
      const pending = compileOne(target);
      syncEnd = now();
      await pending;
    } finally {
      target.setFrustumCulled(wasCulled);
    }
    const itemEnd = now();
    const stat: MaterialCompileStat = {
      meshName: target.name,
      materialNames: target.materialNames,
      syncMs: Math.round(Math.max(0, syncEnd - itemStart) * 10) / 10,
      totalMs: Math.round(Math.max(0, itemEnd - itemStart) * 10) / 10,
    };
    stats.push(stat);
    options.onItem?.(i + 1, targets.length, stat);

    if (cancelled()) throw new Error('Incremental compile cancelled');
    const isLast = i === targets.length - 1;
    if (!isLast && now() - sliceStart >= budgetMs) {
      await yieldFrame();
      if (cancelled()) throw new Error('Incremental compile cancelled');
      sliceStart = now();
    }
  }

  return stats;
}