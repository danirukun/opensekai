# REASONS: Built-in Poses, Idle Presets, and Hand Pose Fixes

Date: 2026-11-28. Scope: Built-in body poses, idle poses, and hand poses. Analysis: [built-in poses and animations](../analysis/2026-11-28-builtin-poses-and-animations.md). Related issues: [#10](https://github.com/oshi-connect/opensekai/issues/10), [#11](https://github.com/oshi-connect/opensekai/issues/11), [#296](https://github.com/oshi-connect/opensekai/issues/296).

## R — Requirements

R1. `OVERLAY_POSE_IDS` includes the 5 existing Face-Only presets (`rest`, `selfie`, `wave`, `mic`, `controller`) plus 80 original built-in poses covering Warudo's core named categories: 30 standing idles, 13 layer poses/motions, 10 movement/emotes, and 27 sitting/lying poses (85 total). TypeScript Zod schemas and Rust `OverlayPoseId` enum match exactly.
R2. `BUILTIN_POSE_CATALOG` exports metadata (`id`, `label`, `category`, `animated`, `defaultMask`) for every `OverlayPoseId` in `@opensekai/contracts`.
R3. `AvatarIdle` builtin variant accepts an optional `pose?: OverlayPoseId` field in both TypeScript and Rust (`{ kind: 'builtin', enabled: boolean, pose?: OverlayPoseId }`). Omitting `pose` runs `evaluateAvatarIdle(elapsedMs)` for backward compatibility. Setting `pose` runs `evaluateOverlayPose(pose, elapsedMs, 1)` into `baseBones` (including `hips.position` when present).
R4. `evaluateAvatarIdle` uses anatomical VRM 1.0 axes (arm forward swing and elbow flexion on local Y, arm drop on local Z, subtle chest breathing on X/Z) with no backward elbow bends or forearm twist artifacts.
R5. `evaluateOverlayPose` outputs valid normalized humanoid bone rotations (and optional `hips.position` for sitting/lying/crouching/walking/running poses) for all 85 built-in poses. Animated poses (`wave`, motion layers, walk, run, emotes) vary smoothly and deterministically with `elapsedMs * speed`. Held poses stay deterministic and include subtle chest breathing where appropriate for standing/sitting idles (keeping `mic` and Face-Only held poses stable on arm bones).
R6. `OverlayBone`, `blendOverlayBones`, `applyOverlayList`, and `composeAvatarAnimation` preserve and linearly interpolate `position` deltas alongside quaternion `rotation` slerp so sitting and lying overlays lower `hips` smoothly during transitions and weight changes.
R7. All 20 `HAND_POSE_IDS` shapes in `hand-poses.ts` produce anatomically valid, visually distinct hand poses on both left and right hands for VRM 1.0 and VRM 0.x models (including clear `thumbsUp`, V-spread `peace`, naturally curved `idle`, distinct `point1`/`point2`, `hold1`/`hold2`, `scoop`, and `scratch`).
R8. Editor Inspector updates:
  - `AvatarSourceFields.svelte` lets users select `Built-in`, any of the 85 built-in poses, or an imported animation clip as the Idle source.
  - `AvatarAnimationFields.svelte` lists all 85 built-in poses with clear category labels plus imported clips, exposes the Speed slider for animated built-in poses as well as clips, and updates `maskedBodyParts` to the new pose's `defaultMask` when switching between categories if the current mask still matches the previous pose's default mask.
R9. Verification:
  - Unit tests cover schema validation (TS + Rust), `BUILTIN_POSE_CATALOG` completeness, `evaluateAvatarIdle`, `evaluateOverlayPose` (all 85 poses finite, normalized, deterministic, animated motion, position blending), `evaluateHandPose` (all 20 shapes), and `AvatarIdle` builtin pose evaluation.
  - 3D FK integration tests load real VRM 1.0 and VRM 0.x models and assert no backward elbow/knee flexion and no unintended arm-behind-body or torso-clipping regression.
  - Visual inspection of multi-angle renders of all 85 body poses and all 20 hand poses confirms limb orientation, hand shape, and ground placement.
  - Live desktop app and transparent OBS check verifies pose switching and animation playback.

## E — Entities

- `OverlayPoseId`, `BUILTIN_POSE_CATALOG`, `BuiltinPoseCategory`, `BuiltinPoseMeta` in `@opensekai/contracts` and `OverlayPoseId` in `crates/contracts`.
- `AvatarIdle` builtin `pose?: OverlayPoseId` in `@opensekai/contracts` and `crates/contracts`.
- `evaluateOverlayPose`, `OverlayBone` (with optional `position`), `blendOverlayBones` in `@opensekai/session`.
- `evaluateAvatarIdle` in `@opensekai/session`.
- `evaluateHandPose` in `@opensekai/session`.
- `AvatarSourceFields.svelte`, `AvatarAnimationFields.svelte`, `apps/desktop/src/editor/avatar-animation.ts`.

## A — Approach

1. Update contracts (TypeScript + Rust + protocol validation vectors + Blueprint node options).
2. Fix `idle.ts`, `hand-poses.ts`, `overlay-poses.ts` (split pose data cleanly into categorized modules under `packages/session/src/poses/`), `avatar-animation-compose.ts`, and `tracking.ts`.
3. Render multi-angle contact sheets of all 20 hand poses and all 85 body poses on VRM 1.0 and VRM 0.x, visually judge every single pose against the Warudo reference sheets, and iterate until every pose is anatomically clean and accurate.
4. Update Editor UI (`AvatarSourceFields.svelte`, `AvatarAnimationFields.svelte`, `avatar-animation.ts`), validate Svelte components with `svelte-autofixer`, and verify in the running app and OBS.
5. Run all unit, integration, Rust, and type checks, update `docs/warudo-parity.md`, and record evidence.

## S — Structure

- `packages/contracts/src/avatar-animation.ts`, `packages/contracts/src/tracking.ts`, `packages/contracts/src/blueprint-nodes/character.ts`
- `crates/contracts/src/avatar_animation.rs`, `crates/contracts/src/tracking.rs`, `crates/contracts/tests/avatar_animation.rs`
- `packages/session/src/idle.ts`, `packages/session/src/hand-poses.ts`, `packages/session/src/overlay-poses.ts`, `packages/session/src/poses/*`, `packages/session/src/avatar-animation-compose.ts`, `packages/session/src/tracking.ts`
- `apps/desktop/src/editor/avatar-animation.ts`, `apps/desktop/src/components/AvatarAnimationFields.svelte`, `apps/desktop/src/components/AvatarSourceFields.svelte`
- `packages/session/test/*`, `packages/renderer/test/*`, `docs/warudo-parity.md`, `docs/evaluation/builtin-poses-and-animations.md`

## O — Operations

1. Write contracts and Rust mirrors; verify `pnpm check` and `direnv exec . cargo test -p opensekai-contracts`.
2. Fix `idle.ts` and `hand-poses.ts`; render and visually judge all 20 hand poses and default idle.
3. Author all 85 body poses across `faceOnly`, `idle`, `layer`, `emote`, and `sitting`; render multi-angle sheets for every category, visually judge every pose against Warudo references, and iterate fixes.
4. Update `avatar-animation-compose.ts`, `tracking.ts`, and Editor UI; verify with `svelte-autofixer` and browser/live app + OBS checks.
5. Run full test suites, update parity checklist and evaluation evidence, close verified GitHub issues.

## N — Norms

- Author all pose angles and procedural motions as original OpenSekai data; do not copy or bundle proprietary third-party animation files.
- Functional TypeScript; short comments only where math or narrowing is non-obvious.
- No extra UI helper prose (Constitution #1, #2).
- `pnpm` for JS/TS; `direnv exec .` for Rust commands.
- ASD-STE100 for docs, specs, and issue comments.

## S — Safeguards

- Keep existing `{ kind: 'builtin', enabled }` idle JSON and existing 5 Face-Only overlay pose IDs backward compatible.
- Keep `maskedBodyParts: []` defaulting to arm/finger mask in `composeAvatarAnimation` so existing Face-Only tracking behavior and clip overlay tests stay intact.
- Keep simulation deterministic from `elapsedMs` with no renderer-local animation clocks.
- Do not close `#10`, `#11`, or `#296` until all checks and visual verifications pass.
