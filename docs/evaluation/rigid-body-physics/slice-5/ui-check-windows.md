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
- A run of 5 minutes (this run had 3 minutes). The editor minimized.
- A second launch from the same side as the first (the macOS case), and a second launch with Reaction 0.25 or 2.
- Collide off, a hidden character, or `reaction` 0 during a reaction (R17).
- The key event: each launch came from a Manual Trigger through the operator call.
- A release build, and a Windows machine that is not a VM. The load in the VM.
- What the editor shows for a refused launch.

### State of the VM after the third pass

The app is stopped, no WebView2 process of the app is left, and no helper process runs. The source tree with its `target`, the data folder of the app identifier, and the helper scripts and the records in the `physics` folder of the VM Agent folder stay. The tar file was deleted from the Agent folder.
