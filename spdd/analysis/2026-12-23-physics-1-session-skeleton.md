# Analysis: Session skeleton

Date: 2026-12-23. Scope: slice 1 of the physical props design, issue #15 (CHR-09, first subset). Contract: [session skeleton](../prompt/2026-12-23-physics-1-session-skeleton.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md).

## Request

The physics stage needs the world-space position and rotation of each main bone of a character, in the session. The session does not have this today. It has rotations only, and the renderer makes the final pose. This slice gives the session a skeleton function and the rest data that the function needs. It also gives each model record its bounds, which slice 2 uses for the shape of a prop and slice 3 for the size of a head.

This slice adds no physics and changes nothing that a user sees.

## Sources

| Source | What it gives | Status |
| --- | --- | --- |
| [Physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md) | The units, the data, call C3 (reuse `guestPoseOf`), call C4 (no bone scales) | Approved by the owner on 2026-12-23 |
| `packages/renderer/src/avatar-pose.ts` | The order of the final pose: base bones, weighted tracking bones, `resolveChest`, normalized offsets, raw bones, raw offsets, translation and scale, root | Read on 2026-12-22 |
| `packages/session/src/guest-pose.ts` | `guestPoseOf`: the same order in data, in the normalized frame with the VRM 1 axes | Read on 2026-12-22 |
| `apps/desktop/src-tauri/src/assets/vrm.rs`, `registry.rs` | `vrm_rig`, and how the library fills a missing record field | Read on 2026-12-23 |
| glTF 2.0 specification | A `POSITION` accessor must have `min` and `max`. The transform of a node with a skin does not move its mesh | Known rule, to confirm in the plan |

## Current state

Each fact was read in the code on 2026-12-22 or 2026-12-23.

- `AvatarRig` is `{ metaVersion, restPositions, identityRest }` (`packages/contracts/src/vmc-sender.ts`, Rust `crates/contracts/src/vmc_sender.rs`). `restPositions` are the local translations of the humanoid bone nodes. They are not model-space positions: a node between two humanoid bones, or a rotated rest, makes them different.
- `vrm_rig` (`assets/vrm.rs`) reads the glTF JSON only. It already walks the parents of the hips for `identityRest`.
- An asset record has no bounds. The Rust `AssetRecord` rejects unknown fields (`deny_unknown_fields`).
- `load_library` (`assets/registry.rs`) fills a missing `name`, `expressions`, `rig`, `meshes`, or `materials` from the stored file and writes the record back. Each field has its own flag (`rigless`, `meshless`, `materialless`). A record that does not decode is skipped. Fixture records get `rig` and `meshes` in memory only.
- The library is in the local data folder of the app identifier `com.oshi-connect.opensekai`. A dev build and the installed app use the same library.
- `guestPoseOf(pose, rig)` gives normalized local rotations for each humanoid bone, with the VRM 1 axes. It applies `boneOffsets` and `boneTranslations`. It drops a `raw` bone when `rig.identityRest` is false. It does not put a chest value on the spine for a rig without a chest.
- The renderer does that fold in `resolveChest`, and it sends a chest offset to the spine on such a rig. For a chest offset, the two orders give different results: the renderer gives `O_chest · O_spine · spine · chest`, and `guestPoseOf` followed by a fold gives `O_spine · spine · O_chest · chest`.
- The renderer puts the entity transform on the instance root (`place`, `packages/renderer/src/renderer.ts`) and `pose.root` on the motion node. The loader turns a VRM 0 model by 180° about Y (`VRMUtils.rotateVRM0`, `packages/renderer/src/assets.ts`). The test fixture of `packages/renderer/test/avatar-pose.test.ts` makes a synthetic VRM 0 with the same call.
- The session package has no `three` dependency. The contracts have `HUMANOID_BONES` and no parent table.
- The session gets the asset records at `createSession(scene, sessionId, assets)`.

## Decisions

### Owner (2026-12-06 and 2026-12-23)

The design decisions O1 to O8 apply. For this slice: the session computes the skeleton from pose data (O4), and no renderer changes.

### Integrator (2026-12-23)

