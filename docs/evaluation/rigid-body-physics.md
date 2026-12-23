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
| 2 | A Dynamic prop rests on a Fixed prop. A Fixed prop that a transform patch moves pushes the Dynamic prop | Passed at `66854c74`, from the frame values. Since `e6d4962d` a Fixed prop pushes only when its move in one frame is not more than 0.1 m and not more than 30 degrees. See [After the review](#after-the-review) |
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
- This result is for the code of `66854c74`. Since `e6d4962d` a move of more than 0.1 m in one frame is not a sweep, and a patch of 0.1 m is at that limit. See [After the review](#after-the-review).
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
- **A Fixed prop moves in jumps.** A patch moves it the full distance in one frame, which is a hard hit (check 2). A smooth push needs a tween or many small patches. Since `e6d4962d`, a move of more than 0.1 m or 30 degrees in one frame is not a hit: the stage puts the Fixed prop at its place with no sweep ([After the review](#after-the-review)).
- **The same ID in one patch.** A patch that removes an entity and makes it again with the same ID, the same `physics` group, and the same transform keeps the body and its motion. One run of check 7 did this and dropped nothing. That run is not in this evidence.

### Not verified

- OBS output: checks 3 and 4, and each picture of this section. The pictures are from the output page in headless Chrome.
- On macOS: the gizmo drag and the Inspector fields (check 5), the Open dialog (check 6), and a minimized editor (check 4). A drag of a Fixed prop and of a Dynamic prop with the pointer ran later on Windows: [the fifth pass on Windows](rigid-body-physics/slice-5/ui-check-windows.md#fifth-pass-a-gizmo-drag-a-key-event-and-obs-in-the-vm).
- The states `failed` and `stopped`, the return of a prop from beyond 100 m by R20, and a prop without bounds, in the running app. The tests cover them.
- The engine load and the stage time in a release bundle.
- The budget with 2 characters. Slice 3 adds the first character bodies.
- A physical prop of a model with a skin on each mesh (the limit of slice 1 for the TV01 Stage).
- Windows and the Linux cloud: not checked.

### After the review

The review of slices 1 to 3 changed the stage in commit `e6d4962d`. The contract texts are V11 and V12 of the [props and floor contract](../../spdd/prompt/2026-12-23-physics-2-props-and-floor.md).

- V11: a Fixed prop that moves more than 0.1 m or 30 degrees in one frame goes to its place with no sweep, so it gives no velocity to a prop. The same rule applies to each Fixed prop and each character body in a frame in which more than 4 ticks passed.
- V12: before a step, the engine wakes each Dynamic prop when a body was made, a body was put at a place, or a Fixed prop or a character body got a new target.

Checks 1 and 2 ran again with the code of `0e310abf`, and they passed. The crate rested at 0.1999 m, the ball bounced 9 times with the same peaks, and the box rested on the shelf at 0.7997 m. The second part of check 2 has a new result: a Fixed prop pushes when each move in one frame is small (110 patches of 0.01 m pushed the crate 0.48 m). One patch that raised a shelf 0.3 m gave no velocity to the box on it, and one patch of 0.09 m threw the box at 5.4 m/s. A move of 0.1 m, as in the first run of check 2, is at the limit, and its result depends on the positions. The numbers and the raw output are in [the regression of slice 4](#regression-after-the-stage-changes-of-the-review).

## Slice 3: bodies of characters

Date: 2026-12-23. Contract: [bodies of characters](../../spdd/prompt/2026-12-23-physics-3-character-bodies.md). Code commit: `97aee1e8` (the first code of the slice is `afa19771`). Each live check below ran with the code of `97aee1e8`; one number in a comment changed after the checks. The runs with the start values of the ratio table had only those 6 values different. The evidence commit adds this section, and the raw output and the pictures in [slice-3](rigid-body-physics/slice-3/).

Platform: macOS 27.2.1 (Darwin 27.2.0), Apple M3 Pro, debug build from the Vite development server, shared Cargo target, Node v26.15.1. The app ran with the separate identity `com.oshi-connect.opensekai.physicsqa` and its own library. During all the live checks the lid of the Mac was closed.

Renderers:

- Numbers: the frame tap, which is a renderer client of `output_main`. It draws nothing.
- Pictures: the output renderer page in headless Chrome 159.0.8154.113, backend `webgpu`, quality profile `production_v1`. This is the page that an OBS browser source loads. It is not OBS.
- OBS: not run. The lid was closed, and OBS cannot start its renderer without a display (see [OBS did not run](#obs-did-not-run) of slice 2). This run did not start OBS.

Assets, in the library of the separate identity only:

- Catboy: `avatar_7b7c689e4e2ad3e6f6fe6cdb615ffad76d81ff788fcf61e7b9473fa73e024373` (VRM 0, 54 rig bones, top of the bounds at 1.7686 m, head bone at 1.491 m).
- VRM 1 sample avatar ("VRM1_Constraint_Twist_Sample"): `avatar_12c2b97e95e700783a6a550dc0eee2d7880aeedccef9ae67bc4c5a2f0f2631a2` (54 rig bones, top of the bounds at 1.6154 m). It is the second model of the tuning and the second character of check 5.
- QA Ball: `scene_30ff50e18cab07f46ab9bd4ce22ba7445eb024264de1a3e66e810ea4a4f05dbd` (a sphere of radius 0.5 m; a scale of 0.2 gives a radius of 0.1 m).

| Platform | Result |
| --- | --- |
| macOS | Checked: the items of the table below, with the limits that each row gives |
| Linux cloud | Not checked |
| Windows | Not checked. The cost on Windows is unknown |

| # | Check of the contract (R14) | Result |
| --- | --- | --- |
| 1 | A Dynamic sphere that falls on the head, on a shoulder, and on a hand that is held out bounces off and does not enter | Passed, from the frame values. The pictures are from the output page, not from OBS |
| 2 | An arm that moves through a ball at rest pushes it | Passed, from the frame values. The arm moved with a pose preset, because Catboy had no tracking |
| 3 | A patch that moves the character 2 m does not throw a prop next to it. A gizmo drag: what the props do | The patch: passed. The gizmo drag: not run, because no pointer control was available with the lid closed. Related result: a series of patches of 0.05 m |
| 4 | With `collide` off, and with the character hidden, the ball passes through | Passed, from the frame values |
| 5 | The probe: `characterBodies`, and `stageMs` with 2 characters and 16 props | Measured: 17 for Catboy, 34 for 2 characters. See [check 5](#check-5-the-cost-with-2-characters-and-16-props) |
| 6 | The pose in the frame is equal to the pose without physics | Passed for a static pose: 128 frames of each run have one equal pose value |
| OBS | The look of each check in OBS | Not run: OBS, lid closed |

### Tests

```
pnpm test:unit
 Test Files  362 passed (362)
      Tests  3643 passed | 1 skipped (3644)
pnpm check
apps/desktop check: COMPLETED 6057 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS
pnpm test:integration
 Test Files  56 passed | 4 skipped (60)
      Tests  159 passed | 9 skipped (168)
```

`cargo test` did not run: the slice changes no Rust file. The physics tests of this slice: `physics-plan.test.ts` (37), `physics-stage.test.ts` (31, with a stub engine), `physics-characters.integration.test.ts` (6, with the Rapier WASM in Node: a ball bounces off a head, an arm pushes a ball, a teleport does not, and the poses of equal ticks are equal with and without bodies), `physics-session.integration.test.ts` (4). `physics-frame.test.ts` and `physics-patch.test.ts` are green without a change.

### Method

All scene changes went through the MCP server of the app (`scene_patch`). The scene was `scene_smoke` with `catboy` at the origin in its rest pose (a T-pose, no tracking, no idle animation unless a check says so) and `qa_ball`, a Dynamic sphere.

- Frame values: [frame-tap.mjs](rigid-body-physics/frame-tap.mjs) records the transform of some entities in each frame. With its new fifth argument `poses` it also records `avatarPoses` of each frame.
- Pictures: a version of [output-page.mjs](rigid-body-physics/output-page.mjs) that stays open and takes one picture, or a series of pictures about 50 ms apart, on a command. That version is not in the repository. The sheets show the pictures on gray. [pictures.txt](rigid-body-physics/slice-3/pictures.txt) has the camera place of each picture and the time of each picture of a series.
- The frame tap and the output page did not run at the same time.
- A Dynamic prop goes to a new place only when its input transform changes (slice 2 R13). Each drop below is a transform patch to a new place.
- Body places: [bodies.json](rigid-body-physics/slice-3/bodies.json) has the rest bodies of the 2 avatars from `restBodies`, with the start values and with the final values of the ratio table.
- A source edit reloads the app and makes the scene empty again. The engine load time `loadMs` of the launches and reloads of this section was 129, 147, and 201 to 203.

### Tuning of the ratio table

Raw output: [contact-before.txt](rigid-body-physics/slice-3/contact-before.txt), [contact-after.txt](rigid-body-physics/slice-3/contact-after.txt).

A ball with a bounce of 0 fell 3 cm onto the middle of a body and came to rest, in 14 cases. For the cases on the front and on the side of the body, a transform patch put the character on its back or on its side, 0.4 m above the floor (a character body does not collide with the floor). In each case, with the start values and with the final values, the bottom of the ball at rest was within 0.2 mm of the surface that the body list gives. Thus the bodies are where the plan puts them, and the pictures show the body surface against the mesh.

The sheets have, for each case, 2 pictures with the start values and 2 pictures with the final values, from 2 directions at right angles:

![Ball at rest on the head, the upper arm, the lower arm, and the hand](rigid-body-physics/slice-3/contact-upright.jpg)

![Ball at rest on the face, the chest, the spine, the hips, the upper leg, the lower leg, and the foot of the character on its back](rigid-body-physics/slice-3/contact-back.jpg)

![Ball at rest on the side of the chest, the hips, and the upper leg of the character on its side](rigid-body-physics/slice-3/contact-side.jpg)

A second set of pictures has a sphere at the place of each body sphere and a row of spheres along each capsule, so a body that is outside the mesh shows: Catboy with the [start values](rigid-body-physics/slice-3/markers-catboy-start.jpg) and the [final values](rigid-body-physics/slice-3/markers-catboy-final.jpg), and the sample avatar with the [start values](rigid-body-physics/slice-3/markers-sample-start.jpg) and the [final values](rigid-body-physics/slice-3/markers-sample-final.jpg).

A distance below is an estimate from the pictures against the ball of known radius. A positive distance means that the ball is in the mesh.

| Value | Start | Final | Start, on Catboy | Final, on Catboy |
| --- | --- | --- | --- | --- |
| `headScale` | 1 | 0.85 | Ball 5.7 cm above the hair (on the top of a hair strand), 1.7 cm to 3 cm in front of the face. Head radius 13.9 cm | 1.9 cm above the hair, level with the ear tips; at the face. Radius 11.8 cm |
| `handRadius` | 0.2 | 0.13 | Ball 3.9 cm above the hand. Radius 4.9 cm | 2.3 cm above the hand. Radius 3.2 cm |
| `handOffset` | 0.2 | 0.27 | Sphere at the wrist | Sphere at the middle of the palm |
| `upperArmRadius` | 0.16 | 0.19 | +2.1 cm to +2.6 cm in the sleeve. Radius 3.5 cm | +1.5 cm to +2.4 cm. Radius 4.1 cm |
| `hipsRadius` | 0.6 | 0.66 | +2.3 cm at the front, +2 cm at the side. Radius 10.2 cm | +1.3 cm and +1 cm. Radius 11.2 cm. The spine radius changed from 10.3 cm to 10.8 cm, and its end spheres are less than 0.5 cm outside the cloth at the sides of the waist |
| `lowerLegRadius` | 0.12 | 0.11 | Body 1 cm outside the front of the shin; ball at 0 cm to 0.5 cm above it. Radius 5.0 cm | +0.3 cm. Radius 4.6 cm |

- Not changed, and the pictures showed them: `hipsHalf`, `chestRadius` (+0.5 cm to +1 cm at the front of the chest; the spine was +2.5 cm to +3 cm at a pocket), `lowerArmRadius` (+1.8 cm to +2.8 cm in the sleeve of Catboy, but the body is outside the bare forearm of the sample avatar), `upperLegRadius` (+0.5 cm to +1.2 cm on Catboy, but the bare leg of the sample avatar near the knee is thinner), `footRadius` (about 0).
- Not changed, because the pictures could not show them: `neckRadius` (a ball does not reach the neck), `chestHalf` (the cloth between the sleeve and the body hides the ball at the side of the chest), `footLength` (the 2 models have a toes bone).
- The sample avatar: with the start values the head sphere was at the surface of the hair. With the final values its top is 3.4 cm below the top of the hair, the hand sphere is a small distance outside the hand, and the bodies of the lower arms and the lower legs are outside the bare skin. The torso is under a loose shirt.
- The reason of each change is in the contract ("Tuning on Catboy").

### Check 1: a ball falls on the head, a shoulder, and a hand

Raw output: [check-1.txt](rigid-body-physics/slice-3/check-1.txt). The ball (radius 0.1 m, bounce 0.5) fell from 2.3 m.

| Place | Top of the body | Lowest bottom of the ball | Next peak of the centre | Then |
| --- | --- | --- | --- | --- |
| Head | 1.7269 | 1.7497 in the frames of the first contact; 1.7261 at rest | 1.9342 | It bounced again and rested on the head |
| Shoulder (upper arm, x = 0.24) | 1.3920 | 1.3920 | 1.6831 | It bounced again and fell off behind the arm |
| Hand (x = 0.676) | 1.3824 | 1.3823 | 1.6744 | It bounced again and fell to the floor |

- The ball did not go into a body: the lowest bottom was 0.8 mm below the top of the head body, at rest, and 0.1 mm below the top of the hand body.
- The peak after the first contact is 0.11 m above the contact place on the head, for a fall of 0.47 m, and 0.19 m on the shoulder and on the hand, for a fall of 0.81 m to 0.82 m. This is a bounce of 0.48 to 0.49. The ball has a bounce of 0.5, and the body has 0.
- The rest pose of Catboy is a T-pose, so the hand was held out with no pose change.

![The ball falls on the head: 4 pictures from the front and 4 from the side](rigid-body-physics/slice-3/check-1-head.png)

![The ball falls on the shoulder](rigid-body-physics/slice-3/check-1-shoulder.png)

![The ball falls on the hand](rigid-body-physics/slice-3/check-1-hand.png)

In the side pictures of the shoulder and of the hand, the camera looks along the arm, so the ball is in front of the head.

### Check 2: an arm that moves pushes a ball at rest

Raw output: [check-2.txt](rigid-body-physics/slice-3/check-2.txt).

Method: Catboy had no tracking. The pose preset `controller` of the Animation section (the 2 hands in front of the chest) blended in over 2 s from the T-pose (`setAvatarAnimation`, `overlayTransitionSeconds` 2). The ball (bounce 0) was at rest at `[0.4, 1.22, 0.22]` on a Fixed plate with its top at 1.12 m, in the path of the left arm. A character body does not collide with a Fixed prop, so the arm goes through the plate.

- The ball did not move in the 30 frames before the pose patch. It first moved 39 ticks after the patch. It then moved along the plate at 0.25 m/s to 0.52 m/s for 24 ticks (0.19 m), fell off the plate, and was on the floor 1.73 m from its start place at the end of the record.
- Control: with `collide` off, the same pose moved the ball 0.0 m in 208 frames, and `characterBodies` was 0.
- An earlier run of the same check, before the final run: first move after 41 ticks, 0.30 m/s to 0.36 m/s, 0.15 m in 24 ticks.
- A second method, transform patches that turned the character 1.5 degrees at a time, also moved the ball. Its control run was not valid, so it is not in this evidence.

![Eight pictures: the T-pose, the left arm comes forward, touches the ball, pushes it along the plate, and the ball falls off](rigid-body-physics/slice-3/check-2-pose.png)

### Check 3: a move of 2 m, and a series of small moves

Raw output: [check-3.txt](rigid-body-physics/slice-3/check-3.txt).

`qa_ball` was at rest on the floor at x = 1, in the path of the legs. `qa_ball2` was at rest on a Fixed plate at x = 1 with its centre at 1.22 m, in the path of an arm. One patch moved the character from x = 0 to x = 2.

- In the 243 frames after the patch, each ball moved 0.0 m. `characterBodies` stayed 17.
- These 2 balls touched no body before the move and after it, so this run alone does not show the teleport rule. A run with contact is in [rest-on-body.txt](rigid-body-physics/slice-3/rest-on-body.txt): a ball was at rest on the head, and one patch moved the character 2 m. The ball fell to the floor, and its x and z did not change (`[0, 0.0999, -0.0239]`), so the head body gave it no push. The integration test of the stage also has this case.
- The gizmo drag: not run. Related result: the way back in 40 patches of 0.05 m, about one in each second. This distance is below the teleport limit of 0.1 m, so each patch moved the bodies 0.05 m in the steps of one frame (3 m/s). `qa_ball2` was hit when the character came to x = 1.65, and at the end it was 2.9 m from its start place. `qa_ball` was hit at x = 1.15, and at the end it was 4.1 m away. In an earlier run the distances were 5.5 m and 7.8 m.
- Thus a slow series of patches is a series of hits, as for a Fixed prop in slice 2. What a drag in the editor does is unknown.

![Before the move, after the move of 2 m, and after the way back in small patches](rigid-body-physics/slice-3/check-3.png)

### Check 4: `collide` off, and a hidden character

Raw output: [check-4.txt](rigid-body-physics/slice-3/check-4.txt). The ball (bounce 0.5) fell from 2.3 m above the head.

| State of the character | Lowest centre of the ball | `characterBodies` |
| --- | --- | --- |
| Visible, no `physics` group | 1.8261 (on the head) | 17 |
| `collide` off | 0.0999 (on the floor) | 0 |
| `collide` on, with the group | 1.8261 | 17 |
| Hidden | 0.0999 | 0 |
| Visible again | 1.8261 | 17 |

Related result ([rest-on-body.txt](rigid-body-physics/slice-3/rest-on-body.txt)): a ball that was at rest on the head for 5 s fell to the floor when `collide` went off, when the character was hidden, and when one patch moved the character 2 m.

![The ball falls through the head with collide off (first row) and with the character hidden (second row)](rigid-body-physics/slice-3/check-4.png)

### Check 5: the cost with 2 characters and 16 props

Raw output: [check-5.txt](rigid-body-physics/slice-3/check-5.txt), [check-5-first-after-reload.txt](rigid-body-physics/slice-3/check-5-first-after-reload.txt), [check-5-full-rig.txt](rigid-body-physics/slice-3/check-5-full-rig.txt).

- `characterBodies` was 17 for Catboy and 34 with the sample avatar. `skipped` was empty.
- Scene: Catboy at x = −0.8 and the sample avatar at x = 0.8, each with the idle animation of the application, and 16 Dynamic props (8 spheres of radius 0.125 m with bounce 0.8, 8 boxes of 0.3 m) from 2.2 m to 6.7 m above them. The frame tap was the renderer client.
- Each cell has the range of `stageMs.mean` in 14 probe calls in the 5 s after the patch, the range of `stageMs.max`, and the mean 13 s after the patch.

| Run | 34 character bodies | No character body (`collide` off) | 34 bodies again |
| --- | --- | --- | --- |
| Code of the commit | 0.85 to 1.10; max 1 to 6; 0.78 | 0.30 to 0.67; max 1 to 3; 0.40 | 0.85 to 1.11; max 2 to 3; 0.77 |
| Code of the commit, first run after a reload of the app | 1.02 to 1.86; max 2 to 11; 0.77 | 0.50 to 0.77; max 1 to 2; 0.37 | 0.85 to 1.05; max 2 to 3; 0.85 |
| Before the smaller rig of R7 (`skeletonOf` with the 54 bones) | 1.22 to 1.53; max 2 to 7; 1.17 | 0.40 to 0.70; max 1 to 5; 0.48 | 0.96 to 1.23; max 2 to 4; 0.93 |

- The budget of the design is a proposal: a mean of 1 ms for 16 physical props and 2 calm characters. In this debug build the mean with the 2 characters is at that value while the props move (0.85 ms to 1.11 ms) and below it when most props are at rest (0.77 ms to 0.78 ms). The 34 bodies and the 2 skeletons add about 0.4 ms to 0.55 ms. The time in a release build is unknown.
- 16 of the 16 props had a different last place with and without the character bodies.
- With the output page as the renderer client (the picture run): mean 0.80 ms and max 5 ms after the drop, and mean 0.77 ms and max 1 ms 11 s later.
- The clock of the WebKit worker has steps of 1 ms, as in slice 2.
- In Node, which is not the app: `skeletonOf` takes 0.037 ms for one character with the 54 bones and 0.014 ms with a rig of 22 bones (the plan keeps 20), and the stage with 34 character bodies takes 0.14 ms to 0.16 ms for a frame, against 0.03 ms to 0.07 ms without them.

![Eight pictures: the 16 props fall on the 2 characters](rigid-body-physics/slice-3/check-5.png)

### Check 6: the pose is the same with and without physics

Raw output: [check-6.txt](rigid-body-physics/slice-3/check-6.txt).

No MCP tool gives the pose of a frame, so the frame tap read `avatarPoses` of each frame. The contract has this change.

- Static pose (the preset `controller` with a weight of 1). Run 1: the ball is Dynamic, falls on the head, and rests there; 17 character bodies. Run 2: the ball has no `physics` group; the engine state is `off`. Each run has 128 frames, each frame has the pose, and each run has one pose value of 38 bones. The 2 values are equal (the sha256 of the pose starts with `d16ef8a03938dae3`). The transform of the character in the frame is the same.
- Idle animation: the pose changes with time, so 2 runs of the app cannot have equal poses. Each frame of each run had a pose, and each pose was different from the others. The integration test `physics-characters.integration.test.ts` compares the poses of equal ticks with and without bodies, and they are equal.

### Observed limits

- **A prop at rest reacts one move late to a body that jumps into it.** (Corrected in `e6d4962d`: see [the regression of slice 4](#regression-after-the-stage-changes-of-the-review).) [rest-on-body.txt](rigid-body-physics/slice-3/rest-on-body.txt): the ball was at rest on the floor at x = 1. A patch moved the character from x = 1.25 to x = 1.2, which puts a foot body about 4 cm into the ball. The ball did not move in 274 frames. A patch of 1 mm then moved the ball 0.11 m. This is also why `qa_ball` of check 3 was hit at x = 1.15: the body list puts a foot body into that ball at x = 1.2. For `qa_ball2` the body list puts the hand and the lower arm about 2 mm above the ball, so that hit can be a touch during the move. A body that a pose moves in each frame does not show this: in check 2 the ball was at rest and the arm pushed it. V12 of the slice 2 contract is the rule for this fault, and its code comes with slice 4.
- **A slow series of patches is a series of hits** (check 3).
- **Simple shapes.** A ball stops as much as 2.4 cm in loose clothes and 2.3 cm above a flat hand. Hair, ears, a hood, and a skirt have no body. On a model with thin bare limbs the bodies of the lower arms and the lower legs are outside the skin.
- **A ball stays on a round body.** A ball that falls exactly on the middle of the head, or of an arm, can come to rest there (checks 1 and 4).
- **No contact with a Fixed prop or the floor.** An arm goes through a table (check 2). This is decision D3.

### Not verified

- OBS output: each picture of this section is from the output page in headless Chrome.
- A gizmo drag of the character on macOS, and the Inspector section of slice 4. A drag of the character into a ball with the pointer ran later on Windows: [the fifth pass on Windows](rigid-body-physics/slice-5/ui-check-windows.md#fifth-pass-a-gizmo-drag-a-key-event-and-obs-in-the-vm).
- A character with live tracking. The pose changes of this section are a pose preset and the idle animation.
- A character that is scaled, a model without a chest or a neck, and a pose with `raw` bones, in the running app. The tests cover them.
- The stage time in a release bundle.
- Windows and the Linux cloud: not checked.

## Slice 4: Launch Prop and the Inspector

Date: 2026-12-23. Contract: [Launch Prop and the Inspector](../../spdd/prompt/2026-12-23-physics-4-launch-prop-and-inspector.md). Code commit: `0e310abf` (the stage part of the launch is `b82778d1`, and the stage changes of the review are `e6d4962d`). Each live check on macOS below ran with the code of `0e310abf`. The evidence commit adds this section, the handbook text, and the raw output and the picture in [slice-4](rigid-body-physics/slice-4/). The UI check on Windows is a separate file of that folder; it ran at `1bcaddfd`, before the stage part of the launch.

Platform: macOS 27.2.1 (Darwin 27.2.0), Apple M3 Pro, debug build from the Vite development server, shared Cargo target, Node v26.15.1. The app ran with the separate identity `com.oshi-connect.opensekai.physicsqa` and its own library. During all the live checks the lid of the Mac was closed and its screen was locked. Other work used the Mac at the same time: the 1-minute load average was 5.3 to 16.9.

Renderers:

- Numbers: the frame tap, which is a renderer client of `output_main`. It draws nothing.
- Pictures: the output renderer page in headless Chrome 159.0.8154.113, backend `webgpu`, quality profile `production_v1`. This is the page that an OBS browser source loads. It is not OBS.
- Editor preview: connected, backend `webgpu`, quality profile `preview_v1` (from `app_status`). No picture of the preview: the screen was locked, and no tool of the MCP server captures the preview.
- OBS: not run. The lid was closed. This run did not start OBS.

Assets, in the library of the separate identity only:

- Catboy: `avatar_7b7c689e4e2ad3e6f6fe6cdb615ffad76d81ff788fcf61e7b9473fa73e024373` (VRM 0).
- VRM 1 sample avatar: `avatar_12c2b97e95e700783a6a550dc0eee2d7880aeedccef9ae67bc4c5a2f0f2631a2`. It is the second character of the cost check.
- QA Ball: `scene_30ff50e18cab07f46ab9bd4ce22ba7445eb024264de1a3e66e810ea4a4f05dbd` (a sphere of radius 0.5 m; a scale of 0.2 gives a radius of 0.1 m).

| Platform | Result |
| --- | --- |
| macOS | Checked: checks 4 to 7 of the table below, with the limits that each row gives. The Inspector was not checked on macOS |
| Windows | Checks 1 to 3 and 8, and the fields of the node: see [the UI check on Windows](rigid-body-physics/slice-4/ui-check-windows.md). The flight of a launched prop was not run on Windows |
| Linux cloud | Not checked |

| # | Check of the contract (R19) | Result |
| --- | --- | --- |
| 1 | Inspector, prop: Body, Shape, Mass, Bounce, Friction, Body Off | In [the UI check on Windows](rigid-body-physics/slice-4/ui-check-windows.md). Not run on macOS: the screen was locked |
| 2 | Inspector, character: with Collide off, a prop passes through the character | In [the UI check on Windows](rigid-body-physics/slice-4/ui-check-windows.md). Not run on macOS |
| 3 | A show that is saved and opened again has the same settings. A scene with default values has no `physics` group in the file | In [the UI check on Windows](rigid-body-physics/slice-4/ui-check-windows.md). Not run on macOS |
| 4 | A graph with a key event and Launch Prop: the prop goes in an arc to the head and hits it, in the preview and in OBS. The same for Chest and Hips | Passed for the session, from the frame values, with a Manual Trigger that MCP ran. The output page has pictures of the launch at the head only. The key event: not run, because no key press was possible. The preview: no picture. OBS: not run: OBS, lid closed |
| 5 | A speed that is too low for the distance gives a straight throw | Passed, from the frame values |
| 6 | A launch at 30 m/s does not pass through the head | Passed, from the frame values |
| 7 | A launch of a prop that is not Dynamic shows the error on the graph, and the other effects of that run do not apply | Passed for the session: the error is in the error list of the graph, with the node ID, and the other effect did not apply. The look of the error in the panel: not run on macOS |
| 8 | The transform fields of a prop that moves | In [the UI check on Windows](rigid-body-physics/slice-4/ui-check-windows.md). Not run on macOS |
| OBS | The look of each check in OBS | Not run: OBS, lid closed |

### Tests

This part of the slice changed no code and no test, so the suites did not run again. The integrator recorded these results at `0e310abf`: `pnpm test:unit` 3671 passed and 1 skipped, `pnpm check` 0 errors, `pnpm test:integration` 164 passed and 9 skipped.

### Method

- All scene changes went through the MCP server of the app (`scene_patch`). The app started with an empty scene (`scene_smoke`, revision 0).
- The graph: MCP `blueprint_edit` made each graph with one `createGraph` operation: a Manual Trigger (`event.manual`) with a wire from its `flow` output to the `flow` input of a Launch Prop node (`prop.launch`). MCP `blueprint_run` with `{graphId, triggerNodeId}` ran it. This is the command that the Run button of the Blueprints panel sends (`blueprintRun` in `BlueprintPanel.svelte`). Each launch run had a new graph, so an error of an earlier run could not show for it. The run at 3 m/s is the exception (see check 5); its graph had no error before the run.
- The errors of a graph: MCP `blueprint_inspect` gives the list `errors`. The Blueprints panel shows the text of this list next to its title; the UI check on Windows has a picture of such a text for this node.
- Two calls in one frame: one MCP session sent the calls one after the other with no new process between them (about 1 ms to 10 ms apart).
- The scene of the launches: Catboy at the origin in its rest pose (a T-pose). The ball (radius 0.1 m, mass 1 kg, bounce 0.3) was at rest on the floor at `[0, 0.1, 2.5]`, 2.5 m in front of the character.
- The places of the bodies of Catboy are the rest bodies of [bodies.json](rigid-body-physics/slice-3/bodies.json) (`finalRatios`): the head is a sphere of radius 0.1182 m at `[0, 1.6088, -0.0252]`, the chest is a capsule of radius 0.1039 m at height 1.2641 m, and the hips are a capsule of radius 0.1117 m at height 0.97 m.
- The start speed is from the first frame after the launch. The free path of the ball fits a start speed of 8.00 m/s when gravity acts in 4 equal parts of each tick; with 1 part for each tick the fit gives 8.05 m/s. Each number below uses the fit with 4 parts.
- "The hit" is the first frame in which the ball is more than 1 cm off that free path. The check then finds the nearest of the 17 bodies of Catboy.
- Ticks in a frame: a frame in which more than 4 ticks passed drops ticks and changes what a Fixed prop and a character body do (V11). Each run below has at most 4 ticks between 2 frames of its tap. A run with more was done again: the first run of the Chest launch had 4 and stays in the raw output; 8 runs of the regression and 1 round of the cost check had 5 to 11 and are not used. The file [regression-slice-3-gaps.txt](rigid-body-physics/slice-4/regression-slice-3-gaps.txt) and each raw file give the value of each run.

### Check 4: a launch at the head, the chest, and the hips

Raw output: [check-launch.txt](rigid-body-physics/slice-4/check-launch.txt) (each path), [launch-summary.txt](rigid-body-physics/slice-4/launch-summary.txt), [pictures.txt](rigid-body-physics/slice-4/pictures.txt).

| Bone | Distance to the centre of the body | Start speed | Angle above the horizontal | Angle above the straight line to the target | The hit, in ticks after the launch | Nearest body at the hit, and the gap to it | Closest distance of the centres, and the sum of the radii | Speed before and after the hit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Head | 2.94 m | 8.00 m/s | 44.3° | 13.4° | 25 | head, 0.000 m | 0.2182 m, 0.2182 m | 5.98 m/s, 1.83 m/s |
| Chest | 2.76 m | 8.00 m/s | 37.7° | 12.8° | 22 | chest, 0.000 m | 0.2039 m, 0.2039 m | 6.51 m/s, 1.98 m/s |
| Hips | 2.64 m | 8.00 m/s | 31.5° | 12.2° | 21 | hips, 0.000 m | 0.2118 m, 0.2117 m | 6.89 m/s, 2.10 m/s |

- Each run returned `ok`, and the graph had no error. The revision of the scene did not change with a run.
- The ball went up in an arc above the straight line to the target, touched the body that the node names, and bounced back. In each run the nearest body at the hit was the target, and the next 2 bodies were 2 cm to 14 cm away.
- The ball did not go behind the body: the lowest z of its centre in the flight was 0.18 m to 0.22 m, and the centre of each body is at z −0.03 m to 0.01 m.
- No frame of these 3 runs had more than 2 ticks.
- A launch starts at the saved place of the prop ([check-launch-again.txt](rigid-body-physics/slice-4/check-launch-again.txt)). One graph (Hips, 8 m/s) ran two times, 4 s apart. Before the second run the ball rolled at z = 4.75 m. In the first frame after each run the ball was at `[0, 0.1679, 2.3863]`, and it came back from the hips 22 ticks later at the same place in the two flights. The saved place `[0, 0.1, 2.5]` and the revision did not change.

![Four rows of 6 pictures. Rows 1 and 2: the ball leaves the floor, goes in an arc to the head of Catboy, touches it, and comes back. Rows 3 and 4: at 3 m/s the ball goes up a little in the direction of the head and comes down on the floor](rigid-body-physics/slice-4/launch-sheet.jpg)

The sheet shows the output page from the side (camera at `[4.5, 1.0, 1.2]`), one picture each 50 ms. The first 12 pictures are a launch at the head at 8 m/s, and the next 12 are a launch at 3 m/s (check 5). The pictures are from the output page, not from OBS.

### Check 5: a speed that is too low

- A launch at the head at 3 m/s from the same place. The root term of R14 is negative for this distance (2.53 m along the floor, 1.51 m up).
- The start speed was 3.00 m/s. The start direction was 0.08° from the straight line to the centre of the head (30.9° above the horizontal).
- The ball went up to a centre height of 0.22 m and came down on the floor 19 ticks after the launch, 0.81 m from its start. It touched no body: the nearest body at that frame was 1.49 m away.
- The raw output has `graph false` for this run. The graph of an earlier run of the script, with the same ID and the same settings, was still there, so `createGraph` was refused and the run used that graph.

### Check 6: a launch at 30 m/s

At 30 m/s the ball moves 0.5 m in one tick. The head body and the ball are together 0.44 m thick, so a ball without continuous collision could pass in one tick.

| Launch | Start speed | The hit, in ticks after the launch | Nearest body at the hit, and the gap to it | Closest distance of the centres | Speed before and after the hit | Lowest z of the centre of the ball |
| --- | --- | --- | --- | --- | --- | --- |
| Head, from 2.5 m | 30.00 m/s | 6 | head, 0.005 m | 0.2233 m | 29.6 m/s, 11.6 m/s | 0.185 m |
| Head, from 6 m | 30.00 m/s | 13 | head, 0.000 m | 0.2184 m | 29.5 m/s, 8.9 m/s | 0.186 m |
| Chest, from 2.5 m | 30.00 m/s | 6 | chest, 0.227 m (the ball was on its way back) | 0.2792 m | 29.7 m/s, 13.9 m/s | 0.247 m |

- In each run the ball came back to the side of the launch. No frame had the ball behind the body.
- The frames had at most 1, 4, and 3 ticks.

### Check 7: a prop that is not Dynamic

Raw output: [check-7.txt](rigid-body-physics/slice-4/check-7.txt).

Two graphs had a second effect, Toggle Visibility of a box `qa_flag`: graph `g7a` before the launch node, and graph `g7b` after it.

| State of the ball | Run | Result |
| --- | --- | --- |
| Dynamic (control) | `g7a`, then `g7b` | Each run returned `ok`. The box changed its visibility with each run, and the revision changed. The graph had no error |
| Fixed | `g7a`, then `g7b` | Each run returned `INVALID_INPUT`, "Prop is not Dynamic", with the node ID `throw`. The error list had the same error for the graph, kind `runtime`. The visibility of the box and the revision did not change. The ball did not move (0.0 m in 361 frames) |
| No Body | `g7a`, then `g7b` | The same result as for Fixed |
| Dynamic again | `g7a`, then `g7b` | Each run returned `ok`, the box changed its visibility, and the error of the graph went away |

### A launch that the session refuses, and a launch that the stage drops

Raw output: [check-not-ready.txt](rigid-body-physics/slice-4/check-not-ready.txt), [check-dropped.txt](rigid-body-physics/slice-4/check-dropped.txt).

- **"Physics is not ready".** The scene had no physical prop, so the stage was `off`. One patch gave the ball the Body Dynamic, and the run went out when the answer of the patch arrived (9 ms after the patch went out). The run returned `INVALID_INPUT`, "Physics is not ready", with the node ID, and the error list of the graph had that error. A probe that went out after the answer of the run gave `ready` 9 ms later. In a first try the two calls went out at the same moment, the run arrived before the patch that made the prop, and the message was "Prop not found". The next run of that graph, 3 s later, returned `ok` and removed the error.
- **A dropped launch.** The run and a patch that takes the Body from the ball went out at the same moment. The run returned `ok` after 9 ms (the session accepted the launch), and the patch returned `ok` after 10 ms. The stage dropped the launch in its next frame: the error list of the graph had `INVALID_INPUT`, "Prop is not Dynamic", with the node ID, and the ball moved 0.0001 m in 301 frames. The first try gave this result.

### Regression after the stage changes of the review

The checks below ran again with the code of `0e310abf`, after V11 and V12 (`e6d4962d`).

Raw output: [regression-slice-2.txt](rigid-body-physics/slice-4/regression-slice-2.txt), [regression-v11-shelf.txt](rigid-body-physics/slice-4/regression-v11-shelf.txt), [regression-v11-limit.txt](rigid-body-physics/slice-4/regression-v11-limit.txt), [regression-slice-3-check-1.txt](rigid-body-physics/slice-4/regression-slice-3-check-1.txt), [regression-slice-3-check-2.txt](rigid-body-physics/slice-4/regression-slice-3-check-2.txt), [regression-slice-3-check-3.txt](rigid-body-physics/slice-4/regression-slice-3-check-3.txt), [regression-v12-rest.txt](rigid-body-physics/slice-4/regression-v12-rest.txt).

| Check | Result with the code of `0e310abf` | Result of the first evidence |
| --- | --- | --- |
| Slice 2, check 1 | Passed. The crate (0.4 m) rested at 0.1999 m after 2 bounces (peaks 0.3558 m and 0.2047 m). The ball (bounce 0.8) bounced 9 times; the first peaks were 1.2702 m, 0.8355 m, and 0.545 m | 0.1999 m; 0.3553 m and 0.2047 m; 9 bounces; 1.2702 m, 0.8353 m, and 0.545 m |
| Slice 2, check 2, rest on a Fixed prop | Passed. A box of 0.2 m rested with its centre at 0.7997 m on a Fixed shelf with its top at 0.7 m | 0.7997 m, with a shelf top at 0.65 m and a box of 0.3 m |
| Slice 2, check 2, push | Passed for small moves; see the list below | 11 patches of 0.1 m |
| Slice 3, check 1 | Passed. Head, shoulder, hand: the bottom of the ball at the contact less the top of the body was 0.000 m, 0.000 m, and −0.0001 m. The next peak of the centre was 1.9342 m, 1.6841 m, and 1.6744 m | 0.0228 m (the tap of that run has no frame for the tick of the contact), 0.000 m, −0.0001 m; 1.9342 m, 1.6831 m, 1.6744 m |
| Slice 3, check 2 | Passed. The arm moved the ball 35 ticks after the pose change, and the ball went 1.94 m. With `collide` off the ball moved 0.0 m | 39 ticks, 1.73 m; 0.0 m |
| Slice 3, check 3 | Passed. One patch moved the character 2 m: the 2 balls moved 0.0 m in 221 frames. Then 120 patches of 0.01 m moved the character back at 0.61 m/s: the leg pushed the ball on the floor 1.40 m (peak 0.62 m/s), and the arm pushed the ball on the plate off the plate | 0.0 m; patches of 0.05 m, each one a hit |

A Fixed prop that moves (V11). The shelf is a Fixed box with a Dynamic box of 0.2 m at rest on it. The pusher is a Fixed box of 0.3 m × 0.5 m × 0.6 m, and the crate is a Dynamic box of 0.4 m at rest on the floor:

- **A move above the limit gives no velocity.** One patch raised the shelf 0.3 m: the box on it did not go up. The shelf was then around the box, the box moved out of it, and it fell to the floor.
- **A move below the limit is a sweep.** One patch raised the shelf 0.09 m: the box got 5.38 m/s, went 1.52 m above its rest height on the raised shelf, and came down on the floor.
- **A move of 0.1 m is on one side of the limit or on the other.** The rule is "more than 0.1 m", and the stage compares the difference of the two positions as the computer rounds it. One patch raised the shelf from 0.6 m to 0.7 m (the difference is 0.09999999999999998): the box got 5.99 m/s, went 1.87 m above its rest height on the raised shelf, and came down on the floor. One patch raised the shelf from 1.0 m to 1.1 m (the difference is 0.10000000000000009): the box got 0.78 m/s at most, did not go above its rest height on the raised shelf, and stayed on the shelf. The 11 patches of 0.1 m of the first evidence gave both results in one run: 6 of the moves were above the limit and 5 were below it. Move 9 (x = −1.2 to −1.1, below the limit, with the pusher against the crate) gave the crate 6.27 m/s, and the crate went 3.5 m. Moves 7 and 8 moved the crate 0.05 m and 0.10 m at 0.40 m/s and 0.79 m/s.
- **Small moves push.** 110 patches of 0.01 m, one after the other in one MCP session, moved the pusher 1.1 m in 1.75 s (0.62 m/s; 0.02 m in one frame at most). The pusher got to the crate and pushed it 0.48 m, from x = −1 to x = −0.52. The peak speed of the crate was 1.21 m/s, and the crate stayed flat.
- **A prop that is not in contact before the move only moves out of the overlap.** The pusher was 1 mm from the crate. One patch of 0.3 m put it 0.3 m into the crate: the crate moved 0.2988 m, with a peak speed of 2.36 m/s, and stopped. One patch of 0.09 m from the same start moved the crate 0.0887 m, with a peak speed of 0.71 m/s. This pair does not show the limit: only a prop that touches the Fixed prop before a sweep gets the speed of the sweep.

A prop at rest and a body that arrives (V12): the ball was at rest on the floor at x = 1, and one patch moved the character from x = 1.25 to x = 1.2, which puts a foot body into the ball. The ball moved in the first tick after the patch, 0.042 m, with a peak speed of 0.35 m/s. In the slice 3 evidence the ball did not move in 274 frames.

### The stage time after V12

Raw output: [cost.txt](rigid-body-physics/slice-4/cost.txt), [cost-poses.txt](rigid-body-physics/slice-4/cost-poses.txt).

V12 keeps the props awake while a Fixed prop or a character body moves. The scene had 2 characters (34 bodies) and 16 Dynamic props at rest on and around them (8 spheres, 8 boxes). Each cell has the range of `stageMs.mean` of the probe calls, and the range of `stageMs.max`. This is app timing in a debug build. OBS timing: not measured.

| State | Round 1 | Round 2 | Round 3 | 1-minute load average |
| --- | --- | --- | --- | --- |
| At rest (8 probe calls) | 0.42 to 0.80; max 1 to 2 | 0.48 to 0.67; max 1 to 2 | 0.48 to 0.63; max 1 to 2 | 6.1 to 6.3 |
| Catboy moves, the props are at rest (6 probe calls in a pose change of 5 s) | 0.97 to 1.12; max 2 | 1.02 to 1.12; max 2 | Not used: a frame of this round had 7 ticks | 6.3 to 6.5 |

- The pose change was the pose preset `controller` with a transition of 5 s. The pose of Catboy was different in each of the 300 frames of the transition. No prop moved more than 1 cm.
- The change back to the rest pose is immediate (no frame had a different pose than the frame before it), so that window is a rest window: 0.47 ms to 0.68 ms.
- A character that moves next to 16 props at rest costs 0.4 ms to 0.5 ms more than the rest state. The mean is then at the budget proposal of 1 ms, or as much as 0.12 ms above it, in this debug build. This state was not measured before V12, so the part of V12 in this cost is unknown. The time in a release build is unknown.

### Observed limits

- **One move below the limit is a sweep in one frame.** A Fixed prop that one patch moves 0.09 m gives 5.4 m/s to a prop that rests on it. V11 stops this only above 0.1 m or 30 degrees. A move of 0.1 m, which is the example of the review for V11, is below the limit for some positions and above it for others: a shelf that one patch raised from 0.6 m to 0.7 m threw its box at 6.0 m/s. A smooth move needs many small moves. The owner has not reviewed this rule (design call C23).
- **A prop on a Fixed prop that jumps far does not stay on it.** After a jump of 0.3 m up, the shelf was around the box, and the box fell to the floor. After a jump of 0.1 m up (1.0 m to 1.1 m), the box moved up and stayed on the shelf.
- **The node aims one time.** The target is the place of the body in the frame of the launch. The checks used a character that did not move.
- **The first launch can come too early.** A run in the first frames after the first physical prop gets its Body fails with "Physics is not ready" (the engine loads in about 0.19 s). The error stays on the graph until the next run that applies.
- **A fast ball goes far after the hit.** After the launch at 30 m/s the ball came back and rolled to z = 17.5 m. The engine has no rolling resistance (a limit of slice 2).

### Not verified

- OBS output: the picture of this section is from the output page in headless Chrome.
- The key event of check 4, and each key event, on macOS: no key press was possible. The trigger of each run was a Manual Trigger through MCP. A key event started each of 14 launches later on Windows, with the app window in front, behind a different window, and minimized: [the fifth pass on Windows](rigid-body-physics/slice-5/ui-check-windows.md#fifth-pass-a-gizmo-drag-a-key-event-and-obs-in-the-vm).
- The preview, as a picture.
- The Inspector sections and the Blueprints panel on macOS. The UI check on Windows has them, at a commit before the stage part of the launch; no launch flew on Windows.
- A launch at a character that moves, a launch at a character with live tracking, and a launch with 2 characters.
- The messages "Prop not found" (as a planned case), "Character not found", and "Prop has no physics body" in the running app. The tests cover them. "Character has no physics bodies" came in the running app on Windows, in the third pass of the slice 5 check (a launch with Collide off).
- The stage time in a release bundle, and the stage time of a moving character before V12.
- The Linux cloud: not checked.

## Slice 5: hit reaction

Date: 2026-12-23. Contract: [hit reaction, with its gate](../../spdd/prompt/2026-12-23-physics-5-hit-reaction.md). Code commits: `ef80ae47` (the stage part of the reaction is `42a3f453`, and `ef80ae47` adds the mass scale of a reacting body) and `54600910`, which makes the joint anchors of a reaction follow the targets. This text calls the code before `54600910` the first code, and the code from `54600910` the new code. The live checks on macOS ran two times: with the first code (`ef80ae47`), and again with the new code in ["After the anchor change"](#after-the-anchor-change). Each part of this section that does not name the new code has the numbers of the first code. The evidence commit adds this section, the mode `offsets` of [frame-tap.mjs](rigid-body-physics/frame-tap.mjs), the command `cast` of [output-page.mjs](rigid-body-physics/output-page.mjs), and the raw output, the videos, and the pictures in [slice-5](rigid-body-physics/slice-5/). The check on Windows is a separate file of that folder: its second pass has the Reaction field at `ce69fabe`, before the stage part of the reaction, and its third pass has the reaction in the running app at `c5bf1c18`. The release bundle check of the first code on macOS ran at `670c0d20`, which has the code of `ef80ae47`. The sixth pass on Windows and the part "After the anchor change" ran at `54600910`. The seventh pass on Windows used the build of the sixth pass and did not read the executable again. The eighth pass on Windows ran at `4375169e`. The OBS pass on macOS ran in a release bundle of `1c7bf3fd`, which has the code of `4375169e`.

Platform: macOS 27.2.1 (Darwin 27.2.0), Apple M3 Pro, shared Cargo target, Node v26.15.1. The checks of the first code ran in a debug build from the Vite development server, with the exceptions that the text names (a release bundle). The checks of the new code ran in a release bundle. The app ran with the separate identity `com.oshi-connect.opensekai.physicsqa` and its own library. During the live checks before the OBS pass on macOS, the lid of the Mac was closed. The OBS pass on macOS ran with the lid open and the screen not locked, while a person used the Mac: [OBS on macOS, new code](#obs-on-macos-new-code). Other work used the Mac at the same time: the 1-minute load average was 6.1 to 9.4 in the checks of the first code, and 5.4 to 12.5 in the checks of the new code. Each raw file has the load average of its run.

Renderers:

- Numbers: the frame tap, which is a renderer client of `output_main`. It draws nothing.
- Videos and pictures: the output renderer page in headless Chrome 159.0.8154.113, backend `webgpu`, quality profile `production_v1`. This is the page that an OBS browser source loads. It is not OBS.
- Editor preview: connected, backend `webgpu`, quality profile `preview_v1` (from `app_status`). No picture of the preview.
- OBS on macOS: OBS 33.0.3 with its Metal renderer, a browser source of the output page at 1920x1080 and 60 fps, and 4 local recordings, with the new code: [OBS on macOS, new code](#obs-on-macos-new-code). The checks before that pass did not start OBS, because the lid was closed. Checks with OBS in the Windows VM are in [the seventh pass](rigid-body-physics/slice-5/ui-check-windows.md#seventh-pass-obs-in-the-vm-with-its-opengl-renderer) and [the eighth pass on Windows](rigid-body-physics/slice-5/ui-check-windows.md#eighth-pass-obs-in-the-vm-with-a-local-recording), which has a local recording; they are not a part of the gate.

Assets, in the library of the separate identity only:

- Catboy: `avatar_7b7c689e4e2ad3e6f6fe6cdb615ffad76d81ff788fcf61e7b9473fa73e024373` (VRM 0). The two characters of gate item 4 are 2 entities with this asset.
- QA Ball: `scene_30ff50e18cab07f46ab9bd4ce22ba7445eb024264de1a3e66e810ea4a4f05dbd` (a sphere of radius 0.5 m; a scale of 0.2 gives a radius of 0.1 m).

| Platform | Result |
| --- | --- |
| macOS | Checked. With OBS on macOS (new code, release bundle, the Metal renderer of OBS): gate items 1 to 4, with the editor visible, not on screen, hidden, and minimized, and with Reaction 0.25, 1, and 2 ([OBS on macOS, new code](#obs-on-macos-new-code)). Without OBS, first code: the gate items of the table below and the regression checks, in a debug build; and the engine load, a launch at the head, the tracked cases, and the stage time in a release bundle ("Release bundle on macOS"). New code, in a release bundle: the gate items, the second launch, and the tracked cases again (["After the anchor change"](#after-the-anchor-change)), and the videos |
| Windows | Checked in the QA VM (debug build, WebView2, `webgl2`): the Reaction field, and a launch at the head with Reaction 0.25, 1, and 2, which gave the numbers of macOS. See [the check on Windows](rigid-body-physics/slice-5/ui-check-windows.md#third-pass-the-reaction). With the app window minimized, 300 of 300 reactions ran with the same values and the session kept 60 ticks in a second; no renderer drew the frames. See [the fourth pass](rigid-body-physics/slice-5/ui-check-windows.md#fourth-pass-the-editor-minimized). These passes had the first code. With the new code, a launch at the head with Reaction 0.25, 1, and 2 gave the same numbers, and a tracked character with shoulders that turn fast had no arm bone above 1.55° in 10 launches: [the sixth pass](rigid-body-physics/slice-5/ui-check-windows.md#sixth-pass-after-the-anchor-change). With OBS in the VM as the renderer of the output (new code, from the build of the sixth pass; the OpenGL renderer of OBS, because OBS did not initialize video with Direct3D 11), the source was transparent where the page draws nothing, and the pictures of the source showed a reaction after each of 9 launches, 6 of them with the editor window minimized: [the seventh pass](rigid-body-physics/slice-5/ui-check-windows.md#seventh-pass-obs-in-the-vm-with-its-opengl-renderer). With `4375169e`, 2 local recordings of the OBS source in the VM show a turn of the head after each launch, with the editor visible and minimized, and a turn that grows with Reaction 0.25, 1, and 2. OBS there got about 15 new pictures in a second from the page: [the eighth pass](rigid-body-physics/slice-5/ui-check-windows.md#eighth-pass-obs-in-the-vm-with-a-local-recording). These passes are related results. They are not an OBS part of the gate |
| Linux cloud | Not checked |

The gate of the contract (R23). The results of the third column are from the frame tap and the probe. The OBS part of each row is from OBS on macOS ([OBS on macOS, new code](#obs-on-macos-new-code)). The checks with OBS in the Windows VM ([the seventh pass](rigid-body-physics/slice-5/ui-check-windows.md#seventh-pass-obs-in-the-vm-with-its-opengl-renderer) and [the eighth pass](rigid-body-physics/slice-5/ui-check-windows.md#eighth-pass-obs-in-the-vm-with-a-local-recording)) are related results and close no OBS part.

| # | Gate item | Result from the frame tap and the probe | OBS part |
| --- | --- | --- | --- |
| 1 | A calm character has no physics offsets in the frame | No frame had a bone offset, in 7 cases with 1620 frames (first code) and in the same 7 cases with 1342 frames (new code). See [gate item 1](#gate-item-1-a-calm-character) | Checked in OBS on macOS, as far as pictures can show it: the source is transparent where the page draws nothing (1,782,412 of 2,073,600 pixels at alpha 0, the same in 2 app starts). In a recording of the calm character in its rest pose, 118 of the 128 frames that are not almost equal to the frame before them are in the 1.5 s after a launch. The other 10 are at the key frames of the H.264 recording (each 1.95 s) or the frame after them, with 20 to 71 pixels spread over the crop and the top edge of the head within 0.24 px: changes of the encoder, not motion. A picture cannot show an offset below one pixel, so the frame tap stays the measure of this item |
| 2 | A launched prop (a sphere, 1 kg, 8 m/s, at Head) turns the head visibly. The pose is back on tracking within 1 s. No jump shows at the start or at the end | Numbers only, from the new code in a release bundle (["After the anchor change"](#after-the-anchor-change)). Character at rest: the neck turned 21.0° to 21.2° and the head 18.9° to 19.2° in each launch that had a frame at the tick of the largest offset, each offset was below 1° after 19 to 21 ticks (0.35 s at most), and the pose had no offset 0.70 s after the hit at most. The largest change was 6.4° in one tick. Character that moves (a pose preset over 5 s, 2 s, and 1 s, and a character that goes to the ball): 18.9° to 23.4°, no arm bone above 2.7°, no offset 0.72 s after the hit at most, and 6.5° in one tick at 0.6 m/s; at 0.7 m/s one launch of 5 had 8.0° in one tick, which is the limit. Character with a VMC tracking source (a scripted sender, 50 reactions): 18.9° to 22.6°, no offset 0.72 s after the hit at most, 6.7° in one tick at most; with shoulders that turn fast, no arm bone had more than 2.0°. With the first code, such shoulders put the hands and the lower arms at their limit of 45° in some launches; `54600910` corrects that defect. "Visibly" and "no jump": the owner decided on 2026-12-23, on the clips of the OBS recordings on macOS, that the turn is visible and has no jump (R24). The videos for it are from the output page. See [gate item 2](#gate-item-2-a-launch-at-the-head) | Recorded in OBS on macOS: the top edge of the head moved after each launch of the short series. Reaction 1 in the rest pose: +1.25 px to +2.80 px (14 of 15 launches +1.92 px or more); with the idle animation: +2.55 px to +3.20 px. Reaction 2: +7.10 px and +5.98 px. In the rest pose the edge was back within 0.3 px of its rest value 0.10 s to 0.28 s after the motion started. With Reaction 0.25 the top edge did not move by more than 0.3 px. OBS got about 53 new pictures in a second from the page. On the clips of 1.3 s, the owner decided on 2026-12-23 that the turn is visible and has no jump (R24) |
| 3 | A run of 5 minutes with one launch each 2 s stays finite and stable. The motion continues with the editor minimized | 150 launches, 150 reactions started, 150 ended. No value was not finite. The probe showed `ready` and 0 resets at the end. Stage time: 0.718 ms mean in the first minute and 0.712 ms in the last minute. These are the numbers of the first code in a debug build. The new code in a release bundle gave the same counts (150, 150, 150, no value that is not finite, `ready` and 0 resets in 597 of 597 probe calls), with 0.69 ms in the first minute and 0.74 ms in the last. The editor minimized: in the checks before the OBS pass, not run on macOS, because the screen was locked; the OBS column has the run with the window minimized. Related results: with the app hidden on macOS, 90 of 90 reactions ran, with the first code and again with the new code; with the window minimized on Windows (first code), 300 of 300 reactions ran, at the level of the session, with no renderer; with OBS in the Windows VM as the renderer (new code), the pictures of OBS showed a reaction after each of 6 launches with the window minimized. See [gate item 3](#gate-item-3-a-run-of-5-minutes) | Run in OBS on macOS with the editor minimized, for 300 s with a local recording: 149 launches, 148 reactions started and 148 ended, the probe at the end `ready` with 0 resets, 60.0 session ticks in a second, OBS 18,004 frames with 0 skipped, and a normal turn of the head in the recording after 146 of the 149 launch times (the 3 others are next to the stop of the session). The stage time was 0.72 ms in the first minute and 0.67 ms in the last. At 208.5 s the session stopped answering for about 2.5 s, the app closed its connection to the session, and 2 launch calls failed (see the finding in that section). Also with OBS: the reaction showed with the window not on screen, the app hidden, and the window minimized |
| 4 | The stage time with 2 characters that react, next to the budget proposal of 2 ms | Measured, as app timing, with other work on the Mac, the lid closed, and the screen locked. Release bundles of the two codes, run in turn (6 runs): the mean of the probe windows while the 2 characters react is 1.19 ms to 1.30 ms with 2 props and 1.50 ms to 1.77 ms with 16 props. The estimate for the frames of a reaction only is 1.70 ms to 1.86 ms with 2 props and 1.94 ms to 2.32 ms with 16 props; with 16 props it is above the proposal of 2 ms in 5 of the 6 runs. The two codes are equal within the spread of the runs. Debug build of the first code: about 1.4 ms with 2 props and 1.8 ms with 16 props for that estimate, and 3 ms or 4 ms for the largest frame of a second with a hit, for most launches. See ["After the anchor change"](#after-the-anchor-change) and, for the debug build, [gate item 4](#gate-item-4-the-stage-time-with-2-characters-that-react) | Measured with OBS on macOS as the renderer, the editor minimized, and the idle animation on (app timing, a person used the Mac): 0.84 ms calm and 1.24 ms while 2 characters react with 2 props; 1.31 ms calm and 1.59 ms while they react with 16 props; 14 of 14 launches made the 2 characters react. OBS timing of the source: OBS rendered each frame (0 skipped); the time of the browser source in OBS was not measured |

**The gate passed on 2026-12-23** (R23). The OBS parts of items 1 to 4 and "the editor minimized" of item 3 ran on macOS ([OBS on macOS, new code](#obs-on-macos-new-code)). The owner decided on the clips of the OBS recordings that the turn of item 2 is visible and has no jump (R24). The run of item 3 with OBS had one stop of the session of about 2.5 s with 2 failed launch calls; the owner accepted item 3 as stable, and [issue #379](https://github.com/danirukun/opensekai/issues/379) tracks the stop. Thus the reaction is not a candidate now. No number of these runs contradicts a requirement of the contract. Against the budget proposals, which are not requirements: with 16 props, 2 calm characters (1.2 ms to 1.4 ms) are above the proposal of 1 ms, and the frames of a reaction (1.9 ms to 2.3 ms as an estimate) are above the proposal of 2 ms in most runs, in the conditions of these runs. The budgets stay proposals, and the owner sets them (R26).

### Tests

The suites ran at `4fc8cdda`, which has the last code change (`9ef35f60`): `pnpm test:unit` 3754 passed and 1 skipped, `pnpm check` 0 errors and 0 warnings, `pnpm test:integration` 200 passed and 10 skipped. Earlier results: the integrator recorded these results at `ef80ae47`: `pnpm test:unit` 3750 passed, `pnpm check` 0 errors, `pnpm test:integration` 198 passed.

The suites ran again at the end of the branch, at `812d98bc`, which has the code of `ef80ae47`: `pnpm test:unit` 3750 passed and 1 skipped, `pnpm check` 0 errors and 0 warnings, `pnpm test:integration` 198 passed and 10 skipped. `cargo test --workspace` ran at `670c0d20` (no Rust file changed after it): 725 passed, 0 failed, 3 ignored.

`cargo clippy --workspace --all-targets -- -D warnings` fails, and it also fails without this branch. It stops at 3 findings. Two are in `crates/transport-spike` (`src/signal.rs:87` and `src/lib.rs:60`), which this branch does not change. The third is `large_enum_variant` for `PatchOp` at `crates/contracts/src/lib.rs:1121`; the same command for `opensekai-contracts` at the branch point `d4b71a66` gives the same error. Without `-D warnings`, the workspace has 5 findings: these 3, `apps/desktop/src-tauri/tests/import_integration.rs:303`, and `apps/desktop/src-tauri/src/link/inbox.rs:75`. This branch does not change those 2 files. No finding is in a line that this branch added. This branch does not correct the findings.

### Method

- All scene changes went through the MCP server of the app (`scene_patch`). The app started with an empty scene (`scene_smoke`, revision 0). The run made `catboy` at the origin and `qa_ball`, a Dynamic sphere (radius 0.1 m, 1 kg, bounce 0.3, friction 0.5). The engine was `ready` with `loadMs` 133, and `characterBodies` was 17 for one Catboy and 34 for two.
- The Reaction setting: Catboy had no `physics` group, which is Collide on and Reaction 1. The cases with Reaction 0.25 and Reaction 2 set the group with a `setAvatarPhysics` patch. No run used the Inspector.
- A launch: a graph with a Manual Trigger and a Launch Prop node (Head, 8 m/s), made with MCP `blueprint_edit` and run with MCP `blueprint_run`, as in slice 4. The ball started on the floor at `[0, 0.1, 2.5]`. The hit came 25 ticks after the launch, with the head as the nearest body, as in slice 4.
- Frame values: [frame-tap.mjs](rigid-body-physics/frame-tap.mjs) with its new mode `offsets` records `boneOffsets` of each pose of each frame, and the rotation of the 6 arm bones of each pose. No MCP tool gives the bone offsets of a frame, so "frames read through MCP" of the contract is this renderer client.
- A physics offset: Catboy had no other source of bone offsets in these scenes (see gate item 1), so each bone offset in a frame is a physics offset. Its angle is the angle of the quaternion.
- The hit tick of a reaction is the tick before the first frame with an offset. The length of a reaction is the number of ticks from the hit tick to the last tick with an offset.
- How a reaction ended: the frame does not carry the state, so this is derived from the length. The time limit acts 30 ticks after the last hit, and the fade takes 12 ticks. Thus a length of 42 ticks after the last hit is the time limit, and a shorter length is the end rule. The session test of the contract gives 41 ticks for the end rule and 42 ticks for the time limit. The probe was not read at each tick.
- The two ends are 1 tick apart for a character at rest, and the length has an error of 1 tick when the first or the last frame of the reaction has 2 ticks. A length below is exact only when these frames had 1 tick. Each "time limit" below has a second basis: an offset was still above 1° more than 20 ticks after the last hit, so the end rule, which needs 10 ticks inside its tolerances, could not pass before the time limit.
- The `end` field of a raw file counts from the first hit. For a reaction with a second hit it is wrong, and the text below gives the length after the second hit.
- "Below 1° after": the number of ticks from the hit tick until each offset is below 1° and stays below it.
- The change in one tick is the change of an offset between 2 frames, divided by the number of ticks between them. It is exact for a frame with 1 tick. The change in one frame is the change itself; a frame of the tap had 1 or 2 ticks in most cases.
- Ticks in a frame: each launch of gate item 2 that is used has at most 4 ticks between 2 frames of its tap. One launch of the rest case had a frame with 5 ticks and is not used. The long runs (items 3 and 4) keep each frame, and their text gives the frames with more than 4 ticks.
- The probe: `stageMs` has the mean and the largest value of the last 60 frames. The clock of the WebKit worker has steps of 1 ms, so a largest value is a whole number. Item 3 had 2 probe calls in a second and item 4 had 4, so one slow frame is in 2 or 4 calls.
- Videos: [output-page.mjs](rigid-body-physics/output-page.mjs) with its new command `cast` records each picture that the page shows (the screencast of the browser). The frame tap and the output page did not run at the same time, so a video has no frame values of its own launch.
- Not in the repository: the Python scripts that ran the checks, and the ffmpeg commands that made the videos and the sheets.

### Regression at Reaction 1

Raw output: [regression-launch.txt](rigid-body-physics/slice-5/regression-launch.txt), [regression-slice-3.txt](rigid-body-physics/slice-5/regression-slice-3.txt), [regression-slice-3-glide-speeds.txt](rigid-body-physics/slice-5/regression-slice-3-glide-speeds.txt).

Reaction 1 is the default, so each earlier check now runs with the reaction on. The flight of a launch is the flight of slice 4:

| Bone | The hit, in ticks after the launch | Nearest body at the hit, and the gap to it | Speed before and after the hit | Reaction |
| --- | --- | --- | --- | --- |
| Head | 25 | head, 0.000 m | 5.98 m/s, 1.83 m/s | Neck 21.1°, head 19.0°. Below 1° after 20 ticks. Length 41 ticks (end rule) |
| Chest | 22 | chest, 0.000 m | 6.51 m/s, 1.98 m/s | Neck 17.4°, head 12.6°, lower arms 12.3°, upper arms 9.8°, spine 6.7°, hands 6.2°, chest 4.2°. 5.9° in one tick at most. Below 1° after 20 ticks. Length 40 ticks (end rule) |
| Hips | 21 | hips, 0.000 m | 6.89 m/s, 2.10 m/s | None. The hips are not a reacting body (V1) |

- The speeds after the hit are those of slice 4 (1.83 m/s, 1.98 m/s, 2.10 m/s). No frame of these runs had more than 2 ticks.
- **Slice 3, check 2 (an arm pushes a ball):** passed. The preset `controller` came in over 2 s. The ball first moved 36 ticks after the pose change and went 1.94 m. No frame had a bone offset: an arm that strikes a ball at rest starts no reaction (V7).
- **Slice 3, check 1 (a ball of bounce 0.5 falls from 2.3 m):** passed. The bottom of the ball at the contact less the top of the body was 0.000 m (head), 0.000 m (shoulder), and −0.0001 m (hand). The next peak of the centre was 1.9342 m, 1.6841 m, and 1.6744 m, as in the slice 4 regression. Each fall starts a reaction, and the first bounce gives a second hit during it:

| Place of the fall | First hit | Second hit | After the second hit |
| --- | --- | --- | --- |
| Head | Neck 18.5°, head 18.2°, 6.0° in one tick | 18 ticks later, with 1.8° still there: 8.9° | Length 37 ticks (end rule). The ball then stayed on the head for about 1 s with no new hit, rolled off to the front, and fell to the floor |
| Shoulder (left upper arm) | Left hand 21.2°, left lower arm 17.4°, left upper arm 6.3°, 6.2° in one tick | 24 ticks later, with 0.5° still there: 21.2° | Length 39 ticks (end rule) |
| Left hand | Left hand 29.6°; the other bones 0.5° at most. The limit of 8° in one tick acted in 2 ticks | 24 ticks later, with 0.8° still there: 29.6° | Length 42 ticks (time limit) |

- **Slice 3, check 3, short form:** passed. One patch moved the character 2 m: the 2 balls moved 0.0 m. Then 120 patches of 0.01 m moved it back in 1.93 s (0.62 m/s; 0.03 m in one frame at most): the leg pushed the ball on the floor (peak 0.90 m/s), and the arm pushed the ball on the plate off the plate. No frame had a bone offset. The balls that the character pushed gave it no reaction.
- **A box on a hand** (0.2 m, 3 kg; this is not a check of an earlier slice). Put with its bottom 1 mm above the body of the left hand: no reaction, and the box was below 1.2 m after 49 ticks and then on the floor. The box does not rest on the hand of Catboy. Dropped from 0.3 m above the hand: one reaction, with the left hand at 45.0° (its limit) for 3 frames, the left lower arm at 25.8°, and the left upper arm at 3.6°. The limit of 8° in one tick acted in 5 ticks. The length was 42 ticks (time limit), and the box fell to the floor. Which body the box hit is not known.

### Gate item 1: a calm character

Raw output: [gate-1-calm.txt](rigid-body-physics/slice-5/gate-1-calm.txt).

| State of Catboy | State of the ball | Frames | Frames with a pose of Catboy | Frames with a bone offset |
| --- | --- | --- | --- | --- |
| Rest pose (a T-pose) | Dynamic, at rest 0.6 m from the character | 221 | 0 | 0 |
| Rest pose | Dynamic, bounces on the floor (it moved 1.17 m) | 224 | 0 | 0 |
| Rest pose | Body Off (the engine is `off`) | 219 | 0 | 0 |
| Idle animation | Dynamic, at rest | 222 | 222 | 0 |
| Idle animation | Dynamic, bounces on the floor (1.23 m) | 226 | 226 | 0 |
| Idle animation | Body Off (the engine is `off`) | 224 | 224 | 0 |
| The preset `controller` comes in over 5 s | Dynamic, at rest | 284 | 284 | 0 |

- With a physical prop in the scene, a calm Catboy had no bone offset in a frame. This is equal to the frames without physics (Body Off), which also had none.
- In its rest pose Catboy has no pose in the frame. A reaction then adds a pose that has only bone offsets (R13); these frames had no such pose.
- In the transition of 5 s the upper arms turned 66.7°, the left lower arm 78.6°, and the left shoulder 7.7°. Thus a character that moves with no hit also has no offset.
- The probe listed no character in `reacting`, and `resets` was 0.

### Gate item 2: a launch at the head

Raw output: [gate-2-rest.txt](rigid-body-physics/slice-5/gate-2-rest.txt), [gate-2-idle.txt](rigid-body-physics/slice-5/gate-2-idle.txt), [gate-2-preset5.txt](rigid-body-physics/slice-5/gate-2-preset5.txt), [gate-2-preset2.txt](rigid-body-physics/slice-5/gate-2-preset2.txt), [gate-2-preset1.txt](rigid-body-physics/slice-5/gate-2-preset1.txt), [gate-2-glide.txt](rigid-body-physics/slice-5/gate-2-glide.txt). Each file has, for each launch, the largest offset of each tick.

**The numbers of this part are from the first code, in a debug build.** ["After the anchor change"](#after-the-anchor-change) has each case again with the new code. Two results of this part are different with the new code: the offsets of arm bones that move, and the time until each offset is below 1° in the preset cases of 2 s and 1 s.

Each case has 5 launches of the sphere (1 kg, 8 m/s, at Head) with Reaction 1. Each launch gave one reaction. A range is the range of the 5 launches.

| Case | Largest offset (bone) | Head | Arm bones, chest, and spine | Below 1° after | Largest change in one tick, and in one frame | Length, and the end |
| --- | --- | --- | --- | --- | --- | --- |
| At rest: the rest pose (a T-pose) | Neck 21.11° | 18.96° | Chest 1.88°, upper arms 1.19°, lower arms 0.96°, spine 0.92°, hands 0.53° | 20 ticks | 6.35°; 12.0° (2 ticks) | 41 ticks, end rule, 5 of 5 |
| At rest: the idle animation | Neck 21.01° to 21.15° | 18.85° to 19.15° | Chest 1.86°, spine 0.91°, arm bones 0.68° at most | 20 ticks | 6.36°; 9.6° (2 ticks) | 40 or 41 ticks, end rule, 5 of 5 |
| Moves: the preset `controller` over 5 s (upper arm 13.8° in a second, lower arm 16.3°, shoulder 1.6°) | Neck 21.13° | 18.97° | Chest 1.90°, spine 0.92°, arm bones 0.89° at most | 21 ticks | 6.35°; 12.0° (2 ticks) | 41 ticks, end rule, 5 of 5 |
| Moves: the preset over 2 s (34.5°, 40.7°, 4.0° in a second) | Neck 21.16° | 18.99° | Lower arms 1.93°, hands 1.50°, upper arms 1.33°, chest 1.91° | 36 or 37 ticks | 6.36°; 6.36° | 42 ticks, time limit, 5 of 5 |
| Moves: the preset over 1 s (69.3°, 81.6°, 8.0° in a second) | Neck 21.22° | 19.03° | Lower arms 4.22°, hands 3.26°, upper arms 2.81°, chest 1.94° | 40 ticks | 6.38°; 6.38° | 42 ticks, time limit, 5 of 5 |
| Moves: the character goes to the ball at 0.6 m/s (100 patches of 0.01 m) | Neck 18.60° to 20.24° | 15.35° to 17.65° | Chest 4.68°, spine 3.02°, upper arms 2.43°, lower arms 1.97°, hands 1.09° | 20 to 32 ticks | 6.52°; 8.44° (2 ticks) | 40 or 41 ticks, end rule, 5 of 5 |

- **Back on tracking:** the pose had no physics offset 40 to 42 ticks after the hit, which is 0.67 s to 0.70 s. The limit of the gate item is 1 s.
- **The lengths:** in the two cases at rest and in the preset case of 5 s, 13 of the 15 reactions had frames with 1 tick at the start and at the end, and each of these had 41 ticks. In the preset cases of 2 s and 1 s, each of the 10 reactions had such frames and 42 ticks, and an arm offset was above 1° until 36 to 40 ticks after the hit. In the case of the character that goes to the ball, the first offset of 3 of the 5 reactions came in a frame with 2 ticks with the value of one step, so their hit tick is 1 tick early: the lengths of this case are 40 ticks, or 41 ticks for one reaction.
- **The start:** the offset of the neck goes from 0° to 5.1°, 11.4°, 17.1°, and 21.1° in the first 4 ticks, so the largest change in one tick is 6.4°. The limit of 8° in one tick (R13) did not act with Reaction 1. A frame with 2 ticks shows 2 of these steps as one change: 12.0° at most.
- **The end:** in the last 12 ticks each offset was below 0.2° in the cases at rest. In the preset case of 2 s the largest offset was 1.9° when the fade started, and in the case of 1 s it was 4.2°. The fade took them to zero in 12 ticks, with 0.44° in one tick at most.
- In the case of the character that goes to the ball, an offset went up by 0.1° in one tick during the fade in 2 of the 5 launches (in one of them from 0.0° to 0.11° in the last tick of the reaction).
- **The arms follow late while they move fast (first code only).** With the new code the arm bones had 1.04° at most in these cases, each offset was below 1° after 19 to 21 ticks, and 8 of the 10 reactions of the two faster cases had 40 or 41 ticks. The anchor rule is the only change of the code between the two runs. Thus the joint anchors of the first code, which stayed at the place of the hit while the shoulders moved, gave most of this result. The text of the first code: the offsets of the arm bones grow with the speed of the arms: 0.9° at 16° in a second, 1.9° at 41° in a second, and 4.2° at 82° in a second. With the slow arms the end rule passed. With the two faster arms it did not pass, and the time limit ended the reaction. The speed at which this changes is between 16° and 41° in a second for the lower arm; it was not isolated. The contract has the same result for a target that moves fast ("A target that accelerates").
- **With the arms in motion the neck and the head also come back more slowly.** In the preset case of 2 s the neck was at 0.64° and the head at 0.47° 29 ticks after the hit, against 0.14° and 0.12° at rest. The hit came 61 ticks after the start of the arm motion, and the arms moved for 58 more ticks.
- **The shoulders** moved 8° in a second at most in these cases. The case of the session check with shoulders that go up and down by 20° at 1 Hz (34.9° on a lower arm with the first code; 0.87° on an arm bone at most with the new code) could not be made with an animation. A later run made it with a VMC tracking source: see [a character with a VMC tracking source](#a-character-with-a-vmc-tracking-source).
- **The character that goes to the ball:** the hit came 22 or 23 ticks after the launch. The character was 0.36 m from its start at the hit and 0.66 m from it 30 ticks later. The chest and the spine have larger offsets than at rest (4.7° and 3.0° against 1.9° and 0.9°).
- **The first launch after the app start** ([probe-first-launch.txt](rigid-body-physics/slice-5/probe-first-launch.txt)): the reaction was the same (21.11°, 41 ticks). `stageMs.max` was 10 ms to 12 ms in the probe calls around it, against 1 ms to 2 ms for a later launch. The session check in Node also has a slow first hit frame (2.5 ms to 3.0 ms).

#### A character with a VMC tracking source

Raw output: [calm](rigid-body-physics/slice-5/gate-2-tracking-calm.txt), [`still`](rigid-body-physics/slice-5/gate-2-tracking-still.txt), [`sway`](rigid-body-physics/slice-5/gate-2-tracking-sway.txt), `shoulders` with a launch each [3 s](rigid-body-physics/slice-5/gate-2-tracking-shoulders.txt), [3.2 s](rigid-body-physics/slice-5/gate-2-tracking-shoulders-phase.txt), and [3.1 s](rigid-body-physics/slice-5/gate-2-tracking-shoulders-phase-10.txt), `shoulders-out` with a launch each [3 s](rigid-body-physics/slice-5/gate-2-tracking-shoulders-out.txt) and [3.2 s](rigid-body-physics/slice-5/gate-2-tracking-shoulders-out-phase.txt), [tracking lost](rigid-body-physics/slice-5/gate-2-tracking-lost.txt), and [a `still` run with a stall of the session](rigid-body-physics/slice-5/gate-2-tracking-still-disturbed.txt). [gate-2-tracking-ends.txt](rigid-body-physics/slice-5/gate-2-tracking-ends.txt) has the time course of each reaction, from the same taps.

**This part is the record of the first code.** The large offsets of the arm bones in its shoulder cases were a defect, and `54600910` corrects it. ["After the anchor change"](#after-the-anchor-change) has each case of this part again with the new code.

**Correction after the videos of the tracked cases: in the runs of this part the arms were up, not down.** In these runs the avatar entity had an `animation` object, because the setup of the runs sent `setAvatarAnimation` with no pose in it. With that object, the hand-pin step of `packages/session/src/avatar-animation-compose.ts` writes the 2 shoulders, the 2 upper arms, and the 2 lower arms again with the space `normalized`. For a VRM 0 model such as Catboy, the renderer changes the sign of the x part and of the z part of a `normalized` rotation, so an arm that the feed sends down shows up. The taps of these runs have 6 bones in the space `normalized` and 5 bones in the space `raw` in each pose that was examined, and [a picture of this configuration](rigid-body-physics/slice-5/tracked-arm-space.jpg) in the mode `shoulders` shows the arms about 70° up. Thus "the arms down" and "70° down" in this part tell what the feed sends, not what the character showed, and the words "up" and "down" for the shoulders were not compared with a picture of this configuration. The frame values of this part are those of the configuration with the arms up. That file is the same on the main branch, and the physics slices do not change it. This run did not examine if this is the intended result for a bone in the space `raw`. [The videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision) have no `animation` object, each bone in the space `raw`, and the arms down, with frame values of their own ([media-run-3.txt](rigid-body-physics/slice-5/media-run-3.txt)).

- **The source:** [tracking-feed.mjs](rigid-body-physics/tracking-feed.mjs) is a VMC sender in Node. It sends 60 packets in a second to UDP port 39561 of `127.0.0.1`. Each packet has `/VMC/Ext/OK` and one `/VMC/Ext/Bone/Pos` message for each of 11 bones: the hips, the spine, the chest, the neck, the head, the 2 shoulders, the 2 upper arms, and the 2 lower arms. The scene had one tracking source of the kind `vmc` on that address and port, with rotations only and the default smoothing. It was the body source of Catboy. The idle animation was off.
- **The feed modes:** `still` is a constant pose with the upper arms 70° down. `sway` moves the spine (6° and 10°), the head (8° and 15°), and the upper arms (10° and 15°, around 70° down), each as a sine with a period of 2.1 s to 3.0 s. `shoulders` has the arms 70° down and turns the two shoulders up and down together by 20° at 1 Hz, which is 126° in a second at most. `shoulders-out` has the same shoulder motion with the arms out to the sides, as in the rest pose.
- **The app:** the release bundle of "Release bundle on macOS" (`670c0d20`, the separate identity). The lid was closed, the display was asleep, and the screen was locked. The app started two times. The first start (`loadMs` 702) ran the calm case, `still`, `sway`, the two shoulder cases with a launch each 3 s, and tracking lost. The second start (`loadMs` 456) had one launch that is not recorded, and then ran the shoulder cases with a launch each 3.2 s and each 3.1 s. In each case the probe gave `ready`, 1 prop, 17 character bodies, and 0 resets, and the graph had no error. The source status was `receiving` while the feed ran, with 0 invalid packets in each case that recorded the count (the case tracking lost recorded only the state).
- **Frame values:** the frame tap in its mode `poses`, which records each pose of each frame. With this source, the pose of Catboy has the 11 tracked bones with the weight 1, and a reaction adds `boneOffsets`. In these runs 5 of the bones were in the space `raw` and the 6 arm bones were in the space `normalized` (see the correction above). The launch and the terms are those of "Method". The hit came 24 or 25 ticks after the launch. No value was not finite. Each reaction that is used has at most 4 ticks between 2 frames.
- **The time of a hit in the shoulder motion:** the shoulder motion has a period of 1 s. With a launch each 3 s, each hit of a run comes at the same point of that motion. Thus the shoulder cases also ran with a launch each 3.2 s (5 points of the motion, 0.2 s apart) and each 3.1 s (10 points, 0.1 s apart). The raw files of these runs have the angle of the left shoulder in the frames at the hit and after it.
- The app was stopped after each of the two starts, and the record files of the library of the owner then had the same sha256 as before.

A range is the range of the launches of a case.

| Case | Reactions | Neck | Head | Arm bones, chest, and spine | Below 1° after | Largest change in one tick, and in one frame | Length, and the end | 1-minute load average |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Calm: `sway`, no launch, 14 s | 0 in 645 frames | no offset | no offset | no offset | — | — | — | 9.1 to 9.7 |
| `still`, a launch each 3 s | 5 | 20.97° | 18.88° | Chest 1.80°, upper arms 1.47°, spine 0.88°, lower arms 0.82°, hands 0.47° | 20 ticks | 6.31°; 6.31° | 41 ticks, end rule, 5 of 5 | 9.1 to 9.9 |
| `sway`, each 3 s | 5 | 19.08° to 22.41° | 15.47° to 21.86° | Chest 2.13°, upper arms 1.84°, lower arms 1.05°, spine 1.03°, hands 0.60° at most | 20 or 21 ticks | 6.62°; 6.62° | 41 ticks for 4, 42 ticks for 1 | 12.1 to 14.7 |
| `shoulders`, each 3 s (one point of the motion) | 5 | 23.10° to 24.03° | 20.07° to 20.67° | Chest 6.61°, upper arms 5.41°, spine 2.76°, lower arms 1.97°, hands 0.78° at most | 37 or 38 ticks | 7.19°; 7.19° | 42 ticks, time limit, 5 of 5 | 10.5 to 11.5 |
| `shoulders`, each 3.2 s (5 points) | 5 | 17.77° to 23.54° | 17.02° to 20.35° | Hands 0.71° to 45.0°, lower arms 1.79° to 45.0°, upper arms 5.49° to 29.22°, chest 7.24° and spine 2.99° at most | 37 to 42 ticks | 7.12°; 13.27° (2 ticks) | 42 ticks for 4, 41 ticks for 1 (no frame at its last tick); time limit, 5 of 5 | 8.8 to 8.9 |
| `shoulders`, each 3.1 s (10 points) | 10 | 17.76° to 23.95° | 16.98° to 20.57° | Hands 0.73° to 45.0°, lower arms 1.65° to 45.0°, upper arms 4.45° to 29.28°, chest 7.81° and spine 3.22° at most | 38 to 42 ticks | 7.28°; 11.85° (2 ticks) | 42 ticks, time limit, 10 of 10 | 9.6 to 10.3 |
| `shoulders-out`, each 3 s (one point) | 5 | 21.32° to 21.35° | 19.09° to 19.10° | Upper arms 17.79° to 18.17°, lower arms 15.47° to 15.75°, hands 4.14°, chest 4.12°, and spine 1.76° at most | 41 ticks | 6.41°; 6.41° | 42 ticks, time limit, 5 of 5 | 9.9 to 10.8 |
| `shoulders-out`, each 3.2 s (5 points) | 5 | 20.55° to 21.45° | 18.63° to 19.15° | Upper arms 12.77° to 22.13°, lower arms 15.39° to 21.03°, hands 4.03° to 6.42°, chest 3.83° and spine 1.77° at most | 41 or 42 ticks | 6.43°; 11.99° (2 ticks) | 42 ticks for 4, 41 ticks for 1 (no frame at its last tick); time limit, 5 of 5 | 8.8 to 9.8 |
| Tracking lost: `sway`, and the feed stops 0.39 s to 0.41 s before the hit | 3 | 20.06° to 20.18° | 16.96° to 17.18° | Right upper arm 2.75°, chest 2.26°, left upper arm 1.97°, lower arms 1.17°, spine 1.09°, hands 0.66° at most | 28 or 29 ticks | 6.22°; 6.22° | 42 ticks, time limit, 3 of 3 | 9.9 to 10.8 |

- **Calm:** a Catboy that the feed moved in the mode `sway`, with the Dynamic ball at rest in the scene, had no bone offset in 645 frames and no reaction. Each frame had the pose with the 11 tracked bones.
- **Back on tracking:** in each of the 43 reactions the pose had no physics offset 0.68 s to 0.70 s after the hit (41 or 42 ticks). The limit of the gate item is 1 s. There is one exception, in a `still` run that is not in the table: the session stalled for 2.65 s at a hit, and that reaction had its last offset 3.28 s after the hit. The cause of the stall is unknown (see the item about that run below).
- **The limits of R13 held.** The largest change of a shown offset in one tick was 7.28° (the neck, in the second tick of a `shoulders` reaction, in a frame with 1 tick), against the limit of 8°. A frame with 2 ticks showed 13.27° at most. No arm bone was above 45.0° and no neck was above 24.03° (the limits are 45° and 30°).
- **`still` is the reaction of the rest pose.** The neck turned 20.97° and the head 18.88°, against 21.11° and 18.96° in the rest pose. In each of the 5 launches, each offset was below 1° after 20 ticks (rest pose: 20 ticks), the largest change in one tick was 6.31° (6.35°), and the length was 41 ticks (41 ticks). The left upper arm was at 70.0° in each frame of the second before a hit and of the reactions.
- **`sway`:** the offsets of the neck and of the head change with the pose at the hit (19.08° to 22.41°, and 15.47° to 21.86°). The tracked bones turned at these mean rates during the reactions: the spine 20° to 23° in a second, the head 26° to 35°, and the upper arms 20° to 35°. No arm bone had an offset above 1.84°, and each offset was below 1° after 20 or 21 ticks. Four reactions had 41 ticks (end rule). One had 42 ticks, the length of the time limit, with frames of 1 tick: its largest offset was 1.08° 20 ticks after the hit and 0.22° 30 ticks after it.
- **Shoulders that move fast, with the arms down:** the shoulders turned at 68° to 90° in a second as a mean of a reaction. The time limit ended each of the 20 reactions, and an offset stayed above 1° until 37 to 42 ticks after the hit. In 11 of the 20 reactions the largest offset 30 ticks after the hit, when the fade starts, was that of the neck, with 7.3° to 13.8° (0.1° in `still`). In the other 9 it was that of an arm bone (1.6° to 45.0°).
- **The offsets of the arm bones depend on the direction of the shoulders.** The run with 10 points of the motion, with the angle of the left shoulder in the frames. A positive angle has the sign that the feed uses to put the left upper arm down in `still`, and this text calls it down. In [the videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision), in which each bone is in the space `raw`, a positive angle is down in the pictures. No picture shows the shoulders of the runs of this part (see the correction above):

| Launch | Shoulder at the hit | 10 ticks later | 20 ticks later | 30 ticks later | Upper arms | Lower arms | Hands |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 0.8° | 17.7° | 16.7° | −2.0° | 4.45° | 2.67° | 3.01° |
| 2 | 12.3° | 18.7° | 7.6° | −12.4° | 12.35° | 20.66° | 30.32° |
| 3 | 18.6° | 13.6° | −5.9° | −18.8° | 26.43° | 45.0° | 45.0° |
| 4 | 18.4° | 2.6° | −14.9° | −18.3° | 29.28° | 45.0° | 45.0° |
| 5 | 10.3° | −8.3° | −19.5° | −11.2° | 21.12° | 39.73° | 45.0° |
| 6 | −0.8° | −17.8° | −16.8° | 1.1° | 9.61° | 16.77° | 26.07° |
| 7 | −12.5° | −19.1° | −7.1° | 13.0° | 4.86° | 2.41° | 2.14° |
| 8 | −18.7° | −11.6° | 4.8° | 19.0° | 6.03° | 1.65° | 0.73° |
| 9 | −17.8° | −3.1° | 14.7° | 18.3° | 5.96° | 1.88° | 0.77° |
| 10 | −11.6° | 6.8° | 19.3° | 12.8° | 5.41° | 1.89° | 0.76° |

- In launches 2 to 6 the shoulders turned up for 10 ticks or more of the first 20 ticks after the hit. The hands then turned 26.07° to 45.0°, the lower arms 16.77° to 45.0°, and the upper arms 9.61° to 29.28°. In launches 3, 4, and 5 the hands were at their limit of 45°, and in launches 3 and 4 the lower arms also. In launches 1 and 7 to 10 the shoulders turned down for most of that time, and no arm bone had an offset above 6.03°. The run with 5 points agrees: 45.0° for the hands in the 2 launches in which the shoulders turned up from the hit (with 45.0° and 29.31° for the lower arms), 12.38° in the launch in which they turned up from about 12 ticks after the hit, and 0.88° at most in the other 2. In the run with a launch each 3 s, the shoulders were 9° to 11° up at each hit and turned down, and the hands turned 0.78° at most.
- **The cause of the large arm offsets was not examined in this run. A later check found it.** In the test harness of the stage, with the shoulder motion of this case, the joints that keep the anchor of the hit put the lower arms and the hands at 45° and the upper arms at 29.8°: a shoulder turn of 20° moves the origin of the upper arm 0.081 m from the anchor. With anchors that follow the targets, no arm bone had more than 0.8°. That is the cause that the contract names, and `54600910` has the correction (V4, R8). The text of this run: The contract gives one for arms that follow shoulders: the joint of an upper arm keeps the anchor of the hit while the shoulder moves the target of the arm ("Check through the stage", V4). This run did not examine why the two directions are different, and the frames do not tell if a body of an arm touched a different body of the character. In each of these launches the ball was on the centre line of the character (x = 0.00 m) and moved away from it after the hit, and the length of 42 ticks shows that no second hit came.
- **The end of a reaction with large arm offsets:** the fade started 30 ticks after the hit and took the offsets to zero in 12 ticks. A bone at its limit of 45° then changed by 3.75° in each tick. The largest change in one tick in a fade was 6.32° (a hand, 34 ticks after the hit). In `still` it was 0.04°. The runs of this part have no video and no picture. [The videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision) show such a fade for a launch with the arms down: the arms go to the tracked pose in equal steps.
- **The arms out to the sides:** the upper arms turned 12.77° to 22.13° and the lower arms 15.39° to 21.03° in each of the 10 launches, in the two directions of the shoulders, and the hands 6.42° at most. The neck and the head were near their values of the rest pose. The session check of the contract has 34.9° on a lower arm for this shoulder motion; its pose and its hit were not compared with this case.
- **The tracked motion continued during a reaction.** In `sway`, the angle of the head in the frames was different from the angle that the feed sent at that time by 0.34° to 1.25° as a mean of a reaction (2.09° at most), against 0.51° to 1.05° in the second before the hit (2.28° at most). For the left shoulder in the shoulder cases the mean difference was 2.66° to 3.70° during a reaction and 2.99° to 3.26° before it, and in each reaction the angle of the shoulder in the frames went from 2.1° or less to 19.5° (the feed: from 1.8° or less to 20.0°). The causes of the difference, such as the smoothing of the source and the time of a frame, were not separated.
- **Tracking lost:** the feed stopped when the launch call returned, which was 0.39 s to 0.41 s before the hit. After the stop, the tracked rotations in the frames stayed the same for 45 ticks (the left upper arm at 56.5° to 57.1°). Their weight was 1 until 5 to 7 ticks after the hit, which is 0.49 s to 0.51 s after the stop. It then went down to zero in 15 ticks, and from 21 to 23 ticks after the hit the pose had no tracked bone. The source status was `stale`. This is the rule of the app for a source with no new sample (`packages/session/src/tracking.ts`: the weight is 1 for 0.5 s and goes to zero in the next 0.25 s).
- **The reaction with a lost source:** the hit came while the app held the last pose, and the weight went to zero during the reaction. The neck turned 20.06° to 20.18° and the head 16.96° to 17.18°, which is in the range of `sway`. The right upper arm had 2.64° to 2.75° 7 to 9 ticks after the hit, at the start of the weight change (1.84° at most in `sway`). An offset stayed above 1° until 28 or 29 ticks after the hit, so the time limit ended each of the 3 reactions. The largest change in one tick was 6.22°, and 0.18° in the fade. After each reaction, each frame (193 to 195 frames) had a pose of Catboy with no bone and no offset. The probe gave `ready` and 0 resets.
- **Not measured with a lost source:** a frame has the rotation and the weight of a tracked bone, not the rotation that a renderer shows for a weight below 1. Thus the turn rate of the arms during the 15 ticks of the weight change is not in these numbers. The video of the lost source in [the videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision) shows that change together with a reaction: the arms go up to the rest pose while the head comes back.
- **Frames:** the tap of `sway` and the tap of `shoulders` with a launch each 3.2 s each had one frame with 5 ticks, which was not in a reaction. In the calm tap, 197 of the 842 ticks had no frame of their own, and the largest gap between 2 frames was 4 ticks, so no reaction was between 2 frames. In the taps of the second app start, 7% of the ticks had no frame of their own (2% at most in the launch cases of the first start), and the reactions of 41 ticks in the raw files of the two runs with a launch each 3.2 s (one in each, with the label "end rule") have no frame at tick 41. An offset of these 2 reactions was above 9° 36 ticks after the hit, so the time limit ended them.
- **One `still` run with a stall of the session** is not in the table. The load average went from 9.7 to 14.7 during that run. Four of the 5 launch calls returned `ok`; the result of the other call was not recorded. The tap had 5 frames with more than 4 ticks (5, 50, 8, 6, and 163 ticks). The frame with 163 ticks came at the third hit and took 2.65 s. Before it the ball was 3 cm from the place of the contact. After it the offset of the neck was 14.32°, which is the value of `still` 7 ticks after a hit, so the session made about 7 steps in that time. The reaction then ended as the others do. For this reaction, the time from the hit until no offset was left was 3.28 s on the clock (197 ticks), not 0.68 s. The cause of the stall is unknown; other work used the Mac. The other 3 reactions of that run had 40 or 41 ticks, and the same case then ran with no such frame (the row `still` above).
- **Not run:** OBS, a video of the runs of this part ([the videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision) came later, with a different avatar configuration; one picture of the output page in headless Chrome from before these runs, which is not in the repository, showed the arms down in the mode `still`, when the entity had no `animation` object), a shoulder motion at a different rate or angle, a launch at a bone that is not the head, positions from the source, the smoothing off, and a person with a tracker as the source.

#### After the anchor change

Raw output, each file with `-anchor` in its name: [gate 1](rigid-body-physics/slice-5/gate-1-calm-anchor.txt); gate 2 [rest](rigid-body-physics/slice-5/gate-2-rest-anchor.txt), [idle](rigid-body-physics/slice-5/gate-2-idle-anchor.txt), [preset over 5 s](rigid-body-physics/slice-5/gate-2-preset5-anchor.txt), [2 s](rigid-body-physics/slice-5/gate-2-preset2-anchor.txt), [1 s](rigid-body-physics/slice-5/gate-2-preset1-anchor.txt), [the character goes to the ball](rigid-body-physics/slice-5/gate-2-glide-anchor.txt), [Reaction 0.25](rigid-body-physics/slice-5/gate-2-reaction-0.25-anchor.txt), [Reaction 2](rigid-body-physics/slice-5/gate-2-reaction-2-anchor.txt), [second launch](rigid-body-physics/slice-5/gate-2-second-launch-anchor.txt); [gate 3](rigid-body-physics/slice-5/gate-3-five-minutes-anchor.txt); gate 4 [stage time](rigid-body-physics/slice-5/gate-4-stage-time-anchor.txt) and [by launch](rigid-body-physics/slice-5/gate-4-by-launch-anchor.txt); the tracked character [calm](rigid-body-physics/slice-5/gate-2-tracking-anchor-calm.txt), [`still`](rigid-body-physics/slice-5/gate-2-tracking-anchor-still.txt), [`sway`](rigid-body-physics/slice-5/gate-2-tracking-anchor-sway.txt), [`shoulders`](rigid-body-physics/slice-5/gate-2-tracking-anchor-shoulders.txt), [`shoulders-out`](rigid-body-physics/slice-5/gate-2-tracking-anchor-shoulders-out.txt), and [tracking lost](rigid-body-physics/slice-5/gate-2-tracking-anchor-lost.txt).

Each number of the other macOS parts of the slice 5 evidence is from the first code (`670c0d20` and the commits before it). The exceptions are this part, [the videos and the pictures](#the-videos-and-the-pictures-for-the-look-decision), and the sixth, the seventh, and the eighth pass of the check on Windows, which have the new code. Commit `54600910` changes the joints of a reaction: the anchor of a joint in its parent body now follows the targets in each step ([V4 of the contract](../../spdd/prompt/2026-12-23-physics-5-hit-reaction.md#interpretations-reversible), R8). A shoulder has no body, so an upper arm joins the body of the chest. With the first code the joint kept the anchor of the hit, and when a tracked shoulder turned after the hit, the arm bones went to offsets of up to 45°. This part repeats the macOS checks of the hit reaction on the new code. "First code" in a table is the number of the parts above and below.

- **The build:** a release bundle from `54600910`, made as in "Release bundle on macOS", with the separate identity. The lid was closed and the screen was locked, so there is no OBS and no Inspector in this part. The app started 5 times. The first 4 starts had `loadMs` 356 to 391. The first start ran gate items 1 to 4. The second start ran the tracked cases. The third start was a check of the frames only. The fourth start ran the recordings, 6 more runs of the second launch, and a second run of the stage time. Before the fourth start the preference `NSAppSleepDisabled` was set for the separate identity as a test; no measured value changed with it, and it was removed. In the time of the first 4 starts a Windows VM was also in use on the Mac, for a build and a run; this record has the work of the VM for run 1 of the stage time only. A fifth start (`loadMs` 426), with the VM stopped and no build on the Mac, ran the third run of the stage time, the character that goes to the ball at 2 speeds, and the recordings of the videos. After each start the record files of the library of the owner had the same sha256 as before.
- **Method:** the frame tap, the scripts, and the launch (1 kg, 8 m/s, at Head) of the parts above. The 1-minute load average was 5.4 to 12.5 in the first 4 starts. Before the fifth start it was 3.7. During the runs of the fifth start it was 6.1 to 7.7, and after the app stopped it was 3.7 again. One check during the recordings showed 2 other processes that each used about one processor core, so the Mac had other work in the fifth start also.
- **Frames:** in the taps of the first 4 starts 7% to 27% of the ticks had no frame of their own (14% to 26% in the taps of the release bundle of the first code; 2% to 9% in the debug build). In the taps of the fifth start, with no VM on the Mac, the share was 0.4% to 0.7%. Later starts with no VM in use had 4% to 27% (the 6 runs of the 2 bundles in turn) and 12% to 13% (the run with the app hidden). Thus the work of the VM is not the cause of the frames with 2 ticks, and the share changes from one app start to the next for a cause that is not known. The background priority of the web content process of the app, in the item on the budget proposals below, is a candidate. A frame with 2 ticks can hide the tick of the largest offset, and it moves a hit tick or an end tick by 1 tick. Thus a length in this part has an error of 1 tick, and the method cannot tell the end rule from the time limit for one reaction: the tables give the lengths and the tick from which each offset was below 1°.

**At rest, and the cases of gate items 1 and 2.** A range is the range of the launches of a case.

| Case | Launches | Neck; head | Arm bones | Below 1° after | Length | First code |
| --- | --- | --- | --- | --- | --- | --- |
| Calm (gate item 1): 7 states | no launch | no offset in 1342 frames | — | — | — | no offset |
| Rest pose | 6 | 21.11°; 18.96° in the launch with a frame at the tick of the largest offset. 19.85°; 17.10° in the other 5 | Upper arms 1.19°, lower arms 0.96°, hands 0.53° | 19 to 21 ticks | 40 to 42 ticks | Release bundle: 19.85° to 21.11°; 17.10° to 18.96°; 19 to 21 ticks; 40 to 42 ticks |
| Idle animation | 5 | 21.01° to 21.15°; 18.85° to 19.15° | 0.68° at most | 19 or 20 ticks | 41 ticks | Release bundle: 21.01° to 21.14°; 18.85° to 19.16°. Debug build: arm bones 0.68° |
| Preset `controller` over 5 s | 5 | 19.85° to 21.11°; 17.10° to 18.96° | 0.91° at most | 19 to 21 ticks | 40 to 42 ticks | 21.13°; 18.97°; arm bones 0.89°; 21 ticks; 41 ticks |
| Preset over 2 s | 5 | 19.85° to 21.11°; 17.10° to 18.96° | Lower arms 0.82°, upper arms 0.69°, hands 0.41° | 20 or 21 ticks | 41 ticks for 4, 42 for 1 | 21.16°; 18.99°; lower arms 1.93°, hands 1.50°, upper arms 1.33°; 36 or 37 ticks; 42 ticks |
| Preset over 1 s | 5 | 21.11°; 18.96° | Upper arms 1.04°, lower arms 0.80°, hands 0.46° | 19 to 21 ticks | 40 to 42 ticks | 21.22°; 19.03°; lower arms 4.22°, hands 3.26°, upper arms 2.81°; 40 ticks; 42 ticks |
| The character goes to the ball, first run (the patches in 1.37 s to 1.49 s; the bullet below has 2 set speeds) | 5 of 6 (one tap had a frame with more than 4 ticks) | 19.15° to 23.37°; 15.99° to 24.45° | Upper arms 2.52°, lower arms 2.19°, hands 1.21°. Chest 2.56° to 7.15°, spine 2.99° to 5.24° | 33 to 38 ticks | 41 to 43 ticks | 18.60° to 20.24°; 15.35° to 17.65°; upper arms 2.43°, lower arms 1.97°, hands 1.09°; chest 4.68°, spine 3.02°; 20 to 32 ticks; 40 or 41 ticks |
| Reaction 0.25, rest pose | 3 | 6.05°; 5.76° | 0.40° at most | 15 ticks | 36 ticks | 6.05°; 5.76°; 14 or 15 ticks; 36 ticks |
| Reaction 2, rest pose | 3 of 4 (one tap had a frame with more than 4 ticks) | 30.0°, or 25.24° with no frame at the tick of the largest offset; 24.0° | Lower arms 1.29° at most | 20 ticks | 40 or 41 ticks | 30.0°; 24.0°; 20 ticks; 41 ticks |

- **The rest pose is equal to the first code.** In the 6 launches, the offset of each bone at each tick that has a frame is equal to the offset of the release bundle of the first code at that tick, to each digit of the tap (40 ticks). The values of the neck are 5.09°, 11.44°, 17.09°, 21.11°, 19.85°, 17.22°, and each later value of the first code. In 5 of the 6 launches no frame had the tick of 21.11°.
- **The idle animation** gave the range of the first code. Thus the anchor rule does not change a character whose bones without a body do not move, or move a little.
- **Arms that move (the preset cases):** the offsets of the arm bones are smaller than with the first code: 0.82° against 1.93° in the preset case of 2 s, and 1.04° against 4.22° in the case of 1 s. Each offset was below 1° after 19 to 21 ticks, as at rest (first code: 36 to 40 ticks). With the first code the time limit ended each of the 10 reactions of the two faster cases. Here 8 of the 10 have 40 or 41 ticks in the tap, and 2 have 42 ticks, which is the length of the time limit. The sentence "The arms follow late while they move fast" of gate item 2 is thus a result of the first code. In the preset case of 5 s, the first run of this part had taps that stopped before the reactions ended; the row is the second run, with longer taps.
- **The character that goes to the ball: the offsets follow the speed of the character, and at the speed of the first-code run the new code gives the first-code numbers.** In the first run of this part (the row of the table) the 100 patches took 1.37 s to 1.49 s, against 1.60 s to 1.65 s in the run of the first code, and the offsets were larger. A second run, in the fifth app start, sent the patches on a schedule at 2 speeds, with 5 launches for each speed, one speed after the other in turn ([gate-2-glide-speeds-anchor.txt](rigid-body-physics/slice-5/gate-2-glide-speeds-anchor.txt)). The speed is that of the character in the frames, for the whole move.

| | New code, patches in 1.62 s (0.61 m/s to 0.62 m/s) | New code, patches in 1.41 s (0.70 m/s to 0.71 m/s) | First code (1.60 s to 1.65 s) | New code, first run (1.37 s to 1.49 s) |
| --- | --- | --- | --- | --- |
| Launches | 5 | 5 | 5 | 5 of 6 |
| Hit after the launch | 22 ticks | 21 ticks in 3 launches, 22 in 2 | 22 or 23 ticks | 21 to 23 ticks |
| Neck | 19.98° to 20.24° | 18.90° to 23.17° | 18.60° to 20.24° | 19.15° to 23.37° |
| Head | 17.22° to 17.65° | 16.06° to 23.61° | 15.35° to 17.65° | 15.99° to 24.45° |
| Chest | 3.63° to 4.78° | 3.56° to 6.33° | 4.68° at most | 2.56° to 7.15° |
| Spine | 1.71° to 3.05° | 2.10° to 5.28° | 3.02° at most | 2.99° to 5.24° |
| Upper arms, lower arms, hands, at most | 2.37°, 1.97°, 1.09° | 2.68°, 2.22°, 1.23° | 2.43°, 1.97°, 1.09° | 2.52°, 2.19°, 1.21° |
| Each offset below 1° after | 20 to 32 ticks | 22 to 30 ticks | 20 to 32 ticks | 33 to 38 ticks |
| Largest change in one tick | 6.46° to 6.52° | 6.34° to 8.0° | 6.52° | 5.65° to 7.72° |
| Length in the tap | 40 ticks for 3, 42 for 2 | 42 ticks for 5 | 40 or 41 ticks | 41 to 43 ticks |

  - With the patches in 1.62 s, each value of the new code is in the range of the first code, and the largest values are equal (neck 20.24°, head 17.65°, 32 ticks, 6.52° in one tick). Thus the anchor rule did not change this case.
  - With the patches in 1.41 s, the run gives the larger values of the first run of this part. The neck and the head had 22.49° to 23.61° in 2 of the 3 launches in which the hit came 21 ticks after the launch, and 19.28° to 19.59° and 16.06° to 16.27° in the 2 launches with the hit after 22 ticks. One launch had 8.0° in one tick, which is the limit of R13. Thus the speed of the character was the cause of the larger offsets in the first run.
  - The time until each offset is below 1° is shorter here (22 to 30 ticks) than in the first run (33 to 38 ticks). In the first run a patch went out 8 ms after the answer to the patch before it, with no schedule, and 7% to 27% of the ticks had no frame of their own. No tap of the second run had a frame with more than 3 ticks.
  - A check in Node, which is not in the repository, ran the stage for a character that moves as one part at 0.6 m/s and 0.7 m/s, with anchors that follow and with anchors that stay: the two gave equal numbers. That check does not have the patches of the app, and it was not run again for the second run. The first code did not run this case in a release bundle.
- **Reaction 0.25 and 2** gave the numbers of the first code.

**A second launch during a reaction.** With 0.25 s between the 2 launches the numbers are those of the first code: the second hit came 15 or 16 ticks after the first, and the largest offset after it was 21.15° to 21.18° with Reaction 1 (3 runs), 6.28° and 6.36° with Reaction 0.25 (first code: 6.23°), and 30.0° with Reaction 2. The tap gives 40 or 41 ticks after the second hit with Reaction 1, 35 or 36 with Reaction 0.25, and 42 with Reaction 2 (second hit 18 ticks after the first).

- **With 0.1 s between the 2 launches, the left hand went to 37.67° in 1 of 7 runs.** The first-code text has one run of this case; here it ran 7 times. The raw output of the 6 later runs is in [gate-2-second-launch-100ms-anchor.txt](rigid-body-physics/slice-5/gate-2-second-launch-100ms-anchor.txt). In the first run the second hit came 6 ticks after the first. The second ball then moved along the left arm of the rest pose (x 0.49 m to 0.76 m, at a height of 1.48 m to 1.51 m), and it was at x 0.64 m to 0.68 m when the offset of the left hand started. The left hand had 0.05° 21 ticks after the first hit, 16.03° at tick 23, and 37.67° at tick 27, with 8.0° in one tick, which is the limit of R13. The left lower arm had 0.83° at most in that time. The reaction had 63 ticks from the first hit. In the 6 other runs the second hit came 4 or 5 ticks after the first, no arm bone had more than 0.96°, and the reaction had 46 to 48 ticks. In 5 of them the second ball took the path of the first-code run, with its lowest point at `[0.65, 1.48, −0.06]`; in the run with the large offset it was at `[0.64, 1.48, 0.00]` there. A check of that tap against the bodies of the rest pose shows a second hit of the same ball, on the hand. The second ball touched the head 6 to 9 ticks after the first hit and then came down along the left arm. At tick 16 it was 0.001 m from the body of the left lower arm, and its vertical speed went from −1.19 m/s to +0.19 m/s between ticks 16 and 18. That is a bounce on the lower arm, 10 to 12 ticks after the hit of this ball on the head. It is inside the 0.2 s in which one prop gives one hit (R6, D12), so it started no hit. At tick 21 the ball was 0.004 m from the body of the left hand, which is a sphere of radius 0.032 m at `[0.676, 1.351, −0.026]`. Between ticks 21 and 23 its velocity went from `[1.81, −0.37, −0.01]` m/s to `[1.18, 0.64, 0.35]` m/s. That is a bounce on the hand, 15 to 16 ticks after the hit on the head, and the offset of the hand started there (0.05° at tick 21, 16.03° at tick 23). The reaction had 63 ticks, which is these 21 ticks and the 42 ticks of the time limit. Thus this result is two of the "Observed limits" together: a ball that bounces on a body hits it two times, and a hit on a hand turns the hand far. The hand joins the lower arm, which is its parent bone, so the anchor rule does not change that joint in the rest pose. The first code did not run again for this path. The hand stayed below its limit of 45°.

**Gate item 3, the run of 5 minutes.**

| | New code, release bundle | First code, debug build |
| --- | --- | --- |
| Launches that returned `ok`; reactions that started; that ended | 150; 150; 150 | 150; 150; 150 |
| Largest offset of a reaction (the neck) | 19.76° to 21.15° | 19.76° to 21.12° |
| Largest change in one tick | 6.36° | 6.35° |
| Lengths in the tap | 41 ticks for 96, 40 for 20, 42 for 33, 55 for 1 | 41 for 121, 40 for 18, 42 for 10, 45 for 1 |
| Frames with different ticks, of 18721 ticks | 14535 | 17143 |
| Frames with more than 4 ticks; the largest | 5; 16 ticks | 5; 8 ticks |
| Values that are not finite | 0 | 0 |
| Probe calls with `ready` and 0 resets | 597 of 597 | 597 of 597 |
| Mean of `stageMs.mean`: first minute, minutes 2 to 4, last minute | 0.69 ms, 0.78 ms, 0.74 ms | 0.72 ms, 0.73 ms, 0.71 ms |
| Largest `stageMs.max` in these 3 parts | 70 ms, 101 ms, 6 ms | 40 ms, 53 ms, 37 ms |

- Each offset was below 1° after 19 to 34 ticks. The value 34 is that of the reaction of 55 ticks, which had the frame with 16 ticks, in which the stage drops ticks (V9). The lengths of 40 and 42 ticks are inside the error of 1 tick of the method.
- The load average was 11.3 at the start and 7.4 at the end. The cause of the frames of 60 ms to 101 ms is unknown.

**The reaction while the app is hidden, new code.** Raw output: [gate-3-hidden-anchor.txt](rigid-body-physics/slice-5/gate-3-hidden-anchor.txt). This is the run of ["The reaction while the app is hidden"](#the-reaction-while-the-app-is-hidden) again, with the same script and the same 3 parts, on a release bundle of the new code (`loadMs` 323). It is a related result for "the editor minimized". It is not that check. The lid was closed and the screen was locked, and System Events counted 0 windows of the app. In part 2, `visible` was false at the start and at the end.

| Part | Launches that returned `ok` | Reactions started and ended | Neck | Head | Below 1° after | Ticks in a second | Frames with more than 4 ticks | Mean of `stageMs.mean` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1: `visible` true, 68 s | 30 of 30 | 30 and 30 | 19.76° to 21.14° | 17.01° to 19.15° | 19 to 21 ticks | 60.0 | 0 (the largest frame had 4 ticks) | 0.84 ms |
| 2: `visible` false, 188 s | 90 of 90 | 90 and 90 | 19.76° to 21.14° | 17.00° to 19.16° | 19 to 21 ticks | 60.0 | 0 (the largest frame had 3 ticks) | 0.72 ms |
| 3: `visible` true again, 28 s | 10 of 10 | 10 and 10 | 19.76° to 21.13° | 17.00° to 19.14° | 20 or 21 ticks | 60.1 | 0 (the largest frame had 2 ticks) | 0.75 ms |

- **The reaction continued while the app was hidden**, as with the first code: each of the 90 launches gave one reaction, and each reaction ended. In each part the largest change in one tick was 6.35°, the lengths were 40 to 42 ticks, no value was not finite, and each probe call gave `ready` and 0 resets. The graph had no error.
- 12% to 13% of the ticks of each part had no frame of their own (472 of 4081, 1519 of 11281, and 216 of 1682), so the value 19.76° of the neck is that of a launch with no frame at the tick of the largest offset. No frame had more than 4 ticks; the first-code run had 5 such frames in part 2.
- After the run the app was shown again and stopped, and the record files of the library of the owner had the same sha256 as before.

**Gate item 4, the stage time with 2 characters that react.** The scene and the method of gate item 4. Three runs: 120 s for each state in the first app start, after the run of 5 minutes; 60 s for each state in the fourth app start; and 120 s for each state in the fifth app start. **Run 1 ran while the build of a Windows VM used the Mac.** Run 2 also ran before the VM was stopped; this record does not have the work of the VM at that time. Run 3 ran with the VM stopped and no build or test run on the Mac.

| State | New code, run 1 (120 s, load average 6.4 to 6.7, during a VM build) | New code, run 2 (60 s, 6.3 to 7.7) | New code, run 3 (120 s, 6.3 to 7.4, no VM) | First code, release bundle (60 s, 7.9 to 9.7) | First code, debug build (120 s, 6.3 to 7.4) |
| --- | --- | --- | --- | --- | --- |
| Calm, 2 props: mean of the probe means | 0.95 ms | 0.82 ms | 0.96 ms | 0.60 ms | 0.79 ms |
| Launches, 2 props; and while both characters react | 1.25 ms; 1.24 ms | 1.07 ms; 1.07 ms | 1.31 ms; 1.34 ms | 0.83 ms; 0.86 ms | 1.03 ms; 1.06 ms |
| Calm, 16 props | 1.37 ms | 1.15 ms | 1.32 ms | 0.86 ms | 1.07 ms |
| Launches, 16 props; and while both characters react | 1.64 ms; 1.69 ms | 1.43 ms; 1.47 ms | 1.65 ms; 1.70 ms | 1.06 ms; 1.08 ms | 1.42 ms; 1.44 ms |
| Estimate for the frames of a reaction only: 2 props; 16 props | 1.78 ms; 2.18 ms | 1.57 ms; 1.90 ms | 1.95 ms; 2.27 ms | not made | 1.42 ms; 1.83 ms |
| Largest frame of the 4 states | 23 ms, 23 ms, 36 ms, 40 ms | 14 ms, 8 ms, 19 ms, 10 ms | 15 ms, 25 ms, 15 ms, 28 ms | 24 ms, 23 ms, 21 ms, 20 ms | 19 ms, 85 ms, 18 ms, 41 ms |

- Raw output of run 2: [stage time](rigid-body-physics/slice-5/gate-4-stage-time-run-2-anchor.txt), [by launch](rigid-body-physics/slice-5/gate-4-by-launch-run-2-anchor.txt). Of run 3: [stage time](rigid-body-physics/slice-5/gate-4-stage-time-run-3-anchor.txt), [by launch](rigid-body-physics/slice-5/gate-4-by-launch-run-3-anchor.txt). In each launch state each character had one reaction for each launch (60 in runs 1 and 3, 30 in run 2), and each ended. The largest offset was 19.75° to 21.15°. `resets` was 0 and the engine was `ready` in each call. One reaction of each character in run 2, with 16 props, has 73 ticks in the tap: that tap had a frame with 36 ticks. In run 3, 57 of the 60 reactions of each state have 41 ticks in the tap.
- **The two codes have the same stage time in the app.** A later run made a release bundle of each code in the same worktree, one after the other, with the same commands, and ran the 2 bundles in turn: first code, new code, new code, first code, new code, first code ([gate-4-stage-time-ab-anchor.txt](rigid-body-physics/slice-5/gate-4-stage-time-ab-anchor.txt)). The first-code bundle is the tree of that time with the 4 physics files of `670c0d20`. Each run is an app start, the scene of gate item 4, a wait of 30 s, and 60 s for each state. One app ran at a time. The values are in ms.

| State and value | First code, 3 runs | New code, 3 runs | Mean: first; new | New against first | Spread of the 3 runs: first; new |
| --- | --- | --- | --- | --- | --- |
| Calm, 2 props: mean of the probe means | 0.94, 0.92, 0.92 | 0.93, 0.91, 0.90 | 0.926; 0.913 | −1.4% | 2.7%; 3.3% |
| Launches, 2 props, while both characters react | 1.27, 1.24, 1.23 | 1.30, 1.24, 1.19 | 1.246; 1.241 | −0.3% | 2.9%; 9.3% |
| Estimate for the frames of a reaction only, 2 props | 1.80, 1.82, 1.74 | 1.82, 1.86, 1.70 | 1.785; 1.791 | +0.4% | 4.5%; 9.2% |
| Calm, 16 props | 1.29, 1.29, 1.27 | 1.36, 1.30, 1.17 | 1.283; 1.277 | −0.4% | 1.3%; 14.4% |
| Launches, 16 props, while both characters react | 1.53, 1.62, 1.68 | 1.77, 1.70, 1.50 | 1.610; 1.659 | +3.0% | 9.6%; 16.5% |
| Estimate for the frames of a reaction only, 16 props | 2.01, 2.22, 2.11 | 2.32, 2.28, 1.94 | 2.112; 2.180 | +3.2% | 9.8%; 17.8% |

  - In each state the difference between the two codes (−1.4% to +3.2%) is smaller than the spread between the 3 runs of one code (1.3% to 17.8%). Thus these runs show no cost of the anchor rule in the app. In Node the rule adds 0.01 ms to 0.02 ms for 2 characters in a reaction (the sub-item on Node below).
  - In these runs the first-code bundle had 0.92 ms to 0.94 ms for 2 calm characters with 2 props, and 1.27 ms to 1.29 ms with 16 props. Its one run in "Release bundle on macOS" had 0.60 ms and 0.86 ms. Thus the low values of that earlier run were a condition of that run, not a property of the first code. That condition is not known.
  - In each launch state of each run, 30 of 30 launches returned `ok`, each character had 30 reactions, and each ended. The largest offset was 19.76° to 21.16°, `resets` was 0, and the engine was `ready`. `loadMs` was 271 to 404. The lid was closed and the screen was locked. No build, no test run, and no VM of this work ran; other work used the Mac, and the 1-minute load average was 5.4 to 7.3. In the taps, 4% to 27% of the ticks had no frame of their own, also with no VM in use, and the stage time did not follow that share.
  - The code of each bundle, from its built files: the worker of the first-code bundle has the name `parentBone` 0 times, and the worker of the new-code bundle has it 2 times. Only the new `reaction.ts` has that field. After each start the record files of the library of the owner had the same sha256 as before.
- **The 3 earlier runs of the new code against the one release run of the first code.** The run of the 2 bundles in turn, above, came after these 3 runs and gives the cause. In each of the 3 runs the stage time is higher than in that one run of the first code, in each state, also in the calm states, which have no reaction. Calm with 2 props: 0.95 ms, 0.82 ms, and 0.96 ms against 0.60 ms. Calm with 16 props: 1.37 ms, 1.15 ms, and 1.32 ms against 0.86 ms.
  - **The VM build is not the cause.** Run 3, with the VM stopped and no build on the Mac, gave values within 5% of run 1, which ran during a VM build, for the means of the 4 states (0.96 ms and 0.95 ms; 1.31 ms and 1.25 ms; 1.32 ms and 1.37 ms; 1.65 ms and 1.64 ms). With 2 props, the values while both characters react are 8% to 10% above run 1 (1.34 ms against 1.24 ms; estimate 1.95 ms against 1.78 ms). The frames with 2 ticks are not the cause: the taps of run 3 had 0.4% to 0.7% of the ticks with no frame of their own, against 23% to 27% in run 1 and 14% to 21% in run 2.
  - The means of the 4 states of runs 1 and 3 are 14% to 22% above those of run 2 (60 s for each state, the fourth app start). With the rows for the frames of a reaction, the range is 13% to 26%. The cause is unknown. The two runs of 60 s for each state (run 2 and the release bundle of the first code) have the lowest values of the table; this record does not show if the length of a run changes the mean.
  - **These 3 runs do not compare the two codes.** The bundle of the first code was not on the Mac at the time of run 3, so run 3 gives absolute values only. The controlled comparison is the stage time in Node of the contract ("Check through the stage"): for 2 characters in a reaction, 0.207 ms to 0.215 ms before the change, 0.215 ms to 0.217 ms with the anchor rule, and 0.225 ms to 0.232 ms when 4 joints get a new anchor in each step (`PHYSICS_STAGE_TIME=shoulders`); for 2 calm characters, 0.126 ms to 0.134 ms before and 0.123 ms to 0.133 ms after. By a read of the diff of `54600910`, a calm character does not run the changed code: the change is in the step of a reaction and in the joint list. Between `670c0d20`, the commit of the first-code bundle, and `54600910`, the files that differ outside the documents and the tests are 4 files of `packages/session/src/physics/` (`engine.ts`, `rapier-engine.ts`, `reaction.ts`, and `stage.ts`). In these 3 runs the two bundles were not run one after the other, so these 3 runs do not separate the code from the conditions of a run. The run of the 2 bundles in turn does: the two codes are equal, and the low values of the one first-code run were a condition of that run.
- **Against the budget proposals** (1 ms for 2 calm characters with 16 props; 2 ms for 2 characters that react):
  - Two calm characters with 16 props are above 1 ms in each run: 1.37 ms, 1.15 ms, and 1.32 ms (first code: 0.86 ms in the release bundle and 1.07 ms in the debug build). The sentence of "Release bundle on macOS" that the calm scene with 16 props is below 1 ms is true for that run only.
  - The mean while both characters react is below 2 ms in each run: 1.24 ms, 1.07 ms, and 1.34 ms with 2 props; 1.69 ms, 1.47 ms, and 1.70 ms with 16 props.
  - The estimate for the frames of a reaction only is below 2 ms with 2 props in each run (1.78 ms, 1.57 ms, 1.95 ms). With 16 props it is above 2 ms in run 1 (2.18 ms) and in run 3 (2.27 ms), and below it in run 2 (1.90 ms).
  - Single frames of 8 ms to 40 ms came in each state of each run. In run 3 the largest were 15 ms, 25 ms, 15 ms, and 28 ms, and each tap had 3 frames with more than 4 ticks (5 to 7 ticks at most).
  - **In the 6 runs of the 2 bundles in turn, with each code:** 2 calm characters with 16 props had 1.17 ms to 1.36 ms, above 1 ms in each run. The mean while both characters react was 1.19 ms to 1.30 ms with 2 props and 1.50 ms to 1.77 ms with 16 props, below 2 ms. The estimate for the frames of a reaction only was 1.70 ms to 1.86 ms with 2 props, and 1.94 ms to 2.32 ms with 16 props, which is above 2 ms in 5 of the 6 runs. The largest frame of a state was 13 ms to 69 ms.
  - **Thus, in the conditions of these runs, the scene with 16 props is above the two proposals, with each code:** 2 calm characters by 0.2 ms to 0.4 ms, and the frames of a reaction by 0.3 ms at most. The scene with 2 props is below them. The conditions were a Mac with other work on it, the lid closed, and the screen locked, so the app window was not visible. The stage time with the screen unlocked and the app in front was not measured. In Node the same stage has 0.13 ms for 2 calm characters and 0.21 ms to 0.23 ms for 2 characters in a reaction, which is a factor of about 10 below the app.
  - **A candidate cause of that factor: in these runs the web content process of the app had the background priority of the scheduler** ([stage-time-priority.txt](rigid-body-physics/slice-5/stage-time-priority.txt)). The session worker is in that process. With the lid closed and the screen locked, each of its threads (22, and 32 in a later start) had the scheduler priority 4, and the threads of the app process had 31 to 54, but for one. A process under `taskpolicy -b` has the priority 4, and a process at the default has 31. The cause of the priority 4 is not known. A start through LaunchServices (`open`) gave the same priority as a start from a shell. A locked screen does not give it to each web content process: at the same time, the 38 web content processes of other applications on the Mac had the priority 20 for 211 of their 218 threads and 31 to 47 for the other 7. In Node, the stage code of the session check (2 characters, 16 props) has 0.135 ms calm and 0.216 ms in a reaction at the default priority, and 0.785 ms and 1.275 ms in the background band (`taskpolicy -b`), which is 5.8 times as much. The values of the app with 16 props (1.2 ms to 1.4 ms, and 1.9 ms to 2.3 ms) are 1.5 to 1.8 times those background values. Thus the condition of these runs can give most of the factor between Node and the app. **This is not verified:** the priority and the stage time for a visible window were not read, because the lid was closed. Two WebKit preferences that were set for the separate identity as a test did not change the priority, and they were removed.
  - The budgets stay proposals.

**A character with a VMC tracking source.** The feed, the source, and the cases of ["A character with a VMC tracking source"](#a-character-with-a-vmc-tracking-source). The avatar entity had no `animation` object: the script of these runs does not send `setAvatarAnimation`, and it stops if the entity has the object. In each tap, each pose had the 11 tracked bones, each in the space `raw` (0 poses with a different space), so the arms were down as the feed sends them. This is the configuration of [the videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision), not that of the table of the first code in the part above. The first code has numbers for this configuration only in [media-run-3.txt](rigid-body-physics/slice-5/media-run-3.txt): one launch for each video, a scan of 10 launches in `shoulders`, and a scan of 12 in `sway`.

| Case | Reactions | Neck | Head | Arm bones | Chest | Below 1° after | Largest change in one tick | Length | First code, same configuration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Calm: `sway`, no launch, 14 s | 0 in 666 frames | no offset | no offset | no offset | no offset | — | — | — | not run (the other configuration: no offset in 645 frames) |
| `still`, a launch each 3 s | 5 | 19.72° to 20.96° | 17.02° to 18.87° | Lower arms 0.80°, upper arms 0.46°, hands 0.43° | 1.79° | 20 or 21 ticks | 6.31° | 41 or 42 ticks | not run (the other configuration: neck 20.97°, upper arms 1.47°) |
| `sway`, each 3.1 s | 12 | 18.93° to 22.63° | 14.96° to 22.04° | Lower arms 1.14°, upper arms 0.75°, hands 0.63° at most | 2.26° at most | 19 to 21 ticks | 6.69° | 40 to 42 ticks | Scan of 12: neck 18.43° to 22.91°, head 15.28° to 22.91°, lower arms 1.12°, chest 2.25°, 20 ticks, 41 ticks |
| `shoulders`, each 3.05 s (20 points of the motion) | 20 | 19.60° to 21.13° | 16.99° to 19.05° | Upper arms 1.68°, lower arms 1.11°, hands 1.02° at most | 1.90° at most | 18 to 31 ticks | 6.41° | 39 to 43 ticks | Scan of 10: neck 17.84° to 23.28°, head 17.07° to 20.28°, hands 1.47° to 45.0°, lower arms 4.62° to 45.0°, upper arms 5.15° to 30.80°, chest 3.73° to 11.74°, 37 to 41 ticks, 42 ticks |
| `shoulders-out`, each 3.1 s (10 points) | 10 | 19.81° to 21.16° | 17.07° to 18.99° | Upper arms 1.98°, lower arms 1.35°, hands 1.00° at most | 1.91° at most | 20 to 33 ticks | 6.38° | 40 to 43 ticks | not run (the other configuration: upper arms 12.77° to 22.13°, lower arms 15.39° to 21.03°, hands 6.42° at most) |
| Tracking lost: `sway`, and the feed stops 0.39 s to 0.40 s before the hit | 3 | 20.76° to 20.90° | 18.62° to 18.90° | Right upper arm 2.31°, left upper arm 1.95°, lower arms 0.90°, hands 0.48° at most | 2.15° at most | 27 to 29 ticks | 6.35° | 41 or 42 ticks | One launch (the video): neck 20.69°, head 18.44°, upper arms 2.03°, chest 1.46°, 28 ticks, 42 ticks |

- **Each launch gave one reaction, and each reaction ended.** The hit came 23 to 25 ticks after the launch. The pose had no physics offset 0.65 s to 0.72 s after the hit. No value was not finite, no tap had a frame with more than 4 ticks, and 19% to 22% of the ticks had no frame of their own. In each case the source status was `receiving` with 0 invalid packets while the feed ran, the probe gave `ready`, 1 prop, 17 character bodies, and 0 resets, and the graph had no error. The 1-minute load average was 5.4 to 6.2.
- **Shoulders that move fast no longer move the arms far.** The run has 20 launches at 20 points of the shoulder motion, 0.05 s apart, so the two directions of the shoulders are in it. No arm bone had more than 1.68° in a launch. With the first code and the same configuration, the hands and the lower arms were at 45.0° in 2 of 10 launches, and the hands had 40.09° and 42.16° in 2 more. The chest had 1.90° at most (first code: up to 11.74° when the shoulders were up at the hit).

| Launch | Shoulder at the hit | 10 ticks later | 20 ticks later | 30 ticks later | Upper arms | Lower arms | Hands | Below 1° after | Length |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | −2.5° | −18.6° | −15.0° | 2.7° | 0.87° | 0.89° | 0.58° | 22 ticks | 42 ticks |
| 2 | −10.1° | −19.5° | −11.1° | 9.4° | 0.86° | 0.95° | 0.60° | 22 ticks | 40 ticks |
| 3 | −13.6° | −18.7° | −5.2° | 14.5° | 0.89° | 1.04° | 0.64° | 21 ticks | 42 ticks |
| 4 | −17.8° | −16.6° | 4.0° | 17.2° | 1.56° | 1.10° | 0.90° | 20 ticks | 40 ticks |
| 5 | −19.2° | −10.2° | 6.6° | 19.4° | 0.69° | 1.09° | 0.62° | 19 ticks | 40 ticks |
| 6 | −19.5° | −8.4° | 13.1° | 19.5° | 0.87° | 1.11° | 0.84° | 21 ticks | 41 ticks |
| 7 | −16.9° | −0.6° | 16.9° | 17.6° | 0.76° | 1.01° | 0.73° | 19 ticks | 40 ticks |
| 8 | −14.0° | 6.3° | 18.8° | 12.9° | 0.92° | 0.95° | 1.02° | 19 ticks | 40 ticks |
| 9 | −6.1° | 12.3° | 19.1° | 5.4° | 1.38° | 0.80° | 0.57° | 25 ticks | 42 ticks |
| 10 | −1.5° | 16.5° | 16.8° | 0.8° | 0.82° | 0.71° | 0.55° | 18 ticks | 39 ticks |
| 11 | 3.1° | 19.1° | 15.2° | −4.5° | 1.45° | 0.81° | 0.88° | 29 ticks | 43 ticks |
| 12 | 11.8° | 19.2° | 5.8° | −12.6° | 0.83° | 0.56° | 0.58° | 19 ticks | 40 ticks |
| 13 | 14.8° | 18.7° | 3.8° | −13.9° | 0.78° | 0.54° | 0.56° | 19 ticks | 40 ticks |
| 14 | 18.6° | 16.4° | −1.9° | −17.5° | 1.16° | 0.74° | 0.88° | 23 ticks | 43 ticks |
| 15 | 19.5° | 9.5° | −12.6° | −19.4° | 0.81° | 0.53° | 0.58° | 19 ticks | 40 ticks |
| 16 | 19.3° | 3.9° | −12.4° | −19.1° | 0.73° | 0.55° | 0.54° | 20 ticks | 40 ticks |
| 17 | 14.9° | −3.0° | −19.1° | −15.4° | 1.29° | 0.67° | 0.67° | 20 ticks | 41 ticks |
| 18 | 13.5° | −6.4° | −18.9° | −11.4° | 1.68° | 0.76° | 0.59° | 31 ticks | 43 ticks |
| 19 | 4.4° | −13.5° | −18.8° | −4.2° | 0.85° | 0.79° | 0.58° | 21 ticks | 41 ticks |
| 20 | −1.3° | −18.0° | −16.2° | 2.5° | 0.93° | 0.84° | 0.61° | 22 ticks | 42 ticks |

- A positive angle of the shoulder is down, as in the part above: in [the new sheet of this case](rigid-body-physics/slice-5/sheet-tracked-shoulders-up.jpg) the arms hang at the sides at the hit (19.5°) and are out to the sides 30 ticks later (−19.5°). In the 9 launches in which the shoulder was lower at the hit than 30 ticks later (launches 11 to 19), the upper arms had 0.73° to 1.68°, the lower arms 0.53° to 0.81°, and the hands 0.54° to 0.88°. In the other 11 launches the upper arms had 0.69° to 1.56°, the lower arms 0.71° to 1.11°, and the hands 0.55° to 1.02°. The shoulders turned at 64° to 93° in a second as a mean of a reaction.
- **The end of a reaction with shoulders that move:** each offset was below 1° after 18 to 25 ticks in 18 of the 20 launches of `shoulders`, and after 29 and 31 ticks in the other 2. The tap gives 39 to 41 ticks for 13 reactions and 42 or 43 ticks for 7. With the first code each reaction of this case had 42 ticks, and an offset was above 1° until 37 to 41 ticks. In `shoulders-out` an offset was above 1° until 20 to 33 ticks after the hit, and the tap gives 42 or 43 ticks for 8 of the 10 reactions, which is the length of the time limit within the error of 1 tick. These taps do not show which rule ended a reaction. The session check of the contract, in Node, has the end rule in 8 of 10 reactions and the time limit in 2 for shoulders that move.
- **The arms out to the sides (`shoulders-out`):** the upper arms had 1.17° to 1.98° and the lower arms 0.80° to 1.35° in the 10 launches. The first code has no run of this case in this configuration.
- **`still` and `sway`** are in the ranges of the first code for this configuration (the scan of 12 launches and the video), and `still` is near the rest pose (neck 20.96° against 21.11°).
- **Tracking lost:** the feed stopped 387 ms to 404 ms before the hit. The weight of the tracked bones was 1 until 4 to 7 ticks after the hit and went to zero in the next 14 to 16 ticks; from 21 to 23 ticks after the hit the pose had no tracked bone. The numbers are near those of the one launch of the first code in this configuration: the neck 20.76° to 20.90°, the right upper arm 2.06° to 2.31° at the start of the weight change, and an offset above 1° until 27 to 29 ticks after the hit.
- **The run with the app hidden** came later, and is in the paragraph of gate item 3 of this part. An earlier text of this item said that System Events was not available with a locked screen. That was not correct: `osascript` with System Events answered with exit code 0 while the lid was closed and the screen was locked.
- **Not run in this part:** OBS, the Inspector, the avatar configuration with the `animation` object, Windows (the sixth pass of the check on Windows came later), a shoulder motion at a different rate or angle, and a launch at a bone that is not the head.

#### Reaction 0.25, 1, and 2

Raw output: [gate-2-reaction-0.25.txt](rigid-body-physics/slice-5/gate-2-reaction-0.25.txt), [gate-2-reaction-2.txt](rigid-body-physics/slice-5/gate-2-reaction-2.txt). Catboy in its rest pose, 3 launches for 0.25 and for 2. The 3 launches of a setting gave equal values.

| Reaction | Neck | Head | Largest change in one tick, and in one frame | Below 1° after | Length, and the end |
| --- | --- | --- | --- | --- | --- |
| 0.25 | 6.05° | 5.76° | 1.66°; 3.31° (2 ticks) | 14 or 15 ticks | 36 ticks, end rule |
| 1 | 21.11° | 18.96° | 6.35°; 12.0° (2 ticks) | 20 ticks | 41 ticks, end rule |
| 2 | 30.0°, which is its limit | 24.0° | 8.0°, which is the limit; 16.0° (2 ticks) | 20 ticks | 41 ticks, end rule |

- With Reaction 2 the two limits of R13 acted: the neck stayed at 30°, and the shown offsets changed by 8° in each of the first 3 ticks.
- Reaction 0.25 gave 0.29 of the angle of Reaction 1, not 0.25. The session check of the contract has 4.8° against 19.1° to 20.2° on another rig. The cause of the difference was not examined.

#### A second launch during a reaction

Raw output: [gate-2-second-launch.txt](rigid-body-physics/slice-5/gate-2-second-launch.txt). Two balls, each with its own graph and Launch Prop node, went out 0.25 s apart at the head of Catboy in its rest pose. The first ball started at `[0, 0.1, 2.5]`, in front of the character. The second ball started at `[1.5, 0.1, 2.0]`, in front of the character and on its left side. (An earlier text of this part said that the two balls started at the same place. That was not correct.)

| Reaction | Runs | The second hit | Offset at the second hit | Largest offset after the first hit, and after the second | Largest change in one tick, and in one frame | Length after the second hit |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 3 | 15 or 16 ticks after the first | 2.1° to 2.6° | 21.11°; 21.15° to 21.18° | 6.35°; 12.0° (2 ticks) | 41 ticks (end rule) |
| 0.25 | 2 | 16 ticks after the first | 0.7° | 6.05°; 6.23° | 1.66°; 2.9° (2 ticks) | 36 ticks (end rule) |
| 2 | 1 | 15 ticks after the first | 2.8° | 30.0°; 30.0° (head 24.7°) | 8.0°; 16.0° (2 ticks) | 41 ticks (end rule) |

- The second hit gave what a first hit gives, and the Reaction setting scaled it (R27). No shown offset changed by more than 8° in one tick.
- One more run had the balls 0.1 s apart. The second ball touched the first ball on its way, so this is not a second hit of 8 m/s. The offset went down to 14.0°, then up to 17.7° in ticks 8 to 11 after the first hit, with 1.4° in one tick at most, and the reaction had a length of 47 ticks from the first hit.

#### The videos and the pictures for the look decision

Record: [media-run-4.txt](rigid-body-physics/slice-5/media-run-4.txt). The records of the first code are [pictures.txt](rigid-body-physics/slice-5/pictures.txt), [media-run-1.txt](rigid-body-physics/slice-5/media-run-1.txt), [media-run-2.txt](rigid-body-physics/slice-5/media-run-2.txt), and [media-run-3.txt](rigid-body-physics/slice-5/media-run-3.txt).

The owner decides "visibly" and "no jump" (R24). These files are for that decision. The owner made the decision on 2026-12-23 on the clips of the OBS recordings on macOS ([OBS on macOS, new code](#obs-on-macos-new-code)): the turn is visible and has no jump. **Each file of the table is from the build with the anchor rule** (the release bundle of `54600910`, the fifth start of ["After the anchor change"](#after-the-anchor-change), with no VM and no build on the Mac). Each file has the name that the file of the first code had, and replaces it. A first set of recordings of the new code, from the fourth start, had 7 to 12 pictures with no new tick near each hit, at a time when a Windows VM was in use on the Mac; this set replaces it, and commit `5b26241c` has the first set. **Each video is a take that was selected for a regular frame beat. It is thus not the typical output:** the bullet "The frame beat" below has the typical shares. The frame beat is a part of the "no jump" decision of the owner. The first-code files of the case "shoulders up" stay, with `-first-code` in the name: they are the picture before the change. The first-code files of the other 5 cases are in the Git history.

The files are from the output page, not from OBS, on a gray background, at 1280 × 720. The camera is at `[1.3, 1.5, 1.1]` and looks at the head from the front and the left side of the character. That camera cuts the hands off when the arms are down. Thus the 3 tracked cases in which the arms are the subject have a camera that is farther away, at `[1.8, 1.45, 1.55]`, with the head and the hands in the picture.

| Case | Video | Video at half speed | Stills |
| --- | --- | --- | --- |
| At rest: the idle animation | [head-hit-idle.mp4](rigid-body-physics/slice-5/head-hit-idle.mp4) | [head-hit-idle-half-speed.mp4](rigid-body-physics/slice-5/head-hit-idle-half-speed.mp4) | [before](rigid-body-physics/slice-5/head-hit-idle-1-before.jpg), [contact](rigid-body-physics/slice-5/head-hit-idle-2-contact.jpg), [head back](rigid-body-physics/slice-5/head-hit-idle-3-head-back.jpg), [after](rigid-body-physics/slice-5/head-hit-idle-4-after.jpg) |
| Moves: the preset `controller` over 2 s | [head-hit-motion.mp4](rigid-body-physics/slice-5/head-hit-motion.mp4) | [head-hit-motion-half-speed.mp4](rigid-body-physics/slice-5/head-hit-motion-half-speed.mp4) | [before](rigid-body-physics/slice-5/head-hit-motion-1-before.jpg), [contact](rigid-body-physics/slice-5/head-hit-motion-2-contact.jpg), [head back](rigid-body-physics/slice-5/head-hit-motion-3-head-back.jpg), [after](rigid-body-physics/slice-5/head-hit-motion-4-after.jpg) |
| Tracked: slow motion (the feed mode `sway`) | [head-hit-tracked-sway.mp4](rigid-body-physics/slice-5/head-hit-tracked-sway.mp4) | [head-hit-tracked-sway-half-speed.mp4](rigid-body-physics/slice-5/head-hit-tracked-sway-half-speed.mp4) | [before](rigid-body-physics/slice-5/head-hit-tracked-sway-1-before.jpg), [contact](rigid-body-physics/slice-5/head-hit-tracked-sway-2-contact.jpg), [largest offset](rigid-body-physics/slice-5/head-hit-tracked-sway-3-largest.jpg), [in the fade](rigid-body-physics/slice-5/head-hit-tracked-sway-4-fade.jpg), [after](rigid-body-physics/slice-5/head-hit-tracked-sway-5-after.jpg) |
| Tracked: fast shoulders that turn up after the hit | [head-hit-tracked-shoulders-up.mp4](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up.mp4) | [head-hit-tracked-shoulders-up-half-speed.mp4](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-half-speed.mp4) | [before](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-1-before.jpg), [contact](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-2-contact.jpg), [head back](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-3-head-back.jpg), [30 ticks after the hit](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-4-arms-at-limit.jpg), [in the fade](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-5-fade.jpg), [after](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-6-after.jpg) |
| Tracked: fast shoulders that turn down after the hit | [head-hit-tracked-shoulders-down.mp4](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down.mp4) | [head-hit-tracked-shoulders-down-half-speed.mp4](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down-half-speed.mp4) | [before](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down-1-before.jpg), [contact](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down-2-contact.jpg), [largest offset](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down-3-largest.jpg), [in the fade](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down-4-fade.jpg), [after](rigid-body-physics/slice-5/head-hit-tracked-shoulders-down-5-after.jpg) |
| Tracking lost: the feed stops 0.41 s before the hit | [head-hit-tracked-lost.mp4](rigid-body-physics/slice-5/head-hit-tracked-lost.mp4) | [head-hit-tracked-lost-half-speed.mp4](rigid-body-physics/slice-5/head-hit-tracked-lost-half-speed.mp4) | [before](rigid-body-physics/slice-5/head-hit-tracked-lost-1-before.jpg), [contact](rigid-body-physics/slice-5/head-hit-tracked-lost-2-contact.jpg), [largest offset](rigid-body-physics/slice-5/head-hit-tracked-lost-3-largest.jpg), [weight change](rigid-body-physics/slice-5/head-hit-tracked-lost-4-weight-change.jpg), [in the fade](rigid-body-physics/slice-5/head-hit-tracked-lost-5-fade.jpg), [after](rigid-body-physics/slice-5/head-hit-tracked-lost-6-after.jpg) |
| **Before the change (first code):** fast shoulders that turn up after the hit, with the arms at their limit | [head-hit-tracked-shoulders-up-first-code.mp4](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-first-code.mp4) | [head-hit-tracked-shoulders-up-half-speed-first-code.mp4](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-half-speed-first-code.mp4) | [before](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-1-before-first-code.jpg), [contact](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-2-contact-first-code.jpg), [head back](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-3-head-back-first-code.jpg), [arms at the limit](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-4-arms-at-limit-first-code.jpg), [in the fade](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-5-fade-first-code.jpg), [after](rigid-body-physics/slice-5/head-hit-tracked-shoulders-up-6-after-first-code.jpg) |

The file name of the still "30 ticks after the hit" has the words `arms-at-limit` of the first code. With the new code no arm bone is at a limit in that picture (0.83° at most in the reaction).

Each tile of a sheet has a label: `t4` is the picture that shows the tick that is 4 ticks after the hit, and `t-2` is 2 ticks before it. In the sheets of the new recordings each tile shows the tick of its place in the row, and each sheet of 12 pictures in sequence shows 12 ticks in sequence. The one exception is the tile `t-31` in the rows with no hit of the sheet of the shoulders down, which is in the place of `t-32`.

![The idle case: 12 pictures in sequence, from 2 ticks before the hit to 9 ticks after it. The ball comes to the face, touches it, and goes away; the head leans back](rigid-body-physics/slice-5/zoom-idle.jpg)

![The motion case: 12 pictures in sequence, from 2 ticks before the hit to 9 ticks after it, with the arms near level. The ball touches the face and goes down in front of the character](rigid-body-physics/slice-5/zoom-motion.jpg)

A longer time, each third tick: [sheet-idle.jpg](rigid-body-physics/slice-5/sheet-idle.jpg), [sheet-motion.jpg](rigid-body-physics/slice-5/sheet-motion.jpg).

![Tracked, slow motion: 12 pictures in sequence, from 2 ticks before the hit to 9 ticks after it. The ball touches the face and goes away and down; the head goes back and up](rigid-body-physics/slice-5/zoom-tracked-sway.jpg)

![Fast shoulders that turn up after the hit, new code. Rows 1 and 2: each fourth tick, from 4 ticks before the hit to 40 ticks after it. The arms go from the sides out to the sides, straight. Rows 3 and 4: the same points of the shoulder motion one period earlier, with no hit. The arms are the same in the two pairs of rows](rigid-body-physics/slice-5/sheet-tracked-shoulders-up.jpg)

![Before the change (first code), the same case and the same rows. In rows 1 and 2 the arms go out farther than in rows 3 and 4, with the elbows bent](rigid-body-physics/slice-5/sheet-tracked-shoulders-up-first-code.jpg)

![New code, the same case: 12 pictures in sequence, from 30 to 41 ticks after the hit, the time of the fade. The arms are out to the sides and almost do not move](rigid-body-physics/slice-5/zoom-tracked-shoulders-up-fade.jpg)

![Fast shoulders that turn down after the hit, with the same rows. The arms come to the body as in the rows with no hit](rigid-body-physics/slice-5/sheet-tracked-shoulders-down.jpg)

![Tracking lost: each second tick, from 2 ticks before the hit to 44 ticks after it. The head goes back, and then the arms go up to the rest pose while the weight of the tracked bones goes to zero](rigid-body-physics/slice-5/sheet-tracked-lost.jpg)

More sheets: [each fourth tick of the slow motion](rigid-body-physics/slice-5/sheet-tracked-sway.jpg), and the 12 pictures in sequence at the contact for [the shoulders up](rigid-body-physics/slice-5/zoom-tracked-shoulders-up.jpg), [the shoulders down](rigid-body-physics/slice-5/zoom-tracked-shoulders-down.jpg), and [tracking lost](rigid-body-physics/slice-5/zoom-tracked-lost.jpg). Before the change, for the shoulders up: [the 12 pictures at the contact](rigid-body-physics/slice-5/zoom-tracked-shoulders-up-first-code.jpg) and [the 12 ticks of the fade](rigid-body-physics/slice-5/zoom-tracked-shoulders-up-fade-first-code.jpg), in which the arms go down from their limit in equal steps.

**The frame values of each video.** Each video has one launch of the 1 kg ball at Head at 8 m/s, with Reaction 1. The frame values are those of the launch that the video shows, also for the idle case and the motion case (the first-code videos of these 2 cases had none). The app accepts one renderer client for an output, so the frame tap cannot run with the page. A variant of the page script, which is not in the repository, recorded each frame that the page received. [media-run-4.txt](rigid-body-physics/slice-5/media-run-4.txt) has the method, the offsets of each tick, the pictures of each file, and the recordings that are not used. "Tick 4" is 4 ticks after the hit.

| Case | Neck | Head | Arm bones, chest, and spine | Each offset below 1° from | Largest change in one tick; from tick 30 | Length | Pictures in a second, and gaps of more than 25 ms | Pictures with no new tick; with 2 new ticks | Takes made | 1-minute load average |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| At rest: the idle animation | 21.01° | 18.85° | Chest 1.89°, spine 0.93°, lower arms 0.68°, upper arms 0.47°, hands 0.18° | tick 20 | 6.33°; 0.04° | 41 ticks | 60.0; no gap | 0; 0 | 1 | 6.6 to 6.8 |
| Moves: the preset over 2 s | 21.11° | 18.96° | Chest 1.89°, upper arms 1.01°, spine 0.92°, lower arms 0.89°, hands 0.48° | tick 20 | 6.35°; 0.04° | 41 ticks | 58.7; 4 gaps of 33 ms to 67 ms, one of them 26 pictures after the hit | 0; 1 (the picture after that gap) | 6, none regular | 6.9 to 7.1 |
| Slow motion (`sway`) | 20.74° | 18.96° | Chest 1.68°, lower arms 0.81°, spine 0.79°, upper arms 0.60°, hands 0.45° | tick 20 | 6.27°; 0.04° | 41 ticks | 60.0; no gap | 0; 0 | 1 | 6.9 to 7.2 |
| Fast shoulders, up after the hit | 20.85° | 18.80° | Chest 1.67°, upper arms 0.83°, spine 0.81°, hands 0.60°, lower arms 0.52° | tick 19 | 6.26°; 0.18° | 40 ticks | 60.0; no gap | 2 (pictures −5 and 28 from the hit picture); 2 (pictures −6 and 27) | 6, none regular | 6.9 to 7.0 |
| Fast shoulders, down after the hit | 21.03° | 18.90° | Chest 1.88°, lower arms 1.11°, spine 0.94°, upper arms 0.81°, hands 0.63° | tick 21 | 6.34°; 0.23° | 41 ticks | 60.0; no gap | 0; 0 | 2 | 7.2 to 7.7 |
| Tracking lost | 20.69° | 18.45° | Upper arms 1.96°, chest 1.46°, spine 0.71°, lower arms 0.65°, hands 0.36° | tick 28 | 6.16°; 0.16° | 42 ticks | 60.0; no gap | 0; 0 | 1 | 7.4 to 7.5 |
| Before the change (first code): fast shoulders, up after the hit | 22.23° | 19.65° | Hands 45.0° (their limit, 22 to 30 ticks after the hit), lower arms 45.0° (their limit, 24 to 30 ticks after it), upper arms 31.33°, chest 4.12°, spine 1.64° | tick 42 | 6.60°; 3.87° | 42 ticks | 60.0; no gap | 0; 0 | see media-run-3.txt | 6.0 to 6.1 |

- **The shoulders-up video is at the same point of the shoulder motion as the first-code video.** The left shoulder was 19.51° down at the hit and 19.49° up 30 ticks later (first code: 19.24° down and 18.84° up). The shoulder turned at 73° in a second as a mean of the reaction (first code: 79°). In the video with the shoulders down after the hit, the shoulder was 19.49° up at the hit and 19.40° down 30 ticks later.
- **With the new code no arm bone has more than 1.96° in a video**, and that value is the case of the lost source (2.03° with the first code). With the fast shoulders the arm bones have 0.83° and 1.11° at most, against 45.0° and 5.35° with the first code. The chest in the shoulders-down case has 1.88° against 11.84°. The videos of the slow motion and of the lost source have the numbers of the first-code videos (neck 20.74° and 20.69° in the two codes).
- Each video had 1 reaction. Each frame of a reaction had 1 tick, a frame had the tick after the last offset, and no value was not finite. The hit came 24 or 25 ticks after the launch. Before and after each recording the probe gave `ready`, 1 prop, 17 character bodies, and 0 resets, and the graph had no error.
- The lengths are 40 or 41 ticks in 5 videos and 42 ticks in the video of the lost source. The helper of the gate scripts reads 42 ticks or more as the time limit. These recordings do not show which rule ended a reaction.
- **The frame beat. Each video is a take that was selected, so it is not the typical output.** The column "Pictures with no new tick; with 2 new ticks" counts the pictures from 12 pictures before the hit picture to 50 pictures after it (63 pictures). A picture with no new tick shows the tick of the picture before it. A picture with 2 new ticks shows the change of 2 ticks as one step. A take is regular when that window has no such picture and no gap of more than 25 ms. For each case, takes were made until one was regular, 6 at most; if none was regular, the take with the fewest such pictures is used.
  - 4 of the 6 videos are regular takes. The shoulders-up video and the motion video are the best of 6 takes; their pictures that are not regular are in the table. In the shoulders-up video, each picture from 4 pictures before the hit picture to 26 pictures after it shows 1 new tick.
  - Takes made, and the take that is used: 6 for the shoulders up (8, 6, 6, 4, 3, and 2 pictures with no new tick in the window; take 6 is used), 2 for the shoulders down (1 and 0; take 2 is used), 1 each for the lost source, the slow motion, and the idle case (0; take 1 is used), and 6 for the motion case (1, 0, 0, 0, 0, 0 with no new tick; 2, 1, 3, 3, 7, and 8 with 2 new ticks, each after a gap but for one picture of the first take; take 2 is used). The 6 takes of the shoulders up were the first after the page start, and the picture rate of the page went from 51.3 to 60.0 pictures in a second in them. A seventh take was not made, because the limit was 6.
  - **The typical share in this start:** 108 of the 4408 pictures of the 17 takes (2.5%) showed no new tick. The first 5 takes had 96 of them (7.7% of their pictures); the 12 later takes had 12 of 3157 pictures (0.4%). The 6 motion takes, which were the last, had 54.9 to 59.3 pictures in a second and 3 to 23 gaps in a take.
  - **These pictures come from the page and its recording, not from the session.** The session gave the page 6595 frames for 6599 ticks in the 17 takes; 4 frames had more than 1 tick and 1 frame had no new tick. In the first set of recordings, with the VM in use, 11% to 18% of the frames of the session had no new tick, and each video had 7 to 12 such pictures in the window. The page is headless Chrome with a screencast. The cause of its lower picture rate in the first takes and in the last takes is unknown. The beat of OBS was not measured.
- **The avatar configuration.** In the 4 tracked recordings the avatar entity had no `animation` object, each of the 11 tracked bones was in the space `raw`, and the pictures show the arms down, as the feed sends them. That is the configuration of the tracked cases of "After the anchor change", which have 20 launches spread over the shoulder motion. In the tracked runs of the first code in ["A character with a VMC tracking source"](#a-character-with-a-vmc-tracking-source) the entity had an `animation` object, and the arms were up ([the picture of the 2 configurations](rigid-body-physics/slice-5/tracked-arm-space.jpg)). No video has that configuration. The idle recording and the motion recording had no tracking source. In the idle recording the entity had no `animation` object; the pose preset of the motion recording makes one.
- **The takes that are not used** have the frame values of the videos: in the 5 other takes of the shoulders up, the upper arms had 0.76° to 0.91°, the hands 0.59° to 0.63°, and the lower arms 0.51° to 0.53°. [media-run-4.txt](rigid-body-physics/slice-5/media-run-4.txt) has each take, and the numbers of the first set of recordings.
- **The rough measure of the change in the pictures** ([picture-change.txt](rigid-body-physics/slice-5/picture-change.txt)) is a measure of the first-code recordings of the idle case and the motion case, and its picture numbers are those of these recordings. It was not made again.

What the pictures show, as the person who made them sees it. This is a description. It is not the decision of R24.

- **Idle case.** The ball comes from the front of the character, which is the left of the picture. In the pictures of ticks 0 and 1 the ball is at the face, and the picture of the ball covers a part of the face. In the next 3 to 5 pictures the ball goes away and the head leans back, away from the ball. The head then comes back. In the still of 0.8 s after the contact the head is upright again.
- **Motion case.** The arms are level until about 15 ticks before the hit, and then they go down toward the preset through the rest of the recording. The ball and the head do the same as in the idle case while the arms move. After the contact the ball goes down in front of the character, and from 6 to 12 ticks after the hit the picture of the ball is in front of the arm at the left of the picture. No arm bone has more than 1.01° in the frames. In this video the hit came about 15 ticks after the arms started to move. In the gate case "the preset over 2 s" the hit came 61 ticks after the start of the arm motion, so the 1.01° of this video is not the number of that case (0.82° there). The speed of the arms at the hit was not measured for this recording.
- **The ball is in the face at the contact.** The body of the head is a sphere that is smaller than the hair and the face (a limit of slice 3), so the picture of the ball covers a part of the face in the pictures of the contact.
- **Slow motion.** The spine, the head, and the arms move slowly through the whole video. The ball touches the face in the pictures of ticks 0 and 1 and then goes away and down. The head goes back and up in the next 3 to 6 pictures. The head moves most in the 4 ticks after the contact (6.27° in one tick at most in the frames). The end of the reaction does not show as a step (0.04° in one tick from tick 30). The arms hang at the sides; the camera of this case cuts the hands off.
- **Fast shoulders that turn up after the hit, new code.**
  - At the hit the shoulders are down and the arms hang at the sides. The ball touches the face, and the head goes back a little in the next 4 pictures.
  - From about 12 ticks after the hit to 30 ticks after it the arms go out to the sides. This is the tracked motion: the rows with no hit, one period earlier, show the arms at the same places at the same points, and the arms are straight in the two pairs of rows.
  - In the 12 pictures from 30 to 41 ticks after the hit the arms are out to the sides and almost do not move; the shoulders are at the end of their turn. The pictures show no step at the end of the reaction (0.18° in one tick at most from tick 30).
  - To the person who made the pictures, the head is the only part that moves because of the hit. The arms show the tracked motion only.
- **The same case before the change (first code).** From about 8 ticks after the hit the arms went out to the sides, farther than the tracked motion at the same point one period earlier. From 20 to 32 ticks after the hit the upper arms were far from the body, the elbows were bent, the shoulders of the hood were high and wide, and the hands were at their limit of 45°. In the fade the arms went down to the tracked pose in 12 equal steps (3.87° in one tick at most). The pictures in sequence showed no jump from one picture to the next, but the motion of the arms was the largest motion in the video, and it looked like a fast swing of the two arms, not like the result of a ball that touched the head. The new pictures do not show this swing.
- **Fast shoulders that turn down after the hit.** At the hit the shoulders are up and the arms are out to the sides. The head goes back as in the other cases. The arms come to the body in the next ticks, as they do in the rows with no hit. The pictures of each fourth tick show no clear difference from the rows with no hit.
- **Tracking lost.** The feed stops 0.41 s before the hit, and the character holds its last pose, with the arms down. The ball touches the face, and the head goes back and comes back. From about 8 ticks after the hit the arms go up from the sides, and about 20 ticks after the hit the character is in its rest pose, with the arms level. It stays there. This motion of the arms is not the reaction: it is the rule of the app for a source with no new sample. The weight of the tracked bones is 1 until 6 ticks after the hit, and no bone is tracked from 22 ticks after it. The arm bones have an offset of 1.96° at most. The video shows the two motions together: the head comes back from the hit while the arms go up, and the arms are the larger motion. This is as in the first-code video.
- **Not in these pictures:** OBS, the avatar configuration with the `animation` object and a tracking source, a shoulder motion at a different rate or angle, and the rough measure of the change in the pictures.

### Gate item 3: a run of 5 minutes

Raw output: [gate-3-five-minutes.txt](rigid-body-physics/slice-5/gate-3-five-minutes.txt).

**The numbers of this part are from the first code, in a debug build.** The run of the new code, in a release bundle, is in ["After the anchor change"](#after-the-anchor-change).

Catboy with the idle animation, one ball, and one launch at the head each 2 s (150 launches in 298 s). The frame tap ran for 312 s. The 1-minute load average was 9.3 at the start and 8.0 at the end.

- **Launches:** 150 went out, and each returned `ok`. The graph had no error at the end.
- **Reactions:** 150 started and 150 ended. Between 2 reactions the frames had no offset for 76 to 83 ticks.
- **Finite and stable:** no value of an offset or of the ball was not finite in the 17143 frames with different ticks. At the end the probe showed `ready`, 0 resets, and no character in `reacting`. Each of the 597 probe calls showed `ready` and 0 resets.
- **Size:** the largest offset of each reaction was on the neck, 19.76° to 21.12°. Each offset was below 1° after 18 to 24 ticks. The largest change was 6.35° in one tick and 12.0° in one frame.
- **Ends:** each reaction ended. The tap gives a length of 41 ticks for 121 reactions, 40 for 18, 42 for 10, and 45 for 1. The values 40 and 42 are inside the error of 1 tick of the method: each of the 18 had a frame with 2 ticks after its last offset, and for 9 of the 10 the first offset came in a frame with 2 ticks with the value of one step (5.1°), so their hit tick is 1 tick early. Thus the length was 41 ticks, which is the length of the end rule in the session test, for 148 reactions within that error. The method cannot separate the end rule from the time limit more exactly here. One reaction had 42 ticks, and the reaction of 45 ticks had a frame with 8 ticks, in which the stage drops ticks (V9).
- **Session time:** the tap has 18721 ticks for its 312 s, which is 60.0 ticks in a second. 5 frames had more than 4 ticks, and the largest had 8. The tap received 18657 frames: 1514 of them had the tick of the frame before them, and 1578 ticks had no frame of their own.
- **Stage time** (`stageMs` of 2 probe calls in a second; debug build, 1 character, 1 prop):

| Part of the run | Probe calls | Mean of `stageMs.mean` | Range of `stageMs.mean` | Calls with `stageMs.max` above 2 ms | Largest `stageMs.max` |
| --- | --- | --- | --- | --- | --- |
| First minute | 120 | 0.718 ms | 0.42 ms to 1.62 ms | 27 | 40 ms |
| Minutes 2 to 4 | 357 | 0.726 ms | 0.43 ms to 1.80 ms | 67 | 53 ms |
| Last minute | 120 | 0.712 ms | 0.43 ms to 1.67 ms | 32 | 37 ms |

- The stage time of the last minute is equal to that of the first minute. `stageMs.max` was 1 ms or 2 ms in 471 of the 597 calls. 6 single frames had 25 ms to 53 ms (3 in the first minute, 2 in minutes 2 to 4, 1 in the last minute). This run did not record the times of the probe calls against the launches, so it is unknown if these frames are frames of a hit.
- **The editor minimized:** not run on macOS. A window cannot be minimized while the screen is locked. Related result, which is not this check: the lid was closed for the whole run, and the session kept 60 ticks in a second. A second related result is the run with the app hidden, below.

#### The reaction while the app is hidden

Raw output: [gate-3-hidden.txt](rigid-body-physics/slice-5/gate-3-hidden.txt). This is a related result for "the editor minimized". It is not that check: a hidden app is not a minimized window.

**This run has the first code.** The run of the new code, with the same script, is in ["After the anchor change"](#after-the-anchor-change): 90 of 90 reactions ran while the app was hidden.

The app was the release bundle of "Release bundle on macOS" (`670c0d20`, the separate identity). The lid was closed, the display was asleep, and the screen was locked. System Events counted 0 windows of the app before part 1; the count was not read again. The scene was Catboy with the idle animation and one ball of 1 kg, with one launch at the head at 8 m/s each 2 s. The run had three parts. In the second part, System Events hid the app (`visible` false at the start and at the end of the part). The 1-minute load average went from 5.4 at the start of the run to 9.1 at the end of the second part.

| Part | Time of the tap | Launches | Reactions started and ended | Neck | Head | Below 1° after | Largest change in one tick | Ticks in a second | Frames with more than 4 ticks | Mean of `stageMs.mean` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1: `visible` true | 68 s | 30 | 30 and 30 | 19.76° to 21.15° | 17.03° to 19.16° | 18 to 21 ticks | 6.36° | 60.0 | 0 (the largest frame had 4 ticks) | 0.62 ms |
| 2: `visible` false | 188 s | 90 | 90 and 90 | 21.01° to 21.14° | 18.85° to 19.15° | 20 to 22 ticks | 6.35° | 60.0 | 5 (20, 5, 8, 9, and 5 ticks) | 0.51 ms |
| 3: `visible` true again | 28 s | 10 | 10 and 10 | 21.02° to 21.15° | 18.87° to 19.16° | 20 ticks | 6.36° | 60.1 | 0 (the largest frame had 2 ticks) | 0.48 ms |

- **The reaction continued while the app was hidden.** Each of the 90 launches returned `ok` and gave one reaction, and each reaction ended. The offsets are those of the app that is not hidden. No value was not finite. Each of the 360 probe calls showed `ready` and 0 resets.
- **The session rate did not change:** 60.0 ticks in a second in each part. The tap received 59.8 frames in a second in part 2 (59.9 in part 1), and 82 of the 11281 ticks had no frame of their own.
- **Frames with more than 4 ticks** came only in part 2: 5 frames in 188 s, and the largest had 20 ticks (0.33 s). The run of 5 minutes above, with the app not hidden, also had 5 such frames, in 312 s, and its largest had 8 ticks. The load average was higher in part 2 than in part 1. This run cannot tell if the hidden state has a part in these frames. The cause is unknown.
- One reaction of part 2 had 44 ticks. It had a frame with 5 ticks, in which the stage drops ticks (V9). The other reactions had 39 to 42 ticks.
- In part 1, 2 of the 30 reactions show 19.76° and 19.87° as the largest value of the neck, because no frame had the tick of the largest offset (see "Release bundle on macOS"). The other 28 reactions had 21.01° to 21.15° for the neck and 18.87° to 19.16° for the head.
- After the run the app was stopped, and the record files of the library of the owner had the same sha256 as before.

### Gate item 4: the stage time with 2 characters that react

Raw output: [gate-4-stage-time.txt](rigid-body-physics/slice-5/gate-4-stage-time.txt), [gate-4-by-launch.txt](rigid-body-physics/slice-5/gate-4-by-launch.txt).

**The numbers of this part are from the first code, in a debug build.** The runs of release bundles, with the two codes in turn, are in ["After the anchor change"](#after-the-anchor-change).

Two Catboys with the idle animation at x = −0.6 and x = 0.6 (34 bodies). One graph launched one ball at the head of each in the same frame, each 2 s. The states with 16 props have 14 more Dynamic boxes of 0.3 m at rest on the floor. Each state ran for 120 s with 4 probe calls in a second (480 calls). This is app timing in a debug build, in the session worker of the WebView. The 1-minute load average was 6.3 to 7.4. OBS timing: not measured.

| State | Mean of `stageMs.mean` | Range of `stageMs.mean` | Most frequent `stageMs.max` | Calls with `stageMs.max` above 4 ms | Largest `stageMs.max` |
| --- | --- | --- | --- | --- | --- |
| Calm, 2 props | 0.79 ms | 0.52 ms to 1.67 ms | 2 ms (307 calls) | 40 | 19 ms |
| Launch each 2 s, 2 props | 1.03 ms (1.06 ms in the 160 calls that list the 2 characters) | 0.58 ms to 2.73 ms | 2 ms or 3 ms (302 calls) | 101 | 85 ms |
| Calm, 16 props | 1.07 ms | 0.67 ms to 1.92 ms | 2 ms (318 calls) | 38 | 18 ms |
| Launch each 2 s, 16 props | 1.42 ms (1.44 ms in the 159 calls that list the 2 characters) | 0.90 ms to 5.82 ms | 3 ms (214 calls) | 84 | 41 ms |

- In each launch state, each character had 60 reactions, and each ended. The largest offset was 19.76° to 21.15°. `resets` was 0 and the engine was `ready` in each call.
- A probe window has 60 frames, and a reaction has about 41, so each window with a reaction also has calm frames. The file by launch has 3 kinds of windows for the 60 launches of each state:

| Window | 2 props | 16 props |
| --- | --- | --- |
| No frame of a reaction (the call before the launch): mean of `stageMs.mean`; median of `stageMs.max` | 0.82 ms; 2 ms | 1.22 ms; 2 ms |
| The whole reaction and about 19 calm frames: mean of `stageMs.mean` | 1.23 ms | 1.64 ms |
| Estimate for the frames of a reaction only, from the 2 rows above | 1.42 ms | 1.83 ms |
| The 3 calls after the hit, which have the frame of the hit: median of the largest `stageMs.max` | 4 ms | 4 ms |
| Launches with that value at 2 ms or less; above 4 ms | 8 of 60; 21 of 60 | 0 of 60; 12 of 60 |

- **Against the budget proposal of 2 ms:** the mean stage time of 2 characters that react is below it: about 1.4 ms with 2 props and 1.8 ms with 16 props, as an estimate, in this debug build with the Mac under load. The largest frame of the second with a hit is above it for most launches: 3 ms or 4 ms, and more than 4 ms for 21 and 12 of 60 launches. The budget proposal does not say if it is for the mean or for each frame.
- **The cost of the reaction:** about 0.6 ms for a frame in which 2 characters react (1.42 ms against 0.82 ms, and 1.83 ms against 1.22 ms).
- **Calm characters that can react:** 1.07 ms with 16 props, against the budget proposal of 1 ms for 16 props and 2 calm characters. The slice 4 evidence has 0.97 ms to 1.12 ms for 2 characters, one of which moves, and 16 props at rest. The two values are near each other, but the two scenes are not the same, so the added cost for a calm character that can react is not isolated.
- **Slow single frames:** values of 9 ms to 85 ms occurred in each state, also in windows without a reaction (up to 26 ms). The cause is unknown; other work used the Mac. The taps had 5 to 11 frames with more than 4 ticks in each state (the largest had 24 ticks in a calm state and 59 ticks in the launch state with 16 props).
- **In Node** (the session check of the contract): 0.21 ms mean for 2 characters in a reaction and 0.13 ms for 2 calm characters. The time in a release bundle of the app is in "Release bundle on macOS".
- The tap gives lengths of 40 to 42 ticks, except for 5 reactions of each character with 43 to 47 ticks. These 5 were not examined. As in item 3, most of the values 40 and 42 have a frame with 2 ticks at the start or at the end.

### Release bundle on macOS

The bundle was made with `tauri build --bundles app` and the configuration `{"identifier":"com.oshi-connect.opensekai.physicsqa"}`, from `670c0d20`. It has the content security policy of `tauri.conf.json`, and the WebView loads the application from the bundle, not from a development server. A release build needs the symbol strip of Cargo off: the script `build:mac` of the repository and the release workflow set `CARGO_PROFILE_RELEASE_STRIP=none`. Without it, the build stops with the error E0463 for each macro crate. The bundle of this check was built with `CARGO_PROFILE_RELEASE_STRIP=false`, which has the same effect.

- **The engine loads.** With Catboy and one Dynamic ball in the scene, the probe gave `ready`, `loadMs` 433, 1 prop, 17 character bodies, and 0 resets. The load average was 7.0. The development build had 172 ms to 182 ms.
- **A launch at the head** (1 kg, 8 m/s, Reaction 1), [rest pose](rigid-body-physics/slice-5/release-gate-2-rest.txt) and [idle animation](rigid-body-physics/slice-5/release-gate-2-idle.txt), 11 launches: the hit came 25 or 26 ticks after the launch, the largest offset in a frame was 19.85° to 21.14° for the neck and 17.10° to 19.16° for the head, each offset was below 1° after 19 to 21 ticks, the largest change in one tick was 6.35°, and each reaction had 40 to 42 ticks. In 2 of the 6 launches in the rest pose, no frame had the tick of the largest offset: the frames go from the tick before it to the tick after it. The largest value in a frame was then 19.85° for the neck, which is the value of that later tick in each launch, and 17.10° for the head. In the 9 launches with a frame at the tick of the largest offset, the neck turned 21.01° to 21.14° and the head 18.85° to 19.16°. In the rest pose, the largest offset of each tick that has a frame is equal to the value of the debug build at that tick (5.09°, 11.44°, 17.09°, 21.11°, 19.85°, 17.22°, and each later value). With the idle animation, the debug build gave 21.01° to 21.15° for the neck and 18.85° to 19.15° for the head.
- **The stage time** with 2 Catboys and one launch at each head in the same frame each 2 s, 60 s for each state, 240 probe calls for each state, load average 7.9 to 9.7, 1 ms clock ([raw output](rigid-body-physics/slice-5/release-gate-4-stage-time.txt)):

| State | Mean of the probe means | Mean while both characters react | Largest frame |
| --- | --- | --- | --- |
| Calm, 2 props | 0.60 ms | — | 24 ms |
| Launches, 2 props | 0.83 ms | 0.86 ms | 23 ms |
| Calm, 16 props | 0.86 ms | — | 21 ms |
| Launches, 16 props | 1.06 ms | 1.08 ms | 20 ms |

In this run the mean with 2 characters in a reaction is below the budget proposal of 2 ms, and the mean of a calm scene with 16 props is below the proposal of 1 ms. **Later runs did not give these low values again.** In 3 more runs of a first-code bundle and 6 runs of a new-code bundle, the calm scene with 16 props had 1.15 ms to 1.37 ms (["After the anchor change"](#after-the-anchor-change)). The condition that made this one run faster is not known. Single frames of 9 ms to 24 ms came in each state, as in the debug build, and their cause is unknown. The budgets stay proposals.

Not run with this release bundle of the first code: the 5-minute run, a character in motion other than the idle animation and the tracked cases, the Inspector, OBS, and Windows. The release bundle of the new code ran the 5-minute run and the cases with a character in motion (["After the anchor change"](#after-the-anchor-change)).

### A launch from the floor at the side

Raw output: [side-launch.txt](rigid-body-physics/slice-5/side-launch.txt). The fifth pass of [the check on Windows](rigid-body-physics/slice-5/ui-check-windows.md#fifth-pass-a-gizmo-drag-a-key-event-and-obs-in-the-vm) found that a ball that starts on the floor 0.5 m to the side of the character does not get to its target and starts no reaction (its finding 7). That pass could not tell which body the ball touched. This run did the same launches on macOS (the release bundle of `670c0d20`, the separate identity, Catboy in its rest pose, the ball of 1 kg at `[-0.5, 0.1, 0]`, 8 m/s, Reaction 1, load average 5.1 to 6.5) and compared the place of the ball at the contact with the rest bodies of Catboy.

| Target | Launches | Place of the ball at the first frame off its arc | Nearest body, and the distance from the ball to its surface | Reaction |
| --- | --- | --- | --- | --- |
| Head | 2 | `[-0.260, 0.912, -0.014]`, 7 ticks after the launch | The hips, 0.010 m. Then the upper leg (0.036 m) and the spine (0.053 m) | None |
| Chest | 2 | `[-0.237, 0.781, -0.004]`, 6 ticks after the launch | The upper leg, 0.001 m inside. Then the hips (0.056 m) | None |
| Hips | 2 | `[-0.308, 0.571, 0.012]` in one launch, and one tick later in the other. The frame before had `[-0.254, 0.550, 0.005]` | The upper leg (0.072 m in the frame after the contact). The frame before the contact is 0.02 m from its surface | None |
| Head, from `[0, 0.1, 2.5]` in front (control) | 1 | `[0, 1.547, 0.184]`, 25 ticks after the launch | The head, 0.000 m | One reaction: neck 19.85° in a frame after the largest tick, 41 ticks, end rule |

- **The ball touched the hips or an upper leg before it got to its target.** The hips body of Catboy is a capsule of radius 0.112 m across the body at a height of 0.97 m, and each upper leg is a capsule of radius 0.054 m. A ball of radius 0.1 m that goes up from the floor at the side meets them 0.24 m to 0.31 m from the centre line. The hips and the legs are not reacting bodies (V1), so no reaction is the result that the contract gives. No launch from the side touched a reacting body in this run.
- **The Launch Prop node does not look for a body in the path** (slice 4: the target is the centre of the body of the bone, and the path is an arc from the saved place). The closest that the ball came to the centre of its target was 0.73 m (Head), 0.47 m (Chest), and 0.49 m (Hips). [The handbook](../handbook/blueprints.md) now has this limit.
- The numbers agree with the fifth pass on Windows (a change of direction 0.26 m to 0.28 m to the side, at 0.82 m to 1.00 m for Head and 0.55 m to 0.59 m for Hips).
- Not examined: a launch from the side that starts above the height of the hips, and a contact of the ball with an arm from the side.

### A hit from behind

The third pass on Windows found that a launch at the head from behind gave a smaller offset than a launch from the front (neck 7.92° against 21.11° on Catboy). A trace of the bodies in Node, with the VRM 1 rig of the session tests and the code of `ef80ae47`, shows the cause for that rig. The ball hits the head body in both cases, and the impulse of the reaction is the same (4 parts of 0.5 m/s). The offsets are local rotations, and the offsets of the neck and of the head have opposite directions:

| Launch | Neck offset | Head offset | Rotation of the head body in the world | Move of the head body |
| --- | --- | --- | --- | --- |
| From the front | 20.3° | 16.3° | 4.0° back | 2.9 cm back |
| From behind | 14.3° | 7.7° | 8.1° forward | 2.1 cm forward |
| From the left side | 20.0° | 16.3° | not read | not read |

The head bone is in front of the neck bone, so the chain is not the same in the two directions. The largest offset angle is thus not a measure of how far the head moves: from the front the head moves back and stays almost upright, and from behind it moves less and nods more. This trace was not made with the sizes of Catboy, and the look of a hit from behind was not recorded.

### Edge cases in the running app, new code

Raw output: [edge-cases-anchor.txt](rigid-body-physics/slice-5/edge-cases-anchor.txt). Date: 2026-12-23, 16:14 to 16:37 UTC. The app was a release bundle of `54600910` with the separate identity. The lid was closed and the screen was locked. This is a function check: it has no timing result, no OBS, and no Inspector. The web content process of the app had the scheduler priority 4, as in the other runs of this day. The load average was 5.1 to 8.6. `physics_probe` showed `ready`, 0 resets, and no error in each call, and the app wrote no line to its output.

The scene was the scene of gate item 2: Catboy at the origin in its rest pose, one ball of 1 kg, and Launch Prop at Head with 8 m/s, Reaction 1. A launch with no change ("the normal values") gave the values of gate item 2 in each of its 16 runs: neck 21.11°, head 18.96°, 6.35° in one tick at most, each offset below 1° after 20 ticks, and the end rule.

**A change during a reaction (R17, R15).** One MCP session sent the launch and, 520 ms after the answer, the change. The change came 7 or 8 ticks after the first offset, and the last frame before the change had 11.79° or 14.40° on the neck. Each case has 3 runs, from 3 tries.

| Change during the reaction | Frames after the change | Probe after the change | Next launch |
| --- | --- | --- | --- |
| Collide off | No offset in the first frame after the change and in the 375 or 376 frames after it | `reacting` empty, 0 character bodies | Collide on: the normal values |
| Character hidden | No offset (374 or 375 frames) | `reacting` empty, 0 character bodies | Visible again: the normal values |
| Teleport from `[0, 0, 0]` to `[3, 0, 0]` | No offset (374 to 378 frames). The first frame has the character at the new place | `reacting` empty, 17 character bodies | At the new place: the normal values, 3 of 3 |
| Scene replace with the same scene | No offset (473 to 475 frames). The ball is at its saved place | `reacting` empty, `ready`, 0 resets | The normal values |
| Model change (Catboy to the VRM 1 sample avatar) | No offset (375 or 377 frames) | `reacting` empty, 17 character bodies | Catboy again: the normal values |
| Reaction set to 0 | The offsets go to zero in 11 frames: 14.40° → 10.81°, 7.93°, 5.73°, 4.10°, 2.89°, 2.00°, 1.35°, 0.87°, 0.53°, 0.28°, 0.12°, 0. The largest change in one tick was 3.60° | `reacting` has the character 61 ms after the change and is empty 370 ms after it | Reaction 1 again: the normal values. A launch with Reaction 0: no offset in each frame |

- The product has no command for a world reset. A reset comes only from a value that is not finite. A scene replace makes a new world, and that is the case that ran.
- In the 5 cases that make the character calm at once, the shown offset goes from 11.79° or 14.40° to zero in one frame. This is the rule of R17. It is more than the 8° in one tick of R13, which is the rule for a reaction that continues. A hidden character, a teleport, a model change, and a scene replace change the picture at that frame for a different reason. With Collide off, the head goes back in one frame.

**A second avatar model.** The VRM 1 sample avatar of the library, 3 launches at Head: neck 25.39°, head 22.86°, chest 1.79°, 7.95° in one tick at most, each offset below 1° after 20 ticks, and the end rule, in each launch.

**A prop of 1000 kg (R28).**

- At 30 m/s at the head, 3 launches: each value was finite, the probe had 0 resets, no bone was above its limit of R13, the largest change in one tick was 1.13°, and the end rule ended each reaction. This agrees with R28. The reaction was small: head 4.24°, neck 2.60°, and each other bone 0.09° at most.
- One factor at a time, 1 launch each: 1 kg at 30 m/s gave neck 20.16° and head 17.36°. 10 kg, 100 kg, and 1000 kg at 8 m/s each gave the values of 1 kg (21.11° and 18.96°). Thus only 1000 kg together with 30 m/s gave the small reaction in these launches. [The trace of the hit impulse](#the-trace-of-the-hit-impulse-in-node-new-code) gives the cause: the hit body was the neck, not the head, and the mass of the prop is not a factor.
- At rest: a box of 1000 kg from 1 cm above the head (2 runs), a box from 1 cm above the left arm (1 run), and a sphere on the top of the head (1 run) started no reaction. `reacting` was empty in 22 of 22 probe calls, and no frame had an offset in 11.3 s. Each prop stayed where it came to rest.
- From 10 cm above the head (1 run), the same box started a reaction: head 29.72°, neck 29.29°, chest 8.90°, 8.00° in one tick, the time limit ended it, no bone was above its limit, and each value was finite. The box was on the head 3 s after the patch and on the floor 4 s after it.

**A character scale that is not 1.** 3 launches at Head for each scale. The ball touched the head body of the scaled character each time.

| Scale | Neck | Head | Largest change in one tick | Each offset below 1° after | End | Speed of the ball at the hit |
| --- | --- | --- | --- | --- | --- | --- |
| 0.5 | 30.00° (its limit) | 29.55° | 8.00° (the limit) | 22 ticks | Time limit | 6.76 m/s |
| 1 | 21.11° | 18.96° | 6.35° | 20 ticks | End rule | 5.98 m/s |
| 1.5 | 4.08° | 3.88° | 1.12° | 13 ticks | End rule | 4.52 m/s |

The size of the reaction changes much with the scale. A second run with other prop masses, at 17:12 to 17:16 UTC with the same bundle and 1 launch for each row, shows 2 effects. Raw output: [edge-scale-mass-anchor.txt](rigid-body-physics/slice-5/edge-scale-mass-anchor.txt).

| Scale | Mass of the prop | Neck | Head | Speed of the ball at the hit |
| --- | --- | --- | --- | --- |
| 0.5 | 0.1 kg | 30.00° (its limit) | 29.55° | 6.76 m/s |
| 0.5 | 1 kg | 30.00° (its limit) | 29.55° | 6.76 m/s |
| 1 | 0.1 kg | 2.72° | 2.60° | 5.98 m/s |
| 1 | 0.3 kg | 8.04° | 7.63° | 5.98 m/s |
| 1 | 1 kg | 21.11° | 18.96° | 5.98 m/s |
| 1.5 | 1 kg | 4.08° | 3.88° | 4.52 m/s |
| 1.5 | 10 kg | 15.23° | 13.99° | 4.52 m/s |
| 1.5 | 100 kg | 15.23° | 13.99° | 4.52 m/s |

- **The mass at which a hit is at its maximum changes with the scale.** The impulse of a hit has the limit `mass × REACTION_SPEED_MAX` (R9), where the mass is that of the hit body, and a body gets its mass from its volume (slice 3 R4). At scale 1 a ball of 1 kg is at the maximum (10 kg, 100 kg, and 1000 kg gave the same values), and 0.3 kg is below it. At scale 1.5 a ball of 1 kg is below the maximum, and 10 kg and 100 kg are at it. At scale 0.5 a ball of 0.1 kg already gives the limit of 30°. Thus the 4.1° at scale 1.5 is the reaction to a ball that is light for a large character. The lower speed of the ball at the higher head is a part of it.
- **The maximum also changes with the scale:** 15.2° on the neck at scale 1.5, 21.1° at scale 1, and the limit of 30° at scale 0.5. `REACTION_SPEED_MAX` is the same speed for each scale. [The trace of the hit impulse](#the-trace-of-the-hit-impulse-in-node-new-code) gives the relation.

The contract has no rule for the size of the reaction at a different scale. Its stage proof has one value, in Node on the test rig: neck 16.6° at scale 1.3. Each launch was finite, with 0 resets.

**Not run in this part:** a world reset from a value that is not finite, a tracked character in these cases, 2 characters, OBS, and the Inspector.

### The trace of the hit impulse in Node, new code

A function trace in Node with the real engine adapter and the real stage, on the test rig of the integration test, at 1 step for each frame. It is not a timing check. It records the contacts, the commands of the stage, and the offsets of each step. On 5 cases of the running app the rig gave the same angles within 0.04°. Raw output and method: [hit-impulse-trace.txt](rigid-body-physics/slice-5/hit-impulse-trace.txt).

- **The step does not cut the impulse of a ball.** For a sphere from 3 m/s to 20 m/s the impact was in one step, and the hit used the full impulse. A box without bounce lost 1.1% at most. Near the minimum impulse of 0.5 N·s, a ball of 0.205 kg to 0.21 kg had an impact sum above the minimum and no reaction in a part of the throws, because no single step had 0.5 N·s. The angle changes by 1% to 7% from throw to throw (0.75° at most). That spread follows the place of the ball in the step and not the amount of the impulse. Its mechanism was not examined.
- **A fast ball can make the neck the hit body.** From 15 m/s the ball can touch 2 bodies in the hit step. R6 uses the body of the largest contact, and R9 then uses the mass of that body for the limit. On the neck that limit is 0.56 N·s, 4% of the limit of the head (13.83 N·s), so the reaction is small: neck 2.6°, head 4.2°. At 30 m/s, 41 start places 12.5 mm apart gave the neck as the hit body 9 times, the head 28 times (neck 14.8° to 20.3°), and the chest 4 times (neck 29.6°). The mass of the prop had no effect: 1 kg and 1000 kg gave the same hit body at each place. The launch of 1000 kg at 30 m/s in the running app agrees with a neck hit (2.60° / 4.24°). The launch of 1 kg at 30 m/s in the app was a hit on the head only, which the rig did not give at any start place. The cause of that difference is unknown.
- **The scale changes the limit.** The mass of a body, and thus the limit of R9, goes with the third power of the scale. When a hit is at the limit, the angle goes with about 1 divided by the scale (straight shots with 10 kg: 21°, 16°, 14° at scale 1, 1.3, 1.5). When a hit is below the limit, as for a ball of 1 kg at scale 1.3 and 1.5, the angle goes down much faster (about 1 divided by the fourth power of the scale). The arc of Launch Prop also reaches a higher head with less speed (6.0 m/s along the normal at scale 1, 4.5 m/s at scale 1.5). That gives a part of the change from 21.1° to 4.1°. At scale 0.5 the limit is 1.73 N·s, and the neck is at its limit of 30°.

### OBS on macOS, new code

Date: 2026-12-23, 20:35 to 20:53 UTC. Build: a release bundle of `1c7bf3fd` (the code of `4375169e`) with the separate identity. Raw output and method: [obs-mac.txt](rigid-body-physics/slice-5/obs-mac.txt).

Conditions: the lid of the Mac was open and the screen was not locked. A person used the Mac during the pass, and the app window was not in front. The 1-minute load average was 6 to 13. The app and OBS started with `open -g`, so that they did not take the focus. OBS 33.0.3 used its Metal renderer, with a canvas of 1920x1080 at 60 fps. The pass added one QA scene with one browser source of the output page (`output_main`, backend `webgpu`, quality profile `production_v1`) to the current scene collection, and made it the program scene. No OBS setting changed, and no stream started. After the pass, the scene list, the collection count, and the video settings were equal to the values before. OBS made 4 local recordings with its own recording settings. The recordings are not in the repository. Clips of them are.

Method: Launch Prop at Head, with the QA Ball (1 kg, 8 m/s) and Catboy. Each series had 2 or 3 launches 5 s apart, OBS pictures of the source (GetSourceScreenshot) as fast as OBS answered, and a probe each 40 ms. In the recordings, the script finds the top edge of the head in a gray crop of each frame and compares it with the median of the 60 frames before the launch. A "motion span" is the time in which the edge is more than 0.3 px from that value.

Transparent output: in a picture of the source with the calm character, 1,782,412 of 2,073,600 pixels have alpha 0, 287,671 have alpha 255, and 3,517 have a value between, at the edge of the character. The second app start gave the same counts. Picture: [obs-mac-alpha.png](rigid-body-physics/slice-5/obs-mac-alpha.png) (scaled to 960x540).

| Series | Editor window | Reaction | Launches | Session ticks/s | `output_main` frames/s | OBS skipped frames | Top edge in the recording |
| --- | --- | --- | --- | --- | --- | --- | --- |
| a | visible, then on another Space | 1 | 3 of 3 | 59.9 | 59.1 | 0 | +2.73 px to +2.80 px |
| b | on another Space | 1 | 3 of 3 | 60.1 | 59.2 | 0 | +2.63 px, +2.67 px, +1.25 px |
| m | on another Space, idle animation on | 1 | 3 of 3 | 60.0 | 60.0 | 0 | +2.55 px to +3.20 px |
| c | on another Space | 0.25 | 2 of 2 | 60.0 | 60.0 | 0 | no change above 0.3 px |
| d | on another Space | 2 | 2 of 2 | 60.0 | 60.1 | 0 | +7.10 px, +5.98 px |
| o | not on screen | 1 | 3 of 3 | 60.0 | 59.6 | 0 | +1.92 px to +2.79 px |
| h | app hidden | 1 | 3 of 3 | 60.1 | 58.2 | 0 | +2.62 px to +2.67 px |
| n | minimized (in the Dock) | 1 | 3 of 3 | 60.0 | 56.8 | 0 | +2.63 px to +2.75 px |

Each launch of each series started a reaction, and each series ended with 0 resets. With Reaction 1 the motion span was 0.10 s to 0.25 s, and 0 to 4 of its frames repeated the frame before them. With Reaction 2 the largest change between 2 frames that follow each other was 5.55 px. With Reaction 0.25 the top edge does not show the turn (the neck turns about 6°), as in the Windows VM.

New pictures: in the series with the idle animation, where the head moves the whole time, 101 of 899 pairs of frames of the recording are almost equal. Thus OBS got about 53 new pictures in a second from the page. In the Windows VM it got about 15.

Gate item 3 with OBS: 300 s with a launch each 2 s, the window minimized, and a local recording. 149 launches, 147 calls answered `ok`, 148 reactions started and 148 ended. The probe at the end showed `ready`, 0 resets, and 17 bodies. The session had 18,002 ticks (60.0 in a second), `output_main` had 58.3 frames in a second, and OBS rendered 18,004 frames with 0 skipped. The mean of the probe windows was 0.72 ms in the first minute and 0.67 ms in the last minute (0.79 ms in the whole run, with one window of 537 ms at most). In the recording, 146 of the 149 launch times have a normal turn of the head (+2.0 px or more, a span of 0.5 s or less that starts 0.5 s to 0.9 s after the launch time). The 3 others are next to the stop of the session: the call at 209.0 s (no motion; the call failed), the call at 211.0 s (+0.99 px, 1.38 s after the call; the call failed), and the call at 213.0 s (the head was already in motion at the launch time).

Finding: at 208.5 s the probes stopped getting answers. At 210.6 s the service closed the connection of the session in the editor web view ("Connection closed"), and the session connected again at about 211.0 s. In that time 5 probes and 2 launch calls (at 209.0 s and at 211.0 s) got an error. The probes counted 148 reactions for 147 calls that answered `ok`. Thus one of the calls that got an error probably ran late; this is not proven. In the recording, the head was already in motion at the launch time of 213.0 s, and 45 of the 95 frames of that motion span repeated the frame before them. A control run then ran in a third app start, with OBS as the renderer and the window minimized: 600 s with no Dynamic prop and no launch, then 600 s with a launch each 2 s. Neither part had a stop: the largest gap between 2 probe answers was 0.71 s without physics and 0.61 s with physics, and 299 of 299 launches answered `ok` with 299 reactions started and ended. Thus the stop occurred 1 time in 15 minutes of minimized runs with physics and 0 times in 10 minutes without physics; these runs do not show if the stop comes from this branch. Parity OSE-05 has a related known limit: with the only window minimized, `output_main` gave fewer frames in a second. An earlier stop of the session of 2.65 s is in the limits below. The service closes the connection of the session when the session does not answer a clock pulse in 2 s. This branch does not change that code. The cause of the stop of the session was not examined; the throttle of WebKit for a minimized window is a candidate. The other 4 minutes and 50 s of the run had no error.

Gate item 4 with OBS: 2 Catboys with the idle animation, one ball for each, and one graph that launches the 2 balls in the same frame each 2 s. The window was minimized. Each part was 30 s.

| Props | Calm | While 2 characters react | Launches |
| --- | --- | --- | --- |
| 2 | 0.84 ms | 1.24 ms | 14 of 14, each character reacted |
| 16 | 1.31 ms | 1.59 ms | 14 of 14, each character reacted |

The values are the mean of the probe windows. The largest window was 97 ms. The session had 60 ticks in a second in each part. These are app timing values, with a person that used the Mac; they are not OBS timing.

Clips (1.3 s, 854x480, from the recordings of OBS):

- [Reaction 1, rest pose](rigid-body-physics/slice-5/obs-mac-recording-r1.mp4)
- [Reaction 1, idle animation](rigid-body-physics/slice-5/obs-mac-recording-r1-idle.mp4)
- [Reaction 2](rigid-body-physics/slice-5/obs-mac-recording-r2.mp4)
- [Reaction 1, the window minimized](rigid-body-physics/slice-5/obs-mac-recording-r1-minimized.mp4)

The contact sheets show the ball at the face and the head that turns back and up. With Reaction 2 the turn is larger. The owner decided on these clips that the turn is visible and has no jump (R24).

Not measured in this pass: the scheduler priority of the web content process of the app (the process cannot be found without the command lines of other processes, which this pass does not read), the time of the browser source in OBS, and a run with the app window in front.

### Observed limits

- **A hit on a hand or an arm turns the hand far.** A ball of 1 kg that falls on a hand turned it 29.6°, with the limit of one tick active. A ball on the upper arm turned the hand 21.2° and the lower arm 17.4°. A box of 3 kg from 0.3 m turned the hand to its limit of 45° and the lower arm 25.8°. The check with the plan bodies of the contract has 20.6° for a hit on a hand. A hit gives the body a velocity change of 2 m/s at most (R9), and for a small body near its joint that is a large angle. This is a calculation from the contract, not a measurement.
- **A ball that bounces on a body hits it two times.** The speed after the first bounce (bounce 0.5, a fall of 0.5 m to 0.8 m) is above 1 m/s, so the second contact is a hit, 18 to 24 ticks after the first. On the arm and on the hand the second hit was as large as the first. A ball can also go from one body to a different body: with 2 balls 0.1 s apart at the head, the second ball came down along the left arm in 1 of 7 runs and hit the left hand 0.25 s after its hit on the head, and the hand turned 37.67° (new code, ["After the anchor change"](#after-the-anchor-change)).
- **Corrected in `54600910`: arms that move fast followed late in a reaction** with the first code, and then only the time limit ended the reaction (gate item 2). With the new code the arm bones had 1.04° at most in those cases.
- **Reaction 2 is at the limits** for the default prop: the neck at 30°, and 8° in one tick, which is 16° in a frame with 2 ticks.
- **Reaction 0.25 is not a quarter** of Reaction 1 on Catboy (6.05° against 21.11°).
- **A frame of the session has 0, 1, or 2 ticks.** In the tap of the 5-minute run, 1514 of the 18657 frames (8%) had the tick of the frame before them, and the next frame had 2 ticks in 1443 of these cases. The output then shows one picture with no change and one picture with the change of 2 ticks: 12° at most with Reaction 1 and 16° with Reaction 2. This is the frame timing of the session with the Mac under load, not a part of the reaction. In the taps of the new code, the share of ticks with no frame of their own was 0.4% to 0.7% in one app start and 4% to 27% in 7 later starts, each with no VM in use on the Mac, and 7% to 27% in the starts while a VM was in use. The cause of the difference between app starts is not known; the background priority of the web content process of the app is a candidate ("After the anchor change"). The frame timing with a visible app window, and on a Mac with no other work, was not measured. In the Windows VM, 16% of the frames repeated a tick in the third pass and 21% to 29% in the records of the fourth pass, and one frame with 3 ticks showed the neck go from 0° to 17.09° with Reaction 1.
- **The stage time of the scene with 16 props is above the budget proposals in the app**, in release bundles of each code, with other work on the Mac, the lid closed, and the screen locked: 1.2 ms to 1.4 ms for 2 calm characters (proposal 1 ms), and 1.9 ms to 2.3 ms as an estimate for the frames in which 2 characters react (proposal 2 ms). With 2 props the values are below the proposals. The stage time with the screen unlocked and the app in front was not measured. In these runs the web content process of the app had the background priority of the scheduler, at which the same stage code is 5.8 times slower in Node ("After the anchor change"). The cause of that priority is not known.
- **Slow single frames** of 9 ms to 85 ms in the stage time, with an unknown cause, and frames that drop ticks: one reaction of the 5-minute run had a frame with 8 ticks.
- **The first launch after the app start** has a slow stage frame (10 ms to 12 ms in the probe).
- **The ball is in the face at the contact** in the pictures (simple shapes, a limit of slice 3).
- **A box does not rest on a hand of Catboy.** The body of the hand is a sphere of radius 3.2 cm, and the box of 0.2 m fell off with no reaction. Thus the case "a prop of 3 kg that rests on a hand stays there through a reaction" (R28) could not be made live.
- **Only the upper body reacts.** A launch at the hips gave no reaction (V1).
- **The size of the reaction changes with the scale of the character.** For a ball of 1 kg at 8 m/s, the neck turned 30° (its limit) at scale 0.5, 21.1° at scale 1, and 4.1° at scale 1.5. A ball of 1 kg is light for a character at scale 1.5: 10 kg and 100 kg gave 15.2°, which is the maximum there. At scale 0.5, a ball of 0.1 kg gave the limit of 30°. The contract has no rule for this ([edge cases](#edge-cases-in-the-running-app-new-code)).
- **A change that makes the character calm at once moves the pose in one frame.** With Collide off during a reaction, the neck went from 14.4° to zero in one frame. This is the rule of R17 ([edge cases](#edge-cases-in-the-running-app-new-code)).
- **A fast prop can give a small reaction.** From 15 m/s a ball can touch the neck and the head in one step. When the neck has the largest contact, the neck is the hit body, and its small mass limits the hit (neck 2.6°, head 4.2°). The speed and the place of the ball decide this, not the mass of the prop: [the trace](#the-trace-of-the-hit-impulse-in-node-new-code). The values agree with R28. The choice of the hit body is a candidate design question for the owner.
- **Corrected in `54600910`: shoulders that move fast put the arms at their limit.** With the new code, no arm bone had more than 1.98° in 30 launches with this shoulder motion (20 with the arms down, 10 with the arms out to the sides). The text of the first code: with a VMC source that turns the two shoulders by 20° at 1 Hz, the hands were at 45° in 5 of 15 launches and the lower arms in 3 of them, when the shoulders turned up after the hit. When they turned down, no arm bone was above 6.03°. The fade then moved a bone by 3.75° in each tick. The time limit ended each of these reactions, and the neck still had 7.3° to 13.8° when the fade started in 11 of 20 reactions. In these runs the arm bones were in the space `normalized` and the arms were up (see the correction in "A character with a VMC tracking source"). With each bone in the space `raw` and the arms down, the result was the same: the hands and the lower arms were at 45.0° in 2 of 10 launches and in the launch of the video, and no arm bone was above 5.51° when the shoulders turned down (the chest then had 11.84° at most). In the video the two arms swing out to the sides, farther than the tracked motion, and come back in the 12 ticks of the fade. An offset of an arm bone changed by 4.19° in one tick at most on the way out and by 3.87° in the fade. The look of this motion was not in the OBS clips on which the owner decided gate item 2, so it is not decided ([the videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision)). The cause of the difference between the two directions was not examined.
- **The service can close the connection of a minimized session.** In the 5-minute run with OBS on macOS and the window minimized, the session did not answer for about 2.5 s, the service closed its connection, and 2 launch calls got an error. One of them probably ran late ([OBS on macOS, new code](#obs-on-macos-new-code)). It did not occur again in 20 minutes of later minimized runs, 10 of them with physics and 10 without. The cause is unknown. [Issue #379](https://github.com/danirukun/opensekai/issues/379) tracks it. See also the next item.
- **One stall of the session of 2.65 s** came at a hit in a tracked run, with the load average of the Mac at 14.7: one frame had 163 ticks, and that reaction had its last offset 3.28 s after the hit. The cause is unknown. The same case then ran with no such frame.

### Not verified

- OBS timing: the time of the browser source in OBS and the OBS frame time of the gate. OBS on macOS rendered each frame with 0 skipped ([OBS on macOS, new code](#obs-on-macos-new-code)). On Windows, [the seventh pass](rigid-body-physics/slice-5/ui-check-windows.md#seventh-pass-obs-in-the-vm-with-its-opengl-renderer) and [the eighth pass](rigid-body-physics/slice-5/ui-check-windows.md#eighth-pass-obs-in-the-vm-with-a-local-recording) used the OpenGL renderer of OBS in the VM, where OBS got only about 15 new pictures in a second from the page.
- The key event on macOS: the trigger of each launch was a Manual Trigger through MCP. On Windows, a key event started the launch of 9 reactions with the values of a Manual Trigger: [the fifth pass on Windows](rigid-body-physics/slice-5/ui-check-windows.md#fifth-pass-a-gizmo-drag-a-key-event-and-obs-in-the-vm).
- The preview on macOS, as a picture (the third pass on Windows has 3 pictures of the preview). The Reaction field of the Inspector on macOS: [the check on Windows](rigid-body-physics/slice-5/ui-check-windows.md) has the field.
- A character that a person moves with a tracker. A scripted VMC sender was the tracking source of the tracked runs ([a character with a VMC tracking source](#a-character-with-a-vmc-tracking-source)); the other runs used the idle animation, a pose preset, and transform patches.
- A video of a reaction with a tracking source in OBS, and a video of the avatar configuration of the tracked runs (an `animation` object, the arm bones in the space `normalized`, the arms up). The videos of a tracking source, of shoulders that move fast, and of a lost source are from the output page, with each bone in the space `raw` ([the videos of the tracked cases](#the-videos-and-the-pictures-for-the-look-decision)).
- A prop that rests on a hand through a reaction (R28), and a world reset from a value that is not finite during a reaction (R17), in the running app. The tests cover them. The other cases of R17 and R28 ran in the running app with the new code, with a character in its rest pose and not with a tracked character: [edge cases](#edge-cases-in-the-running-app-new-code).
- A frame with 2 poses of other characters, and 2 characters of different models in one scene (the 2 characters of item 4 were 2 Catboys). A character at scale 0.5 and 1.5, and a second avatar model, ran with 1 character: [edge cases](#edge-cases-in-the-running-app-new-code).
- The VMC output and the guest pose of a reaction in the running app (R29). The session test covers them.
- The cause of the slow single frames. A release bundle on Windows.
- With the app window in front: the scheduler priority of the web content process of the app, the stage time of gate item 4, and the share of ticks with no frame of their own. The stage times and frame counts of this section are from a Mac with the lid closed, where that process had the background priority, and from the OBS pass on macOS, where the screen was not locked but the window was not in front and the priority was not read.
- Windows, with the new code: [the sixth pass](rigid-body-physics/slice-5/ui-check-windows.md#sixth-pass-after-the-anchor-change) ran only a calm character, a launch at Head with Reaction 0.25, 1, and 2, the tracked case with fast shoulders, and the stage time with 1 character. [The seventh pass](rigid-body-physics/slice-5/ui-check-windows.md#seventh-pass-obs-in-the-vm-with-its-opengl-renderer) ran a launch at Head with Reaction 1, with OBS as the renderer. [The eighth pass](rigid-body-physics/slice-5/ui-check-windows.md#eighth-pass-obs-in-the-vm-with-a-local-recording) ran a launch at Head with Reaction 0.25, 1, and 2, with OBS as the renderer and a local recording. Each other check on Windows has the first code.
- Windows: [the third pass of the check on Windows](rigid-body-physics/slice-5/ui-check-windows.md#third-pass-the-reaction) measured the reaction at `c5bf1c18`, in a debug build in WebView2 (`webgl2`) in a VM, with Catboy in its rest pose: a calm character, a launch at Head with Reaction 0.25, 1, and 2, a launch at Hips, a second hit, a run of 3 minutes, and Collide off. With Reaction 1 and Reaction 0.25, the values of a launch from the front are equal to the values of macOS, inside the error of the method. With Reaction 2 the neck was at its limit of 30° as on macOS, and the head showed 24.47° in 2 of 3 launches against 24.0° (finding 1 of that pass, about a frame with 2 ticks). Still unknown on Windows: OBS with its Direct3D 11 renderer (the seventh and the eighth pass have the OpenGL renderer of OBS in the VM, and the eighth pass has a recording at 30 frames in a second with about 15 new pictures in a second), a character that moves, a launch at Chest, 2 characters and the stage time of gate item 4, a release build, and a machine that is not a VM. The Linux cloud: not checked.
