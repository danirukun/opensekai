# Slice 4: UI check of the physics sections and of Launch Prop on Windows

This file records a UI check in the running app on Windows. The Mac screen was locked, thus the check used the QA VM. The contract is `spdd/prompt/2026-12-23-physics-4-launch-prop-and-inspector.md` (R19, checks 1, 2, 3 and 8, and the node fields).

## Facts of the run

| Item | Value |
| --- | --- |
| Date | 2026-12-23 |
| Commit | `1bcaddfd49156bb776151b8c63dc4892672653cf` |
| Machine | VMPal VM "Windows VM 1 QA", Windows 11 24H2 ARM64 (build 26100.9711), 4 CPUs, 8 GB |
| App | `opensekai-desktop.exe`, dev profile, WebView2, `OPENSEKAI_EVALUATION=1` |
| App identifier | `com.oshi-connect.opensekai.physicsqa` (set with `TAURI_CONFIG`) |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Character | Catboy ARKit VRM, 22,771,036 bytes, not in the repository |
| Prop with a model | `fixtures/scene-import/packed-room.glb` (616 bytes, title "Test room") |
| Output | `output_main` had no OBS source. OBS was not used. |

## How the steps were driven

- **P**: pointer through VMPal `vmpal_act` (click, drag, scroll).
- **K**: keys through VMPal `vmpal_act`.
- **O**: operator WebSocket call. `scenePatch` made the test entities. `appStatus`, `sceneInspect`, and `physicsProbe` gave the scene revision, the saved scene, and the stage state.
- **R**: read of the page through the WebView2 remote debugging port (labels, values, positions). No DOM event was sent to the page in this run.
- **Frame tap**: `docs/evaluation/rigid-body-physics/frame-tap.mjs`, as a bundle for Node 22 in the VM. It gave the simulated place of a prop in each frame.

A watch script read the scene revision at an interval of 150 ms and wrote each change. A count of "1 revision" in this file comes from that record.

## Results

| # | Check | Result |
| --- | --- | --- |
| 1 | Prop: Physics section, fields, typed values, slider, reset marks, behaviour, Body Off | Passed. The effect of Mass on the behaviour was not run. |
| 2 | The limit of 16 physical props | Passed, with findings 1 and 2 |
| 3 | Character: Collide | Passed |
| 4 | Save and open | Passed |
| 5 | Blueprint panel: Launch Prop | Passed for the palette rule, the fields, and the refusal text, with findings 3 and 5. The launch and the flight of the prop were not run: this commit refuses each run that has a launch. |
| 6 | Windows facts | Recorded |
| 8 | Transform fields of a prop that moves (R19 check 8) | Passed |

## Check 1: prop, Inspector

Test entities: `QA box` (a `box` prop, position -1.2, 1.5, 0, scale 0.4, made with **O**) and `Prop` (made with **P**: Assets, Add, Prop; then Source, "Import file…", and the path of the GLB with **K**).

| Step | Driven by | Result |
| --- | --- | --- |
| A new prop without a model | P | The Physics section shows only Body (Off). |
| `QA box`, Body Off | P, R | The Physics section shows only Body. |
| `QA box`, Body to Dynamic | P on the select, K (Down, Enter) | The fields are Body, Shape, Mass (kg), Bounce, Friction. The scene has `{"body":"dynamic","shape":"box","mass":1,"bounce":0.3,"friction":0.5}`. 1 revision. |
| The fall | Frame tap | The box went from y 1.5 to y 0.1999 (the floor). 2 bounces with peaks at 0.3119 and 0.2047. |
| Check 8 | R, O | During and after the fall, the Position fields showed -1.2, 1.5, 0 and the Scale fields showed 0.4. `sceneInspect` gave the same position. |
| Typed Mass 2.5 | P, K (Ctrl+A, digits, Enter) | 1 revision, mass 2.5. |
| Typed Mass 1001 | P, K | No revision. The field showed 2.5 again. |
| Typed Mass 500 | P, K | 1 revision, mass 500. The slider thumb was at the right end. |
| Typed Mass 0 and Bounce 1.5 (on `Prop`) | P, K | No revision. The fields showed 1 and 0.3 again. |
| Typed Bounce 0 and Friction 0 | P, K | 1 revision for each value. |
| Drag of the Bounce slider | P | 1 revision at release (0.3 to 0.86). |
| Drag of the Friction slider to the right end | P | 1 revision at release (0.5 to 2). |
| Reset marks | P, R | A mark shows at the right of the label row only for a changed field. The right edge of each mark is the right edge of the section (not clipped). Reset Bounce gave 0.3, Reset Mass (kg) gave 1, Reset Body gave Off. 1 revision for each. |
| Bounce changes the behaviour | P, K, frame tap | Bounce 0.3: 2 bounces, peaks 0.3119 and 0.2047. Bounce 0.9: 10 bounces, first peaks 1.1651, 0.7174, 0.5072. |
| Friction changes the behaviour | P, K, frame tap | On a Fixed ramp (20°, made with **O**): with Friction 2 the box stayed on the ramp (y 0.8967). With Friction 0 the box went off the ramp to the floor (x -3.8272). |
| Shape changes the behaviour | P, K, frame tap | On the same ramp with Friction 2: Box stayed on the ramp. Sphere rolled off and went to x -12.4775. Capsule gave the same path as Sphere (the prop is a cube, thus the capsule has no straight part). |
| Body Off | P, K, frame tap, O | The box was at -1.3197, 0.1999, -0.067 (rest). After Off it was at -1.2, 1.5, 0 (the saved place). The section showed only Body. The scene had no `physics` group for the prop. |
| `Prop` (model), Body Fixed | P, K, R | The fields are Body, Shape, Bounce, Friction. Mass is not shown. 1 revision. |
| `Prop` (model), Body Dynamic | P, K, frame tap | The fields include Mass (kg). The prop fell from y 1.2 to y 0.0049. |

