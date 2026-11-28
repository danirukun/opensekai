# Evaluation: Built-in Poses, Idle, and Hand Poses

- Commit: `a607b428` (local working tree)
- Platform: macOS (Apple Silicon), WebGPU (`preview_v1` in Editor window, `production_v1` in OBS Browser Source)
- OBS: 33.0.3, WebSocket 5.7.6, `1920x1080@60`
- Fixtures: `VRM1_Constraint_Twist_Sample` (VRM 1.0) and `RORO_vrm_arkit_02` (VRM 0.x), plus `Rem Kanashibari` and `Catboy with black hoodie` for hand curl tests

## Scope

1. Fix the arm rotation axis bug in the default built-in idle (`packages/session/src/idle.ts`), where local X axial twist was used instead of local Y arm forward swing and elbow flexion.
2. Fix all 20 built-in hand poses (`packages/session/src/hand-poses.ts`).
3. Fix the 5 Face-Only overlay presets (`rest`, `selfie`, `wave`, `mic`, `controller`) and expand the built-in pose catalog to 85 named body poses/animations (matching Warudo 0.15.1 core categories: 5 Face-Only, 30 Standing Idles, 13 Layers, 10 Emotes, 27 Sitting & Lying) plus 20 hand poses (105 presets total).
4. Allow any of the 85 built-in poses as an `AvatarIdle` baseline (`{ kind: 'builtin', enabled: true, pose?: OverlayPoseId }`) and as an Animation overlay entry with optional `speed`.

## Visual Judge (Multi-Angle, VRM 1.0 + VRM 0.x)

All 85 body poses, the default built-in idle, and all 20 hand poses were rendered across Front, 3/4, and Side views (3-angle close-ups for hands) through the real `createAvatarBinding` renderer on both `VRM1_Constraint_Twist_Sample` (VRM 1.0) and `RORO_vrm_arkit_02` (VRM 0.x) and inspected against Warudo 0.15.1 reference sheets using Gemini 4 Neon vision across three fix-and-rejudge passes:

- Pass 1 caught forward-lean leg counter-pitch (`idleCuteLeaningForward`, `idleSexyLeanForward`), Dogeza shin placement (`sitDogeza1`, `sitDogeza2`), resting arms for standalone layer poses, and hands-behind-head external shoulder twist (`-120°`).
- Pass 2 caught lying-relaxed elbow clearance (`sleepRelaxed`), selfie/mic/controller hand framing, and `scratch` thumb curl.
- Pass 3 confirmed all 85 body poses, default built-in idle, and all 20 hand poses pass on both VRM 1.0 and VRM 0.x with no arm-to-torso clipping, no backward elbows or knees, and accurate hand silhouettes.

## Automated Tests

- `pnpm vitest run` on all pose unit and 3D FK integration suites: **44/44 passed** (`packages/contracts/test/avatar-animation.test.ts`, `packages/session/test/idle.test.ts`, `packages/session/test/overlay-poses.test.ts`, `packages/session/test/hand-poses.test.ts`, `apps/desktop/test/avatar-animation.test.ts`, `packages/renderer/test/builtin-poses-fk.integration.test.ts`, `packages/renderer/test/hand-pose-axis.integration.test.ts`).
- `direnv exec . cargo test -p opensekai-contracts`: **all tests passed** (including new 85-pose `OverlayPoseId` variants and `AvatarIdle` optional `pose`).
- `svelte-autofixer`: **0 issues, 0 suggestions** on `AvatarAnimationFields.svelte` and `AvatarSourceFields.svelte`.
- `tsc --noEmit` on `packages/contracts`, `packages/session`, and `packages/renderer`: **0 errors**.

## Live macOS Desktop UI and Transparent OBS Verification

Measured with `OPENSEKAI_EVALUATION=1 direnv exec . pnpm dev:desktop` and isolated OBS QA scene (`OpenSekai-QA-7df81f89`):

- Renderer timing (`app_status`): `output_main` on `webgpu` (`production_v1`, `cpuMs: 0.5`, `gpuMs: unknown` in OBS CEF); `preview_main` on `webgpu` (`preview_v1`, `cpuMs: 0–1`, `gpuMs: 0.07–0.20`).
- OBS timing (`obs.mjs stats`): `activeFps: 60.00`, `averageFrameRenderTime: 0.48 ms`, `renderSkippedFrames: 2 / 15695`, `outputSkippedFrames: 0`.
- Alpha check (`ffmpeg alphaextract signalstats` on raw OBS PNGs): `YMIN=0`, `YMAX=255`, `YAVG=18.66–26.16` across all checked captures (background pixels are fully transparent alpha 0, character pixels are opaque alpha 255).

## Live Windows 11 ARM64 (VMPal) Verification

Built `opensekai-desktop.exe` (`cargo build -p opensekai-desktop --features tauri/custom-protocol`) and ran it inside `Windows VM 1 QA` (Windows 11 24H2 ARM64, WebView2 WebGL 2) to verify cross-platform UI and poses without touching the macOS desktop:

- Patched `Catboy` (`avatar_7b7c689e4e2ad3e6f6fe6cdb615ffad76d81ff788fcf61e7b9473fa73e024373`) via operator WebSocket with `sitNormalFemale` idle, `emoteWaveHand` upper-body overlay (`speed: 1`), and `peace` right-hand override.
- Confirmed the Windows Editor viewport renders the sitting pose, waving arm, and peace hand cleanly, and the Inspector displays `Emote — Wave Hand`, the Speed slider, and Masked Body Parts.

Evidence files in `docs/evaluation/evidence/builtin-poses/`:

- `obs-builtin-idle-vrm0.png` — default built-in idle on RORO (VRM 0.x) over neutral gray backdrop.
- `obs-sit-normal-vrm0.png` — `sitNormalFemale` selected as Idle source on RORO.
- `obs-selfie-peace-vrm0.png` — `selfie` Face-Only overlay with `peace` hand override on RORO.
- `obs-wave-hands-vrm0.png` — `emoteWaveHands` animated overlay (`speed: 1.2`) on RORO.
- `obs-sit-wave-peace-vrm1.png` — `sitNormalFemale` idle + `emoteWaveHand` upper-body overlay + `peace` hand override on `VRM1_Constraint_Twist_Sample` (VRM 1.0).
- `ui-animation-inspector.webp` — Editor Inspector Animation section showing `Emote — Wave Hand`, Speed slider, and Masked Body Parts.
- `ui-idle-source-inspector.webp` — Editor Inspector Tracking section showing `Idle source` set to `Sitting & Lying — Sitting (Female)`.
