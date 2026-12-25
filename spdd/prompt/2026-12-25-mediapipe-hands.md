# REASONS: MediaPipe hands and the tracking skeleton view

Date: 2026-12-25. Scope: a defect fix and a diagnostic view. Analysis: [MediaPipe hands](../analysis/2026-12-25-mediapipe-hands.md). This contract adds to the MediaPipe paragraph of [minimum live VTubing](2026-10-03-minimum-live-vtubing.md). It does not change a wire contract, the show file, or MCP.

## R — Requirements

R1. The retargeter accepts a hand landmark when its x, y, and z are finite. It does not read `visibility` of a hand landmark. A pose landmark still needs `visibility` 0.5 or more.
R2. A hand with the fingers along the arm (+X on the left side, −X on the right side), the palm down, and the thumb forward gives the identity rotation for the hand bone (in the frame of a lower arm at rest). A bend of a finger toward the palm turns the finger bone about −Z on the left side and about +Z on the right side, as in `hand-poses.ts`.
R3. When both shoulders are visible and one or both hips are not visible, the chest uses the camera up axis in place of the hip line. The arms are sent when the chest is sent.
R4. The retargeter sends `leftHand` only when it sends `leftLowerArm`, and `rightHand` only when it sends `rightLowerArm`. The finger bones do not need the arm.
R5. The handedness label of tasks-vision is the side of the person in the image that the worker gets (not mirrored). `Left` drives the left bones before the `mirror` option. The `mirror` option changes the sides as before.
R6. The Diagnostics section of an enabled MediaPipe source shows a skeleton view of the last frame: the pose links of the shoulders, arms, and hips, and the 21 points of each hand, mirrored as a selfie view. It shows the rows Pose (`Shoulders and hips`, `Shoulders`, `Not enough points`, `None`), Arms (the sides with a sent lower arm), Hands (the label and score of each hand), and Hand bones (the count of sent hand and finger bones for each side). A row shows `Off` when its option is off and `—` before the first frame.
R7. The worker makes the diagnostic data only for a source whose Diagnostics section is open. It runs no extra inference, and it sends no pixels. The data stays in the editor process; `TrackingSample`, `TrackingStatus`, the session, and MCP do not change.

## E — Entities

- `MediaPipeDebug` (editor only): `{width, height, face, pose: DebugPoint[] | null, hands: {label, score, points: DebugPoint[]}[], sent: {chest, arms, handBones}}`. `DebugPoint` is `[x, y, visible]` in the image space (0 to 1).
- No change of `TrackingConfig`, `TrackingSample`, or `TrackingStatus`.

## A — Approach

Write failing tests with the shape that tasks-vision gives (`visibility: 0` for a hand), then fix the retargeter. Add the debug data in the worker behind a flag in the frame request. A store in the editor keeps the last frame for each open section. Check the handedness on a photograph in WebKit with the bundled models.

## S — Structure

- `apps/desktop/src/tracking/retarget.ts`; `apps/desktop/test/tracking-retarget.test.ts`.
- `apps/desktop/src/tracking/mediapipe-debug.ts` (new): `buildDebug`, `debugRows`, the link lists; `apps/desktop/test/mediapipe-debug.test.ts` (new).
- `apps/desktop/src/tracking/mediapipe-debug-store.svelte.ts` (new): `watch`, `wanted`, `publish`, `frame`.
- `apps/desktop/src/tracking/mediapipe-worker.ts`, `apps/desktop/src/tracking/mediapipe.ts`, `apps/desktop/src/EditorApp.svelte`: the debug flag and the reply.
- `apps/desktop/src/components/MediaPipeSkeleton.svelte` (new), `apps/desktop/src/components/TrackingDiagnostics.svelte`, `apps/desktop/src/components/Inspector.svelte`.
- `docs/evaluation/mediapipe-hands.md` (new), `docs/warudo-parity.md` (TRK-07).

## O — Operations

1. Tests for R1 to R4 with hand landmarks that have `visibility: 0`.
2. Retargeter: the hand gate, the palm basis, the chest fallback, the arm condition.
3. Worker and tracker: `debug` in the frame request, `debug` in the sample reply, `wantsDebug` and `onDebug` in the tracker options.
4. Editor: the store, the skeleton view, and the rows.
5. Evidence: the handedness check on a photograph, the unit tests, and the section in the running app.

## N — Norms

- Unit tests for the pure functions (`retargetMediaPipe`, `buildDebug`, `debugRows`, `sentBones`). No mock of the unit under test.
- UI copy is the row name and a short value. No help text.
- The skeleton view uses the color tokens of the UI kit.

## S — Safeguards

- Do not change the pose visibility gate, the face mapping, or the calibration.
- Do not add the landmarks to a contract, to MCP, or to a stored file.
- Do not send camera pixels for the view.
- Do not claim a physical-camera result for the hands without a webcam check.
