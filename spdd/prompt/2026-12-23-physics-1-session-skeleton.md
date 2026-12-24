# REASONS: Session skeleton

Date: 2026-12-23. Scope: slice 1 of the physical props design (#15 CHR-09, first subset). Analysis: [session skeleton](../analysis/2026-12-23-physics-1-session-skeleton.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md).

The owner approved the design on 2026-12-23. D1 to D7 are integrator decisions of the analysis; the owner can change each one in review. V1 to V5 are reversible choices of this contract.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | The host computes `rig.modelPositions`: the model-space position of each humanoid bone at rest | The session walks a node tree |
| D2 | The host computes `bounds` from the `min` and `max` of the `POSITION` accessors in the glTF JSON | A read of the vertex data |
| D3 | `bounds` and `rig.modelPositions` are optional | A record without them is invalid |
| D4 | Each of the two fields has its own backfill flag at library load | One flag with `rig` |
| D5 | One vector file is the authority. A renderer test checks it against three-vrm. A session test checks `skeletonOf` against it | A `three` dependency in the session |
| D6 | `skeletonOf` and `guestPoseOf` take the blend from one shared function, `blendBones`. Only the skeleton uses its chest fold (analysis decision 6; changed with the code on 2026-12-23) | A new copy of the blend |
| D7 | `HUMANOID_PARENTS` is a contract constant, checked against three-vrm | A copy of the table in the session |

### Interpretations (reversible)

| # | Chosen | Alternative |
| --- | --- | --- |
| V1 | A skeleton rotation is the rotation of the bone from its rest pose, in the world. Without `raw` bones it is the world rotation of the normalized bone, without the VRM 0 turn of the model (R9) | The world rotation of the raw node, which has the rest rotation of the node in it |
| V2 | A bone that the rig does not have is not in the skeleton (R8) | An error |
| V3 | The `scale` of a skeleton is the mean of the absolute axis scales of the entity (R10) | The largest axis scale |
| V4 | A character with no pose has the rest pose (R11) | No skeleton |
| V5 | Only `glb` and `vrm` records have `bounds` (R1) | Images also |

## Constants

| Name | Value | Use |
| --- | --- | --- |
| `BOUNDS_LIMIT` | 10000 | The largest absolute value of a bounds coordinate, in metres |
| `modelPositions` limit | 55 | The number of humanoid bones, as for `restPositions` |
| Vector tolerance | 1e-5 | The largest difference of a position (metres) or a quaternion component in the vector tests |

## R — Requirements

### Schema

R1. `AssetBoundsSchema` is a strict object `{ min: Vec3, max: Vec3 }`. Each value is finite, each absolute value is at most `BOUNDS_LIMIT`, and `min` is not above `max` on each axis. `AssetRecord` gets `bounds?: AssetBounds`. Only a record with format `glb` or `vrm` can have it. A record of an image, a video, an HDR image, or an animation with `bounds` is invalid.

R2. `AvatarRigSchema` gets `modelPositions?: Record<bone, Vec3>`, with humanoid bone names only and at most 55 entries. Each value is finite.

R3. TypeScript (zod) and Rust accept and reject the same shapes, with shared vectors in `fixtures/protocol/asset-geometry.json`:
- accept: a `vrm` record with `bounds` and `rig.modelPositions`; a `glb` record with `bounds`; a record with neither;
- reject: `min` above `max`; a value that is not finite; a value above the limit; an unknown field in `bounds`; a bone name that is not humanoid; 56 positions; `bounds` on an image record.

R4. Rust omits each field when it is missing. A record without the fields is the same on disk as before.

### Host

R5. `model_bounds(json)` gives the bounds of a glTF document at rest, or nothing when no mesh has a `POSITION` accessor with `min` and `max`. For each node of the default scene that has a mesh, it takes the 8 corners of the accessor limits of each primitive. For a node without a skin, it moves the corners with the rest world transform of the node. For a node with a skin, it does not move them. The result is the box around all corners. The default scene is the scene that the `scene` field names, or the first scene. The result is also nothing when the document has no scene, when a node transform of the scene cannot be read, or when the box is not a valid `AssetBounds` (added with the code on 2026-12-23). Limit, measured on 2026-12-23 ([evidence](../../docs/evaluation/rigid-body-physics.md)): a renderer moves each vertex of a skinned node with the joint transforms and the inverse bind matrices, and the host does not read these matrices (D2). Thus the bounds of a skinned node are the rest shape only when the bind pose is the rest pose in the frame of the file. The 2 avatar fixtures agree with their rest shape within 0.00001 m. The imported TV01 Stage is a skinned model, and its rest shape is 0.8403 times its bounds on each axis. More rules, from the review of 2026-12-23: the limits of a normalized accessor (`KHR_mesh_quantization`) are the stored integers, so the host divides them by the largest value of the component type; a node that the scene names more than one time is one node; a corner that is not finite gives no bounds. The copies of `EXT_mesh_gpu_instancing` are not in the box, because their places are vertex data.

R6. `vrm_rig` also gives `model_positions`: the translation part of the rest world transform of each humanoid bone node, with each ancestor transform (translation, rotation, scale, or matrix). The values are in the frame of the file. `rest_positions` and `identity_rest` do not change. When a transform between the root and a bone cannot be read, the rig has no `model_positions` and keeps its other fields.

R7. Import and library load fill the two fields:
- An import of a `glb` or `vrm` file writes `bounds`. An import of a `vrm` file writes `rig.modelPositions`.
- At library load, a `glb` or `vrm` record without `bounds`, and a record with a `rig` without `modelPositions`, get the value from the stored file. The record is written back only when a value was added. A file that cannot be read changes nothing and gives one line on standard error (`OpenSekai cannot read the geometry of asset …`). The host loads the library 2 times at a start, so the line shows 2 times. A record write that fails keeps the record file as it was. A model that gives no value, for example a model without accessor limits, adds nothing and causes no write. The host reads the file of such a record again at each library load.
- A fixture record gets the values in memory only, as it gets `rig` and `meshes`.

### Session

R8. `HUMANOID_PARENTS` (contracts) gives the humanoid parent of each name in `HUMANOID_BONES`, and nothing for `hips`. A renderer test proves that it is equal to `VRMHumanBoneParentMap` of three-vrm 3.5.5. In a skeleton, the parent of a bone is its nearest ancestor in this table that has an entry in `rig.modelPositions`.

R9. `skeletonOf(pose, rig, transform)` is a pure function. It returns `{ ok: true, skeleton }` or `{ ok: false, reason }`.
- `skeleton.bones[name]` has the world position and the rotation of each humanoid bone that the rig has. The position is the world position of the bone node.
- The rotation is the rotation of the bone from its rest pose, in the world (V1). It is the identity at rest for an entity without a rotation, on VRM 0 and on VRM 1. Without `raw` bones it is the world rotation of the normalized bone. In three, it is the product of the local rotations from the entity root down to the bone node, times the inverse of the same product at rest from the model scene down to the node. The scene has the VRM 0 turn. The product uses quaternions and no matrix, because 3 different axis scales of the entity shear a matrix. Slice 5 needs this definition: a reaction offset is a rotation in the pose frame. This item changed with the code on 2026-12-23: the first text gave the normalized bone only, which has the VRM 0 turn in its world rotation and does not show a `raw` bone.
- `reason` is `noRig` (no rig), `noModelPositions` (a rig without the field or without `hips`), or `rawBones` (the pose has a `raw` bone and `rig.identityRest` is false).

R10. The frame of the calculation is the pose frame: the normalized frame with the VRM 1 axes.
- The local rotation of each bone comes from `blendBones(pose, rig, chestless)` in `guest-pose.ts`: the base bones, the tracking bones by their weights, and the bone offsets. `guestPoseOf` uses the same function without the chest fold (R12, D6).
- The position offset of the hips is the position of that blend plus the hips translation. The position offset of each other bone is its bone translation. When a `raw` bone has a position, the offset also has the difference between that position and `rig.restPositions`, times the weight, with the VRM 0 sign. A normalized position on a bone that is not the hips has no effect: three-vrm copies only the hips position to the model. This item changed with the code on 2026-12-23: the output of `guestPoseOf` adds the position of each bone to its translation, and the renderer does not.
- The rest translation of a bone is its model position minus the model position of its parent (R8). For a rig with `metaVersion` `'0'`, x and z change sign. The hips use their model position.
- The local translation of a bone is its rest translation plus its position offset.
- Forward pass: `rotation = parent rotation · local rotation`; `position = parent position + parent rotation · local translation`.
- Above the hips: `pose.root` (position and rotation), then the entity transform. A position `p` in the model becomes `T + R · (S ⊙ p)`. `skeleton.scale` is the mean of the absolute axis scales (V3), the same value that `avatarRoot` gives.
- Limits. A bone translation and a `raw` position have the units of the parent node in the renderer. The rig does not have the scale of a node, so a model with a scaled node gets these 2 values without that scale. `identityRest` does not see a rotated node between two humanoid bones, so `raw` bones on such a model give a wrong skeleton; the guest pose has the same limit. An entity with a negative axis scale gets positions with that scale and a rotation without it.

R11. A character with no pose gets the rest pose under the entity transform (V4).

R12. For a rig without a chest, a chest value acts on the spine as in the renderer (`resolveChest` and the chest offset rule of `avatar-pose.ts`). The cases are: a base chest value; a tracked chest without a tracked spine; a tracked chest with a tracked spine; a chest offset. A chest translation goes to the spine. A `raw` chest has no effect, because the rig has no chest node. On such a rig the normalized tracking bones come before the `raw` bones, and a `raw` bone without base bones starts from the rest pose, as in the renderer. `guestPoseOf` gives the same result as before for each input: it does not fold, because a host plays the pose on a different model.

R13. `skeletonOf` ignores `boneScales` (design call C4).

### Vectors

R14. `fixtures/pose/skeleton-vectors.json` holds models and cases. `packages/renderer/test/skeleton-vectors.test.ts` holds the inputs and makes the expected values with three-vrm. With `OPENSEKAI_UPDATE_FIXTURES` set, the test writes the file. Without it, the test fails when the file is different. No value of the file comes from `skeletonOf`. Each model has its node tree, its humanoid bones, and its rig; the model positions of the rig are the world positions that three gives for the nodes. A host test (`the_host_rig_is_the_rig_of_the_skeleton_vectors` in `assets/vrm.rs`) proves that `vrm_rig` gives the rig of each model from the same node tree. Each case has a model, a pose or no pose, an entity transform, and the expected position and rotation of each bone, or the expected reason. The cases are:
1. VRM 1, rest pose, identity transform.
2. VRM 1, a pose with base bones, weighted tracking bones, bone offsets, bone translations, and a root; a transform with a rotation and 3 different axis scales.
3. VRM 0 (the fixture calls `VRMUtils.rotateVRM0`, as the loader does), the same pose kinds.
4. VRM 0 with `raw` bones on a rig with identity rest.
5. A rig without a chest, one case for each item of R12.
6. A rig with a rotated rest and normalized bones.
7. A rig with a node between two humanoid bones.
8. `raw` bones on a rig with a rotated rest: the expected result is the reason `rawBones`.
9. Values that must have no effect: a pose value on a bone that the rig does not have, a normalized position on a bone that is not the hips, and a `raw` chest on a rig without a chest.
10. A `raw` position on a bone that is not the hips, `raw` bones without base bones, and no pose under an entity transform (R11).

R15. `packages/renderer/test/skeleton-vectors.test.ts` builds a three-vrm humanoid for each case in the order of the loader: the humanoid, its normalized rig under the scene, then `VRMUtils.rotateVRM0`. It applies the pose with `createAvatarBinding(...).apply` and the entity transform. It takes the world position of each bone node, and the rotation of each bone by the rule of R9. For each case without `raw` bones it also proves that this rotation is the rotation of the normalized bone node. `packages/session/test/skeleton.test.ts` proves that `skeletonOf` gives the values of the file within the tolerance. The two tests read the same file.

### Documents and evidence

R16. `ARCHITECTURE.md` (asset path) says that a model record has `bounds` and `rig.modelPositions`, and where the host computes them.

R17. `docs/evaluation/rigid-body-physics.md` (new) gets a section for this slice: the commit, the raw output of the tests, the bounds and the hips position that the host gives for `fixture_vrm_1`, `fixture_vrm0_arkit`, and `fixture_glb_stage`, and the result of a library load in the running app on a copy of an older library (each record keeps its model and gets the two fields, and a second load writes nothing). The parity checklist does not change: no user-visible behavior exists yet.

R18. The slice claims no result that it did not measure. An unavailable measurement is unknown.

## E — Entities

- Contracts: `AssetBoundsSchema`, `AssetBounds`, `AssetRecord.bounds`, `AvatarRig.modelPositions`, `HUMANOID_PARENTS`; Rust `AssetBounds { min, max }`, `AssetRecord.bounds: Option<AssetBounds>`, `AvatarRig.model_positions: Option<BTreeMap<String, [f64; 3]>>`.
- Host: `model_bounds` (new), `vrm_rig` (changed), the `boundless` and `positionless` flags of `load_library`.
- Session (`packages/session/src/skeleton.ts`): `BoneFrame { position, rotation }`, `Skeleton { bones, scale }`, `SkeletonReason`, `SkeletonResult`, `skeletonOf`. `guest-pose.ts`: `blendBones` (the package index does not export it).
- No new patch operation, entity kind, frame field, session method, limit, or MCP tool.

## A — Approach

Contract first, in TypeScript and Rust with shared vectors, because the host rejects an unknown record field. Then the host functions with unit tests on small glTF documents, and the import and backfill paths. Then `HUMANOID_PARENTS` and the vector file with the renderer test, so the expected values are true before the session code exists. Then `skeletonOf` against the same file. Then one run of the app on the owner's Mac for the library load.

## S — Structure

- `spdd/analysis/2026-12-23-physics-1-session-skeleton.md`, this file.
- `fixtures/protocol/asset-geometry.json` (new); `packages/contracts/src/schema.ts`, `vmc-sender.ts`, `tracking.ts`, `types.ts`; `crates/contracts/src/lib.rs`, `vmc_sender.rs`; `packages/contracts/test/asset-geometry.test.ts` (new); `crates/contracts/tests/asset_geometry.rs` (new).
- `apps/desktop/src-tauri/src/assets/vrm.rs`, `registry.rs`, and a new `assets/bounds.rs`.
- `fixtures/pose/skeleton-vectors.json` (new); `packages/renderer/test/skeleton-vectors.test.ts` (new, it also makes the file); `packages/renderer/test/humanoid-parents.test.ts` (new).
- `packages/session/src/skeleton.ts` (new), `guest-pose.ts` (the shared function `blendBones`; R12 needs it), `index.ts`; `packages/session/test/skeleton.test.ts` (new); `guest-pose.test.ts` (no changed expectation).
- `ARCHITECTURE.md`; `docs/evaluation/rigid-body-physics.md` (new) and its check script `docs/evaluation/rigid-body-physics/rest-shape.mjs` (new).

## O — Operations

1. Contract and vectors (R1 to R4).
2. Host: `model_bounds` and `model_positions` with unit tests (R5, R6).
3. Host: import and backfill, with tests in the pattern of `import_and_library_load_fill_the_mesh_list` (R7).
4. `HUMANOID_PARENTS`, the vector file, and the renderer tests (R8, R14, R15).
5. `skeletonOf` and the session test (R9 to R13, R15).
6. Library load in the running app on the owner's Mac, the evidence, and `ARCHITECTURE.md` (R16 to R18).

## N — Norms

- Unit tests for the schema and its Rust mirror, `model_bounds`, `model_positions`, the backfill flags, the parent table, and `skeletonOf`. The vector file is the one source of the expected skeleton.
- The backfill test is an integration test at the file boundary, as the mesh list test is.
- Functional TypeScript and plain data. No new dependency. Rust and TypeScript change in one commit for the contract.
- Long prose is Simplified Technical English. No UI change.

## S — Safeguards

- Do not change `restPositions`, `identityRest`, the VMC sender output, or the result of `guestPoseOf`.
- Do not add `three` to the session package. Do not change a renderer source file.
- Do not read vertex data in the host for the bounds.
- Do not write a record back when no value was added.
- A build without this slice does not list a model whose record has the new fields. Before the first run of this build on the owner's Mac, write this in the pull request, and use a separate app identifier for the live checks (the Tauri `--config` identifier override) unless the owner agrees to use the shared library.
- Do not write a cost or a look result that was not measured.
