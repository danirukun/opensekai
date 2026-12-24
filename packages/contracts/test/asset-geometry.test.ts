import { expect, it } from 'vitest';
import vectors from '../../../fixtures/protocol/asset-geometry.json';
import { AssetBoundsSchema, AssetRecordSchema, AvatarRigSchema, BOUNDS_LIMIT, HUMANOID_BONES, HUMANOID_PARENTS } from '../src/index';

// Physics slice 1 R3: the same vectors as crates/contracts/tests/asset_geometry.rs.
it.each(vectors.valid)('accepts the asset geometry vector: $name', ({ record }) => {
    expect(AssetRecordSchema.safeParse(record).success).toBe(true);
});
it.each(vectors.invalid)('rejects the asset geometry vector: $name', ({ record }) => {
    expect(AssetRecordSchema.safeParse(record).success).toBe(false);
});
it('rejects a vector with bounds on a record that is not a model only because of the bounds', () => {
    const others = vectors.invalid.filter(vector => /^bounds on /.test(vector.name));
    expect(others.length).toBe(3);
    for (const { record } of others) {
        const { bounds: _bounds, ...rest } = record as Record<string, unknown>;
        expect(AssetRecordSchema.safeParse(rest).success).toBe(true);
    }
});
it('rejects bounds values that are not finite or are outside the limit', () => {
    const box = (value: number) => ({ min: [0, 0, 0], max: [value, 1, 1] });
    expect(AssetBoundsSchema.safeParse(box(BOUNDS_LIMIT)).success).toBe(true);
    expect(AssetBoundsSchema.safeParse(box(BOUNDS_LIMIT + 1)).success).toBe(false);
    expect(AssetBoundsSchema.safeParse(box(Infinity)).success).toBe(false);
    expect(AssetBoundsSchema.safeParse(box(NaN)).success).toBe(false);
    expect(AssetBoundsSchema.safeParse({ min: [-Infinity, 0, 0], max: [1, 1, 1] }).success).toBe(false);
});
it('rejects a model position that is not finite', () => {
    const rig = (value: number) => ({ metaVersion: '1', restPositions: {}, identityRest: true, modelPositions: { hips: [0, value, 0] } });
    expect(AvatarRigSchema.safeParse(rig(1)).success).toBe(true);
    expect(AvatarRigSchema.safeParse(rig(Infinity)).success).toBe(false);
    expect(AvatarRigSchema.safeParse(rig(NaN)).success).toBe(false);
});
it('gives each humanoid bone except the hips one humanoid parent, and each chain ends at the hips', () => {
    expect(HUMANOID_PARENTS.hips).toBeUndefined();
    expect(Object.keys(HUMANOID_PARENTS).sort()).toEqual(HUMANOID_BONES.filter(name => name !== 'hips').sort());
    for (const name of HUMANOID_BONES) {
        let current: string | undefined = name, steps = 0;
        while (current !== undefined && current !== 'hips') {
            expect(HUMANOID_BONES).toContain(current);
            current = HUMANOID_PARENTS[current];
            expect(++steps).toBeLessThan(HUMANOID_BONES.length);
        }
        expect(current).toBe('hips');
    }
});
