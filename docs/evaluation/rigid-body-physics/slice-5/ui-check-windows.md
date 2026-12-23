# Slice 5: UI check of the Reaction field on Windows

This file records the UI check of the Reaction field in the running app on Windows. The contract is `spdd/prompt/2026-12-23-physics-5-hit-reaction.md`, R20. The Mac screen was locked, thus the check used the QA VM.

The reaction is not connected to the stage in this commit. Thus the Reaction value has no effect on the motion, and this check is only a check of the field. `physicsProbe` showed `reacting` as an empty list in the full run.

A later run in the same VM, at a commit that has the reaction in the stage, is at the end of this file: [Third pass: the reaction](#third-pass-the-reaction). The sections before it are the record of the field check and did not change.

## Facts of the run

| Item | Value |
| --- | --- |
| Date | 2026-12-23 |
| Commit | `ce69fabe6b15015278084de2ace9abdd5617cb66` |
| Machine | VMPal VM "Windows VM 1 QA", Windows 11 24H2 ARM64 (build 26100.9711) |
| App | `opensekai-desktop.exe`, dev profile, WebView2, `OPENSEKAI_EVALUATION=1` |
| App identifier | `com.oshi-connect.opensekai.physicsqa` (set with `TAURI_CONFIG`) |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Character | Catboy ARKit VRM from the asset library of the app identifier, not in the repository. Entity `Catboy`, made with an operator patch. |
| Frontend | Built on the Mac from this commit. The page in the VM loaded `assets/index-Bbw0lv3-.js`, which is the script name of that build. |
| Build | 45.14 s. The build and the other facts of the run are in `../slice-4/ui-check-windows.md`, "Second pass". |
| Output | OBS was not used. |

## How the steps were driven

- **P**: pointer through VMPal `vmpal_act` (click, drag).
- **K**: keys through VMPal `vmpal_act`.
- **O**: operator WebSocket call. One `scenePatch` made the character and two props. `appStatus`, `sceneInspect`, and `physicsProbe` gave the scene revision, the saved scene, and the stage state.
- **R**: read of the page through the WebView2 remote debugging port (labels, values, limits, positions). No DOM event was sent to the page.

A watch script read the scene revision at an interval of 150 ms and wrote each change with the old and the new `physics` group. "1 revision" in this file means that the revision number went up by 1.

Steps 1 to 10 ran in a window with a page of 1382 × 702 CSS px. Steps 11 to 14 ran in the maximized window (page 1380 × 652 CSS px). The display scale is 200 %. The Properties panel is 320 px wide at the two sizes.

## Results

| R20 item | Result |
| --- | --- |
| The field shows when Collide is on and does not show when Collide is off | Passed |
| Range 0 to 2, default 1 | Passed |
| A typed value commits | Passed (with Enter) |
| A typed value out of the range sends no patch, and the field shows the scene value again | Passed. The basis for "no patch" is given below the steps. |
| The slider sends one patch on release | Passed |
| An edit of Collide keeps the stored reaction | Passed |
| An edit of Reaction keeps Collide | Passed with Collide on. Not run with Collide off: the field does not show then, thus the UI cannot make this edit. |
| Values at the defaults give no `physics` group | Passed |
| The reset mark shows for a changed Reaction at the right of the label row, and it resets the value | Passed |
| No helper text, no badge, no clipped control | Passed |
| The effect of Reaction on the motion | Not run. This commit does not have it. |

Not run: a commit of a typed value without Enter (for example with Tab), the arrow keys and the step buttons of the number field, and the field in its disabled state.

## Steps

The character was selected with **P** in Assets. **P** on "Physics" in the section index put the section in view.

| # | Step | Driven by | Result |
| --- | --- | --- | --- |
| 1 | The default state | R, O | The section has the Collide box (set), and Reaction with a slider and a number field. The number field shows 1 and has the limits 0 and 2 and the step 0.01. The slider is at the middle. No reset mark shows. The character has no `physics` group. The text of the section is "Physics", "Collide", "Reaction" and nothing more. |
| 2 | Typed 1.5 | P on the number field, K (Ctrl+A, `1.5`, Enter) | 1 revision. The scene has `{"collide":true,"reaction":1.5}`. The slider is at 3/4. The mark "Reset Reaction" shows at the right of the label row. Its right edge is the right edge of the section (not clipped). |
| 3 | Typed 2.5 | P, K | No revision. The field showed 1.5 again. |
| 4 | Typed -1 | P, K | No revision. The field showed 1.5 again. |
| 5 | Typed 0 | P, K | 1 revision, `reaction` 0. The slider thumb was at the left end. |
| 6 | Typed 2 | P, K | 1 revision, `reaction` 2. The slider thumb was at the right end. |
| 7 | Drag of the slider from the right end to the left, 1.5 s | P | 1 revision at release: `reaction` 2 to 0.46. No revision came during the drag. |
| 8 | Collide off | P on the box | 1 revision: `{"collide":false,"reaction":0.46}`. The Reaction field and its mark did not show. The mark "Reset Collide" showed at the right of the Collide row. `characterBodies` went from 17 to 0. |
| 9 | Collide on | P on the box | 1 revision: `{"collide":true,"reaction":0.46}`. The Reaction field showed 0.46 again with its mark. The Collide mark went away. `characterBodies` 17. |
| 10 | Reset of Reaction | P on the mark | 1 revision: the `physics` group changed to `null`. The field showed 1. The mark went away. |
| 11 | Typed 1.5 | P, K | 1 revision: `{"collide":true,"reaction":1.5}`. Picture `windows-reaction-changed.jpg`. |
| 12 | Collide off | P on the box | 1 revision: `{"collide":false,"reaction":1.5}`. Only the Collide row and the mark "Reset Collide" showed. Picture `windows-reaction-collide-off.jpg`. |
| 13 | Reset of Collide | P on the mark | 1 revision: `{"collide":true,"reaction":1.5}`. The Reaction field showed 1.5 again. |
| 14 | Typed 1 | P, K | 1 revision: the `physics` group changed to `null`. No mark showed. |

Steps 2 to 7 and step 11 changed Reaction with Collide on, and `collide` stayed `true` in each group. Steps 8, 9, 12, and 13 changed Collide, and the stored `reaction` stayed.

The basis for "no patch" in steps 3 and 4: the revision did not change, and the page had no element with the role `alert` after each step. The Inspector shows such an element after each refused patch (`apps/desktop/src/components/Inspector.svelte`, line 186). A record of the IPC calls was not run, thus the absence of a call was not measured directly.

A typed value gave 1 revision for the full text, not 1 revision for each key. Compare this with the Speed (m/s) field of the Launch Prop node (finding 3 of the slice 4 check), which changes at each key.

## Layout

- The Reaction row has the same parts as the number rows of a prop: the label row with the reset mark at its right end, then the slider and the number field.
- The number field ends at the right edge of the section (x 1351 of 1351 in the first window, x 1349 of 1349 in the maximized window). The slider and the field do not overlap. No control was clipped.
- The section has no helper text and no badge. Each control had an effect on the scene.
- In the maximized window, the Physics section is at the end of the Properties panel, above the Debug section. The panel must scroll to show the Reaction row. This is the usual behaviour of the panel.

## Findings

None for the Reaction field.

The slice 4 file has two findings of this run that are not about this field: the alert at the end of the Inspector can be out of view, and it stays when a different asset is selected ("Second pass", findings 6 and 7).

## Third pass: the reaction

This section records the hit reaction in the running app on Windows. It is a third run in the same VM, on 2026-12-23, at a commit that has the reaction in the stage. The contract is `spdd/prompt/2026-12-23-physics-5-hit-reaction.md`. The numbers of macOS are in `../../rigid-body-physics.md`, "Slice 5: hit reaction", and this section gives them next to the numbers of Windows.

Each number is from the frames of the session or from `physicsProbe`. The pictures are from the editor preview. OBS was not used, and this pass is not a part of the gate of the contract (R23). The look decision of gate item 2 stays with the owner (R24).

### Facts of the third pass

| Item | Value |
| --- | --- |
| Date | 2026-12-23, 09:12 UTC to 09:41 UTC |
| Commit | `c5bf1c186750bb25ef78b84d039dd1bfb1e88d2b`. From the commit of the second pass (`ce69fabe`) to this commit, only `packages/session/src/physics/` and tests of the session changed in `packages` and `apps`. |
| Machine, app identifier | The same as above: VMPal VM "Windows VM 1 QA", Windows 11 24H2 ARM64, `com.oshi-connect.opensekai.physicsqa` |
| App | `opensekai-desktop.exe`, dev profile (not optimized), WebView2, `OPENSEKAI_EVALUATION=1`, started with the script of the second pass |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Character | Catboy (asset `avatar_7b7c…4373`) from the asset library of the app identifier. Entity `qa_cat` at the origin, in its rest pose (a T-pose), without tracking and without an animation. |
| Props | `qa_ball` and `qa_ball2`: a box mesh with a scale of 0.2 and a Dynamic body with the shape sphere (radius 0.1 m), 1 kg, friction 0.5. The bounce was 0.5 in the first 2 records and 0.3 (the value of the macOS runs) in each record after them. A picture shows a prop as a box. |
| Frontend | Built on the Mac from this commit. The page in the VM loaded `assets/index-BwgkVRkA.js`, which is the script name of that build. |
| Sources in the VM | All items of the tree but `target` were removed. Then the tar file of this commit was extracted into the tree. `tar` gave exit code 1 with 21 error lines for links below `.claude/skills`. The build does not use them. |
| Build | 32.08 s (`cargo` reported "Finished" in 32.08 s). |
| App starts | 3. `loadMs` of the engine was 1299.6, 452.6, and 254.9. The error output of the app was empty in the second and the third start. The start script writes that file again at each start, and the file of the first start was not read. |
| Load | The VM ran on the Mac while a release build of a different worktree and other work used the Mac. The 1-minute load average of the Mac was 6.0 to 11.4. The load in the VM was not read. |
| Output | `output_main` had only the frame tap as a client. OBS was not used. OBS timing: not measured. |
| Usual data folder | `%LOCALAPPDATA%\com.oshi-connect.opensekai\` had 371 files, and its newest file had the time 2026-12-23T05:45:42.12 UTC, before the first start and after the last stop of the app (569,004,815 bytes after the stop). |

### How the third pass was driven

- **O**: operator WebSocket calls. `scenePatch` made the character and the 2 props. `blueprintEdit` made 3 graphs, each with a Manual Trigger and a Launch Prop node at 8 m/s: ball 1 at Head, ball 1 at Hips, and ball 2 at Head. `blueprintRun` ran a launch. `sceneInspect` and `appStatus` gave the saved scene and the state of the preview.
- **T**: the frame tap. One Node process in the VM was a renderer client of `output_main` that draws nothing. It kept each frame (the tick, the place of a ball, and the bone offsets of each pose), it sent the operator calls of its plan at set times, and it called `physicsProbe` at an interval of 40 ms (500 ms in the run of 3 minutes). Thus the frames, the launches, and the probe values of a record have one clock.
- **P**, **K**, **R**: as above. The Reaction field and the Collide box of check 3 and check 7 were driven with the pointer and the keys.
- **Pictures**: the screencast of the page through the WebView2 remote debugging port, during one launch.

The counts use the method of the macOS evidence ("Slice 5: hit reaction", "Method"): the hit tick is the tick before the first frame with an offset, the length is the number of ticks from the hit tick to the last tick with an offset, and the change in one tick is the change between 2 frames divided by the number of ticks between them. A frame of the tap had 0, 1, or 2 new ticks, and 3 in a small number of frames. A length is exact only when the first and the last frame of the reaction had 1 tick. Catboy had no other source of bone offsets, thus each bone offset in a frame is a physics offset.

Ball 1 started on the floor at `[0, 0.1, 2.5]`, in front of the character, as on macOS. Ball 2 started at `[0, 0.1, -2.5]`, behind the character. A first run of check 4 had ball 2 at `[0.6, 0.1, 2.5]`; that run had no second hit and is not used. Its cause was not examined.

The numbers of each record are in [windows-pass-3.txt](windows-pass-3.txt). The records and the scripts are not in the repository.

### Results of the third pass

| # | Check | Windows | macOS | Result |
| --- | --- | --- | --- | --- |
| 1 | A calm character, with a Dynamic ball at rest in the scene | 2 runs of 10 s (543 and 600 frames): no frame had a bone offset. `reacting` was empty in each of the 98 probe calls. | No frame with an offset in 1620 frames | Passed |
| 2 | A launch at Head, 8 m/s, Reaction 1 | 8 launches in 2 runs, and 90 launches in check 5. Each launch gave one reaction, and for each reaction at least one probe call listed `qa_cat` in `reacting` (also for each of the 90 of check 5, where no call listed it outside a reaction). In each of the 8: neck 21.11°, head 18.96°, chest 1.88° at most, the arm bones 1.19° at most. Each offset was below 1° after 20 or 21 ticks. The largest change was 6.35° in one tick, and 9.66° in a frame with 2 ticks. The length was 41 ticks in each of the 6 reactions that had frames with 1 tick at the two ends. The hit came 25 ticks after the launch (the first launch of each run; the tap does not give this for a later launch). | Neck 21.11°, head 18.96°, chest 1.88°, arm bones 1.19°. Below 1° after 20 ticks. 6.35° in one tick. 41 ticks. The hit 25 ticks after the launch | Passed. The values are equal |
| 2 | A launch at Hips | 4 launches in 2 app starts: the ball turned at `[0, 0.9381, 0.2205]`, 21 ticks after the first frame after the launch call. No frame had an offset, and `reacting` stayed empty. | The hit 21 ticks after the launch. No reaction | Passed |
| 3 | Reaction 0.25, typed in the Inspector | The scene had `{"collide":true,"reaction":0.25}`. 3 launches: neck 6.05° and head 5.76° in 2 of them, 1.66° in one tick, each offset below 1° after 15 to 17 ticks, length 35 to 37 ticks. In the third launch the tick of the largest offset had no frame (5.39° and 5.06°). No reaction of this run had frames with 1 tick at the two ends. | Neck 6.05°, head 5.76°, 1.66° in one tick, below 1° after 14 or 15 ticks, 36 ticks | Passed. The values are equal, inside the error of the method |
| 3 | Reaction 2, typed in the Inspector | The scene had `{"collide":true,"reaction":2}`. 3 launches: neck 30.00° in each, head 24.00° in 1 launch and 24.47° in 2 launches, 8.00° in one tick at most, 16.0° in a frame with 2 ticks, each offset below 1° after 20 or 21 ticks, length 41 or 42 ticks. See finding 1 for the 2 launches with 24.47°. | Neck 30.0° (its limit), head 24.0°, 8.0° in one tick (the limit), 16.0° in a frame with 2 ticks, below 1° after 20 ticks, 41 ticks | Passed, with finding 1 |
| 3 | The reset mark of Reaction | **P** on the mark: the `physics` group changed to `null`, the field showed 1, and the mark went away. | Not run on macOS | Passed |
| 4 | A second launch during a reaction | 6 pairs in 2 app starts: a launch of ball 1 from the front, and 0.25 s later a launch of ball 2 from behind. The first hit gave neck 21.11° and head 18.96° in each pair. The second hit changed the offsets from tick 15 after the first hit, when the neck was 3.2° to the back. The neck went through its rest rotation to 7.22° to the front in 4 ticks. The largest change was 6.35° in one tick (in the first hit), and 8.71° in a frame with 2 ticks. From tick 15 on, the largest change was 4.64° in one tick. After the second hit: chest 4.46° at most, arm bones 3.92° at most. Each offset was below 1° after 27 or 28 ticks from the first hit, and the length was 50 or 51 ticks from the first hit. `resets` was 0. | The 2 balls came from the same place, in front. Second hit 15 or 16 ticks after the first, 21.15° to 21.18° after it, 6.35° in one tick, 41 ticks after the second hit | Passed: no change was above 8° in one tick. The angle after the second hit has no value on macOS to compare with (finding 2) |
| 5 | A run of 3 minutes with one launch each 2 s | 90 launches in 184 s, and each returned `ok`. 90 reactions started and 90 ended, with 79 to 82 ticks without an offset between 2 reactions. No value was not finite in 10762 frames. Each of the 364 probe calls showed `ready` and 0 resets, and the last call listed no character in `reacting`. `stageMs`: 0.267 ms mean and 1.5 ms largest in the first minute, 0.253 ms and 1.1 ms in the last minute. See [the run of 3 minutes](#the-run-of-3-minutes). | 5 minutes with the idle animation: 150 launches, 150 reactions started and ended, `ready`, 0 resets | Passed |
| 6 | A picture of the preview near the largest offset, and one at rest | 3 pictures. See [the pictures](#the-pictures-of-the-third-pass). | Pictures and videos from the output page, not from the preview | Made. The look is not decided here |
| 7 | Collide off | The Collide box cleared with **P**: the scene had `{"collide":false,"reaction":1}`, and `characterBodies` went from 17 to 0. Then 3 launches at Head: each was refused with `INVALID_INPUT` and the message "Character has no physics bodies", the ball stayed at its place, no frame had an offset, and `reacting` stayed empty. The reset mark of Collide then set the group to `null` again (`characterBodies` 17). A ball that was in flight when Collide went off passed through the head: see finding 3. | Not run in the running app on macOS | No reaction started. The ball of a launch did not pass through, because a launch at a character with Collide off does not start (finding 3) |

### The run of 3 minutes

Catboy in its rest pose, Reaction 1, one launch of ball 1 at Head each 2 s. This is a debug build in WebView2 in a VM, on a Mac under load. The 1-minute load average of the Mac was 6.8 at the start and 6.2 at the end.

- **Size:** the largest offset of each reaction was on the neck, 19.85° to 21.11°. A value below 21.11° is a reaction in which the tick of the largest offset had no frame. Each offset was below 1° after 20 to 22 ticks. The largest change was 6.35° in one tick. The largest change in one frame was 16.0°, in a frame with 3 ticks (the neck from 5.09° to 21.11°).
- **Ends:** the tap gives a length of 41 ticks for 61 reactions, 40 for 18, and 42 for 11. Each of the 37 reactions that had frames with 1 tick at the two ends had 41 ticks.
- **Session time:** 11042 ticks in 184.0 s, which is 60.0 ticks in a second. Of the 10762 frames, 1681 (16%) had the tick of the frame before them, 1938 had 2 ticks, and 12 had 3 ticks. No frame had more than 3 ticks.
- **Stage time** (`stageMs` of 2 probe calls in a second; app timing; 1 character with 17 bodies and 2 props; a minute counts from the first probe call):

| Part of the run | Probe calls | Mean of `stageMs.mean` | Range of `stageMs.mean` | Calls with `stageMs.max` above 2 ms | Largest `stageMs.max` |
| --- | --- | --- | --- | --- | --- |
| First minute | 119 | 0.267 ms | 0.21 ms to 0.36 ms | 0 | 1.5 ms |
| Second minute | 119 | 0.253 ms | 0.20 ms to 0.33 ms | 0 | 1.3 ms |
| Last minute | 119 | 0.253 ms | 0.20 ms to 0.33 ms | 0 | 1.1 ms |

- The stage time of the last minute is not above that of the first minute.
- Do not compare these times with the 0.72 ms of the 5-minute run on macOS as the speed of the two machines. The macOS run had the idle animation, the frontend from the Vite development server, and a worker clock with steps of 1 ms. This run had the built frontend, a character in its rest pose, and a clock with steps of 0.1 ms.
- The stage time in the other records: 0.15 ms and 0.24 ms mean for a calm character, 0.09 ms with Collide off (no character body), and 0.24 ms to 0.39 ms in the records with launches.
- **Slow stage frames after an app start:** in the record with the first launches after the first start, `stageMs.max` was 11.9 ms in the probe calls after the first launch call, and up to 7.2 ms later in that record. After the third start it was 7.2 ms and 5.8 ms after the 2 launches at Hips, which were the first launches of that start, and 3.2 ms for the first reaction. In each other record the largest `stageMs.max` was 1.7 ms or less. The macOS evidence has 10 ms to 12 ms for the first launch after an app start.

### The pictures of the third pass

| File | Content |
| --- | --- |
| [windows-reaction-rest.jpg](windows-reaction-rest.jpg) | The editor preview before the launch |
| [windows-reaction-head-back.jpg](windows-reaction-head-back.jpg) | The editor preview 634 ms after the launch call, which is the picture of the burst with the largest motion of the head |
| [windows-reaction-head-pair.jpg](windows-reaction-head-pair.jpg) | The head in the 2 pictures, side by side: at rest on the left |

![The head of Catboy from its left side. Left: at rest, upright. Right: after the hit, the head leans back and the prop goes away from the face](windows-reaction-head-pair.jpg)

- The case is check 2: a launch of ball 1 from the front at Head, Reaction 1 (neck 21.11°, head 18.96° in the frames of the same case).
- The burst and the frame tap did not run at the same time, so these pictures have no frame values of their own launch.
- The camera of the scene is in front of the character. From there the picture of the prop covers the face in the pictures around the hit. Thus an operator patch moved the camera to the left side of the character (`[1.7, 1.42, 0.12]`, with a view along −x) before the burst, and a second patch moved it back after the burst.
- The burst has 12 pictures from 382 ms to 773 ms after the launch call, about 35 ms apart. The prop is at the face in the picture at 561 ms. The head is farthest back in the picture at 634 ms.

What the pictures show, as the agent that made them sees it. This is not the decision of R24.

- **At rest:** Catboy is in the T-pose, and the face points to the left of the picture. The head is upright above the hood.
- **After the hit:** the prop is in front of the face and goes away from it and down. The head leans back, away from the prop: the face is about 16 px farther to the right than at rest (an estimate from the pictures; the preview is 741 px wide), the chin is up, and the hair at the back of the head is lower on the hood. The hood, the shoulders, and the arm are at the same place in the 2 pictures.
- In the next 2 pictures of the burst (668 ms and 704 ms) the face comes back, and in the last picture (773 ms) the head is near its rest position.

### Findings of the third pass

1. **Reaction 2: the first shown offset of a reaction was 10.03° in a frame with 2 ticks.** In 2 of the 3 launches with Reaction 2, the first frame of the reaction had 2 ticks. In that frame the chest and the arm bones had the values of one step of the reaction (the values of the first frame of the first launch, which had 1 tick), and the neck showed 10.03° where the frame with 1 tick showed 8.00°. The next frames showed 18.03°, 26.03°, and 30.00°, and the head went to 24.47° in place of 24.00°. The cause is in the code: the limit of a frame is `REACTION_MAX_STEP` times the number of steps of the frame (`packages/session/src/physics/reaction.ts`, `showReaction`), so a frame with 2 ticks permits 16°, also when the reaction started in its second tick. By the method of this file the change is 5.0° in one tick (10.03° in 2 ticks), and no change in these runs was above 8.00° in one tick or 16.0° in a frame with 2 ticks. The macOS evidence gives 16° in a frame with 2 ticks as an observed limit. This case adds that one step of a reaction can show more than 8°. The contract gives the limit as "8° at most in one tick" (D12). This finding does not say if the case agrees with that text.
2. **A hit on the head from behind gave a smaller offset than a hit from the front.** 3 single launches of ball 2 from `[0, 0.1, -2.5]` at Head, with the values of ball 1 and Reaction 1: neck 7.92°, head 7.39°, chest 4.5° at most, arm bones 4.0° at most, 3.8° in one tick, each offset below 1° after 14 or 15 ticks, length 37 ticks. A launch from the front gave 21.11° on the neck. The cause was not examined. The macOS runs had no launch from behind. Thus the second hit of check 4 is not the second hit of the macOS run.
3. **With Collide off, a launch at a part of the character does not start.** Each of the 3 launches came back as `INVALID_INPUT` with the message "Character has no physics bodies" and the ID of the Launch Prop node. This is the check of the launch contract (slice 4, R10). The slice 4 evidence lists this message as not seen in the running app; here it came in the reply of the operator call. What the editor shows for it was not examined. To see a ball go through the character, 3 more launches started with Collide on, and an operator patch (not the UI) cleared Collide about 0.1 s after each launch, before the hit. Each ball passed the place of the head (`[0, 1.59, 0.02]`, 26 ticks after the launch) and was at z = −4.7 behind the character 1.3 s after the launch. `characterBodies` was 0 at that time, no frame had an offset, and `reacting` stayed empty.
4. **In 1 of the 3 app starts the preview drew no entity.** After the first start, the preview showed only its background. The frame status of the preview had the warning "Room fill unavailable: THREE.WebGLTextureUtils: Unsupported WebGL type: undefined" with the asset ID of Catboy, and the console of the preview worker had "THREE.WebGPURenderer: WebGL Device Lost" and "WebGL: CONTEXT_LOST_WEBGL: loseContext: context lost". `loadMs` of the engine was 1299.6 in that start. The session and the stage operated: the records of that start (check 1, check 2, and the first 3 pairs of check 4) have the same values as the records of the other starts. After the second and the third start the preview drew the scene and had no warning. The cause is unknown. The load average of the Mac was about 11 at the first start. The renderer code did not change after the second pass, which did not have this.
5. **A frame of the session had 0, 1, 2, or 3 ticks.** In the run of 3 minutes, 16% of the frames had the tick of the frame before them (8% in the 5-minute run on macOS), and 12 frames had 3 ticks. A picture can thus show the change of 2 or 3 ticks: 9.66° and 16.0° with Reaction 1 in these runs. In 3 records of the first start (the launches with a bounce of 0.3, the launches at Hips, and the pairs of check 4), 98.7% to 100% of the frames had 1 tick. This is the frame timing of the session in a VM on a Mac under load, not a part of the reaction.

### Not run in the third pass

- OBS, and the output page. The pictures are from the editor preview, and there is no video.
- A character that moves: the idle animation, a pose preset, a character that goes to the ball, and live tracking.
- A launch at Chest. Two characters, 16 props, and the stage time of gate item 4.
- A run of 5 minutes (this run had 3 minutes). The editor minimized: the fourth pass below has it.
- A second launch from the same side as the first (the macOS case), and a second launch with Reaction 0.25 or 2.
- Collide off, a hidden character, or `reaction` 0 during a reaction (R17).
- The key event: each launch came from a Manual Trigger through the operator call.
- A release build, and a Windows machine that is not a VM. The load in the VM.
- What the editor shows for a refused launch.

### State of the VM after the third pass

The app is stopped, no WebView2 process of the app is left, and no helper process runs. The source tree with its `target`, the data folder of the app identifier, and the helper scripts and the records in the `physics` folder of the VM Agent folder stay. The tar file was deleted from the Agent folder.

## Fourth pass: the editor minimized

This section records the hit reaction while the app window is minimized on Windows. It is a fourth run in the same VM, on 2026-12-23, with the build of the third pass. Gate item 3 of the contract (R23) has the part "the motion continues with the editor minimized", and the third pass did not run it. This pass runs that part on Windows only.

Each number is from the frames of the session or from `physicsProbe`. OBS was not used, and no renderer drew the frames of `output_main`. Thus this pass shows that the session continues and sends its frames. It does not show a picture in OBS.

### Facts of the fourth pass

| Item | Value |
| --- | --- |
| Date | 2026-12-23, 10:14 UTC to 10:31 UTC. Each time in this section is UTC, from the clock of the VM. |
| Commit | `c5bf1c186750bb25ef78b84d039dd1bfb1e88d2b`. The binary of the third pass (written at 09:12 UTC) was used. It was not built again. |
| Machine, app identifier | The same as above: VMPal VM "Windows VM 1 QA", Windows 11 24H2 ARM64, `com.oshi-connect.opensekai.physicsqa` |
| App | `opensekai-desktop.exe`, dev profile (not optimized), WebView2, `OPENSEKAI_EVALUATION=1`, started with the script of the second pass. One start, at 10:15:10. `loadMs` of the engine was 385.2. The error output of the app was empty at the end. |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Scene | The scene of the run of 3 minutes of the third pass, made again with operator calls after the start: Catboy (`qa_cat`) at the origin in its rest pose, `qa_ball` at `[0, 0.1, 2.5]` and `qa_ball2` at `[0, 0.1, -2.5]`, each a Dynamic sphere of 1 kg with bounce 0.3 and friction 0.5. Reaction 1. Each launch is `qa_ball` at Head with 8 m/s. `physicsProbe` gave `ready`, 17 character bodies, 2 props, and 0 resets before the first record. |
| Preview | The preview drew the scene after the start and after each restore of the window, and `appStatus` gave no warning. |
| Load | The 1-minute load average of the Mac was 4.1 at 10:14, 7.4 at 10:16, 9.6 at 10:17, 9.2 at 10:20, and 6.5 at 10:26. The load in the VM was not read. |
| Output | `output_main` had only the frame tap as a client. OBS was not used. OBS timing: not measured. |
| Usual data folder | `%LOCALAPPDATA%\com.oshi-connect.opensekai\` had 371 files, its newest file had the time 2026-12-23T05:45:42.12 UTC, and its size was 569,004,815 bytes, before the start and after the stop of the app. |

### How the fourth pass was driven

- **O** and **T**: as in the third pass, with the same client. One Node process in the VM was a renderer client of `output_main` that draws nothing. It kept each frame, it sent a `blueprintRun` call for each launch at a set time, and it called `physicsProbe` at an interval (40 ms in the 2 short records, 500 ms in the others).
- **The window**: a click with the pointer on the minimize button of the title bar minimized the app window. A click on the taskbar button of the app restored it.
- **The state of the window**: a PowerShell script read Win32 values of the top-level window with the title "OpenSekai" and the class "Tauri Window": `IsIconic`, `IsWindowVisible`, the `showCmd` value of `GetWindowPlacement`, `GetWindowRect`, and if it is the foreground window. A first form of the script used the main window handle of the .NET process object. With the app window minimized, that handle was a different window of the process (class "Tao Thread Event Target", 13 × 13). The one value of that form that was read during a minimized time is not used. Each value below is from a list of all top-level windows of the process.
- **Before the first record**, the window of the start script was in front of the app window. It was minimized, and the app window was the foreground window in each record with the window shown.
- The counts use the method of the third pass. The numbers of each record and each value of the window state are in [windows-minimized-pass-4.txt](windows-minimized-pass-4.txt). The records (8.6 MB) and the scripts are not in the repository.
- The screenshot after the minimize click showed the desktop of the VM and a File Explorer window, and no app window. It is not in the repository, because it shows files of the VM that are not a part of this check.

### Results of the fourth pass

| # | Check | Window shown | Window minimized | Result |
| --- | --- | --- | --- | --- |
| 1 | The state of the app window | `IsIconic` False, `showCmd` 1, rectangle `[0,0,1395,757]`, foreground window, in each of the 6 reads before and after the records with the window shown | `IsIconic` True, `showCmd` 2 (minimized), rectangle `[-16000,-16000,-15920,-15986]`, in each of the 6 reads: 2 during and 1 after the first minimized record, and 1 before, 1 during, and 1 after the second | The window was minimized during the 2 minimized records |
| 2 | A launch at Head, 8 m/s, Reaction 1: the values of a reaction | 3 launches, one each 4 s: neck 21.11° in 2 of them, head 18.96°, chest 1.88°, arm bones 1.19°, each offset below 1° after 20 ticks, length 40 or 41 ticks. In the third launch the tick of the largest offset had no frame (19.85° and 17.10°). 15 more launches in the record of 34 s: neck 21.11° in 11 and 19.85° in 4, below 1° after 20 or 21 ticks, 6.35° in one tick at most. | 300 launches in the 2 records: neck 21.11° in 226 reactions, 19.85° in 71, and 17.22° in 3; head 18.96° at most; chest 1.88° and arm bones 1.19° at most; each offset below 1° after 20 to 22 ticks; 6.35° in one tick at most. A value below 21.11° is a reaction in which the tick of the largest offset had no frame. Each of the 51 reactions that had frames with 1 tick at the two ends had 41 ticks. | Passed. The values are equal to the values with the window shown and to the values of the third pass |
| 3 | One launch each 2 s: each reaction starts and ends | 15 launches in 34 s. Each call returned `ok`. 15 reactions started and 15 ended, with 79 to 82 ticks without an offset between 2 reactions. | First record: 90 launches in 184 s, 90 reactions started and 90 ended, 78 to 83 ticks without an offset between 2 reactions. Second record: 210 launches in 424 s, 210 started and 210 ended, 75 to 85 ticks between 2 reactions. Each call returned `ok`. For each reaction a probe call listed `qa_cat` in `reacting`, and the last probe call of each record listed no character. | Passed |
| 4 | The time of the session | 60.0 to 60.4 ticks in a second in the 4 records. 58.3, 59.0, 58.1, and 60.0 frames in a second. 25% to 29% of the frames had the tick of the frame before them. The largest time between 2 frames was 48 ms. | 60.0 ticks in a second in the 2 records, and 59.98 to 60.02 in each minute of them. 58.1 frames in a second in the first record (57.8 to 58.2 in each minute) and 56.3 in the second (55.8 to 57.0 in each minute). 21% and 24% of the frames had the tick of the frame before them. The largest time between 2 frames was 47 ms in the first record and 174 ms in the second (finding 2). | The session did not stop and did not slow down. See finding 1 for the frame rate |
| 5 | The engine | `ready` and 0 resets in each of the 734 probe calls of the 4 records. No value was not finite in 3821 frames. | `ready`, 0 resets, no error, and no skipped body in each of the 1204 probe calls. No value was not finite in 34564 frames. | Passed |
| 6 | Stage time (`stageMs`; app timing; 1 character with 17 bodies and 2 props) | Record of 34 s: 0.273 ms mean, 3.1 ms largest. In the first record after the app start, the first 2 launches had 7.9 ms and 6.9 ms largest (see the third pass, "Slow stage frames after an app start"). | First record: 0.260 ms mean and 1.3 ms largest in minute 1, 0.254 ms and 1.3 ms in minute 3. Second record: 0.240 ms and 1.6 ms in minute 1, 0.241 ms and 3.6 ms in minute 6, 0.290 ms and 15.6 ms in minute 7 (finding 2). | The mean stage time with the window minimized is not above the mean with the window shown. For the single slow frames, see finding 2 |
| 7 | A launch after each restore | After the first minimized record: neck 21.11°, head 18.96°, below 1° after 20 ticks, 6.35° in one tick, 41 ticks (frames with 1 tick at the two ends). After the second: neck 21.11°, head 18.96°, below 1° after 20 ticks, 41 ticks. The preview drew the scene in the screenshot after each restore. | — | Passed |

The first minimized record: the screenshot after the minimize click, which is from before the start of the record at 10:17:40, showed no app window, and the 3 values from 10:18:22 to 10:20:51 show a minimized window. The second minimized record: the values show a minimized window from 10:22:12, before the start of the record, to 10:29:17, after its end. That is 7 minutes and 5 seconds.

### The 2 minimized records by the minute

Each row is one minute of a record. The time counts from the start of the record. The first record started less than 20 s after the minimize click, and the second less than 35 s after it.

| Record | Minute | Frames in a second | Ticks in a second | Mean of `stageMs.mean` | Largest `stageMs.max` |
| --- | --- | --- | --- | --- | --- |
| First (184 s) | 1 | 58.15 | 60.02 | 0.260 ms | 1.3 ms |
| | 2 | 57.84 | 59.99 | 0.253 ms | 1.4 ms |
| | 3 | 58.24 | 59.99 | 0.254 ms | 1.3 ms |
| Second (424 s) | 1 | 57.01 | 60.01 | 0.240 ms | 1.6 ms |
| | 2 | 56.49 | 59.99 | 0.240 ms | 7.9 ms |
| | 3 | 55.97 | 60.00 | 0.238 ms | 1.4 ms |
| | 4 | 56.10 | 59.99 | 0.239 ms | 2.5 ms |
| | 5 | 55.93 | 59.98 | 0.244 ms | 1.3 ms |
| | 6 | 55.79 | 60.01 | 0.241 ms | 3.6 ms |
| | 7 | 56.94 | 59.99 | 0.290 ms | 15.6 ms |

- The rate of the frames and of the ticks did not change after the window had been minimized for 5 minutes. That time was in minute 5 of the second record, and minutes 6 and 7 have the rates of minutes 1 to 5.
- In the second record, 7204 frames had 2 ticks, 65 had 3 ticks, and 4 had 4 to 6 ticks. The largest change of an offset in one frame was 17.09°, in a frame with 3 ticks (the neck from 0° to 17.09°). In the first record no frame had more than 2 ticks, and the largest change in one frame was 12.0°.

### Findings of the fourth pass

1. **The session continued at its rate while the window was minimized, and the frame rate of the second minimized record was 2 to 4 frames in a second below the rate with the window shown.** The ticks stayed at 60.0 in a second, so the simulation did not slow down. The frames: 58.1 in a second in the first minimized record, which is in the range of the 4 records with the window shown (58.1 to 60.0), and 56.3 in the second. The cause of the lower rate in the second record was not examined. The load of the Mac changed during the pass, and this pass cannot separate that from an effect of the minimized window. A frame that does not come is not a lost step: the next frame has 2 ticks.
2. **About 10 s with long frame times in the second minimized record.** From 378 s to 388 s of that record (about 10:28:30 to 10:28:40) and at 404 s, 9 times between 2 frames were above 50 ms (174 ms at most), 9 frames had 3 to 6 ticks (each of the 4 frames of the record with more than 3 ticks is one of them), `stageMs.max` was 9.7 ms, 6.9 ms, 15.6 ms, and 14.9 ms in the probe calls, and one operator call took 101 ms (each other call of the record: 22 ms at most). This check started no command in the VM in that time. The 7 reactions of that time started and ended with the values of the other reactions. The cause is unknown. The same record has 3 more single slow stage frames: 7.9 ms at 75 s, 2.5 ms at 229 s, and 3.6 ms at 352 s. The first minimized record has none above 1.4 ms. The macOS evidence also has single slow stage frames with an unknown cause.
3. **The preview client reported frames while the window was minimized.** `appStatus` showed `preview_main` as connected, with a last frame at tick 10127 before the first minimized record and at tick 21229 after it, while the window was still minimized. This pass did not examine if the preview drew pictures in that time.

### Not run in the fourth pass

- macOS. The part "the editor minimized" of gate item 3 stays open there.
- OBS, and the output page: no renderer drew the frames. A picture or a recording of a reaction with the editor minimized was not made.
- A minimized time of more than 7 minutes.
- A window that is not shown for a different cause: a window behind other windows, a locked screen, a display that is off.
- A character that moves: the idle animation, a pose preset, and live tracking. Two characters and 16 props.
- A release build, and a Windows machine that is not a VM. The load in the VM.
- If the preview draws while the window is minimized.

### State of the VM after the fourth pass

The app is stopped, no WebView2 process of the app is left, and no helper process runs. The VM is suspended again, as it was before the pass. The plans, the records, and the 2 window scripts of this pass (files with the prefix `p4-`) stay in the `physics` folder of the VM Agent folder. No tar file was put in the Agent folder.

## Fifth pass: a gizmo drag, a key event, and OBS in the VM

This section records 3 checks that the evidence listed as open. It is a fifth run in the same VM, on 2026-12-23, with the build of the third pass.

- Part A: a drag of the Move gizmo with the pointer. This is the user path of design call C23 (a Fixed prop that a user moves), of check 3 of the slice 3 contract ("A gizmo drag: what the props do"), and of check 5 of the slice 2 contract ("A gizmo drag of a Dynamic prop: what the prop does, and what the transform fields show", design call C10). The checks before this pass used transform patches, not a pointer.
- Part B: a key event as the trigger of a launch, with the app window in front, behind a different window, and minimized.
- Part C: OBS in the VM. **Part C did not run.** (It ran later, with a backup of the OBS configuration: [the seventh pass](#seventh-pass-obs-in-the-vm-with-its-opengl-renderer).) OBS in this VM has no configuration of its WebSocket server, and the rule of this check was to keep the configuration of OBS as it is. This part gives only the facts that were read without a start of OBS.

Each number of part A and part B is from the frames of the session or from `physicsProbe`. This pass is not a part of the gate of the contract (R23). The OBS checks of the gate name OBS on macOS, and OBS in a Windows VM would be a related result only. No gate statement changes with this pass.

### Facts of the fifth pass

| Item | Value |
| --- | --- |
| Date | 2026-12-23, 10:42 UTC to 11:06 UTC, and 11:17 UTC to 11:23 UTC for rows 8 and 9 of part A and row 8 of part B. The VM was suspended between the 2 times. Each time in this section is UTC, from the clock of the VM. |
| Commit | `c5bf1c186750bb25ef78b84d039dd1bfb1e88d2b`. The binary of the third pass (written at 09:12 UTC) was used. It was not built again. |
| Machine, app identifier | The same as above: VMPal VM "Windows VM 1 QA", Windows 11 24H2 ARM64, `com.oshi-connect.opensekai.physicsqa` |
| App | `opensekai-desktop.exe`, dev profile (not optimized), WebView2, `OPENSEKAI_EVALUATION=1`, started with the script of the second pass. 2 starts, at 10:42:12 and at 11:17:51. `loadMs` of the engine was 248.1 and 245.8. The error file and the output file of the app were empty before each stop (11:04 and 11:22). |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Scene of part A | Made with one `scenePatch` call after the start. Catboy (`qa_cat`) at the origin in its rest pose (a T-pose), with the default physics values. `qa_shelf`: a Fixed box of 0.6 m × 0.1 m × 0.4 m at `[1.4, 0.5, 0]`. `qa_box`: a Dynamic box of 0.2 m at rest on the shelf, with its centre 0.1497 m above the centre of the shelf. `qa_ball`: a Dynamic sphere (radius 0.1 m) at rest on the floor at `[-0.5, 0.1, 0]`, 0.5 m to the side of the character. Each prop: 1 kg, bounce 0.3, friction 0.5. The camera was at `[0.5, 1.0, 6]`. `physicsProbe` gave `ready`, 17 character bodies, 3 props, and 0 resets. The same call made this scene again after the second start. |
| Scene of part B | The same entities. The shelf and the box were not in the path of the ball. In the first record the ball was the ball of part A. Then `qa_ball` was removed and made again with the values of the first records of the third pass: `[0, 0.1, 2.5]`, in front of the character, bounce 0.5. |
| Preview | The preview drew the scene (picture below). `appStatus` gave no warning in each read. |
| Load | The 1-minute load average of the Mac was 7.6 at 11:05 (15-minute average 8.5) and 12.0 at 11:23. It was not read at other times. The load in the VM was not read. |
| Output | `output_main` had only the frame tap as a client. OBS was not started. OBS timing: not measured. |
| Usual data folder | `%LOCALAPPDATA%\com.oshi-connect.opensekai\` had 371 files, and its newest file had the time 2026-12-23T05:45:42.12 UTC, before the first start and after each stop of the app (569,004,815 bytes after each stop). |

![The Scene panel with Catboy in its rest pose and the Move gizmo on it, a box on the floor at its side, and a shelf with a box on it](windows-pass-5-scene.jpg)

The picture is the Scene panel of the app window near the end of the pass, with the scene of part A set again. The ball is the box on the floor next to the character: a picture shows a prop as a box. It is the ball of part B (bounce 0.5) at the place of part A. The 2 pale shapes at the top are at the places of the Fill Light and the Back Light of the scene.

### How the fifth pass was driven

- **P**: the pointer of the VM. One call of the VM tool pushed the left button on an arrow of the Move gizmo, moved the pointer on a straight line to a second point in a set time (60 ms to 5000 ms), and released the button. A person did not move a mouse. The distances are in pixels of the screenshot of the VM (1280 × 688). At the depth of the character, 1 pixel was 7.4 mm to 7.5 mm of the scene.
- **The gizmo**: a click on the row of the entity in the Hierarchy selected it, with the Move tool on. The shelf was dragged up on its Y arrow. The character was dragged toward the ball on its X arrow.
- **T**: the frame tap of the third pass, with one more value in each line: the scene revision of the frame. One patch of a drag is one step of the scene revision. Thus the count of the patches and the time of each patch are from the frames. "A move in one frame" is the change of the place of the dragged entity from one frame to the next frame. The tap called `physicsProbe` each 100 ms in part A and each 40 ms in part B. It sent no other call, but in row 8 of part B, where it sent the `blueprintRun` calls at set times. A new tap was started before each drag and before each group of key presses.
- **The patch rate** is the number of patches minus 1, divided by the time from the first patch to the last patch. For a drag with 3 to 5 patches, that is a rate from 2 to 4 intervals.
- **The limit in the editor code**: a gizmo drag sends at most one patch each 33 ms, only after the reply to the patch before it, and one more patch at the release (`GIZMO_COMMIT_MS` in `packages/renderer/src/navigation-commits.ts`).
- **O**: operator WebSocket calls made the scene, the graph, and each reset between 2 records. A reset was 2 `scenePatch` calls: the first call put the Dynamic prop at a different place, and the second call put it at its start place. One call with the saved place does not move a Dynamic prop, because the stage puts a Dynamic prop at its place only when its saved transform changes. The reset before the record `p5-a-shelf-fast1` was one call, and the box started that record 0.096 m from the middle of the shelf.
- **K**: the keys of the keyboard of the VM. In each record of part B, Control+Alt+F8 was pushed 3 times, about 5 s apart. The time of a push is not in the record. Thus the time from a push to its launch is unknown.
- **The graph of part B** was made with a `blueprintEdit` operator call, not with the Blueprint editor: On Keystroke Pressed (`event.keystroke`) connected to Launch Prop (`qa_ball` at Head of `qa_cat`, 8 m/s). The key is Control+Alt+F8 and not F8, because the contract schema does not accept a key without Control, Alt, or Meta ("Keystroke needs Control, Alt, or Meta").
- **What the app says about focus**: the handbook and the node definition have no text about a key event while the app is not in front (finding 6). The design of the Blueprint interactions (`docs/superpowers/specs/2026-10-07-blueprint-interactions-design.md`, decision 6) says: "Keys work while OpenSekai is not focused." Its contract (`spdd/prompt/2026-10-07-blueprint-interactions.md`, R5) says that a press reaches the session "while OpenSekai is not focused". Part B records what occurred in each window state and compares it with these 2 texts.
- **The state of the window**: the script of the fourth pass, which reads Win32 values of the top-level window with the title "OpenSekai" and the class "Tauri Window". A click on the taskbar button of the console window of the start script put that window in front of the app window. A click on the minimize button of the app window minimized it.
- **The transform fields** (rows 8 and 9 of part A): a screenshot of the Properties panel, and the values of the input elements of the page through the WebView2 remote debugging port.
- The counts of a reaction use the method of the third pass.

The numbers of each record are in [windows-pass-5-drag.txt](windows-pass-5-drag.txt) and [windows-pass-5-key.txt](windows-pass-5-key.txt). The facts of OBS are in [windows-pass-5-obs.txt](windows-pass-5-obs.txt). The records (3.6 MB) and the scripts are not in the repository.

### Results of part A: a gizmo drag

Rows 1 to 4 are drags of the Fixed shelf with the box on it. Rows 5 to 7 are drags of the character toward the ball on the floor. Rows 8 and 9 are drags of the Dynamic ball, after the second start of the app.

| # | Record | Drag with the pointer | Move of the entity | Patches | Move in one frame | The prop | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `p5-a-shelf-slow` | 40 px up in 4000 ms | 0.500 m to 0.797 m in 4.33 s (261 ticks), 0.07 m/s | 86, 19.7 in a second | 3.45 mm to 3.46 mm in each of the 86 | The box stayed on the shelf. Its centre was 0.147 m to 0.154 m above the centre of the shelf during the drag (0.1497 m at rest). Its largest speed was 0.22 m/s. It was at rest on the shelf at the end. | The shelf carried the box |
| 2 | `p5-a-shelf-fast1` | 40 px up in 300 ms | The same 0.297 m in 0.34 s (23 ticks), 0.9 m/s | 10, 26.2 in a second | 17.3 mm to 34.6 mm (median 31.1 mm) | The box left the shelf. It went 0.097 m above its rest height on the shelf, with 2.15 m/s at most, and came back to rest on the shelf. | A small throw |
| 3 | `p5-a-shelf-fast2` | 40 px up in 100 ms | The same 0.297 m in 0.14 s (9 ticks), 2.1 m/s | 5, 29.4 in a second | 31.1 mm to 89.8 mm (median 58.7 mm). None above 0.1 m | The box went 0.46 m above its rest height on the shelf (its centre was 1.407 m above the floor), with 3.67 m/s at most, and came down on the shelf 0.07 m from its start place. | A throw. V11 does not apply below 0.1 m (design call C23) |
| 4 | `p5-a-shelf-fast3` | 100 px up in 60 ms | 0.500 m to 1.246 m in 0.10 s (7 ticks) | 3, 19.2 in a second | 0.225 m, 0.373 m, and 0.149 m. Each is above 0.1 m | The box got no speed up: its height was never above its start height. The shelf went up through the box, and the box fell to the floor (3.08 m/s down at most). It was at rest on the floor at `[1.540, 0.100, 0.133]` at the end. | Passed for V11: a move above 0.1 m in one frame gave no velocity. The box did not stay on the shelf |
| 5 | `p5-a-cat-slow` | 60 px toward the ball in 5000 ms | The character from x = 0 to x = -0.449 m in 5.46 s (329 ticks), 0.08 m/s | 129, 23.4 in a second | 3.45 mm in 128, and 6.9 mm in one | The character pushed the ball 0.70 m along the floor, with 0.24 m/s at most. The ball was at rest at the end. | A push. No reaction |
| 6 | `p5-a-cat-fast1` | 60 px toward the ball in 300 ms | The same 0.449 m in 0.34 s (21 ticks), 1.3 m/s | 10, 26.2 in a second | 24.2 mm to 51.8 mm (median 48.4 mm) | The ball got 3.49 m/s along the floor. At the end of the record, 6.8 s after the drag, it was 8.70 m from its start place and it moved 6.6 mm in the last frame. | The ball was thrown along the floor. No reaction |
| 7 | `p5-a-cat-fast2` | 120 px toward the ball in 60 ms | The character from x = 0 to x = -0.895 m in 0.13 s (9 ticks) | 4, 23.3 in a second | 0.090 m, 0.269 m, 0.446 m, and 0.090 m. Two are above 0.1 m | The ball moved 0.038 m (x from -0.500 m to -0.538 m), with 0.89 m/s at most, in the frame of the first move above 0.1 m and the frame after it. It was at rest at the end. The character ended on the other side of the ball. | The ball was not thrown. It moved 0.038 m: see finding 2. No reaction |
| 8 | `p5-a-ball-up` | The ball, at rest on the floor at its saved place: 60 px up in 2000 ms | The saved Y of the ball from 0.1 to 0.5456 in 2.16 s | 58, 26.4 in a second | The ball went up 0.1 mm to 31.8 mm in the frame of a patch (median 11.3 mm) | The ball followed the pointer up to 0.539 m. Between 2 patches it fell 22 mm at most. After the release it fell to the floor (2.64 m/s down at most) and was at rest 29 ticks after the last patch, at `[-0.5, 0.0999, 0]`. Then the Position fields showed -0.5, 0.5456, and 0: the saved place, 0.446 m above the ball. The gizmo was at the ball on the floor. | The prop followed the drag and then fell. The fields showed the saved place, not the place of the prop (design call C10) |
| 9 | `p5-a-ball-side` | The ball, at rest on the floor, 0.446 m below its saved place: 40 px to the side in 1000 ms | The saved X of the ball from -0.5 to -0.797 in 1.12 s | 30, 26.0 in a second | 3.5 mm to 17.3 mm to the side (median 10.4 mm) | In the frame of the first patch the ball went from a height of 0.0999 m to 0.5439 m. It stayed at 0.522 m to 0.544 m during the drag. After the release it fell to the floor (2.74 m/s down at most) and was at rest 30 ticks after the last patch, at `[-0.797, 0.0999, 0]`. The Position fields then showed -0.7971, 0.5456, and 0. | A drag to the side put the prop 0.44 m up, at its saved height, in one frame. See finding 8 |

- In each of the 9 records: the engine was `ready` with 0 resets in each probe call (113 to 154 calls in a record), no frame had a physics offset, and `reacting` was empty in each probe call. Thus no drag started a reaction.
- The ball was on the floor, with its centre at a height of 0.1 m. The record has no list of contacts. At that height, the bodies of the character are the feet and the lower legs, which are not reacting bodies. Thus rows 5 to 7 are not a test of a drag of the upper body into a prop.
- No frame had more than one patch. In row 1 and row 5, each patch but one was one step of 3.45 mm.
- Stage time (`stageMs`, app timing): the mean of `stageMs.mean` was 0.17 ms to 0.27 ms in a record. The largest `stageMs.max` was 1.0 ms to 3.4 ms in 8 records, and 15.9 ms in one probe call of row 5. The cause of that value is unknown.
- Before row 8, the 6 launches of row 8 of part B had moved the ball away from its saved place. In the screenshot of that time, the Position fields of the ball showed -0.5, 0.1, and 0, and the preview showed no ball and no gizmo. A reset put the ball back before row 8.
- After row 8 and row 9, each Scale field of the ball showed 0.20000000000000004. Before row 8, each showed 0.2 (finding 9).
- One more drag of the shelf (40 px in 300 ms) ran without a tap, because the tap process had stopped. The scene revision went from 88 to 98 in that drag: 10 patches. It has no other number.

### Results of part B: a key event

| # | Record | Window of the app | Ball | 3 key presses | Reaction | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `blueprintEdit`, key F8 without a modifier | — | — | — | — | The reply was `UNAVAILABLE`, "Connection closed", in 2 of 2 attempts. No graph was made. See finding 5 |
| 2 | `blueprintEdit`, key Control+Alt+F8 | — | — | — | — | `ok`, with `keystrokes: ["Control+Alt+F8"]`. `appStatus` then gave `blueprintRevision` 1 and no warning |
| 3 | `p5-b-front` | In front (`IsIconic` False, foreground window, at 10:53:41, before row 3 and row 4) | The ball of part A, on the floor 0.5 m to the side of the character | 3 launches. Before the second and the third, the ball was 7.3 m from its saved place. Each launch started at the saved place | None. The ball changed its direction at a height of about 0.9 m (between 2 frames at 0.82 m and 0.91 m), 0.26 m to 0.28 m to the side of the middle of the character, and did not get to the head. No frame had an offset, and `reacting` stayed empty. | The key started each launch. See finding 7 |
| 4 | `p5-b-front2` | In front. The window state was not read between row 3 and row 4. The screenshot after row 4 showed the app window in front | In front of the character, as in the third pass | 3 launches, and 3 hits on the head | 3 reactions. Neck 21.11°, head 18.96°, chest and spine 1.83°, arm bones 1.14°, each offset below 1° after 20 ticks, 41 ticks in the 2 reactions that had frames with 1 tick at the two ends, and 40 in the third. The first offset came 25 ticks after the first frame with the ball in flight. | Passed. The values are equal to the values of the third pass and the fourth pass |
| 5 | `p5-b-other` | Behind the console window, which was the foreground window (`IsIconic` False, not the foreground window, at 10:56:07 and at 10:56:31, before and after the record) | The same | 3 launches, and 3 hits on the head | 3 reactions. Neck 21.11° in 2 and 19.85° in one, head 18.96° and 17.10°, each offset below 1° after 20 or 21 ticks, 40 or 41 ticks. In the reaction with 19.85°, the tick of the largest offset had no frame: its frames have 17.09° and then 19.85°, as the ticks before and after the largest tick of the other reactions. | Passed. The key started each launch while a different window was in front |
| 6 | `p5-b-min` | Minimized (`IsIconic` True, `showCmd` 2, rectangle `[-16000,-16000,-15920,-15986]`, at 10:56:46 and at 10:57:13, before and after the record) | The same | 3 launches, and 3 hits on the head | 3 reactions. Neck 21.11°, head 18.96°, chest and spine 1.88°, arm bones 1.19°, each offset below 1° after 20 ticks, 41 ticks | Passed. The key started each launch while the app window was minimized |
| 7 | `p5-b-after` | In front (`IsIconic` False, foreground window, at 11:05:02, after the record). The record was made after the second attempt of row 1 | A ball with bounce 0.5 at the place of part A | 2 presses, 2 launches | None, as in row 3 | The key started each launch after the session connected again (finding 5) |
| 8 | `p5-b-side` | —. After the second start | A ball with bounce 0.3 at the place of part A | No key: 6 `blueprintRun` calls, one each 5 s, for 3 graphs with a Manual Trigger: Head, Chest, Hips, 2 times. 6 launches | None in each of the 6. The ball changed its direction at the side of the character, between the frames at a height of 0.82 m and 1.00 m (Head), 0.69 m and 0.90 m (Chest), and 0.55 m and 0.59 m (Hips). No frame had an offset, and `reacting` stayed empty in each of the 800 probe calls. | See finding 7 |

- In rows 4 to 6, a probe call listed `qa_cat` in `reacting` for each reaction (625 ms to 648 ms for each), and the last probe call of each record listed no character. The engine was `ready` with 0 resets in each of the 1516 probe calls of these 3 records. No value was not finite.
- In rows 4 to 6, the first offset came 24 to 26 ticks after the first frame with the ball in flight.
- Stage time (`stageMs`, app timing): the mean of `stageMs.mean` was 0.22 ms to 0.25 ms in each record. The largest `stageMs.max` was 6.4 ms in row 3, 3.1 ms in row 4, 1.2 ms in row 5, 1.4 ms in row 6, and 1.0 ms in row 7.
- About a quarter of the ticks of a record had no frame (356 to 427 of about 1440 ticks in rows 3 to 6), with the window in each state.
- This pass did not examine if the console window also received the key. The design says that OpenSekai holds a registered combination and that other apps do not receive it.

### Results of part C: OBS in the VM

Part C did not run. OBS was not started, and no file of OBS was changed. These facts were read:

| Item | Value |
| --- | --- |
| OBS | OBS Studio 32.0.1 is installed, with the WebSocket plug-in and the browser source plug-in. No OBS process ran before, during, or after the pass. |
| WebSocket server | Never configured. The folder `plugin_config` of the OBS configuration is empty, so the server has no configuration file. `global.ini` has 0 bytes, and `user.ini` has no section for the server. This check did not turn the server on. |
| Scene collection | `user.ini` names the profile "Untitled" and the scene collection "Untitled". The folder of the scene collections has no file. |
| Earlier starts of OBS | The 4 log files are from 2026-10-08 (UTC). Each of the 3 starts in them ended with "Failed to initialize video. Your GPU may not be supported, or your graphics drivers may need to be updated." after a Direct3D 11 error on the adapter "Red Hat VirtIO GPU 3D controller". Two logs have "Crash or unclean shutdown detected". No log has a line of the WebSocket server, a browser source, or a scene collection. |
| Display adapter on 2026-12-23 | "VMPal VirtIO GPU 3D", driver 100.6.101.58119 of 2026-11-19. This driver is newer than the 3 starts. If OBS can initialize video with it is unknown: this pass did not start OBS. (The seventh pass started it: with Direct3D 11, video did not initialize.) |
| After the pass | `global.ini` and `user.ini` had the sizes and the times of 2026-10-08 (UTC), the folder `plugin_config` and the folder of the scene collections were empty, and the newest file of the OBS configuration had the time 2026-10-08T23:44:43. |

A start of OBS in this pass would have been the first complete start in this VM. It would write a scene collection and other configuration, and it could not give a measurement while the WebSocket server is off. Thus each item of part C is open: `output_main` with a real renderer, the alpha values, the pictures of a reaction, a recording, the output with the editor minimized, and the statistics of OBS.

### Findings of the fifth pass

1. **The speed of the pointer selects one of 3 results for a prop on a Fixed prop that a user drags (design call C23).** With 3.5 mm in a frame (0.07 m/s), the shelf carried the box. With 17 mm to 90 mm in a frame (0.9 m/s and 2.1 m/s), the shelf threw the box: 2.15 m/s and 0.10 m up in the first drag, 3.67 m/s and 0.46 m up in the second. With each move above 0.1 m in a frame, V11 applied: the box got no velocity, the shelf went through it, and the box fell to the floor. Thus a faster drag first throws a prop higher, and then, above the limit, leaves it behind. The limit is for one frame, and a patch came each 34 ms to 52 ms. From these 2 values, the result changes at a pointer speed of about 2 m/s to 3 m/s in the scene. This is a calculation: no drag of the shelf ran between 2.1 m/s and 7.5 m/s. The transform patches of the earlier checks gave the same rule (0.09 m in one patch gave 5.4 m/s). This pass shows that a user gets to both sides of the limit with a pointer. The owner has not reviewed this rule.
2. **A fast drag of a character throws a prop on the floor, and a faster drag goes through it.** A drag with a mean speed of 1.3 m/s gave the ball 3.49 m/s, and the ball rolled more than 8.6 m. Each patch moved the bodies 24 mm to 52 mm in one frame, and 52 mm in one tick is 3.1 m/s. This agrees with the note of the slice 3 contract ("0.05 m in one step is 3 m/s"). In the drag with 2 moves above 0.1 m, the ball was not thrown: it moved 0.038 m with 0.89 m/s at most, and the character ended on its other side. That small move started in the frame of the first move above 0.1 m, which put the character 0.14 m from the centre of the ball. The cause was not measured. A body that the teleport rule (slice 3, R8) puts at a place that a prop occupies is a possible cause. The note of the slice 3 contract "A patch above the limits moves no prop" does not include this case.
3. **A drag sent 19 to 29 patches in a second, and never 2 in one frame.** The 2 slow drags had 19.7 and 23.4 patches in a second, and each patch but one moved the entity the same 3.45 mm. Thus the steps of the pointer of the VM tool probably gave that rate. The steps of the pointer were not read. The 5 fast drags had 19.2 to 29.4 patches in a second, from 2 to 9 intervals each. The 2 drags of the ball had 26.4 and 26.0. The limit of the editor code is one patch each 33 ms, which is 30 in a second. This pass cannot separate the editor from the pointer of the VM tool, and a mouse in a hand can give a different rate.
4. **A key event started a launch in each window state.** 9 of 9 presses in rows 4 to 6 started a launch and a reaction: 3 with the app window in front, 3 with a different window in front, and 3 with the app window minimized. Each of the 5 presses of row 3 and row 7 also started a launch. This agrees with the design ("Keys work while OpenSekai is not focused"). The reactions had the values of the third pass and the fourth pass, which used `blueprintRun` calls. This pass does not show a picture of them: no renderer drew the frames.
5. **A `blueprintEdit` operator call with a key without a modifier closed the connection of the session to the host.** This is outside the physics slices. The call with F8 and no modifier got the reply `UNAVAILABLE`, "Connection closed", in 2 of 2 attempts, and not the message of the schema ("Keystroke needs Control, Alt, or Meta"). The host gives "Connection closed" to a call that waits when the connection of its caller or of its target closes (`apps/desktop/src-tauri/src/service/mod.rs`). The caller got the reply, so the connection of the target, which is the session, closed. In the first attempt, the call that was sent directly after it got `UNAVAILABLE`, "Publisher disconnected". In the second attempt, a `physicsProbe` call 0.15 s later was `ok`. After each attempt the session had the same session ID, the scene stayed, and the engine stayed `ready` with 0 resets. The first attempt was before the valid graph was made, and the valid `blueprintEdit` call was that next call: it was sent again and was `ok`. After the second attempt the valid graph stayed (`blueprintRevision` 1), and the key started a launch (row 7). The error file of the app was empty. The cause was not examined. The Blueprint editor was not used, so this pass does not show if the editor can send such a graph.
6. **The handbook does not give the 2 rules of a key event.** `docs/handbook/blueprints.md` has one sentence with the word "hotkey". It does not say that a key needs Control, Alt, or Meta, and it does not say that a key works while the app is not in front or is minimized. The 2 rules are in the design and in the contract of the Blueprint interactions.
7. **A launch from the floor at the side of the character did not get to its target, and started no reaction.** In row 3 and row 7 of part B, the ball started 0.5 m to the side of the character, with Head as the target, and changed its direction at a height of about 0.9 m, 0.26 m to 0.28 m to the side. Row 8 did this again with `blueprintRun` calls for Head, Chest, and Hips: the ball changed its direction at the side of the character between 0.55 m (Hips) and 1.00 m (Head). In the 6 launches of row 8 and the 3 launches of row 3 (bounce 0.3), the ball came with 2.2 m/s to 3.7 m/s toward the character and 6.5 m/s to 6.9 m/s up (the last frame before the contact), and it left with 3.2 m/s to 3.3 m/s away from the character and 1.2 m/s to 1.9 m/s up. In row 7 (bounce 0.5) it left with 4.2 m/s away and 1.3 m/s up. That is a velocity change of 7 m/s to 9 m/s for a ball of 1 kg, which is above the 2 limits of a reaction (0.5 N·s and 1 m/s). No reaction started. The record has no list of contacts, so the body of each contact is unknown. The hips and the legs are not reacting bodies, and a launch at Hips in the third pass turned the ball at a height of 0.94 m. Thus a contact with the hips body or an upper leg agrees with the heights, and then no reaction is correct. If a contact was with a reacting body (the spine and the arms are reacting bodies), a reaction was necessary. This pass did not examine the contact, and it did not examine why the ball left each contact with almost the same speed to the side. A later run on macOS examined the contact: the ball touched the hips body (target Head) or an upper leg (targets Chest and Hips), which are not reacting bodies, and no launch from this place touched a reacting body. See [a launch from the floor at the side](../../rigid-body-physics.md#a-launch-from-the-floor-at-the-side).
8. **A drag of a Dynamic prop starts at the saved place of the prop, not at the place where the prop is (design call C10).** Each patch of a drag puts the prop at the new saved place with no velocity (slice 2, R13). In row 8 the ball followed the pointer up and fell to the floor after the release. The Position fields then showed the saved place, 0.446 m above the ball, and the gizmo was at the ball. In row 9 the user path is: a prop is at rest on the floor, and a drag to the side moves it 0.44 m up in one frame, to its saved height. The prop stays there during the drag and falls again after the release. With the ball far from its saved place (after a launch), the fields showed the saved place, and the preview had no gizmo at that place. The fields agree with design call C10: the saved scene does not get the simulated place. The move up in row 9 is a result of that rule for a user who drags a prop that is not at its saved place.
9. **After a drag with the Move tool, each Scale field showed 0.20000000000000004.** Before the drag each field showed 0.2, and the drag did not change the scale. This is outside the physics slices. The saved scale was not read.

### Not run in the fifth pass

- Part C, each item: OBS in the VM, the output page, a picture or a recording of a reaction from a renderer of `output_main`, the alpha values, the output with the editor minimized, and the statistics of OBS. The cause is in "Results of part C". A start of OBS, to see if it can initialize video with the driver of 2026-11-19.
- macOS, for each of the 3 parts. A drag with the pointer on macOS stays open.
- A drag with a mouse in a hand. The Rotate tool and the Scale tool. A drag of a Dynamic prop that is at rest on a different prop, and a drag of a Dynamic prop into the character. A drag of a Fixed prop into the character, and a drag of the upper body of the character into a prop. The transform fields during a drag.
- A drag with moves on the 2 sides of 0.1 m in a frame for the shelf. The record `p5-a-cat-fast2` has that for the character only.
- The time from a key press to its launch. A different key combination. A combination that a different app has registered. If the window in front also receives the key.
- The Blueprint editor: the graph of part B was made with an operator call. The key field of the editor was not used.
- The cause of finding 5, and the body and the cause of the speeds of each contact of finding 7. The saved scale of finding 9.
- A character that moves: the idle animation, a pose preset, and live tracking. Two characters and 16 props.
- A release build, and a Windows machine that is not a VM. The load in the VM.

### State of the VM after the fifth pass

The app is stopped, no WebView2 process of the app is left, and no helper process runs. No OBS process ran during the pass, and the configuration of OBS has the files and the times that it had before the pass (read at 11:05 and again at 11:22). The VM is suspended again, as it was before the pass. The plans, the records, and the scripts of this pass (files with the prefix `p5-`) stay in the `physics` folder of the VM Agent folder. No tar file was put in the Agent folder.

## Sixth pass: after the anchor change

Passes 1 to 5 used the code before the anchor change. This section records a sixth run in the same VM, on 2026-12-23, with the code of commit `54600910`. In that commit, each step of a reaction gives each joint the anchor of its targets. Before that commit, the anchor of a joint stayed at its place of the hit.

The pass had 2 aims: to show that this code runs on Windows, and to show that a character at rest gives the numbers of the earlier passes. It also has one case with a tracked character. No earlier pass on Windows had a tracked character.

Each number is from the frames of the session or from `physicsProbe`. No renderer drew the frames of `output_main`. This pass is not a part of the gate of the contract (R23), and no gate statement changes with it.

### Facts of the sixth pass

| Item | Value |
| --- | --- |
| Date | 2026-12-23, 12:48 UTC to 12:58 UTC. Each time in this section is UTC, from the clock of the VM. |
| Commit | `54600910bbf5e5067008bd7d87500dfb1e8c9ec5`. From the commit of passes 3 to 5 (`c5bf1c18`) to this commit, only 4 files of `packages/session/src/physics/` and 4 test files of the session changed in `packages` and `apps`. In the source tree in the VM, `packages/session/src/physics/reaction.ts` had `followJoints`, and the engine script of the frontend (`assets/rapier-engine-DqeZDmio.js`) had `setAnchor1`. |
| Machine, app identifier | The QA VM of passes 1 to 5, `com.oshi-connect.opensekai.physicsqa` |
| App | `opensekai-desktop.exe`, dev profile (not optimized), WebView2, `OPENSEKAI_EVALUATION=1`, started as in the fourth and the fifth pass. 1 start, at 12:50:12. `loadMs` of the engine was 363.7. The error file and the output file of the app were empty before the stop (12:57). |
| Renderer backend | `webgl2` (preview, from `appStatus`) |
| Quality profile | `preview_v1` |
| Frontend | Built on the Mac from this commit. It came with the source. The binary was written at 12:49:09, after the source was put in the tree (12:48:41). The script name that the page loaded was not read. |
| Sources in the VM | All items of the tree of the earlier passes but `target` were removed. Then the tar file of this commit was extracted into the tree. `tar` gave exit code 1 with 21 error lines for links below `.claude/skills`, as in the third pass. A first attempt used a new folder, with `target` moved into it. That build stopped with exit code 101, because a file in `target` holds the absolute path of the tree of the earlier passes. Then `target` was moved back and the new folder was removed. |
| Build | 25.30 s (`cargo` reported "Finished" in 25.30 s), with the `target` folder of the earlier passes. |
| Character | Catboy, entity `qa_cat`, at the origin. It was made new in this app start, and no `setAvatarAnimation` call was sent. In rows 1 to 5: its rest pose (a T-pose), without tracking and without an animation. In row 6: a VMC tracking source as its body source. |
| Prop | `qa_ball`: a box mesh with a scale of 0.2 and a Dynamic body with the shape sphere (radius 0.1 m), 1 kg, bounce 0.3, friction 0.5, at `[0, 0.1, 2.5]`, in front of the character. This is the ball of the third pass after its first 2 records. |
| Load | The 1-minute load average of the Mac was 8.7 at about 12:50 and 9.2 at 12:58. Other work used the Mac at the same time. The load in the VM was not read. |
| Output | `output_main` had only the frame tap as a client. OBS was not used. OBS timing: not measured. |
| Usual data folder | `%LOCALAPPDATA%\com.oshi-connect.opensekai\` had 371 files and 569,004,815 bytes, and its newest file had the time 2026-12-23T05:45:42.12 UTC, before the start and after the stop of the app. |

### How the sixth pass was driven

- **O**: operator WebSocket calls. One `scenePatch` call made the character and the ball. One `blueprintEdit` call made a graph with a Manual Trigger and a Launch Prop node (`qa_ball` at Head of `qa_cat`, 8 m/s). A `blueprintRun` call ran each launch.
- **The Reaction value**: a `scenePatch` call (`setAvatarPhysics`) set 0.25, then 2, and then the default value again. The third pass typed the value in the Inspector. This pass did not use the pointer or the keys, and the Inspector was not examined.
- **T**: the frame tap of the fifth pass, with 2 more values for each pose of a frame: the number of tracked bones for each space, and the tracked rotation of the left shoulder and of the left upper arm. It called `physicsProbe` each 40 ms (each 200 ms in the calm record).
- **The tracked case**: a `scenePatch` call made a tracking source of the kind `vmc` (`127.0.0.1`, port 39561, rotations only) and set it as the body source of the character. Then [tracking-feed.mjs](../tracking-feed.mjs) ran in the VM in its mode `shoulders`: the arms are 70° down, and the 2 shoulders turn up and down together by 20° at 1 Hz. The record has one launch each 4.1 s. Thus the 10 hits came at 10 different points of the shoulder motion.
- **The angle of the left shoulder** in this section is the tracked rotation of the left shoulder about its z axis, from the frame. A positive angle has the sign that the feed uses to put the left upper arm down (the frames gave +70.00° for the left upper arm), and the macOS evidence calls it down.
- The counts of a reaction use the method of the third pass. For the tracked record, the hit tick is counted in a different way: see finding 1.
- **Number by number**: the tap gives each bone offset as a quaternion, 4 numbers with 7 decimal places. For the rest records, the numbers of each bone at each tick after the hit tick were compared with the numbers of the earlier records. Only a tick that had a frame in the 2 records was compared. When the first frame of an earlier reaction had 2 ticks, the comparison was made with a shift of 0 ticks and of 1 tick, and the result with fewer differences is given. Such a reaction can start in the first tick or in the second tick of that frame.

The numbers of each record are in [windows-pass-6.txt](windows-pass-6.txt). The 5 records (2.2 MB) and the scripts are not in the repository.

### Results of the sixth pass

"Earlier value" is a value of an earlier pass in this file, from the code before the anchor change.

| # | Check | This pass (`54600910`) | Earlier value on Windows | Result |
| --- | --- | --- | --- | --- |
| 1 | The engine after the start | After the setup: `ready`, 17 character bodies, 1 prop, 0 resets, `loadMs` 363.7. In each of the 2737 probe calls of the 5 records: `ready`, 17 character bodies, 0 resets. | `ready`, 17 character bodies, and 0 resets in passes 3 to 5. `loadMs` was 254.9 to 1299.6 in the 3 starts of the third pass, and 248.1 and 245.8 in the fifth pass. | Equal. `loadMs` is in the range of the earlier starts |
| 2 | A calm character, with a Dynamic ball at rest in the scene | 1 run of 10 s (593 frames): no frame had a bone offset. `reacting` was empty in each of the 49 probe calls. | Third pass: 2 runs of 10 s (543 and 600 frames), no frame with a bone offset | Equal |
| 3 | 10 launches at Head, 8 m/s, the rest pose, Reaction 1 | Each call returned `ok`. 10 reactions in 10 launches. Neck 21.11° and head 18.96° in 9 of them. In the sixth launch, the tick of the largest offset had no frame (19.85° and 17.10°, the values of the next tick). In each of the 10: chest 1.88° at most, arm bones 1.19° at most, each offset below 1° after 20 ticks, 6.35° in one tick at most, and 41 ticks, with frames with 1 tick at the two ends. The hit came 25 ticks after the launch (the first launch; the tap does not give this for a later launch). | Third pass: neck 21.11°, head 18.96°, chest 1.88° at most, arm bones 1.19° at most, each offset below 1° after 20 or 21 ticks, 6.35° in one tick, 41 ticks, the hit 25 ticks after the launch. The fourth and the fifth pass gave the same values. | Equal to the printed digits. Number by number: no number was different from the 3 reactions of the third pass with this ball (1600 numbers each) and from the 15 reactions of the fourth pass with the window shown (1080 to 1320 numbers each). The first record of the third pass had a ball with bounce 0.5, and its numbers were different by 5.1e-06 at most |
| 4 | 3 launches with Reaction 0.25 | Neck 6.05° and head 5.76° in 2 launches. In the third launch, the tick of the largest offset had no frame (6.02° and 5.69°). Arm bones 0.40° at most, chest and spine 0.49° at most. 1.66° in one tick at most. Each offset was below 1° after 15 ticks. 36 ticks in each. One of the 3 had frames with 1 tick at the two ends. | Third pass: neck 6.05° and head 5.76° in 2 of 3 launches, 1.66° in one tick, each offset below 1° after 15 to 17 ticks, 35 to 37 ticks | Equal to the printed digits. Number by number: no number was different from the 3 reactions of the third pass (1040 to 1120 numbers each) |
| 5 | 3 launches with Reaction 2 | Neck 30.00° in each launch. Head 24.00° in 2 launches. In the first launch, the tick of the largest offset of the head had no frame (22.80°). Arm bones 1.29° at most, chest and spine 1.96° at most. 8.00° in one tick at most, and 16.0° in a frame with 2 ticks at most. Each offset was below 1° after 20 ticks. 41 ticks in each. 2 of the 3 had frames with 1 tick at the two ends. | Third pass: neck 30.00° in each launch, head 24.00° in 1 launch and 24.47° in 2 launches, 8.00° in one tick at most, 16.0° in a frame with 2 ticks, each offset below 1° after 20 or 21 ticks, 41 or 42 ticks | Equal to the launch of the third pass with 24.00° (1240 numbers, none different). This pass gives no result for the 2 launches with 24.47°: see finding 2 |
| 6 | 10 launches at a tracked character (the feed mode `shoulders`), Reaction 1 | Each call returned `ok`. 10 reactions in 10 launches. Each of the 2665 frames had 11 tracked bones, all in the space `raw`. Neck 20.67° to 21.21° and head 18.68° to 19.07° in the 9 reactions that had a frame at the tick of the largest offset. Chest 1.99° at most, spine 0.99° at most. An upper arm 1.55° at most, a lower arm 1.17° at most, a hand 1.08° at most. 6.67° in one tick at most. 42 ticks in 9 reactions and 40 ticks in 1. See the table of the hits below. | None. No earlier pass on Windows had a tracked character | The code ran the tracked case. No arm bone was above 1.55° |
| 7 | Stage time (`stageMs`, app timing), and the time of the session | The mean of `stageMs.mean` was 0.206 ms in the calm record and 0.301 ms to 0.321 ms in the 4 records with launches. The largest `stageMs.max` was 8.2 ms, in a probe call 0.4 s after the first launch call of the app start. After the 9 later launches of that record it was 0.9 ms to 1.5 ms. It was 0.7 ms to 1.7 ms in the 4 other records. 60.02 to 60.15 ticks in a second in each record, and 55.2 to 59.4 frames in a second. | Third pass: 0.243 ms in the calm record, and 0.349 ms and 0.393 ms in the 2 records with a launch each 4 s. 11.9 ms after the first launch call of an app start. Fourth pass, window shown: 0.273 ms with a launch each 2 s and a probe call each 0.5 s, and 60.0 to 60.4 ticks in a second. Fifth pass: 0.22 ms to 0.25 ms in records with 3 launches in 24 s | Not above the values of the third pass, which had the same launch interval and the same probe interval. The means of the fourth and the fifth pass are lower. Their launch interval or their probe interval was different, and this pass did not examine the difference |

In rows 3 to 6, a probe call listed `qa_cat` in `reacting` for each reaction (549 ms to 767 ms for each), and no value in a frame was not finite. The engine had 0 resets at the end of each record.

The table of the hits of row 6. "At the hit" is the frame of the hit tick, and "30 ticks later" is the frame 30 ticks after it (29 ticks for hit 3, which had no frame at 30).

| Hit | Left shoulder at the hit, and 30 ticks later | Neck | Head | Chest | Largest arm bone | Each offset below 1° after | Length |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | -13.43° and 14.37° | 21.18° | 19.00° | 1.99° | 1.06° | 29 ticks | 42 ticks |
| 2 | -3.52° and 3.02° | 21.03° | 18.78° | 1.95° | 1.55° | 31 ticks | 42 ticks |
| 3 | 9.47° and -7.53° | 21.00° | 18.90° | 1.76° | 1.15° | 21 ticks | 42 ticks |
| 4 | 17.16° and -17.63° | 20.93° | 18.81° | 1.77° | 1.17° | 19 ticks | 42 ticks |
| 5 | 19.16° and -18.88° | 20.79° | 18.77° | 1.82° | 1.08° | 19 ticks | 40 ticks |
| 6 | 13.41° and -14.15° | 20.67° | 18.68° | 1.62° | 1.05° | 29 ticks | 42 ticks |
| 7 | 3.89° and -3.57° | 19.74° (the tick of the largest offset had no frame) | 17.12° | 1.76° | 1.27° | 25 ticks | 42 ticks |
| 8 | -11.14° and 11.25° | 21.21° | 19.07° | 1.79° | 1.49° | 29 ticks | 42 ticks |
| 9 | -17.72° and 17.82° | 21.05° | 18.92° | 1.86° | 1.13° | 25 ticks | 42 ticks |
| 10 | -19.25° and 19.32° | 20.81° | 18.73° | 1.99° | 1.11° | 20 ticks | 42 ticks |

- In hits 3 to 7 the shoulders were down at the hit and up 30 ticks later. In hits 1, 2, and 8 to 10 they were up at the hit and down 30 ticks later. The largest arm bone was 1.05° to 1.27° in hits 3 to 7 and 1.06° to 1.55° in the 5 other hits.
- Hits 3 to 7 have the direction that gave the large arm offsets on macOS with the code before the anchor change. The message of commit `54600910` gives the cause and the result: the lower arms and the hands went to their limit of 45°. The macOS evidence at commit `ecc75322` gives the direction: the shoulders were down at the hit and up 30 ticks later. No run with that code and a tracked character exists on Windows.
- In the frames from tick 20 to tick 30 after the hit tick, the largest offset of a frame was 0.17° to 1.53°, and it changed by 1.00° at most from one tick to the next. The largest value of a reaction in these ticks was 0.84° to 1.53°. From tick 31 to the end it was 0.56° to 0.94°. In the rest record, the largest offset was 0.91° at tick 20 and 0.10° at tick 30.
- Outside the 10 reactions, no frame of the tracked record had a bone offset. Thus each offset in that record is a physics offset.
- The tracking source was `receiving`, with 0 invalid packets, before and after the record. Between these 2 reads it received 2071 packets in 45.6 s, which is 45 packets in a second. The feed is made to send 60 in a second. 2045 of the 2665 frames had a new value of the left shoulder.
- For the same case on macOS, see "A character with a VMC tracking source" in [the evidence](../../rigid-body-physics.md#a-character-with-a-vmc-tracking-source). This pass did not compare its tracked numbers with the macOS numbers.

### Findings of the sixth pass

1. **In a tracked record, the first frame of a reaction with an offset has only the 2 upper arms, and their offset is zero at the digits of the tap.** In each of the 10 tracked reactions, that frame had an entry for the 2 upper arms with the numbers 0, 0, 0, 1. The next frame had 10 bones and 4.53° to 5.78°. `showReaction` (`packages/session/src/physics/reaction.ts`) keeps an offset that is above 1e-9 rad, so the 2 upper arms had an offset above that limit and below the 7 decimal places of the tap. In a rest record, the first frame with an offset has 10 bones and 5.09°. With the method of the third pass (the hit tick is the tick before the first frame with an offset), a tracked reaction thus gets a hit tick that is 1 tick too early, and a length that is 1 tick too long (43 ticks in 8 of the 10). Row 6 and the table of the hits count from the tick before the first frame with an offset above zero. The raw record has the two counts. If the code before the anchor change also gave this frame is unknown: no earlier pass on Windows had a tracked character. The macOS evidence at commit `ecc75322` gives 42 ticks for each reaction of this case with that code, by the method of the third pass. This pass did not examine if the frame comes with the anchor change, with Windows, or with the tap.
2. **This pass gives no result for finding 1 of the third pass.** That finding is a reaction with Reaction 2 that starts in the second tick of a frame with 2 ticks: its first frame showed 10.03°, and the head went to 24.47°. In the rest records of this pass, 2 reactions had a first frame with 2 ticks (one with Reaction 0.25 and one with Reaction 2), and each had the numbers of a start in the first tick of that frame. Thus the case did not occur. This pass does not show that the anchor change removed it. The commit of the anchor change did not change `showReaction`, which has the limit of a frame.
3. **9 of the 10 tracked reactions had 42 ticks, and a rest reaction has 41.** The time limit of a reaction is 0.5 s (30 ticks) and the fade is 0.2 s (12 ticks), and 30 + 12 = 42. This is a calculation: the tap does not show which rule ended a reaction. Hit 5 had 40 ticks. From tick 20 to tick 30, while the shoulders moved, the largest offset of a frame of a tracked reaction went up and down between 0.17° and 1.53°, by 1.00° at most from one tick to the next. In 91 of these 108 frames, the bone with the largest offset was a hand or an upper arm, and in 17 it was the neck. The largest offset of a rest reaction was 0.10° at tick 30. The cause was not examined.
4. **In the Reaction 2 record, 4 numbers of the third reaction were different from the numbers of the 2 other reactions, by 2e-07 at most.** The third reaction had a first frame with 2 ticks. The 4 numbers are at ticks 2 and 3, and each difference is 1e-07 or 2e-07. The angles of the neck and of the head were the same at 2 decimal places. In the records with Reaction 1 and Reaction 0.25, no number was different between 2 reactions.
5. **A build in a new folder with the `target` folder of a different tree does not work.** The `target` folder holds the absolute path of the tree of its first build. The method of the third pass (extract a commit into the same tree) is the method that works with a saved `target` folder.

### Not run in the sixth pass

- OBS, and each renderer of `output_main`. A picture or a video of a reaction with this code on Windows. The preview was not examined.
- The Inspector, and each UI check of the first and the second pass. The Reaction value was set with an operator call.
- The checks of passes 3 to 5 that are not in the table: a launch at Hips, from behind, and from the side, Collide off, a second launch during a reaction, the run of 3 minutes, the app window minimized, a gizmo drag, and a key event.
- The tracked case with the code before the anchor change on Windows. Thus this pass has no earlier value on Windows for row 6.
- The feed modes `still`, `sway`, and `shoulders-out`, and tracking lost. A tracked character with an `animation` object. The idle animation and a pose preset.
- A comparison of the offsets with macOS number by number. The records of the fifth pass in the number-by-number comparison.
- The cause of finding 3, and the frame of finding 1 with the code before the anchor change.
- A release build, and a Windows machine that is not a VM. The load in the VM. The script name that the page loaded.

### State of the VM after the sixth pass

The app is stopped, no WebView2 process of the app is left, and no helper process runs: the feed ended after its 100 s. The VM is suspended again, as it was before the pass. The source tree of the earlier passes now has the source of `54600910`, and its `target` folder has the binary of this pass. The source of `c5bf1c18` and the binary of passes 3 to 5 are not in the VM. No second tree was kept. The plans, the records, and the scripts of this pass (files with the prefix `p6-`) stay in the `physics` folder of the VM Agent folder. The tar file of the commit was deleted from the Agent folder.

## Seventh pass: OBS in the VM, with its OpenGL renderer

Part C of the fifth pass did not run, because the rule of that pass was to keep the configuration of OBS in the VM. This section records a later run of that part, on 2026-12-23 (15:34 to 15:51 UTC), with a backup and a restore of the OBS configuration. The app was the build of the sixth pass (`54600910`); this pass did not build and did not read the time of the executable.

This is a related result. It is not a part of the gate of the contract (R23): the gate names OBS on macOS, and no gate statement changes with this pass. Each time and each rate of this section is VM timing. It is not OBS timing of the gate. No stream and no recording was started.

Raw output: [windows-pass-7-obs.txt](windows-pass-7-obs.txt) (each step, the log lines of OBS, the alpha values, and the statistics) and [windows-pass-7-obs-series.txt](windows-pass-7-obs-series.txt) (each picture of the 3 series).

### Facts of the seventh pass

| Item | Value |
| --- | --- |
| Date | 2026-12-23 |
| Commit | `54600910` (the build of the sixth pass) |
| App | `opensekai-desktop.exe`, dev profile, WebView2, `OPENSEKAI_EVALUATION=1`, app identifier `com.oshi-connect.opensekai.physicsqa` |
| OBS | OBS Studio 32.0.1, 64-bit under x64 emulation on Windows ARM64, obs-websocket 5.6.3, obs-browser 2.26.2 (CEF 127) |
| OBS renderer | **OpenGL** (4.1, "Mesa virgl"). With Direct3D 11, which is the default, video did not initialize |
| OBS video | Canvas 1920 × 1080, 30 frames in a second (the values that OBS had; this pass did not change them) |
| OBS source | One browser source of 1280 × 720 at the output page of the running app, in an own scene collection "OpenSekai Physics QA". Its `css` setting was the empty string |
| Renderer backend of the page in OBS | `webgl2`, quality profile `production_v1` (from `appStatus`, `output_main`) |
| Scene | Catboy at the origin in its rest pose, and one Dynamic prop of 1 kg (a box mesh with the shape Sphere, scale 0.2) at `[0, 0.1, 2.5]`. One graph: Manual Trigger to Launch Prop at Head with 8 m/s. Reaction 1 |
| Frame values | None. The app accepts one renderer client for `output_main`, and the browser source of OBS was that client. Thus the frame tap did not run, and this pass has the pictures of OBS and `physicsProbe` only |

### The configuration of OBS

- Before the first start, the configuration folder of OBS had 20 entries, each from 2026-10-08. The pass copied the folder to a backup and recorded each path, size, and time.
- The pass wrote 3 things before the start, so that OBS showed no first-run dialog and its WebSocket server ran: the configuration file of the WebSocket server (port 4455, no authentication), and 2 lines in each of the 2 ini files (`FirstRun`, `EnableAutoUpdates`).
- For the second start, it added `Renderer=OpenGL` to the 2 ini files and `--allow-opengl` to the command line.
- After the checks: the browser source was removed, OBS got a close request and ended in 1.1 s, and the folder was restored from the backup. It then had the 20 entries of before, with the same sizes and times, and each of its 9 files had the SHA-256 of the backup. The backup was removed. 147 files that the first start made in the shader cache folder of OBS, which is not in the configuration folder, were removed; the 3 older files there did not change.
- At the second start OBS made its usual requests (a service list and a news file). The restore removed the 2 files.
- The WebSocket server had no authentication and was not limited to the loopback address, from 15:39:33 to 15:49:38. The client of this pass was in the VM. The firewall rules of the VM were not read.

### Results of the seventh pass

1. **OBS does not start with Direct3D 11 in this VM.** The log of the first start has `gs_texture_create_nv12 (D3D11): Failed to create 2D texture (8007000E)`, `device_stagesurface_create (D3D11): Failed to create staging surface (8007000E)`, and `Failed to initialize video`. The display adapter was "VMPal VirtIO GPU 3D" with the driver 100.6.101.58119. The 3 starts of 2026-10-08 had a different adapter name and a different error (the fifth pass).
2. **OBS runs with its OpenGL renderer.** The log of OBS says that this renderer is not recommended on Windows. Each result below is from that renderer.
3. **The source is transparent where the page draws nothing.** A picture of the source from `GetSourceScreenshot` ([windows-pass-7-obs-alpha.png](windows-pass-7-obs-alpha.png): PNG, 1280 × 720, RGBA) has 790,958 pixels with alpha 0, 126,629 pixels with alpha 255, and 4,013 pixels between them. Each of the 4 corners is `0, 0, 0, 0`. The centre of the picture, on the hoodie, is `60, 59, 62, 255`.

   ![The source of OBS at rest: Catboy from the front on a transparent background](windows-pass-7-obs-rest.png)

4. **A reaction shows in the pictures of OBS, with the editor window visible.** One series of 16.1 s had 155 pictures of the source (one each 74 ms to 212 ms) and 3 launches. `physicsProbe` showed the character in `reacting` in 3 spans of 0.64 s to 0.67 s. This pass made no minimize call before this series; the 2 reads of the window state next to the series were of a window handle that was not recorded, so they are not a sure read. The measure is the top row of the hair in the picture, which is row 74 at rest: the largest value that a picture caught after each launch was 78, 76, and 75. Each time, the pictures came back to the bytes of the picture at rest, 2.7 s to 3.9 s after the launch call (the prop must also come to rest).

   ![A picture of the source 0.9 s after a launch call: the prop is in front of the face, and the top row of the hair is at 78](windows-pass-7-obs-reaction-largest.png)

   A picture of the second launch, 0.8 s after the call, has the prop below the face and the top row at 76: [windows-pass-7-obs-reaction-head-back.png](windows-pass-7-obs-reaction-head-back.png).

5. **A reaction shows in the pictures of OBS with the editor window minimized.** Two more series ran after `ShowWindow` minimized the editor window, and this pass did not show the window again before the 2 series were done. `IsIconic` was true at the minimize call, 1.1 s before the second series. For the window with the title "OpenSekai" it was true 0.4 s before the third series and 0.7 s after it. The 2 reads that ran next to the second series were of a wrong window handle and say nothing. Each series had 3 launches, each launch gave one span of `reacting` in the probe (0.57 s to 0.68 s), and the largest top row that a picture caught was 76, 77, 77 and 77, 76, 77. 17 different pictures of a reaction have the same bytes in more than one of the 3 series, so the minimized window gave pictures of the visible window.

   ![A picture of the source with the editor window minimized, 0.8 s after a launch call: the top row of the hair is at 77](windows-pass-7-obs-minimized-largest.png)

6. **The output continued at the rate of the visible window.** In the 3 series of about 16.1 s, the frame sequence of `output_main` went up by 963, 961, and 957, and the tick by 969, 967, and 962. OBS rendered 483, 483, and 482 frames (30 in a second) and skipped 1, 1, and 0. `physicsProbe` had `ready`, 17 character bodies, and 0 resets, and the mean of `stageMs.mean` was 0.40 ms, 0.36 ms, and 0.34 ms. What the sequence counts was not examined in this pass.

### Findings of the seventh pass

1. **In this VM, OBS gives a picture only with its OpenGL renderer.** A check with the Direct3D 11 renderer needs a different machine.
2. **The pictures are a sample.** A picture came each 0.1 s as a mean, and a reaction has about 0.7 s. Thus the largest value in the pictures is not the largest value of the reaction, and the pictures cannot show if a jump occurs from one frame to the next.
3. **In the first launch of the pass, the prop came into the pictures late.** Its first picture with the prop in view came 732 ms after the launch call, which is 293 ms after the first probe sample with `reacting`. In the 8 other launches that picture came 368 ms to 519 ms after the call. The cause was not examined.
4. **The app did not exit after a close request.** 12 s after the request the process was still there, and it was stopped with force. The earlier passes stopped the app with force each time, so this pass does not show a change.

### Not run in the seventh pass

- A local recording, and a picture rate above 10 in a second. The frame values next to the pictures.
- OBS with the Direct3D 11 renderer. OBS on macOS, which the gate names.
- A tracked character, a character that moves, Reaction 0.25 and 2, 2 characters, and the stage time of gate item 4 in OBS.
- A count of the frames that OBS drew from the page. `GetStats` gives the frames of the OBS canvas, not the frames of the browser source.

### State of the VM after the seventh pass

The app, OBS, and each helper process are stopped, and no process listens on port 4455. The configuration folder of OBS is equal to its state of before the pass. The VM is suspended again. The helper files of this pass (prefix `p7-`) stay in the `physics` folder of the VM Agent folder; the pictures of the 3 series were removed from it, and the 5 pictures of this folder with the prefix `windows-pass-7-obs-` are the ones that were kept.

## Eighth pass: OBS in the VM, with a local recording

On 2026-12-23 the owner said that OBS in the VM was unblocked. This pass (20:15 to 20:26 UTC) ran OBS there again, on the new code of this branch, with a local recording. It also ran Reaction 0.25 and 2. The configuration of OBS was copied to a backup before the start and restored after the checks.

This is a related result. It is not a part of the gate of the contract (R23): the gate names OBS on macOS, and no gate statement changes with this pass. Each time and each rate of this section is VM timing. It is not OBS timing of the gate. No stream was started.

Raw output: [windows-pass-8-obs.txt](windows-pass-8-obs.txt) (each step, the log lines of OBS, the run output, the picture series, and the frame analysis of the recordings).

### Facts of the eighth pass

| Item | Value |
| --- | --- |
| Date | 2026-12-23 |
| Commit | `4375169e`, extracted into the source tree of the earlier passes and built at 20:18:40 UTC (debug build; the SHA-256 of the executable is in the raw output) |
| App | `opensekai-desktop.exe`, WebView2, `OPENSEKAI_EVALUATION=1`, app identifier `com.oshi-connect.opensekai.physicsqa` |
| OBS | OBS Studio 32.0.1 (x64 emulation on Windows ARM64), obs-websocket 5.6.3 |
| OBS renderer | **OpenGL** (4.1, "Mesa virgl"). Direct3D 11 failed again with the error of the seventh pass. The display adapter and its driver were the same as in the seventh pass |
| OBS video | Canvas 1920 × 1080, output 1280 × 720, 30 frames in a second (the values that OBS had) |
| OBS source | One browser source of 1280 × 720 at the output page, in an own scene collection. In the recording it fills the top left 853 × 480 |
| Recording | 2 local recordings, MP4, H.264 1280 × 720 at 30 frames in a second, with no alpha (the background is black). They stay outside the repository. 3 clips of 2.6 s each are in this folder |
| Scene | Catboy at the origin in its rest pose, one Dynamic prop of 1 kg (a box mesh with the shape Sphere, scale 0.2) at `[0, 0.1, 2.5]`, one graph: Manual Trigger to Launch Prop at Head with 8 m/s |
| WebSocket | Port 4455 with authentication and a random password. The firewall of the VM lets OBS accept inbound connections, so the password was necessary |

### Results of the eighth pass

1. **OBS still does not start with Direct3D 11 in this VM.** The log has the same errors as in the seventh pass (`8007000E`, "Failed to initialize video"). Thus the unblock was not a change of the Direct3D 11 path. Each result below is from the OpenGL renderer.
2. **The source is transparent where the page draws nothing.** The picture of the source after the load of the avatar has the counts of the seventh pass: 790,958 pixels with alpha 0, 126,629 with alpha 255, and 4,013 between them, with each corner at `0, 0, 0, 0`. A picture taken during the load of the avatar (the warning `BUSY`, "Asset loading") was transparent in each pixel. That picture and the series of that time are not used.
3. **The recordings show each reaction frame by frame, at 30 frames in a second.** Measure: the top edge of the hair in the recording, with a sub-pixel part. 1 px of the recording is 1.5 px of the source. A positive value is a head that turned back.

   | Case | Launches in a recording | Largest value of the top edge | Frames that are equal to the frame before, in a motion span |
   | --- | --- | --- | --- |
   | Reaction 1, editor visible | 5 | +0.14 px to +2.55 px | 8 to 10 of 16 to 19 |
   | Reaction 1, editor minimized | 3 | +1.03 px to +2.14 px | 10 to 13 of 18 to 20 |
   | Reaction 0.25 | 2 | +0.09 px and +0.16 px | 6 and 7 of 13 and 15 |
   | Reaction 2 | 2 | +3.12 px and +4.02 px | 10 and 11 of 21 and 22 |

   The order of the 3 values of Reaction agrees with the frame values of the earlier passes. In each case the top edge came back to its value at rest in the same motion span. The first launch of a series gave the smallest value of its series 4 times in 4 series (for example +0.14 px against +2.46 px and +2.24 px). The cause was not examined.

   Clips for the look decision of the owner, cut from the recordings: [Reaction 1, editor visible](windows-pass-8-obs-recording-r1.mp4), [Reaction 1, editor minimized](windows-pass-8-obs-recording-r1-minimized.mp4), [Reaction 2](windows-pass-8-obs-recording-r2.mp4).
4. **A reaction shows with the editor window minimized.** `IsIconic` was true for the window "OpenSekai" of the class "Tauri Window" at the minimize call, 0.5 s before the series, and after the series. In the series each of the 3 launches gave one span of `reacting` in the probe, and the recording has a turn of the head after each launch.
5. **The pictures of `GetSourceScreenshot` agree with the recording.** The top row of the hair at rest was row 74. With Reaction 1 the largest top row in a series was 75 to 77, with Reaction 0.25 it stayed 74, and with Reaction 2 it was 78 and 80.
6. **The output continued while the window was minimized, a little slower.** The frame sequence of `output_main` went up by 957 in the 16.1 s of the visible series (59 in a second) and by 905 in the 16.0 s of the minimized series (57 in a second). What the sequence counts was not examined. The recordings have no gap in their frame times. OBS skipped 15 of 2,212 output frames in the first recording, during the load of the avatar and the minimized series, and 0 of 696 in the second recording. `physicsProbe` had `ready`, 17 character bodies, and 0 resets after each series.

### Findings of the eighth pass

1. **OBS got about 15 new pictures in a second from the page.** In each motion span, about half of the frames of the recording are equal to the frame before, although the source is set to 60 frames in a second and the page drew about 60 frames in a second. Thus the step from one new picture to the next is about 2 frames of the recording: the largest change of the top edge between 2 frames was 2.1 px to 3.0 px with Reaction 1 and Reaction 2. This is a limit of OBS with the OpenGL renderer under x64 emulation in this VM, or of the browser source there. The cause was not examined. It is not a rate of OBS on macOS, and a statement about a jump in OBS on macOS needs a check there.
2. **The call of a launch came late one time.** In the minimized series the second launch call came 2.2 s after its planned time, in the Node client in the VM. The reaction of that launch was normal.
3. **The app did not exit after a close request**, as in the seventh pass. It was stopped with force after 12 s.

### Not run in the eighth pass

- OBS with the Direct3D 11 renderer, and OBS on macOS, which the gate names.
- A tracked character, a character that moves, 2 characters, and the stage time of gate item 4 in OBS.
- The frame values next to the pictures. The app accepts one renderer client for `output_main`, and the browser source of OBS was that client.

### State of the VM after the eighth pass

The app, OBS, and each helper process are stopped, and no process listens on port 4455. The configuration folder of OBS is equal to its state of before the pass (20 entries, each file with the hash of the backup), and the WebSocket configuration with the password is gone with it. The 147 files that this pass made in the shader cache folder of OBS were removed. The 2 recordings were copied out of the VM and removed from it. The VM stays on, as the owner left it.