Not run: the effect of Mass on the behaviour. Only the Bounce and Friction sliders were dragged; the Mass slider was not dragged.

Pictures: `windows-prop-dynamic.jpg`, `windows-model-prop-fixed.jpg`.

## Check 2: the limit

| Step | Driven by | Result |
| --- | --- | --- |
| 16 Dynamic props and 1 prop without a body | O | `physicsProbe`: `props` 16, engine `ready`. |
| Body to Dynamic on the 17th prop | P on the select, K (Down, Enter) | The select showed Off again. The alert "Too many physical props" showed below the select. No revision. The prop had no `physics` group. `props` stayed 16. |

Picture: `windows-limit-alert.jpg`. See findings 1 and 2.

## Check 3: character, Inspector

The Physics section of the character has one control: the Collide box. It is set by default. A ball (a Dynamic sphere, scale 0.2, made with **O** at 0, 2.4, 0.05 for each drop) fell on the head.

| Collide | Driven by | Result (frame tap) |
| --- | --- | --- |
| On (default) | — | The first low point of the ball was y 1.8116 (the head). First peak 1.8858. After 8 s the ball was on the floor at z 3.7044. `characterBodies` 17. |
| Off | P on the box | The ball went straight to the floor (x 0, z 0.05 did not change; low point y 0.1). `characterBodies` 0. The scene had `{"collide":false,"reaction":1}`. A reset mark showed at the right of the row. |
| On again | P on the reset mark | First low point y 1.812, first peak 1.8872. The character had no `physics` group. The mark went away. |

Picture: `windows-character-collide-off.jpg`.

## Check 4: save and open

All steps used the save flow and the open flow of the app (**P** on the save icon and on the File menu, **K** for the path in the Windows dialog). A script in the VM read the files.

| Step | Result |
| --- | --- |
| Save with settings (`show-settings.osekai`, 4,364 bytes) | The file has 3 `physics` groups: the character `{"collide":false,"reaction":1}`, the ball `{"body":"dynamic","shape":"sphere","mass":1,"bounce":0.5,"friction":0.5}`, and a Fixed box. The two props with Body Off have no `physics` group. The Launch Prop node is in the file. |
| All values back to default, then Save Show As (`show-defaults.osekai`, 3,824 bytes) | The text "physics" does not occur in the file. |
| Open Show, `show-settings.osekai` | `sceneInspect` gave the same 3 `physics` groups. The Inspector of the ball showed Dynamic, Sphere, 1, 0.5, 0.5, with reset marks for Body, Shape, and Bounce. |

## Check 5: Blueprint panel

| Step | Driven by | Result |
| --- | --- | --- |
| Palette, a character and no Dynamic prop | R | Scene has 7 nodes. Launch Prop is not there. |
| Palette, a character and a Dynamic prop | R | Scene has 8 nodes. Launch Prop is there. |
| Palette, a Dynamic prop and no character (character removed with **O**) | R | Scene has 7 nodes. Launch Prop is not there. |
| Add the node | P (new blueprint, Manual Trigger, drag from the output of the trigger to the canvas), K ("Launch", Enter) | The node came with a wire from the trigger. |
| Node fields | R | Prop, Character, Bone (Head, Chest, Hips; default Head), Speed (m/s) (default 8, minimum 1, maximum 30). |
| Prop list | R | With one Dynamic box, one Dynamic ball, one Fixed box, and one prop with Body Off, the list had only the two Dynamic props. |
| Speed 31, then 0, then 12 | P, K | 31 and 0 were refused. 12 was accepted. See finding 3. |
| Run | P on Run | The text "Physics is not ready" showed at the side of the "Blueprints" heading. The stage state was `ready` at that time. This is the result that the code of this commit gives for each run with a launch: `packages/session/src/session.ts` line 181 returns this text without a check of the stage state, because the stage part of the launch is not built. Thus this step does not show a fault of the stage, and it does not show that a launch works. |
| Body Off on the prop of the node | P, K in Assets | The Prop field showed "Missing". After the removal of the character, the Character field also showed "Missing". |

