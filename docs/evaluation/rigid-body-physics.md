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

## Slice 2: props and floor

Date: 2026-12-23. Contract: [props and floor](../../spdd/prompt/2026-12-23-physics-2-props-and-floor.md). Code commit: `66854c74`. Each live check below ran at this commit. The evidence commit adds this section, the raw output and the pictures in [slice-2](rigid-body-physics/slice-2/), and the script `output-page.mjs`.

Platform: macOS 27.2.1 (Darwin 27.2.0), Apple M3 Pro, debug build from the Vite development server, shared Cargo target, Node v26.15.1. The app ran with the separate identity of slice 1 (`com.oshi-connect.opensekai.physicsqa`). During all the live checks the lid of the Mac was closed, its display was asleep, and its screen was locked.

Renderers:

- Editor preview: backend `webgpu`, quality profile `preview_v1`.
- Output: the output renderer page in headless Chrome 159.0.8154.113, backend `webgpu`, quality profile `production_v1`. This is the page that an OBS browser source loads. It is not OBS.
- OBS: did not run. See [OBS did not run](#obs-did-not-run).

| Platform | Result |
| --- | --- |
| macOS | Checked: the items of the table below, with the limits that each row gives |
| Linux cloud | Not checked |
| Windows | Not checked. The cost on Windows is unknown |

| # | Check of the contract (R29) | Result |
| --- | --- | --- |
| 1 | A Dynamic box falls and rests. A Dynamic sphere with bounce 0.8 bounces more than one time | Passed, from the frame values. The picture is from the output page, not from OBS |
| 2 | A Dynamic prop rests on a Fixed prop. A Fixed prop that a transform patch moves pushes the Dynamic prop | Passed, from the frame values |
| 3 | The preview and the OBS output show the same place of a prop that rests | Not run with OBS. Related result: the preview and the output page show the same picture (1 pixel of 2,073,600 is different) |
| 4 | The motion continues in OBS while the editor is minimized | Not run. Related result: with the app hidden, the lid closed, and the screen locked, the frames and the output page continued at 60 frames in each second |
| 5 | A gizmo drag of a Dynamic prop | The drag: not run, because it needs a person at the screen. The session part passed: a transform patch puts the prop at the new place, the prop falls from there, and the saved transform is the value of the patch |
| 6 | A show open makes a new world | The session part passed through `scene_replace`, which is the call that Show Open makes. The Open dialog: not run |
| 7 | The probe values with 16 Dynamic props that move | Measured. See [check 7](#check-7-the-cost-with-16-dynamic-props) |

### Tests

```
pnpm test:unit
 Test Files  361 passed (361)
      Tests  3598 passed | 1 skipped (3599)
pnpm check
apps/desktop check: COMPLETED 6054 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS
pnpm test:integration
 Test Files  55 passed | 4 skipped (59)
      Tests  153 passed | 9 skipped (162)
direnv exec . cargo test --workspace --no-fail-fast
exit 0; 69 result lines; 725 passed; 0 failed; 3 ignored
```

The physics tests of this slice: `physics-plan.test.ts` (11), `physics-stage.test.ts` (23, with a stub engine), `physics-frame.test.ts` (2), `physics-engine.integration.test.ts` (14, with the Rapier WASM in Node), `physics-session.integration.test.ts` (4, through the session API). `physics-frame.test.ts` compares 8 frames of a scene with no physical prop with a hash that was made at commit `b09b442f`, before the stage was in the tick. The frames are the same byte for byte, and the engine is not loaded.

### The engine in the session worker and in the bundle

- Smoke test, before the stage was written: a temporary line in the session worker loaded the engine and made 300 steps of one box. `physics_probe` went from `loading` to `ready`, `loadMs` was 177, and the box was at rest at height 0.4999. The content security policy needed no change. The temporary line is not in a commit.
- `pnpm build` at the code commit: `apps/desktop/dist/assets/rapier-engine-CZomkhxr.js` (4,335,272 bytes) is the only file with Rapier. Only the session worker file `worker-HwHGNbF2.js` (439,701 bytes) refers to it. The editor file `index-LDCx2U0O.js` (2,443,562 bytes), the preview worker file `preview-worker-Do8ypRL3.js` (1,754,015 bytes), and the output bundle `apps/output/dist/assets/index-nayU3EZC.js` (1,728,576 bytes) do not contain Rapier and do not refer to it.
- `loadMs` in the running app, one value for each launch: 172, 173, 182, 175. These are the load from the Vite development server. The load from a release bundle is unknown.

### Method

All scene changes went through the MCP server of the app (`scene_patch`, `scene_replace`). No editor control sets the `physics` group in this slice. The app started with an empty scene (`scene_smoke`, revision 0).

- Assets: the `box` source (bounds −0.5 to 0.5), and the asset `scene_30ff50e18cab07f46ab9bd4ce22ba7445eb024264de1a3e66e810ea4a4f05dbd` ("QA Ball": a sphere of radius 0.5 m with 2 materials, 20,820 bytes, made by a script, in the library of the separate identity only). The host gave this record the bounds −0.5 to 0.5.
- Scene of checks 1 to 6: [scene-5-props.json](rigid-body-physics/slice-2/scene-5-props.json). `qa_crate` is a Dynamic box of 0.4 m with bounce 0.3 at height 2. `qa_ball` is a Dynamic sphere of radius 0.15 m with bounce 0.8 at height 2. `qa_shelf` is a Fixed box with its top at height 0.65. `qa_onshelf` is a Dynamic box of 0.3 m above the shelf. `qa_floor` is a thin box without a `physics` group, which shows where the floor is.
- Scene of check 7: [scene-16-props.json](rigid-body-physics/slice-2/scene-16-props.json). 8 spheres of radius 0.125 m (bounce 0.8, 0.5 kg) and 8 boxes of 0.3 m that are turned 30 degrees (bounce 0.3, 1 kg), at heights from 2 m to 6 m.
- Frame values: the saved scene (`scene_inspect`) holds the input transform of a Dynamic prop. Only the frame holds the simulated place. The script [frame-tap.mjs](rigid-body-physics/frame-tap.mjs) connects as a renderer client of the output, records the transform of some entities in each frame, and prints the first place, the last place, the lowest and the highest centre, and the bounces.
- Pictures: the script [output-page.mjs](rigid-body-physics/output-page.mjs) opens the output renderer page in headless Chrome and takes screenshots of 1920 × 1080 with a transparent background. The file in the repository is a clean copy of the script that made the pictures; the copy was started one time against a test descriptor, not against the app. `camera_screenshot` (MCP) takes the picture of the preview renderer. The sheets below show the pictures on gray.
- The frame tap and the output page did not run at the same time, because each one is a renderer client of the same output.
- The session sends about 60 frames in each second, but not one frame for each tick. In a tap of 13 s, 83 of 781 ticks had no frame, and 77 ticks had 2 frames. Thus a frame with 2 steps and a frame with no step are usual (V6 of the contract).

### Check 1: a box falls and rests, a sphere bounces

Raw output: [check-1-2.txt](rigid-body-physics/slice-2/check-1-2.txt).

```
{"id":"qa_crate","frames":673,"first":[-1,2,0],"last":[-1.0263,0.1999,0.0127],"lastRotation":[0,-0.0096,0,1],"minY":0.1999,"maxY":2,"bounces":2,"peakHeights":[0.3553,0.2047],"movedInLastFrame":0}
{"id":"qa_ball","frames":673,"first":[0,2,0],"last":[0,0.1499,0],"lastRotation":[0,0,0,1],"minY":0.1499,"maxY":2,"bounces":9,"peakHeights":[1.2702,0.8353,0.545,0.3928,0.2833,0.2179,0.1799,0.1651],"movedInLastFrame":0}
```

- The box rested with its centre at 0.1999 m (half of its size is 0.2 m). Its lowest centre was 0.1999 m, so it did not go into the floor. Its first bounce went to 0.3553 m: this is a bounce of 0.29 for a setting of 0.3.
- The sphere bounced 9 times and rested with its centre at 0.1499 m (its radius is 0.15 m). The heights of the first 2 bounces give a bounce of 0.78 for a setting of 0.8.
- The box moved 2.6 cm in x and 1.3 cm in z when it landed. See [observed limits](#observed-limits).

![Six pictures of the output page: the 5 props fall, the box lands and turns, the ball bounces](rigid-body-physics/slice-2/drop.png)

The sheet shows the output page 0.15 s, 0.44 s, 0.59 s, 0.74 s, 1.04 s, and 1.49 s after the start of a `scene_replace` call that puts the 5 props at their saved places again (the call of check 6, with the camera at `[0,1,6]` and `qa_pusher` at x = −2). The first picture is before the call had its effect. It shows the 16 props of check 7 at rest.

### Check 2: a prop rests on a Fixed prop, and a Fixed prop pushes

Raw output: [check-1-2.txt](rigid-body-physics/slice-2/check-1-2.txt), [check-2-push.txt](rigid-body-physics/slice-2/check-2-push.txt).

```
{"id":"qa_onshelf","frames":673,"first":[1.1,1.5,0],"last":[1.006,0.7997,-0.0377],"lastRotation":[0,-0.0043,0,1],"minY":0.7997,"maxY":1.5,"bounces":2,"peakHeights":[0.8595,0.8033],"movedInLastFrame":0}
{"id":"qa_crate","frames":541,"first":[-1.0263,0.1999,0.0127],"last":[0.2163,0.1999,0.0378],"lastRotation":[-0.0017,0.0017,-0.7071,0.7071],"minY":0.1982,"maxY":0.2825,"bounces":3,"peakHeights":[0.2007,0.2825,0.2161],"movedInLastFrame":0}
{"id":"qa_pusher","frames":541,"first":[-2,0.25,0],"last":[-0.9,0.25,0],"lastRotation":[0,0,0,1],"minY":0.25,"maxY":0.25,"bounces":0,"peakHeights":[],"movedInLastFrame":0}
```

- `qa_onshelf` rested with its centre at 0.7997 m: the top of the shelf is at 0.65 m and half of the box is 0.15 m. It moved 10 cm to the side when it landed.
- `qa_pusher` is a Fixed box. 11 `setTransform` patches moved it from x = −2 to x = −0.9, 0.1 m in each patch, about 0.5 s apart. It pushed `qa_crate` from x = −1.03 to x = 0.22, and the crate fell on its side. The saved transform of the crate stayed `[-1,2,0]`.
- A patch moves a Fixed prop its full distance in the steps of one frame. 0.1 m in one step is 6 m/s, so each patch was a hard hit, not a slow push.
- The crate hit the ball. The ball rolled to x = 16.46 m and stopped there.

### Check 3: the preview and the output show the same place

Not run with OBS. Related result, with the output page in headless Chrome. Raw output: [check-3-visual.txt](rigid-body-physics/slice-2/check-3-visual.txt).

The camera was at `[0,1,6]`. With the 5 props at rest, `camera_screenshot` gave the picture of the preview renderer ([rest-preview.png](rigid-body-physics/slice-2/rest-preview.png), sha256 `050a76fc…`), and the output page gave [rest-output.png](rigid-body-physics/slice-2/rest-output.png). Both are 1920 × 1080 with a transparent background.

```
output page at rest vs preview at rest: pixels that differ 1 of 2073600, largest channel difference 1, pixels with alpha above 0: 456834 and 456834
output page at rest vs output page 1.5 s after the replace: pixels that differ 61347 of 2073600, largest channel difference 255, pixels with alpha above 0: 456834 and 470489
```

- The 2 renderers drew the props at the same place. The second line is a control: a picture during the motion is different in 61,347 pixels.
- A second picture of the output page 2.2 s later had the same sha256 as the first, so nothing moved.
- Both renderers used the `webgpu` backend. The preview used `preview_v1`, and the output page used `production_v1`.

![The 5 props at rest, from the output page](rigid-body-physics/slice-2/rest-output.png)

### Check 4: the motion continues while the editor is not shown

Not run as the contract gives it: OBS did not run, and a window cannot be minimized while the screen is locked. Related result. Raw output: [check-4-related.txt](rigid-body-physics/slice-2/check-4-related.txt).

The lid was closed, the display was asleep, and the screen was locked. System Events then hid the app (`visible: false`). A transform patch put `qa_ball` at height 1.8 m.

```
{"frames":481,"firstTick":61740,"lastTick":62220,"ticksWithoutFrame":45}
{"id":"qa_ball","frames":481,"first":[0.3,0.1499,0.8],"last":[0.3,0.1499,0.8],"lastRotation":[0,0,0,1],"minY":0.1499,"maxY":1.8,"bounces":10,"peakHeights":[1.8,1.1488,0.7689,0.5129,0.3565,0.2633,0.2144,0.1791],"movedInLastFrame":0}
frames that the output page applied in 5376 ms: 323 ticks: 322
```

- The tap got 481 frames in 8 s. The ball fell, bounced, and came to rest. (The first value of `peakHeights` is the place of the patch, not a bounce.)
- The output page applied 323 frames in 5.4 s, and its pictures show the ball in motion after a second patch.
- All the other live checks of this section also ran with the lid closed and the screen locked.

![Six pictures of the output page while the app was hidden: the ball goes to height 1.6 m, falls, and bounces](rigid-body-physics/slice-2/hidden.png)

### Check 5: a new transform for a Dynamic prop

The gizmo drag and the transform fields of the Inspector: not run. They need a person at the screen. The session part, with a `setTransform` patch, which is the operation that a drag makes. Raw output: [check-5.txt](rigid-body-physics/slice-2/check-5.txt).

```
saved {"revision":13,"qa_crate":[-1,2,0],"qa_ball":[0,2,0],"qa_onshelf":[1.1,1.5,0],"qa_pusher":[-0.9,0.25,0]}
# patch: setTransform qa_ball to [0.3,1.5,0.8]
saved {"revision":14,"qa_crate":[-1,2,0],"qa_ball":[0.3,1.5,0.8],"qa_onshelf":[1.1,1.5,0],"qa_pusher":[-0.9,0.25,0]}
{"id":"qa_ball","frames":541,"first":[16.4559,0.1499,-0.1219],"last":[0.3,0.1499,0.8],"lastRotation":[0,0,0,1],"minY":0.1481,"maxY":1.4983,"bounces":10,"peakHeights":[1.4983,0.9789,0.654,0.4478,0.3192,0.2472,0.2077,0.1825],"movedInLastFrame":0}
saved {"revision":14,"qa_crate":[-1,2,0],"qa_ball":[0.3,1.5,0.8],"qa_onshelf":[1.1,1.5,0],"qa_pusher":[-0.9,0.25,0]}
```

- Before the patch the saved place of the ball was `[0,2,0]`, and the frames showed it at rest at x = 16.46 m.
- After the patch the frames showed the ball at the new place with no speed. It fell from there, bounced, and rested at `[0.3,0.1499,0.8]`.
- The saved place was the value of the patch before the fall and after it. The saved scene does not get the simulated place. This agrees with design call C10. What the Inspector shows was not looked at.

### Check 6: a new world when the scene is replaced

The Open dialog: not run. The session part, with `scene_replace` and the saved scene. Raw output: [check-6.txt](rigid-body-physics/slice-2/check-6.txt).

```
# last frame of the old revision
{"tick":12948,"revision":14,"places":{"qa_crate":{"p":[0.2163,0.1999,0.0378]},"qa_ball":{"p":[0.3,0.1499,0.8]},"qa_onshelf":{"p":[1.006,0.7997,-0.0377]}}}
# first frame of the new revision
{"tick":12949,"revision":15,"places":{"qa_crate":{"p":[-1,1.9983,0]},"qa_ball":{"p":[0.3,1.4983,0.8]},"qa_onshelf":{"p":[1.1,1.4983,0]}}}
# probe 0.2 s after the replace
{"engine":"ready","error":null,"loadMs":182,"props":5,"steps":1,"stageMs":{"mean":0.5882352941176471,"max":6},"resets":0,"skipped":[]}
```

(The 3 lines are cut to the Dynamic props. The file has the full lines.)

- In the first frame after the replace, each Dynamic prop was at its saved place less the fall of one step (1.7 mm). The props then fell again.
- The engine was not loaded again: `loadMs` stayed 182 and the state stayed `ready`. `resets` stayed 0.

### Check 7: the cost with 16 Dynamic props

Raw output: [check-7.txt](rigid-body-physics/slice-2/check-7.txt) (with the frame tap), [check-7-output-page.txt](rigid-body-physics/slice-2/check-7-output-page.txt) (a new launch, with the output page).

| Run | `engine` | `loadMs` | `props` | `stageMs.mean` in the 5 s after the patch | `stageMs.max` | `resets` |
| --- | --- | --- | --- | --- | --- | --- |
| Frame tap. The engine was loaded before | `ready` | 182 | 16 | 0.28 to 0.75 | 4 in the first window, then 1 to 2 | 0 |
| Output page. The patch also loaded the engine | `ready` | 175 | 16 | 1.21 to 2.46 while the window held the first frame of the world, then 0.48 to 0.88 | 16 while the window held the first frame, then 1 to 2 | 0 |

- The probe gives the mean and the maximum of the last 60 frames. The values are from 14 probe calls in the 5 s after the patch. 13 s after the patch, with most props at rest, the mean was 0.38 ms to 0.48 ms.
- In the run with the tap, 16 of the 16 props moved 0.5 s and 1 s after the patch, 12 moved after 2 s, 8 after 3 s and after 5 s, 7 after 8 s, and 5 after 12 s (the fastest at 0.15 m/s). The farthest prop was 12.5 m from the scene origin.
- The budget of the design is a proposal: a mean of 1 ms for 16 physical props and 2 calm characters. This slice has no character body. With 16 props and no character, the mean of each window without the first frame of the world was below 1 ms. The largest was 0.88 ms.
- The first frame of a new world is slow. In the first window after an engine load the maximum was 13 ms, 16 ms, and 19 ms in 3 launches. For a new world with the engine loaded, it was 4 ms to 6 ms. The mean of the first window after an engine load, which held few frames, was 2.5 ms and 4.2 ms.
- The clock of the WebKit worker has steps of 1 ms. Thus each maximum is a whole number, and a mean below 1 ms is a count of the frames that crossed a clock step.
- These are times of a debug build. The time in a release build is unknown.
- Renderer times in the same runs, which are not stage times: the output page gave `cpuMs` 0.3 and `gpuMs` 1.05 for its last frame, and the preview gave `cpuMs` 2 to 3 and `gpuMs` 0.9 to 1.5.

![Six pictures of the output page: the 16 props fall, hit each other, and come to rest](rigid-body-physics/slice-2/drop-16.png)

### OBS did not run

OBS 33.0.3 could not show the output in this session. The lid of the Mac was closed and no other display was connected.

- With the configuration of the owner, OBS stopped at its start, 2 times, with these log lines, and its WebSocket server did not start:

```
Initializing Metal...
Unable to create MetalDevice wrapper instance
Failed to initialize video.  Your GPU may not be supported, or your graphics drivers may need to be updated.
```

- A second OBS instance with an empty configuration in a separate home folder, the OpenGL renderer, and its own WebSocket port started its video at 1920 × 1080 and 60 frames in each second. The QA scene and its browser source were made. But the browser source loaded no page: OBS started no browser renderer process, the screenshot of the source was empty also for a small test page, and `output_main` stayed not connected. The cause is unknown. The QA scene was removed, and the instance and its folder were deleted.
- This run edited no file of the OBS of the owner, made no change through its WebSocket server, and started no stream or recording. OBS itself wrote 2 log files and its `user.ini` file at its 2 starts; the content of `user.ini` was not compared with its content before. Each of the 2 starts stopped at an error dialog that nobody could close, so the process was stopped by force and the run marker file that it left was removed.
- Thus checks 3 and 4, and the look of the props in OBS, stay open until OBS runs with a display.

### Observed limits

- **A side move at the landing.** A box that lands flat moves to the side: 3 cm for the crate, 10 cm for the box on the shelf. In the engine test a wide box moves 0.4 cm without the contact prediction of R16 and 2.6 cm with it. But without the prediction the crate went 7.8 cm into the floor.
- **A ball rolls far.** The engine has no rolling resistance. The spin loss of R16 (`PROP_ANGULAR_DAMPING`, 1 in each second) stops a ball: one that rolls at 2 m/s stops after 5 m to 7.5 m in the engine test. Before this value, a ball rolled 85 m in the app and did not slow down. With it, the ball that the crate hit in check 2 stopped at 16.5 m, and 5 of the 16 props of check 7 moved 12 s after the drop. The value is a first selection, and the owner has not reviewed it.
- **A fast and thin contact.** A contact is not fully rigid. In the engine test a ball of radius 2 cm at 300 m/s passes through a Fixed prop of 1 cm. At 40 m/s it stops.
- **The first frame of a world** costs 4 ms to 19 ms (check 7).
- **A Fixed prop moves in jumps.** A patch moves it the full distance in one frame, which is a hard hit (check 2). A smooth push needs a tween or many small patches.
- **The same ID in one patch.** A patch that removes an entity and makes it again with the same ID, the same `physics` group, and the same transform keeps the body and its motion. One run of check 7 did this and dropped nothing. That run is not in this evidence.

### Not verified

- OBS output: checks 3 and 4, and each picture of this section. The pictures are from the output page in headless Chrome.
- The gizmo drag and the Inspector fields (check 5), the Open dialog (check 6), and a minimized editor (check 4).
- The states `failed` and `stopped`, the return of a prop from beyond 100 m by R20, and a prop without bounds, in the running app. The tests cover them.
- The engine load and the stage time in a release bundle.
- The budget with 2 characters. Slice 3 adds the first character bodies.
- A physical prop of a model with a skin on each mesh (the limit of slice 1 for the TV01 Stage).
- Windows and the Linux cloud: not checked.
