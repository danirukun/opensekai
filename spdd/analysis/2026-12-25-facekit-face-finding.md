# Analysis: the FaceKit face finder runs on each frame

Date: 2026-12-25. Scope: the cost of the face finder in the macOS FaceKit adapter. Related: [FaceKit tracking on macOS](../prompt/2026-11-11-facekit-macos-tracking.md) (TRK-24), [spike evidence](../../docs/evaluation/facekit-face-finding.md).

## Problem

1. For each camera frame, the adapter runs a Vision face rectangle request on the full 1920×1080 frame. Then it gives the first rectangle to FaceKit in `DetectedFacesArray`. The request runs on the capture queue and blocks it.
2. A replay of a 51 s video (30 frames/s, 1920×1080) in the FaceKit probe measured the parts. Vision takes 13.4 ms (median) of the 17.8 ms from the frame to the FaceKit result. The process used 40% of one core; without the per-frame Vision request it used 13%.
3. The `inferenceMs` of the adapter starts after Vision, so the Diagnostics section did not show this cost.

## Decision

- **Vision runs only while FaceKit has no face.** It runs for the first frame and for each frame after a FaceKit result without a face (a lost face of R13). For each other frame, `DetectedFacesArray` is empty. FaceKit tracks a face that it found before without a rectangle.
- **The adapter does not reuse an old rectangle.** In the replay, a reused rectangle made FaceKit keep a face entry without a pose through 2 s of black frames, and after a jump of the face.
- **No change of resolution.** A smaller frame (1280×720 to 640×360) saved only 0 to 5 points of CPU, because Vision scales the frame itself, and it changed the FaceKit output (up to 1.6° of rotation).
- **`inferenceMs` keeps its meaning** (from `Process` to the callback, R16). The records use the process CPU and the time from the frame to the result.

## Evidence

In the replay of six clips (a still face, a black gap with a jump cut, an occluder, a fast pan, a darkening ramp), the change gave the same blend shapes and head rotation as Vision on each frame (raw blend shapes: mean difference 0.0000; raw rotation: at most 0.07°). The exception is the fast pan: one frame that the baseline tracked was lost, and the largest rotation difference was 1.7°. The frames with a face were the same in each other clip.

## Risks

- The evidence comes from recorded video of one person, in the probe. A physical camera with a person, a second face, and a person who leaves and comes back are not checked.
- FaceKit is a private API. If a macOS update makes FaceKit need a rectangle on each frame, the face is lost after the first frame and Vision runs again on the next frame. Then the result alternates between a face and no face. The `invalidPackets` count and the face rate show this.
- While the face is lost, Vision still runs on each frame. A dark room costs as much as before.