Not run: the flight of the prop (R19 checks 4 to 7). The build does not have it.

Pictures: `windows-launch-prop-run.jpg`, `windows-launch-prop-missing.jpg`.

## Check 6: Windows facts

- Rapier WASM loaded in the session worker of WebView2. After the first physical prop, `physicsProbe` gave engine `ready`, `loadMs` 456.2, `error` null. The error output of the app stayed empty.
- With no physical prop, the engine went to `off`. With a new physical prop it went to `ready` again.
- `stageMs` (app timing, from `physicsProbe`): mean 0.13 to 0.24 ms and maximum 0.5 ms with 1 to 3 props. With 16 props: maximum 3.2 ms and mean 0.83 ms immediately after their creation, then maximum 0.4 ms and mean 0.16 ms. OBS timing: not measured.
- The identifier override kept the data apart. The app made `%LOCALAPPDATA%\com.oshi-connect.opensekai.physicsqa\`. The usual folder `%LOCALAPPDATA%\com.oshi-connect.opensekai\` had 371 files and its newest file had the time 05:45:42 UTC before the first start and after the last step.
- Build: `cargo build -p opensekai-desktop --features tauri/custom-protocol` with `CARGO_PROFILE_DEV_DEBUG=0`, the OpenSSL variables of the `windows-vm-client` skill, and `TAURI_CONFIG={"identifier":"com.oshi-connect.opensekai.physicsqa"}`. The frontend came from a Mac build in the tar file.
- Build problem: the `target` folder came from a different tree path. The first build stopped in `apps\desktop\src-tauri\build.rs:70` ("failed to read plugin permissions"), because the build output of `tauri` and of its plugins kept paths of the old tree. `cargo clean -p` for `tauri`, `tauri-plugin-deep-link`, `tauri-plugin-dialog`, `tauri-plugin-fs`, `tauri-plugin-global-shortcut`, and `tauri-plugin-opener` corrected it. The second build took 50.89 s. The time of a clean build is unknown.

## Findings

No fix was made. Each finding has the steps.

1. **The app header shows the code `INVALID_INPUT`.** Steps: make 16 physical props. Select a 17th prop. Set Body to Dynamic. Result: at the top right, a red dot and the text `INVALID_INPUT` show, together with the alert in the Inspector. The text stays until the next accepted change. This is a backend term in the UI.
2. **The limit alert can be out of view.** Steps: as in finding 1, with the Properties panel at the end of its scroll range. Result: the alert comes below the Body select and the bottom edge of the panel cuts it. A scroll down shows it.
3. **Speed (m/s) keeps a part of a refused value.** Steps: select the Launch Prop node (Speed 8). Select all the text of Speed and type `31`. Result: the field shows 3, not 8. A subsequent refused value (`0`) gave 3 again, thus the node value is 3. The field accepts the digit `3`, then refuses `31`. The physics fields of the Inspector do not do this; they apply a value at Enter.
4. **The "Import model" dialog opened behind the app window.** Steps: select a prop, open Source, select "Import file…". Result: "Importing…" showed in the Inspector and the taskbar button flashed. The dialog came to the front only after a click on the taskbar. This occurred in the one import of this run. The dialogs "Import VRM avatar" and "Save OpenSekai show" and the dialog of Open Show came to the front.
5. **"Physics is not ready" stays in the Blueprints toolbar.** Steps: run the graph, then select other items, or open a different show. Result: the text is still there.

## Other observations

- A change of a physics field of a Dynamic prop puts the prop back at its saved place, and the prop falls again. Compare this with the contract.
- Body Off removes the `physics` group of the prop, also when Shape, Bounce, or Friction had values that were not the default.
- A flat fall of the box (Bounce 0.3) came to rest 0.12 m to the side (x -1.3197, z -0.067) with a small turn. Two runs gave the same place.
- One operator patch that removed and made the same ID did not start a new fall. Two patches did.
- The Physics sections have no helper text and no badge. Each control had an effect.
- Not a physics item: a Position field of Transform sends a patch at each key (typed `1.2` gave 2 revisions). After a save, the header still showed "Untitled Show".

## What stays in the VM

- The source tree `%USERPROFILE%\source\opensekai-physics` and its `target`.
- The data folder `%LOCALAPPDATA%\com.oshi-connect.opensekai.physicsqa\`. Its asset library has the copy of the Catboy model that the import made (22,771,036 bytes) and the copy of the GLB.
- The two saved shows in `%USERPROFILE%\source\physics-qa\`. They do not contain a model.
- The helper scripts and the records of this run in the `physics` folder of the VM Agent folder. The tar file and the Catboy file were deleted from the Agent folder.
