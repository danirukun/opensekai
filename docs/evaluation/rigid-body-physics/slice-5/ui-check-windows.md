# Slice 5: UI check of the Reaction field on Windows

This file records the UI check of the Reaction field in the running app on Windows. The contract is `spdd/prompt/2026-12-23-physics-5-hit-reaction.md`, R20. The Mac screen was locked, thus the check used the QA VM.

The reaction is not connected to the stage in this commit. Thus the Reaction value has no effect on the motion, and this check is only a check of the field. `physicsProbe` showed `reacting` as an empty list in the full run.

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
