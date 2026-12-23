# Rigid body physics: evidence

This document holds the evidence for the slices of the [physical props design](../superpowers/specs/2026-12-22-physical-props-design.md). The research measurements before the design are in [research](rigid-body-physics/research/README.md).

## Slice 1: session skeleton

Date: 2026-12-23. Contract: [session skeleton](../../spdd/prompt/2026-12-23-physics-1-session-skeleton.md). Code commit: `c6626d73`. Evidence commit: `e678eedc`. It adds this document, the script `rest-shape.mjs`, the ignored helper test `prints_the_geometry_of_local_model_files`, the measured limit in R5, the script in the Structure list of the contract, and the measured values in the analysis.

Platform: macOS 27.2.1 (Darwin 27.2.0), Apple M3 Pro, debug build, shared Cargo target. Renderer backend of the running app: `webgpu`, quality profile `preview_v1` (Editor preview). The slice changes no render output and no user-visible behavior, so no OBS capture applies.

| Platform | Result |
| --- | --- |
| macOS | Checked: all items below |
| Linux cloud | Not checked |
| Windows | Not checked |

### Tests

The Rust command ran on the Rust source of `e678eedc`. The 3 pnpm commands ran at `e678eedc`; the output below is from that run.

```
$ pnpm test:unit
 Test Files  356 passed (356)
      Tests  3435 passed | 1 skipped (3436)

$ pnpm check
apps/desktop check: 1797991704363 COMPLETED 6006 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS
exit 0

$ direnv exec . pnpm test:integration
 Test Files  52 passed | 4 skipped (56)
      Tests  132 passed | 9 skipped (141)

$ direnv exec . cargo test --workspace --no-fail-fast
68 `test result` lines: 710 passed, 0 failed, 3 ignored. Exit 0.
tests/asset_geometry.rs: test result: ok. 4 passed; 0 failed; 0 ignored
opensekai-desktop unittests src/lib.rs: test result: ok. 401 passed; 0 failed; 1 ignored
```

The 3 ignored Rust tests are the helper test of this slice and 2 tests that were ignored before the slice. The slice adds no skipped test.

The test files of the slice:

```
$ pnpm exec vitest run --project unit packages/contracts/test/asset-geometry.test.ts \
    packages/renderer/test/humanoid-parents.test.ts packages/renderer/test/skeleton-vectors.test.ts \
    packages/session/test/skeleton.test.ts packages/session/test/guest-pose.test.ts
 Test Files  5 passed (5)
      Tests  152 passed (152)
```

The counts are 26 (asset geometry), 1 (parent table), 74 (skeleton vectors from three-vrm), 45 (`skeletonOf`), and 6 (guest pose). The Rust tests of the slice are in `assets::bounds` (6), `assets::vrm` (3 new: `rig_gives_the_model_position_of_each_bone`, `model_positions_include_each_ancestor_transform`, `the_host_rig_is_the_rig_of_the_skeleton_vectors`), and `assets::registry` (4 new: `import_and_library_load_fill_the_bounds_and_the_model_positions`, `a_model_without_mesh_limits_gets_no_bounds_and_is_not_written_again`, `fixture_manifest_records_get_the_bounds_and_the_model_positions_in_memory`, `a_stored_scene_and_an_old_scene_record_get_the_bounds`).

These tests were seen to fail before their code: `asset-geometry.test.ts` (9 of 26 failed), the 2 model position tests of `assets::vrm`, 3 of the library load tests of `assets::registry`, and `skeleton.test.ts` (the module did not exist). The 6 tests of `assets::bounds` came with the code; a change of the skin rule in the code made 4 of these 6 tests fail. The vector tests of the renderer and the host rig test compare with three-vrm and with the vector file, and they passed at their first run.

### Checks of the tests

- **Rule changes in `skeleton.ts` and `guest-pose.ts`.** Each of 12 rule changes made tests of `skeleton.test.ts` fail. The number of failed tests of 45: no VRM 0 sign 15; no chest fold 18; no second fold 6; no chest target for a tracked chest 4; no chest target for a chest offset 6; no order of the offsets 2; a baseline for a `raw` bone without base bones 2; a normalized position on a bone that is not the hips 9; no `raw` position on a bone that is not the hips 4; a wrong parent rule 31; the mean scale for the positions 11; no chest translation on the spine 2. Each change was removed after its run.
- **`guestPoseOf` after the change to `blendBones`.** A temporary test wrote `JSON.stringify(guestPoseOf(pose, rig))` for 230 combinations of a pose and a rig before the change and after it. The two texts were equal. The test is not in the repository. The 6 tests of `guest-pose.test.ts` did not change and pass.
- **Vectors.** No value of `fixtures/pose/skeleton-vectors.json` comes from `skeletonOf`. `OPENSEKAI_UPDATE_FIXTURES=1 pnpm exec vitest run --project unit packages/renderer/test/skeleton-vectors.test.ts` makes the file from three-vrm 3.5.5 again.

