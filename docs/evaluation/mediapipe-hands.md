# MediaPipe hands check

Checked 2026-12-25 on macOS on branch `danirukun/face-tracking-spike-mac`, base `9c3df15a`. Contract: [MediaPipe hands](../../spdd/prompt/2026-12-25-mediapipe-hands.md).

- Machine: MacBook Pro (Mac15,6), Apple M3 Pro, macOS 27.2.1 (26B131).
- Models: the bundled tasks-vision 1.2.2 WASM, `pose_landmarker_lite.task`, and `hand_landmarker.task` (hashes in `apps/desktop/src/tracking/models.json`), CPU delegate, `IMAGE` mode, `numHands: 2`, in Playwright WebKit.
- Image: [JazzHands.jpg](https://commons.wikimedia.org/wiki/File:JazzHands.jpg) (Toasterb, CC BY-SA 3.0), 800×533, sha256 `dbfc73b7…f8ca9ff`. One adult faces the camera with both hands open, the palms to the camera, and the fingers up and in. The image is not in the repository.

## Method

The page ran the pose and the hand model on the image and on a mirrored copy. A Node script gave the `worldLandmarks` of the two models, with the handedness labels, to `createRetargeter().map` from `apps/desktop/src/tracking/retarget.ts` (face off, upper body on, hands on, mirror off). Then it composed `chest × upperArm × lowerArm × hand` of each side from the sent bones. It turned the rest palm normal (−Y) and the rest finger direction (+X left, −X right) with that rotation.

## Result

| Check | Original image | Mirrored image |
| --- | --- | --- |
| `visibility` of the hand landmarks | 0 on each landmark | 0 on each landmark |
| Hand label against the nearest pose wrist (15 left, 16 right) | `Left` at 15, `Right` at 16 | `Left` at 15, `Right` at 16 |
| Sent bones | chest, both arms, both hands, fingers | the same |
| Left palm normal from the camera direction (+Z) | 13° | 3° |
| Right palm normal from the camera direction | 6° | 10° |
| Left fingers from straight up | 62°, to the inside | 39°, to the inside |
| Right fingers from straight up | 43°, to the inside | 67°, to the inside |

- R1: the hand model gives `visibility` 0, as the analysis found. The old gate refused each of these landmarks.
- R5: the label of each hand agrees with the pose wrist of the same side in both images. The label gives the side of the person, not of the image.
- R2 and R4: both palms face the camera in the sent pose, and the fingers point up and to the inside, as in the image. The person's right hand tilts about 40° and the left hand about 60°.

## Running editor

Checked 2026-12-26 in the development build from this branch (`OPENSEKAI_EVALUATION=1 pnpm dev:desktop`, scene `scene_smoke`). The check used a MediaPipe source with `enabled: false`, made through MCP `scene_patch`. The source was selected and its Diagnostics section was opened through macOS accessibility (`AXPress`). The row values were read through accessibility. No camera was opened.

| Step | Rows read |
| --- | --- |
| Hands on, upper body on, source off | State `stopped`, Packets 0, Invalid packets 0, Packet rate 0.0/s, Inference —, Pose —, Arms —, Hands —, Hand bones — |
| Hands off through `setTrackingConfig` | Hands `Off`, Hand bones `Off`; the other rows did not change |

- R6: the four rows show in the running Inspector, and they follow a config change at once. With the source off, the section shows no skeleton view, as the component requires.
- The rows of a running source, the skeleton view, and the hand bones on a character were not checked in the running editor. The tracker starts a camera with WebKit `getUserMedia`. A WebKit camera ID is known only after a first start, and an empty ID opens the default camera. This Mac names OBS Virtual Camera as the default, but the OBS camera has only a 1920×1080, 60 frames each second format, and the tracker asks for at most 30 frames each second. So the first start could open the built-in camera. That needs the owner.

## Not checked

- A physical camera with a person, and a running source in the editor (see "Running editor").
- The thumb rest direction (known limit, see the analysis).
- A body at a desk with the hips out of view, on a physical camera. The unit test covers R3.
