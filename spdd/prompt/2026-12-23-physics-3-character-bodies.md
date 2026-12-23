# REASONS: Bodies of characters

Date: 2026-12-23. Scope: slice 3 of the physical props design (#15 CHR-09, first subset). Analysis: [bodies of characters](../analysis/2026-12-23-physics-3-character-bodies.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md). Needs: [slice 1](2026-12-23-physics-1-session-skeleton.md) and [slice 2](2026-12-23-physics-2-props-and-floor.md).

Revise when: slice 2 merges. The owner approved the design on 2026-12-23. D1 to D7 are integrator decisions of the analysis. V1 to V5 are reversible choices of this contract.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | The plan computes the size and the local offset of each body from the rest pose. The stage places the bodies on the skeleton in each frame | Sizes from the posed skeleton in each frame |
| D2 | `BODY_RATIOS` is one table with the start values of "Constants" | Values in the code of each body |
| D3 | Character bodies collide with Dynamic props only | Collision with the floor and with Fixed props |
| D4 | The stage keeps its own last root and calls `avatarRoot` and `isTeleport` | A change to `advanceSpringResets` |
| D5 | A character without `bounds` gets no bodies, with the reason `noBounds` | A head size from the neck length |
| D6 | The live evidence uses a prop that falls on the character | A wait for Launch Prop |
| D7 | The torso bodies are capsules across the body, and a hand is a sphere (R5) | A capsule from each bone to its child bone, which is too thin for a torso |

### Interpretations (reversible)

| # | Chosen | Alternative |
| --- | --- | --- |
| V1 | A hidden character has no bodies (R3) | Bodies stay |
| V2 | Without a chest, the spine body reaches to the neck or the head (R5) | An extra body |
| V3 | Without a neck, no neck body (R5) | A body between the chest and the head |
| V4 | The bodies use `skeleton.scale` (R6) | A scale for each axis |
| V5 | A pose with `raw` bones on a rotated rig removes the bodies while it lasts (R9) | No bodies until a model change |

## Constants

`W_s` is the rest distance between the two upper arm bones. `W_h` is the rest distance between the two upper leg bones. `L` is the rest length from a bone to its child. All values are start values; the builder tunes them on Catboy.

| Name | Value | Use |
| --- | --- | --- |
| `BODY_RATIOS.hipsRadius`, `hipsHalf` | 0.6, 0.28 | Hips capsule: radius and half length, times `W_h` |
| `BODY_RATIOS.chestRadius`, `chestHalf` | 0.35, 0.2 | Chest capsule: radius and half length, times `W_s` |
| `BODY_RATIOS.neckRadius` | 0.12 | Neck capsule radius, times `W_s` |
| `BODY_RATIOS.headScale` | 1.0 | Head sphere radius, times half of the distance from the head bone to the top of the bounds |
| `BODY_RATIOS.upperArmRadius`, `lowerArmRadius` | 0.16, 0.14 | Arm capsule radius, times `L` |
| `BODY_RATIOS.handOffset`, `handRadius` | 0.2, 0.2 | Hand sphere: centre offset and radius, times the lower arm length |
| `BODY_RATIOS.upperLegRadius`, `lowerLegRadius` | 0.15, 0.12 | Leg capsule radius, times `L` |
| `BODY_RATIOS.footLength`, `footRadius` | 0.4, 0.5 | Foot capsule: length times the lower leg length (without a toes bone); radius times the height of the foot bone above the bottom of the bounds |
| `BODY_FRICTION`, `BODY_BOUNCE` | 0.5, 0 | The surface of a character body |
| `BODY_DENSITY` | 1000 kg/m³ | The mass of a body when it is dynamic (slice 5) |
| Body limit | 17 for each character, 34 in a scene | The probe range of `characterBodies` |

## R — Requirements

### Plan

R1. `planBodies` also plans characters. For each `avatar` entity of the evaluated scene that is visible and whose `collide` is on (no `physics` group means on), it gives the bodies of R4 to R6, or one skipped entry with a reason.

R2. The reasons are values of the probe schema of slice 2: `noModel` (no asset or no record), `noRig`, `noModelPositions`, `noBounds` (D5), and `rawBones` (R9).

R3. A character that is hidden, or whose `collide` is off, has no bodies and no skipped entry (V1).

R4. The bodies are, when the rig has the bone: hips, spine, chest, neck, head, left and right upper arm, lower arm, hand, upper leg, lower leg, foot. Each body belongs to one bone. Each body has the class `character`, the kind `kinematic`, `BODY_FRICTION`, `BODY_BOUNCE`, and a mass from `BODY_DENSITY`.

R5. Shapes in the rest pose, in the pose frame (the positions of a VRM 0 rig change the sign of x and z):
- hips, spine, chest: a capsule across the body (the X axis). The centre is the midpoint between the bone and the next torso bone that the rig has (spine, chest, neck, head). Hips and chest use their ratios. The spine uses the mean of the hips and the chest values. Without a chest, the spine reaches to the neck or the head (V2).
- neck: a capsule from the neck bone to the head bone. Without a neck bone, no body (V3).
- head: a sphere. Its centre is at the midpoint between the head bone and the top of the bounds, above the head bone.
- upper arm, lower arm, upper leg, lower leg: a capsule from the bone to its child. The half height is `L / 2` minus the radius, and 0 at least.
- hand: a sphere on the line of the lower arm, after the hand bone.
- foot: a capsule from the foot bone to the toes bone. Without a toes bone, it goes forward (+Z of the pose frame).
- each radius and each half height is `PHYSICS_MIN_HALF_EXTENT` at least.

R6. The plan stores each shape with its offset in the local frame of its bone. The stage multiplies the sizes and the offsets by `skeleton.scale` (V4). A change of the model or of the scale makes the bodies again.

### Stage

R7. In each frame, for each character with planned bodies, the stage calls `skeletonOf` with the pose that came into the stage, the rig, and the evaluated entity transform. It sets the target of each body to the frame of its bone with the body offset (slice 2, D7).

R8. Teleport: the stage keeps the last root of each character (`avatarRoot`). On the first frame of a character, after a model change, and when `isTeleport` is true, each body goes to its place with zero velocity, with no sweep.

R9. When `skeletonOf` gives `rawBones`, the character has no bodies in that frame and a skipped entry with that reason. When the skeleton is available again, the bodies come back as on a first frame (V5).

R10. A character body has the class `character` of the body plan (slice 2, R7 and R23). It collides with Dynamic props only (D3). It does not collide with the floor, with a Fixed prop, or with a character body. The rule also applies when the body is dynamic (slice 5).

R11. The pose of a character does not change in this slice. The frame is the same as without bodies, except for the transforms of props.

R12. The probe gives `characterBodies` and the skipped entries of characters.

### Documents and evidence

R13. `ARCHITECTURE.md` (physics path) describes the bodies of characters, the teleport rule, and the collision classes.

R14. `docs/evaluation/rigid-body-physics.md` gets a section for this slice, with the commit, the backend, the quality profile, and the asset IDs, for these checks in the running app on macOS with MCP and OBS, with Catboy:
1. A Dynamic sphere that falls on the head bounces off and does not enter the head. The same on a shoulder and on a hand that is held out.
2. An arm that moves through a ball at rest pushes it.
3. A character that a patch moves by 2 m does not throw a prop that was next to it (teleport rule). A gizmo drag: what the props do.
4. With `collide` off, and with the character hidden, the ball passes through.
5. The probe: `characterBodies` (17 for Catboy if it has each bone), and `stageMs` with 2 characters and 16 props, next to the budget proposal.
6. The pose of the character in the frame is equal to the pose without physics (R11): one frame of each, read through MCP.

R15. The parity checklist gets a partial entry for CHR-09 that lists only the checks that passed. The slice claims no result that it did not measure.

## E — Entities

- Session: `physics/plan.ts` (`BODY_RATIOS`, `BODY_DENSITY`, the character part of `planBodies` with the bone and the local offset of each body); `physics/stage.ts` (the character step, the last roots).
- No new contract field, patch operation, session method, MCP tool, frame field, or dependency.

## A — Approach

The pure plan first: sizes and offsets from a rig and bounds, with unit tests on the rig of the skeleton vectors. Then the stage step with the stub engine: targets, teleport, a skeleton that fails. Then integration tests with the real Rapier WASM: a ball that falls on a head bounces off; an arm that moves pushes a ball; a teleport does not. Then the live checks on Catboy, the tuning of the ratio table, and the documents.

## S — Structure

- `spdd/analysis/2026-12-23-physics-3-character-bodies.md`, this file; the design when a behavior changes.
- `packages/session/src/physics/plan.ts`, `stage.ts`; `packages/session/test/physics-plan.test.ts`, `physics-stage.test.ts`, `physics-characters.integration.test.ts` (new).
- `ARCHITECTURE.md`; `docs/evaluation/rigid-body-physics.md`; `docs/warudo-parity.md`.

## O — Operations

1. The character plan and its unit tests (R1 to R6).
2. The stage step with the stub engine (R7 to R9, R11, R12).
3. Integration tests with the real engine (R10, and the cases of "Approach").
4. Live checks on Catboy and the tuning of `BODY_RATIOS`. Record each changed value and its reason in this contract.
5. The measured cost, the evidence, `ARCHITECTURE.md`, and the parity entry (R13 to R15).

## N — Norms

- Unit tests for the plan (each body, a rig without a chest, a rig without a neck, a rig without toes, VRM 0 signs, each reason, the scale) and for the stage step (targets, teleport, first frame, `rawBones`).
- Integration tests at the WASM boundary, with fixed inputs.
- Functional TypeScript and plain data. No new dependency. No UI change.
- Long prose is Simplified Technical English.

## S — Safeguards

- Do not change the pose of a character. Do not write a bone offset in this slice.
- Do not change `spring-resets.ts`, the engine interface, or a contract schema.
- Do not change a renderer source file.
- Do not make a character body collide with a character body.
- Do not start a live stream for the checks.
- Do not write a cost, OBS, or look result that was not measured.