### Host values for the fixtures

The helper test prints the values that `model_bounds` and `vrm_rig` give for local files:

```
$ OPENSEKAI_GEOMETRY_FILES=<file>:<file>:… direnv exec . cargo test -p opensekai-desktop --lib -- \
    --ignored prints_the_geometry_of_local_model_files --nocapture
avatar_12c2b97e95e700783a6a550dc0eee2d7880aeedccef9ae67bc4c5a2f0f2631a2.vrm sha256 12c2b97e95e700783a6a550dc0eee2d7880aeedccef9ae67bc4c5a2f0f2631a2 bytes 10776032
  bounds Some(AssetBounds { min: [-0.694476843, -1.25648441e-7, -0.191981748], max: [0.694476843, 1.61541808, 0.13508302] })
  hips Some([0.0, 0.9080763, 0.00357606518])
  head Some([-1.6782664876921785e-16, 1.386266881653605, -0.02471104496870816])
  leftFoot Some([0.07715601428233643, 0.10065083633363947, -0.03240311157850193])
  rightFoot Some([-0.07715601428233643, 0.10065083633363947, -0.03240311157850193])
  leftHand Some([0.5430937666965479, 1.2742338835306164, -0.02584666265341479])
  model positions: 54
avatar_7b7c689e4e2ad3e6f6fe6cdb615ffad76d81ff788fcf61e7b9473fa73e024373.vrm sha256 7b7c689e4e2ad3e6f6fe6cdb615ffad76d81ff788fcf61e7b9473fa73e024373 bytes 22771036
  bounds Some(AssetBounds { min: [-0.7747007, -1.14064079e-7, -0.1654065], max: [0.7747007, 1.7686286, 0.178103268] })
  hips Some([0.0, 0.937545061, -0.00369958254])
  head Some([1.316508922566925e-10, 1.490620852, 0.025228980749999994])
  leftFoot Some([-0.08459915509883881, 0.11952042539999996, 0.03347681045999999])
  rightFoot Some([0.08459915509883881, 0.11952042539999996, 0.03347681045999999])
  leftHand Some([-0.6100761912, 1.35065543881366, 0.026495008045128696])
  model positions: 54
scene_126a7fc75d5951fd8e869e4c8272b373c1a49586b2fe3f4094de2fae1f0d2957.glb sha256 126a7fc75d5951fd8e869e4c8272b373c1a49586b2fe3f4094de2fae1f0d2957 bytes 4075308
  bounds Some(AssetBounds { min: [-47.22227096557617, -0.10816574096679688, -128.1658935546875], max: [47.22227096557617, 102.51268768310548, 71.39573669433594] })
test-stage.glb sha256 fbeb862301bc8a78851849b2b0bf750cbb5f570425efce889c28f41332655f6b bytes 15387580
  bounds Some(AssetBounds { min: [-5.099999904632568, 0.0, -5.099999904632568], max: [5.0, 4.0, 5.0] })
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 401 filtered out
```

| Fixture | File | Bounds (min, max) | Hips |
| --- | --- | --- | --- |
| `fixture_vrm_1` | sha256 `12c2b97e…`, the manifest revision | [-0.6945, 0, -0.1920], [0.6945, 1.6154, 0.1351] | [0, 0.9081, 0.0036] |
| `fixture_vrm0_arkit` | sha256 `7b7c689e…`, the manifest revision | [-0.7747, 0, -0.1654], [0.7747, 1.7686, 0.1781] | [0, 0.9375, -0.0037] |
| `fixture_glb_stage` | sha256 `9bf356c4…` | unknown | Not applicable |
| `fixture_test_stage` (added) | sha256 `fbeb8623…`, the manifest revision | [-5.1, 0, -5.1], [5, 4, 5] | Not applicable |

`fixture_glb_stage` is unknown: the file of the manifest (4075316 bytes) is in the private bucket and is not on this Mac. A search for a file of that size in the caches, the application data, the downloads, and the checkouts found none. The third block above is the library copy "TV01 Stage" (sha256 `126a7fc7…`, 4075308 bytes), which is an import of the same stage and not the same file.

