import { expect, it } from 'vitest';
import { VRMHumanBoneParentMap } from '@pixiv/three-vrm';
import { HUMANOID_BONES, HUMANOID_PARENTS } from '@opensekai/contracts';

// Physics slice 1 R8: the parent table of the contracts is the table that three-vrm uses for its normalized rig.
it('has the humanoid parents of three-vrm', () => {
    const parents = Object.entries(VRMHumanBoneParentMap).filter(([, parent]) => parent !== null);
    expect({ ...HUMANOID_PARENTS }).toEqual(Object.fromEntries(parents));
    expect(Object.keys(VRMHumanBoneParentMap).sort()).toEqual([...HUMANOID_BONES].sort());
    expect(VRMHumanBoneParentMap.hips).toBeNull();
});
