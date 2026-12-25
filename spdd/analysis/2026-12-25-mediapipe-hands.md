# Analysis: MediaPipe hands do not move the character

Date: 2026-12-25. Scope: a defect of the MediaPipe retargeter, and a diagnostic view. Related: [minimum live VTubing](../prompt/2026-10-03-minimum-live-vtubing.md) (the MediaPipe paragraph), [VRM 0 tracking axes](../prompt/2026-11-10-vrm0-tracking-axes.md), [TRK-07](../../docs/warudo-parity.md).

## Problem

1. With MediaPipe and a webcam, the hands and the fingers of the character do not move. The Diagnostics section shows no cause.
2. tasks-vision 1.2.2 fills `visibility` of each landmark with 0 when the model has no visibility output. The hand model has no visibility output. The retargeter accepts a landmark only when `visibility` is 0.5 or more, so it ignores each hand landmark. The unit tests used `visibility: 1` for the hands, so they did not find this.
3. The palm basis gave the identity rotation to a palm that faces the camera with the fingers up. The VRM 1 rest hand points the fingers along the arm (+X on the left side, −X on the right side), the palm down (−Y), and the thumb side forward (+Z). `packages/session/src/hand-poses.ts` uses the same rest: a finger curl on the right hand is a turn about +Z. Thus the hand bone and the finger curl had an error of 90°.
4. The chest and the arms needed both hips in the image. At a desk the hips are usually below the image. Then the retargeter sent no chest and no arm, and it sent the hand rotation as a local rotation on an arm that did not move.
5. A MediaPipe source from the Add menu has `hands: false` (`defaultTrackingConfig`). The guide preset `webcam` sets `hands: true`. This is a default, not a defect, but the Diagnostics section did not show it.

## Decision

- **A hand landmark needs finite values only.** Pose landmarks keep the visibility gate of 0.5.
- **The palm basis has the VRM 1 rest as identity.** X is from the wrist to the middle knuckle (the sign of the side). Z is the direction from the little knuckle to the index knuckle, at a right angle to X. Y is Z × X.
- **The chest uses the camera up axis when the hips are not visible.** Then the chest has yaw and roll from the shoulders, and no lean.
- **The retargeter sends a hand bone only when it sends the lower arm of the same side.** The hand bone is local to the lower arm. Without the arm it has no correct frame. The finger bones are local to the hand, so they do not need the arm.
- **The Diagnostics section of a MediaPipe source shows what the tracker sees and what it sends.** It has a skeleton view (pose and hand landmarks on a mirrored canvas) and four rows: Pose, Arms, Hands, and Hand bones. The worker makes this data only while the section is open. The data does not go through `TrackingSample`, `TrackingStatus`, the session, or MCP. Alternative: add the landmarks to `TrackingStatus`. Rejected: it changes a contract for a view that only the editor uses, and it sends 75 points 30 times each second to each status reader.
- **The default `hands: false` does not change.** The Hands row shows "Off" when the option is off.

## Risks

- The handedness of tasks-vision is for the person in an image that is not mirrored. The worker sends the camera image without a mirror. A check on a photograph compares the hand label with the nearest pose wrist ([evidence](../../docs/evaluation/mediapipe-hands.md)).
- The thumb rest stays along the arm. A real thumb points forward and out, so a still thumb shows a small turn.
- The chest without hips has no lean. A person who leans to the camera at a desk shows no lean on the character.