The two avatars agree with the frame of each file: the left hand of the VRM 0 model is at −x and the left hand of the VRM 1 model is at +x.

### Bounds against the vertex data

[`rest-shape.mjs`](rigid-body-physics/rest-shape.mjs) reads the vertex data, the joints, the weights, and the inverse bind matrices, which the host does not read (decision D2). It gives the rest shape as three 0.187.0 draws it: `GLTFLoader` binds a skinned mesh with the identity matrix, so a vertex is the weighted sum of `joint world · inverse bind` times the vertex.

```
$ node docs/evaluation/rigid-body-physics/rest-shape.mjs <file>
avatar_12c2b97e95e70 vertices 24951 skinned primitives 13 other primitives 0
 rest shape:    min [ -0.6945, -0, -0.192 ] max [ 0.6945, 1.6154, 0.1351 ] size [ 1.389, 1.6154, 0.3271 ]
 record bounds: min [ -0.6945, -0, -0.192 ] max [ 0.6945, 1.6154, 0.1351 ] size [ 1.389, 1.6154, 0.3271 ]
 largest difference 6.51e-6
avatar_7b7c689e4e2ad vertices 162223 skinned primitives 74 other primitives 0
 rest shape:    min [ -0.7747, -0, -0.1654 ] max [ 0.7747, 1.7686, 0.1781 ] size [ 1.5494, 1.7686, 0.3435 ]
 record bounds: min [ -0.7747, -0, -0.1654 ] max [ 0.7747, 1.7686, 0.1781 ] size [ 1.5494, 1.7686, 0.3435 ]
 largest difference 8.78e-9
scene_126a7fc75d5951 vertices 48496 skinned primitives 25 other primitives 0
 rest shape:    min [ -39.681, -0.0909, -107.6982 ] max [ 39.681, 86.1417, 59.9941 ] size [ 79.362, 86.2326, 167.6923 ]
 record bounds: min [ -47.2223, -0.1082, -128.1659 ] max [ 47.2223, 102.5127, 71.3957 ] size [ 94.4445, 102.6209, 199.5616 ]
 largest difference 2.05e+1
test-stage.glb vertices 4440 skinned primitives 0 other primitives 30
 rest shape:    min [ -5.1, 0, -5.1 ] max [ 5, 4, 5 ] size [ 10.1, 4, 10.1 ]
 record bounds: min [ -5.1, 0, -5.1 ] max [ 5, 4, 5 ] size [ 10.1, 4, 10.1 ]
 largest difference 0.00e+0
```

- The bounds of the 2 avatars are their rest shape within 0.00001 m. Each mesh of the 2 avatars has a skin.
- The bounds of the test stage, which has no skin, are its rest shape.
- **Limit.** The bounds of the TV01 Stage are not its rest shape. Each of its 25 meshes has a skin, and the skin makes the model smaller: the rest shape is 0.8403 times the bounds on each axis. A physical prop of this type gets a shape that is 19 % too large in slice 2. A character model of this type gets a wrong head and foot size in slice 3, while its bone positions stay correct. R5 has this limit. The host cannot find it without the inverse bind matrices.

### Library load in the running app

The app ran with a separate identity, so that it did not read or write the library of the owner:

```
OPENSEKAI_EVALUATION=1 direnv exec . pnpm --filter @opensekai/desktop tauri dev \
  --config '{"identifier":"com.oshi-connect.opensekai.physicsqa"}'
```

The library of this identity had 3 records that an older build wrote (the 2 avatar files above and the TV01 Stage), and 1 test record in the same older form with a model file that cannot be read as a model ("Broken file").

Launch 1. `app_status` (MCP) gave `"ok":true`, `"warnings":[]`, `preview_main` connected, `"backend":"webgpu"`. `asset_list` gave the 4 records. Standard error had this line 2 times, because the service loads the library 2 times at each start:

```
OpenSekai cannot read the geometry of asset avatar_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
```

The record files (sha256), before the launch and after it:

