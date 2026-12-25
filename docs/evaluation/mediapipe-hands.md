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

## Not checked

- A physical camera with a person.
- The thumb rest direction (known limit, see the analysis).
- A body at a desk with the hips out of view, on a physical camera. The unit test covers R3.