1. **Model-space positions, not a second walk in the session.** The host computes `rig.modelPositions` from the node tree, with each transform between the root and the bone. The session then needs no node tree.
2. **Bounds from accessor limits.** The host reads `min` and `max` of each `POSITION` accessor in the glTF JSON. It does not read vertex data. A mesh on a node with a skin uses its limits without the node transform. A mesh on a node without a skin uses the rest world transform of the node. The result is a box in model space at rest.
3. **Both fields are optional.** A record that the host cannot fill keeps no field. A later slice gives that entity no body and reports the reason.
4. **Each field has its own backfill flag.** An older record already has `rig`, so the `rigless` flag does not fire for it.
5. **The vectors are the authority, and three-vrm makes them true.** One file holds inputs and expected results. A renderer test proves that three-vrm gives the expected results. A session test proves that `skeletonOf` gives the same results. The session does not get a `three` dependency.
6. **`skeletonOf` reuses `guestPoseOf`** (design call C3). If the vector for a chest offset on a rig without a chest fails, the builder moves the common steps into one shared function with a rig-aware chest fold. The result of `guestPoseOf` for a host must not change. Result (2026-12-23): 18 of the 45 session tests fail with the plain output of `guestPoseOf`, so the shared function exists. It is `blendBones` in `guest-pose.ts`, and `guestPoseOf` calls it without the fold.
7. **A parent table in the contracts.** `HUMANOID_PARENTS` gives the humanoid parent of each bone. A renderer test proves that it is equal to `VRMHumanBoneParentMap` of three-vrm.

### Interpretations (reversible)

| Item | Chosen meaning | Alternative |
| --- | --- | --- |
| The rotation of a bone in the skeleton | The rotation of the bone from its rest pose, in the world. It is the identity at rest for an entity with no rotation. Without `raw` bones it is the world rotation of the normalized bone, without the VRM 0 turn of the model | The world rotation of the raw node |
| A bone that the rig does not have | It is not in the skeleton. Its children use the nearest ancestor that the rig has | An error |
| Scale of the entity | Positions use the 3 axis scales. The `scale` value of the skeleton is the mean of the absolute axis scales, as `avatarRoot` gives | The largest axis scale |
| A character with no pose in the frame | The rest pose under the entity transform | No skeleton |
| `bounds` on a record | For `glb` and `vrm` records only | Also for images (a flat box) |

## Cost

- Host: one walk of the node tree and one read of the accessor limits for each record that has no value. It happens at import and one time at library load. No vertex data is read.
- Session: one forward pass over at most 55 bones for each character that needs a skeleton. No caller exists in this slice, so the frame cost does not change.
- Time of `skeletonOf` for one character: 0.053 ms in Node 26.15.1 (V8) on an Apple M3 Pro, for a rig with 54 bones and a pose with a base value, a tracked value, and an offset on each bone ([evidence](../../docs/evaluation/rigid-body-physics.md)). The time in the WebView (JavaScriptCore) is unknown. Slice 2 measures the stage in the WebView worker.

## Risks

- **Library records and an older build.** After this slice, the library has records with `bounds` and `rig.modelPositions`. A build without this slice rejects such a record and does not list the model. The same was true when `rig`, `meshes`, and `materials` came. The files are not lost, and a build with this slice reads them again. The installed app of the owner uses the same library as a dev build.
- **Skinned models with a rest pose that is not the bind pose.** The bounds are then approximate. The top of the bounds sets the head size in slice 3. Measured on 2026-12-23: the 2 avatar fixtures agree with their rest shape within 0.00001 m, and the imported TV01 Stage (a skinned model) has a rest shape of 0.8403 times its bounds on each axis. A physical prop of that type gets a shape that is 19 % too large in slice 2.
- **A model with wrong accessor limits.** The bounds are then wrong. The host cannot detect this without the vertex data.
- **VRM 0 axes.** A sign error puts the bodies of slice 3 behind the character. The vectors have a VRM 0 case, and Catboy is a VRM 0 model.

## Out of scope

- Bone scales in the skeleton (design call C4).
- Any use of the skeleton. Slice 3 is the first caller.
- A change to `restPositions`, to the VMC sender, or to the guest pose.
- Bounds from vertex data, and bounds of a posed model.
- A change to a renderer.