```
before
62815263c9b877fb38bbafc5cdb3f15d3826a59c9ae321d48f67e89d02a1ace8  avatar_12c2b97e….json
63aea7f771c872a654fd9be8869f5cea974f3edf8becb4c5e5a47cfb5b8bf23c  avatar_7b7c689e….json
66391c1cbc557d953f6122989e17d2e48a311c7025295bc3430547fe7e466a6d  avatar_bbbbbbbb….json
49f768ac978513c0f71867a1f211e5eed5d10e36b6fb2a60d3be8a84c7e462a1  scene_126a7fc7….json
after launch 1
137e04c82beda4ef2c1ac4c95d960336adf4063200567ff9267b936d9017ab5b  avatar_12c2b97e….json
4f431866e1c301a00d1db0b96136cbbd0895e96e39defac54285ad9adbb1a57d  avatar_7b7c689e….json
66391c1cbc557d953f6122989e17d2e48a311c7025295bc3430547fe7e466a6d  avatar_bbbbbbbb….json
c995ea757022bf3f9bb28e426ef8d4c7b931fca3ccfbed6cac1360d53d79ca06  scene_126a7fc7….json
```

Each difference between a record before the launch and after it:

```
avatar_12c2b97e… VRM1_Constraint_Twist_Sample vrm
  added .bounds {"min": [-0.694476843, -1.25648441e-07, -0.191981748], "max": [0.694476843, 1.61541808, 0.13508302]}
  added .rig.modelPositions 54 entries
  changed .rig.restPositions.leftToes[0] 7.4940054200000005e-16 -> 7.49400542e-16 relative difference 1.3e-16
  changed .rig.restPositions.rightToes[0] -7.4940054200000005e-16 -> -7.49400542e-16 relative difference 1.3e-16
avatar_7b7c689e… Catboy with black hoodie vrm
  added .bounds {"min": [-0.7747007, -1.14064079e-07, -0.1654065], "max": [0.7747007, 1.7686286, 0.178103268]}
  changed .materials[9].model.outlineWidth 2.0833334400000002e-05 -> 2.08333344e-05 relative difference 1.6e-16
  changed .materials[11].model.outlineWidth 2.0833334400000002e-05 -> 2.08333344e-05 relative difference 1.6e-16
  added .rig.modelPositions 54 entries
scene_126a7fc7… TV01 Stage glb
  added .bounds {"min": [-47.22227096557617, -0.10816574096679688, -128.1658935546875], "max": [47.22227096557617, 102.51268768310548, 71.39573669433594]}
```

- Each record kept its model and each other field. The 3 records with a good file got `bounds`, and the 2 `vrm` records got `rig.modelPositions`. The values are the values of the helper test above.
- 4 numbers changed in the last digit when the host wrote the record again. The cause is the number reader of `serde_json` 1.0.151, which the workspace uses without its `float_roundtrip` feature. No rule of this slice changes these fields.
- The record with the bad file did not change.
- With the 3 models in a scene (`scene_patch`: the 2 avatars, and the stage as an environment at scale 0.02), the preview gave no `Asset load failed` warning and the app gave no warning. The preview gave `UNSUPPORTED: VRMC_node_constraint simulation is disabled in renderer` for the VRM 1 sample, which that file gave before this slice.

Launch 2 and launch 3. The record files had the same sha256, the same size, and the same modification time (`1797990519`) after each launch, so a second load and a third load wrote nothing. The bad record was removed before launch 3; standard error then had no geometry line.

After the last launch, the 53 record files of the library of the owner had the same sha256 as before the first launch.

### Time of `skeletonOf`

A temporary test called `skeletonOf` for the rig of `fixture_vrm0_arkit` (54 bones) and a pose with a base value, a tracked value with a weight, and an offset on each bone, with a root and an entity transform:

```
bones 54, ms per call, 5 runs of 10000: 0.0529 0.0538 0.0522 0.0523 0.0535, node v26.15.1
```

This is Node (V8) on an Apple M3 Pro. The time in the WebView (JavaScriptCore) is unknown. The test is not in the repository, because it reads a private file.

### Not verified

- The bounds of the file of `fixture_glb_stage`: unknown (see the table).
- The time of `skeletonOf` in the WebView: unknown.
- The line on standard error for a file that cannot be read has no automatic test. It was seen in the running app only.
- OBS output: not checked. No code calls `skeletonOf` or reads `bounds` yet, so no output can change.
- A skeleton against a real model in the renderer: the vectors use small models that the test builds. The host test `the_host_rig_is_the_rig_of_the_skeleton_vectors` connects the host rig to these models. A comparison of `skeletonOf` with the bone nodes of a real avatar in the running app is not done. Slice 3 draws the bodies on a character and shows an error of this type.
- A model with a scaled node: a bone translation and a `raw` position do not get that scale (R10). No test model has such a pose.
- Windows and the Linux cloud: not checked.
