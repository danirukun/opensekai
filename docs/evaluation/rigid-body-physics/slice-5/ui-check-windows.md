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
