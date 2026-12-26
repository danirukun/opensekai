# FaceKit face finding check

Checked 2026-12-25 and 2026-12-26 on macOS on branch `danirukun/face-tracking-spike-mac`, base `9c3df15a`. Analysis: [the face finder runs on each frame](../../spdd/analysis/2026-12-25-facekit-face-finding.md). Contract: [FaceKit tracking on macOS](../../spdd/prompt/2026-11-11-facekit-macos-tracking.md) R24.

- Machine: MacBook Pro (Mac15,6), Apple M3 Pro, macOS 27.2.1 (26B131), AppleCVA FaceKit API 42.
- Face video: [Casey_speaking_Ojibwe.webm](https://commons.wikimedia.org/wiki/File:Casey_speaking_Ojibwe.webm) (Wikitongues, Inc., CC BY-SA 4.0; Commons marks it "License review needed (video)"), converted to H.264, 1920×1080, 30 frames/s, 51 s, sha256 `36f729b5…44b34835`. One person speaks to the camera. The video is not in the repository.
- Edited clips, made from the face video with ffmpeg: a black gap of 2 s and a jump cut that moves the face 600 px (32 s); a black bar 320 px wide that moves across the frame (occluder, 20 s); a fast pan and zoom (a moving 1280×720 crop, scaled to 1920×1080, 20 s); a dark ramp (brightness down to −0.85 and back, 20 s).
- Recordings (`*.jsonl`, `*.log`) and `sample` call graphs stay on the machine that made them. They are not committed.

## Candidates

The FaceKit probe (`tools/facekit-probe`) has the `--track` option for the face finder. Each mode gives the same FaceKit call; only `DetectedFacesArray` changes.

| Mode | Vision runs | `DetectedFacesArray` on the other frames |
| --- | --- | --- |
| `vision` (the adapter before R24) | each frame | — |
| `every:N` | each Nth frame, and while no rectangle is known | the last rectangle |
| `acquire` | while FaceKit has no face | the last rectangle |
| `acquire-empty` (R24) | while FaceKit has no face | empty |

A FaceKit entry without `raw_data.pose.rotation` is a lost face, as in the adapter (R13). `compare.mjs` compares each recording frame by frame with the `vision` recording of the same video.

## Replay in the probe

`facekit_probe --video <file> --track <mode> --out <file>` reads the file at its frame rate. CPU is the process CPU (decode, Vision, and FaceKit) as a percentage of one core. "Frame to result" is from the frame arrival to the FaceKit callback.

| Video | Mode | CPU | Frame to result p50 / p95 (ms) | Vision on frames | Face frames |
| --- | --- | --- | --- | --- | --- |
| Face, 51 s | `vision` | 40% | 17.8 / 25.0 | 100% | 99.3% |
| Face | `every:5` | 18% | 5.2 / 22.7 | 20% | 99.3% |
| Face | `every:15` | 13% | 4.7 / 16.3 | 7% | 99.3% |
| Face | `acquire` | 14% | 5.7 / 7.1 | 1% | 99.3% |
| Face | `acquire-empty` | 13% | 5.2 / 6.8 | 1% | 99.3% |
| Gap and jump, 32 s | `vision` | 45% | 19.1 / 27.3 | 100% | 92.9% |
| Gap and jump | `acquire-empty` | 15% | 5.6 / 10.2 | 7% | 92.9% |
| Occluder, 20 s | `vision` | 48% | 21.4 / 27.8 | 100% | 99.5% |
| Occluder | `acquire-empty` | 16% | 6.3 / 7.2 | 1% | 99.5% |
| Fast pan, 20 s | `vision` | 61% | 25.2 / 28.7 | 100% | 99.7% |
| Fast pan | `acquire-empty` | 17% | 6.3 / 7.0 | 1% | 99.5% |
| Dark ramp, 20 s | `vision` | 62% | 26.0 / 30.0 | 100% | 38.8% |
| Dark ramp | `acquire-empty` | 45% | 22.8 / 29.5 | 61% | 38.8% |

Output against the `vision` recording of the same video:

| Recording | Frames with a face in one recording only | Raw blend shapes, mean difference | Raw rotation p95 / max |
| --- | --- | --- | --- |
| Second `vision` run (15 s), the noise floor | 0 | 0.0000 | 0.04° / 0.06° |
| `every:5`, `every:15`, `acquire`, `acquire-empty` | 0 | 0.0000 | 0.04° / 0.06° |
| Gap and jump, `acquire-empty` | 0 | 0.0000 | 0.05° / 0.07° |
| Occluder, `acquire-empty` | 0 | 0.0000 | 0.05° / 0.07° |
| Fast pan, `acquire-empty` | 1 (the baseline only) | 0.0011 | 0.15° / 1.72° |
| Dark ramp, `acquire-empty` | 0 | 0.0000 | 0.05° / 0.06° |

The probe also scaled the frame before Vision and FaceKit, with Vision on each frame: 1280×720 41%, 960×540 38%, 640×360 35% CPU. Each scale changed the output (raw rotation max 1.05°, 0.98°, and 2.66°). Scaling is not selected.

Before the probe used the lost-face rule of the adapter, `acquire` counted a FaceKit entry without a pose as a face. Then the old rectangle seemed to keep the face through the black gap, and the face seemed not to come back after the jump. With the rule of the adapter, both `acquire` modes match the baseline. The adapter does not reuse a rectangle.

## Live camera in the probe

OBS Virtual Camera, 1920×1080 at 60 frames/s, with the face video in a loop. Two runs of each mode, 40 s each, in turn. Live runs are not frame-aligned, so only totals are compared.

| Run | CPU | Frame to result p50 / p95 (ms) | Vision calls | Face frames |
| --- | --- | --- | --- | --- |
| `vision` 1 | 73% | 16.4 / 22.8 | 2425 (100%) | 99.2% |
| `acquire-empty` 1 | 21% | 3.8 / 5.2 | 3 | 99.9% |
| `vision` 2 | 70% | 16.4 / 22.3 | 2428 (100%) | 99.2% |
| `acquire-empty` 2 | 20% | 3.8 / 5.2 | 22 (1%) | 99.2% |

## Running app

Debug build of this branch (`OPENSEKAI_EVALUATION=1 pnpm dev:desktop`), scene `scene_smoke`, one FaceKit source on the OBS Virtual Camera (1920×1080, 60 frames/s, the face video in a loop), made and switched through MCP `scene_patch`. The Editor window was behind another app window. For the old behavior, a temporary edit made the adapter run Vision on each frame; it was removed before the commit. The CPU is that of the `opensekai-desktop` process only, from `top` (one sample each 5 s, mean of 7 samples, about 42 s). The WebKit processes are not in this number.

Call graph (`sample`, 5 s, with the source on):

| Build | Samples with the FaceKit capture queue busy | In `detected_faces` (Vision) |
| --- | --- | --- |
| Vision on each frame, run 1 | 1088 of about 1134 | 1033 |
| Vision on each frame, run 2 | 1138 (each sample) | not counted |
| R24, run 1 | 18 | 17 |
| R24, run 2 | 0 | 0 |

CPU with the source off and then on. The CPU of the app changed between two levels in these runs, for a reason that is not known: about 16 to 19% and about 29 to 37% with the source off. A pair whose off and on readings are on different levels gives no added value.

| Build | Off | On | Added by the source |
| --- | --- | --- | --- |
| R24 | 30.6% | 55.2% | +24.6 |
| R24 | 29.1% | 53.4% | +24.3 |
| Vision on each frame | 17.9% | 46.9% | +29.0 |
| Vision on each frame | 16.3% | 89.0% | level changed |
| Vision on each frame | 36.5% | 89.9% | +53.4 |
| Vision on each frame | 30.7% | 95.9% | +65.2 |
| R24 | 17.4% | 29.6% | +12.2 |
| R24 | 19.2% | 32.1% | +12.9 |
| R24 | 18.9% | 53.4% | level changed |
| R24 | 31.4% | 54.3% | +22.9 |

Readings before this series, not in the table: R24 build, source on 59.2% and off 36.4% (the build time of that binary was not confirmed); Vision on each frame, on 60.8% while the CPU went up, with no off reading; R24 build, on 38.0% while the CPU went up from 33% to 51%, and off 31.2%.

In both builds the source gave 58.8 to 60.6 packets/s and 0.42 invalid packets/s (frames without a face, mostly at the loop cut), and `inferenceMs` was 3.4 to 4.8 ms. `inferenceMs` starts after Vision, so the Diagnostics section does not show this change.

## Result

- R24 is in the adapter: Vision runs only while FaceKit has no face, and `DetectedFacesArray` is empty for each other frame. A unit test (`vision_runs_only_while_facekit_has_no_face`) checks that the adapter does not call Vision while it tracks a face.
- In the probe, on each video and live run with a face in view, the change removed 67 to 72% of the process CPU of FaceKit and its input, and the time from the frame to the result went from 16 to 25 ms to 4 to 6 ms (p50). The output was the same as with Vision on each frame, within the noise floor, except one frame of the fast pan.
- In the running app, the capture queue no longer waits on Vision for each frame. The CPU that the source adds went from +29 to +65 points of one core to +12 to +25 points, on the same CPU level of the app.
- While no face is found, Vision still runs on each frame (dark ramp: 61% of frames). Then the CPU stays near the old value.

## Not checked

- A physical camera with a person: occlusion by a hand, a fast head turn, a second face, and a person who leaves and comes back.
- A release build, and the CPU of the WebKit processes.
- The cause of the two CPU levels of the app in these runs.
