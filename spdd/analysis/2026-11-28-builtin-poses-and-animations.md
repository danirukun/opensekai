# Analysis: Built-in Poses, Idle Presets, and Hand Pose Fixes

Date: 2026-11-28. Related issues: [#10](https://github.com/oshi-connect/opensekai/issues/10), [#11](https://github.com/oshi-connect/opensekai/issues/11), [#296](https://github.com/oshi-connect/opensekai/issues/296).

## Problem

Visual inspection of the existing built-in poses and hand poses in OpenSekai found several coordinate and posture defects:

1. `overlay-poses.ts` uses wrong Y and Z rotation signs and bends elbows on the local Z axis instead of local Y. Because of this:
   - `selfie` pushes the arms out and down instead of raising a camera hand and framing the face.
   - `wave` swings the right hand down near the hip instead of raising the hand near shoulder height.
   - `mic` and `controller` swing both arms backward behind the torso.
2. `idle.ts` uses local X rotation for upper-arm forward hang and elbow bend. Local X twists the arm around its bone axis instead of swinging the arm forward or flexing the elbow.
3. `hand-poses.ts` has defective finger and thumb angles in multiple presets (`thumbsUp` bends the thumb diagonally sideways instead of straight up; `peace` spreads poorly and leaves the thumb out; `idle` holds fingers too flat; `point1` and `point2` are near duplicates; `hold1`, `hold2`, `scoop`, and `scratch` lack distinct shapes).
4. OpenSekai only ships 5 arm-only overlay presets (`rest`, `selfie`, `wave`, `mic`, `controller`), while Warudo ships 80 core named built-in body poses and animations across standing idles (30), layers (13), movement/emotes (10), and sitting/lying poses (27), selectable as both the Idle Animation and Overlaying Animations.
5. `composeAvatarAnimation` drops `hips.position` deltas on overlay bones, so sitting and lying poses cannot lower the avatar to the floor.

## Reference System

OpenSekai normalizes poses to VRM 1.0 T-pose axes (`+Y` up, `+Z` forward, `+X` character left, `-X` character right) with Euler order `YXZ`, and `avatar-pose.ts` mirrors X and Z for VRM 0.x models. Empirically verified on both VRM 1.0 and VRM 0.x avatars:

- Spine, chest, neck, head: `+X` pitches forward, `+Y` turns left, `+Z` tilts right.
- Left arm (`+X` bone): `+Z` raises up, `-Z` lowers down, `-Y` swings forward, `-Y` bends the elbow forward.
- Right arm (`-X` bone): `-Z` raises up, `+Z` lowers down, `+Y` swings forward, `+Y` bends the elbow forward.
- Legs (`-Y` bone): `-X` lifts the thigh forward, `+X` bends the knee backward, `+Z`/`-Z` spreads left/right thighs outward, `+Y`/`-Y` turns left/right thighs outward.
- Left-to-right symmetry mirrors `(x, y, z)` as `(x, -y, -z)`.
- `hips.position` in normalized pose space is a relative delta from rest hips height (meters).

## Scope

1. Fix `evaluateAvatarIdle` arm and elbow axes while keeping `{ kind: 'builtin', enabled: true }` backward compatible.
2. Fix all 20 built-in `HAND_POSE_IDS` hand shapes.
3. Fix the 5 Face-Only presets (`rest`, `selfie`, `wave`, `mic`, `controller`) and expand `OVERLAY_POSE_IDS` to 85 original built-in poses matching Warudo's core named categories (5 Face-Only + 30 Standing Idles + 13 Layers + 10 Movement/Emotes + 27 Sitting/Lying).
4. Extend `AvatarIdle` builtin variant with optional `pose?: OverlayPoseId` so any built-in pose can act as the Idle Animation.
5. Propagate `hips.position` deltas in `OverlayBone`, `blendOverlayBones`, `composeAvatarAnimation`, and idle evaluation.
6. Visually verify all 85 body poses and 20 hand poses across VRM 1.0 and VRM 0.x avatars using multi-angle renders, automated 3D FK sanity checks (no backward joints, no torso clipping), and live app/OBS verification.
