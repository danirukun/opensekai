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

## Second pass

This section records a second run in the same VM on 2026-12-23. The first pass could not run a launch, because its commit refused each run that has a launch. The commit of this pass has the launch in the stage. This pass has three parts: the flight of a launched prop (R19 checks 4 to 7 on Windows), the Reaction field (the result is in `../slice-5/ui-check-windows.md`), and a measurement of finding 2.

### Facts of the second pass

| Item | Value |
| --- | --- |
| Commit | `ce69fabe6b15015278084de2ace9abdd5617cb66` |
| Machine, app, app identifier | The same as in the first pass |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Character | Catboy ARKit VRM from the asset library of the first pass (asset `avatar_7b7c…4373`), at the origin, in its rest pose, without tracking |
| Frontend | Built on the Mac from this commit. The page in the VM loaded `assets/index-Bbw0lv3-.js`, which is the script name of that build. |
| Sources in the VM | All items of the tree but `target` were removed. Then the tar file of this commit was extracted into the tree. `tar` gave exit code 1 for 7 entries below `.claude/skills` (links). The build does not use them. |
| Build | The command and the variables of the first pass. 45.14 s (`cargo` reported "Finished" in 45.14 s; the Rust sources did not change). |
| Stage | `physicsProbe`: engine `ready`, `loadMs` 403, `error` null. At the end of the pass: `resets` 0, `stageMs` maximum 0.4 ms and mean 0.19 ms with 16 props and 17 character bodies (app timing). The error output of the app was empty. |
| Output | `output_main` had no OBS source. OBS was not used. OBS timing: not measured. |
| Usual data folder | `%LOCALAPPDATA%\com.oshi-connect.opensekai\` had 371 files and its newest file had the time 05:45:42 UTC before the start, after the start, after the last step, and after the stop of the app. |

The steps were driven as in the first pass (**P**, **K**, **O**, **R**, frame tap). One more method was used in check 3: **W**, a window size set with the Win32 function `MoveWindow` from PowerShell. No DOM event was sent to the page.

### Results of the second pass

| # | Check | Result |
| --- | --- | --- |
| 1 | Launch Prop: flight to Head | Passed |
| 1 | Launch Prop: flight to Hips | Passed (2 runs) |
| 1 | Launch Prop: error for a prop with Body Fixed, and with Body Off | Passed, with finding 5 again |
| 1 | Pictures of the ball in flight | Not run. The Blueprints panel replaces the Scene view, thus the Run control and the scene do not show together. The frame tap gave the path. |
| 2 | Reaction field (slice 5 R20) | Passed. See `../slice-5/ui-check-windows.md`. |
| 3 | Finding 2: where the limit alert is cut, and the light budget alert | Measured. See findings 6 and 7. |

Not run in this pass: a launch at Chest, a speed that is not 8 m/s, a launch at a character that moves, and all OBS parts.

### Check 1: the flight of a launched prop

Test entities, made with **O**: the character `Catboy`, the prop `QA ball` (a `box` prop with scale 0.2; Dynamic, Sphere, 1 kg, Bounce 0.5, Friction 0.5; at 0, 0.1, 2.5, at rest on the floor in front of the character), and the prop `QA fixed`. `physicsProbe` gave `props` 2 and `characterBodies` 17 before the first run.

The graph was made in the Blueprints panel, not through the operator socket.

| Step | Driven by | Result |
| --- | --- | --- |
| New blueprint | P on "+" | A blueprint came with the nodes On Keystroke Pressed and Toggle Visibility. |
| Manual Trigger | P on the palette entry | The node came on the canvas. The toolbar got the Run control. |
| Launch Prop | P (drag from the output of the trigger to the canvas), K ("Launch", Enter) | The node came with a wire from the trigger. Its fields showed Prop `QA ball`, Character `Catboy`, Bone Head, Speed (m/s) 8. Speed was not changed in this pass. |
| Run, Bone Head | P on Run, frame tap | The ball left the floor and hit the head. No text showed at the side of the "Blueprints" heading. The scene revision did not change. |
| The ball back at its place | O (one patch to remove the ball, one patch to make it again) | The ball was at rest at 0, 0.1, 2.5. |
| Bone to Hips | P on the select, K (Down, Down, Enter) | The field showed Hips. |
| Run, Bone Hips | P on Run, frame tap | The ball hit the hips. No text showed. |
| Body of the ball to Fixed | P on the select in the Inspector, K (Down, Enter) | 1 revision. In the Blueprints panel, no text showed before the run. |
| Run | P on Run | The text "Prop is not Dynamic" showed at the side of the "Blueprints" heading. The panel selected the Launch Prop node: the node got the highlight of a selected node, and its fields showed at the right. Before the run, no node was selected. The Prop field of the node showed "Missing". The place of the ball was not measured in this run. |
| Body of the ball to Dynamic | P, K (Up, Enter) | 1 revision. The Prop field showed `QA ball` again. The text "Prop is not Dynamic" was still there (finding 5). |
| Run, Bone Hips again | P on Run, frame tap | The ball hit the hips at the same tick and place as in the first Hips run. The text went away. |
| Body of the ball to Off | P, K (Up, Enter) | 1 revision. The prop had no `physics` group. |
| Run | P on Run | The text "Prop is not Dynamic" showed again, and the Launch Prop node was selected. The Prop field showed "Missing". |

The frame tap gave these values. A tick is 1/60 s. The character is at the origin and looks along +z, thus a smaller z is nearer to the character. The file `windows-launch-flight.txt` has the samples from the launch to 6 ticks after the hit.

| Value | Head | Hips | Hips, second run |
| --- | --- | --- | --- |
| Frames in the record, ticks without a frame | 541, 0 | 541, 0 | 958, 3 |
| Start place | 0, 0.0999, 2.5 | 0, 0.0999, 2.5 | 0, 0.1, 2.5 |
| Hit: ticks after the launch | 25 | 21 | 21 |
| Hit: place of the ball centre | 0, 1.5467, 0.184 | 0, 0.9381, 0.2205 | 0, 0.9381, 0.2205 |
| Mean velocity of the 3 ticks before the hit sample (m/s) | 0, 1.88, -5.73 (speed 6.03) | 0, 1.13, -6.82 (speed 6.92) | 0, 1.13, -6.82 |
| Mean velocity of the 3 ticks after the hit sample (m/s) | 0, -1.23, 2.83 (speed 3.08) | 0, -0.94, 3.38 (speed 3.51) | 0, -0.94, 3.38 |
| Largest height | 1.5467 | 0.9397 | 0.9397 |
| Largest distance from x = 0 | 0 | 0 | 0 |
| Place at the end of the record | 0, 0.0998, 7.3815 (5.9 s after the launch) | 0, 0.0996, 8.5504 (5.48 s) | 0, 0.0997, 8.8841 (6 s) |

The hit sample is the last sample before the z speed changes its sign. In each run the ball went toward the character, stopped in front of the body, went back along +z, and came to the floor. The Mac record of the same cases (`launch-summary.txt`, `head-8` and `hips-8`) has the same hit ticks (25 and 21), the same hit places (0, 1.5467, 0.184 and 0, 0.9381, 0.2205), and the same largest heights. Thus the launch gives the same path on Windows with `webgl2` as on macOS.

`physicsProbe` showed `reacting` as an empty list in the full pass. This is correct for this commit: the reaction is not connected to the stage.

Pictures: `windows-launch-head-after.jpg` (the graph and the node fields after the Head run; no error text), `windows-launch-fixed-error.jpg` (the text and the selected node after the run with Body Fixed).

### Check 3: the place of the alert (finding 2)

The alert is one paragraph with the role `alert` at the end of the Inspector, after the last section (`apps/desktop/src/components/Inspector.svelte`, line 186). It is not a part of the Physics section. It shows the text "Too many physical props" and the three light budget texts. Thus the two alerts have the same place.

The Properties panel is a column 320 px wide. It scrolls when its content is higher than the column. The Inspector shows its section index (a row 39 px high) only when the sections do not fit in the column. The alert is 18 px high and has a top margin of 12 px. All values below are CSS px. The VM display has a scale of 200 % and a size of 1380 × 742 CSS px. "Page" is the client area of the window.

The 17th prop (`QA seventeen`, Body Off, sections Transform and Physics) gave these results. For each row but the maximized row, an accepted change (Visible off, then on, **P**) removed the old alert first. The maximized row was the first refusal and had no old alert. Then Body was set to Dynamic with **P** and **K**, and **R** gave the positions.

| Window (physical px), set by | Page | Column height | Before the change | After the refused change |
| --- | --- | --- | --- | --- |
| 2200 × 1200, W | 1087 × 545 | 507 | The content is 673 px high with the index. The column was at the end of its scroll range. | 8.1 px of the 18 px of the alert were in view. The column bottom cut 9.9 px. |
| Maximized, P (double-click on the title bar) | 1380 × 652 | 614 | The same | 8.1 px in view. 9.9 px cut. |
| 2200 × 1486, W | 1087 × 688 | 650 | The content (634 px, calculated) was in view without the index and without a scroll bar. | The content became too high. The index came, a scroll bar came, and the Body select moved 39 px down. The alert was fully out of view: its top was 15.4 px below the column bottom. |
| 2200 × 1630, W | 1087 × 760 | 722 | The same as the row above | The alert was fully in view, 30 px below the Body select. |

The limits that follow from these heights were calculated, not measured at each exact value:

- Column lower than 634 px (page lower than 672 px): the column scrolls. At the end of the scroll range, the alert shows only its top 8 px. At a different scroll position, the alert is fully out of view.
- Column from 634 px to 663 px (page from 672 px to 701 px): the alert is fully out of view.
- Column 664 px or higher (page 702 px or higher): the alert is fully in view.

The two windows 2200 × 1486 and 2200 × 1630 are higher than the work area of this display, and a part of each was above the top of the screen. Thus, on this display, no window that is fully on the screen shows the alert in full without a scroll. The refused change makes the scroll range longer (from 59 px to 89 px in the maximized window, and from 0 px to 53 px with the column height of 650 px). Thus a scroll down of approximately 10 px (maximized) or 34 px (column 650 px) shows the alert in full. These two distances were calculated. No scroll was done after the alert in this pass.

The light budget alert, at the maximized size: `QA light` is a directional light made with **O**, and the Back Light got shadows with **O**, thus the scene had 2 shadow lights. The Inspector of `QA light` (sections Transform, Light, Affect, Shadow) has a content height of 1170 px. With the column at the end of its scroll range, **P** on the Shadow box gave no revision, and the box stayed clear. The alert "Scene has the maximum of 2 shadow lights" came in the same paragraph. 8.3 px of its 18 px were in view and the column bottom cut 9.8 px. The app header showed `INVALID_INPUT` (finding 1). Thus the light budget alert is cut in the same way. The cut is a property of the alert place of the Inspector, not of the physics fields.

Pictures: `windows-alert-cut-maximized.jpg`, `windows-alert-light-cut.jpg`, `windows-alert-out-of-view.jpg` (page 1087 × 688), `windows-alert-in-view.jpg` (page 1087 × 760). Each picture shows the full page, also the part that was not on the screen.

### Findings of the second pass

No fix was made.

- Finding 1 occurs also for the light budget: the header shows `INVALID_INPUT` after a refused Shadow change.
- Finding 2 is measured in check 3. It is the same for the light budget alert.
- Finding 5 occurred again with the text "Prop is not Dynamic". Steps: run the graph with a prop that has Body Fixed. Set Body to Dynamic. Go back to the Blueprints panel. Result: the text is still there until the next run.

6. **A refused change can move the fields and put the alert fully out of view.** Steps: make 16 physical props. Use a window with a page height from 672 px to 701 px (CSS px), so that the Inspector of a prop with Body Off shows no section index. Select a 17th prop and set Body to Dynamic. Result: the section index comes, the Body select moves 39 px down, a scroll bar comes, and the alert is below the bottom edge of the panel. The select shows Off again and no reason is in view. (In this run the title bar was above the top of the screen, thus the header text of finding 1 was also not in view.)
7. **The alert of one asset shows in the Inspector of a different asset.** Steps: do the steps of finding 1. Then select a light. Result: the text "Too many physical props" is at the end of the Inspector of the light. In the same way, after a refused Shadow change on a light, the selection of a prop showed "Scene has the maximum of 2 shadow lights" at the end of the Inspector of the prop. The text goes away at the next accepted change.

### What stays in the VM after the second pass

- The source tree `%USERPROFILE%\source\opensekai-physics` (now the sources of this commit) and its `target`.
- The data folder of the app identifier, with the Catboy copy of the first pass. No show was saved in this pass.
- The helper scripts and the records of this pass (file names that start with `p2-`, and `revlog2.txt`) in the `physics` folder of the VM Agent folder. The tar file was deleted from the Agent folder. No Catboy file was put into the Agent folder in this pass.
- The app and the helper jobs were stopped. The VM runs.
