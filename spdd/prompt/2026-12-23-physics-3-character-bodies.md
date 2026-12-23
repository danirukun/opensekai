# REASONS: Bodies of characters

Date: 2026-12-23. Scope: slice 3 of the physical props design (#15 CHR-09, first subset). Analysis: [bodies of characters](../analysis/2026-12-23-physics-3-character-bodies.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md). Needs: [slice 1](2026-12-23-physics-1-session-skeleton.md) and [slice 2](2026-12-23-physics-2-props-and-floor.md).

Revised on 2026-12-23 against the stage that slice 2 built (commit `c8d6346a`): V6 to V8, R1, R3, R4, R6 to R8, R12, R14, and the Entities and Safeguards sections changed. The owner approved the design on 2026-12-23. D1 to D7 are integrator decisions of the analysis. V1 to V8 are reversible choices of this contract.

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
| V6 | A scene without a body of a Dynamic prop has no character bodies and no skipped entry of a character (R1). A character body collides only with a Dynamic prop, and a scene without a physical prop must keep the state `off` and load no engine (slice 2 R17) | Bodies for each character in each scene |
| V7 | At most 2 characters have bodies (`MAX_PHYSICAL_CHARACTERS`): the first 2 in scene order that get bodies. A character with a skipped entry is not one of the 2. Each later character has no bodies and no skipped entry. The frame has 2 avatar poses at most, and the probe range of `characterBodies` is 34 | Bodies for each character, and a larger probe range |
| V8 | `planBodies` gets the poses and gives each character body its place in the world (R7). The stage moves a character body as it moves a Fixed prop | A second plan pass in the stage |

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

R1. `planBodies(scene, record, poses)` also plans characters. `poses` is the list of poses that came into the stage; the default is an empty list, and a character without a pose has its rest pose. When the plan has one body of a Dynamic prop or more (V6), then for each `avatar` entity of the evaluated scene that is visible and whose `collide` is on (no `physics` group means on), it gives the bodies of R4 to R6, or one skipped entry with a reason. At most 2 characters get bodies (V7). The function stays pure: the same input gives the same plan. It can keep the rest shapes of a rig in a cache, because they change only with the record. The cache keeps the bodies of a record at its last 4 scales, and the key of each of those bodies (slice 2 R7), so a frame makes no new size and no new key text for a character.

R2. The reasons are values of the probe schema of slice 2: `noModel` (no asset or no record), `noRig`, `noModelPositions`, `noBounds` (D5), and `rawBones` (R9), in this order when more than one applies. The character of the smoke scene has a model, and the sessions of the slice 2 tests have no record for it: with a Dynamic prop, those probes now have one `noModel` entry.

R3. A character that is hidden, or whose `collide` is off, has no bodies and no skipped entry (V1). The same applies to each character when the plan has no body of a Dynamic prop (V6).

R4. The bodies are, when the rig has the bone: hips, spine, chest, neck, head, left and right upper arm, lower arm, hand, upper leg, lower leg, foot. Each body belongs to one bone. Each body has the class `character`, the kind `kinematic`, `BODY_FRICTION`, `BODY_BOUNCE`, a mass from `BODY_DENSITY` (the volume of its shape at the scale of R6), and no spin loss. A body has the name of its bone in the field `bone`. The ID of a body is the entity ID, a colon, and the bone name. An entity ID can have each character, also a colon: when a body of the plan has that ID already, the plan adds colons at the end until the ID is free. `bodyOfBone(bodies, entityId, bone)` gives the body of a bone, so a caller does not make the ID.

R5. Shapes in the rest pose, in the pose frame (the positions of a VRM 0 rig change the sign of x and z):
- hips, spine, chest: a capsule across the body (the X axis). The centre is the midpoint between the bone and the next torso bone that the rig has (spine, chest, neck, head). Hips and chest use their ratios. The spine uses the mean of the hips and the chest values. Without a chest, the spine reaches to the neck or the head (V2).
- neck: a capsule from the neck bone to the head bone. Without a neck bone, no body (V3).
- head: a sphere that sits on the head bone: its centre is above the head bone by its radius. With a `headScale` of 1, the centre is the midpoint between the head bone and the top of the bounds. (The first text put the centre at that midpoint for each scale. A smaller sphere must stay on the neck, because the top of the bounds can be the top of ears or hair.)
- upper arm, lower arm, upper leg, lower leg: a capsule from the bone to its child. The half height is `L / 2` minus the radius, and 0 at least.
- hand: a sphere on the line of the lower arm, after the hand bone.
- foot: a capsule from the foot bone to the toes bone. Without a toes bone, it goes forward (+Z of the pose frame).
- each radius and each half height is `PHYSICS_MIN_HALF_EXTENT` at least. A body needs each bone and each length of its rule: without one of them, the rig has no body for that bone.

R6. The plan computes each shape with its offset in the local frame of its bone, one time for each rig. It multiplies the sizes and the offsets by `skeleton.scale` (V4). A change of the model or of the scale changes the key of a body (slice 2 R7), so the stage makes the body again.

### Stage

R7. In each frame, for each character with planned bodies, the plan calls `skeletonOf` with the pose that came into the stage, the rig, and the evaluated entity transform (V8). The input transform of each body is the frame of its bone; the shape has the offset of R6 in that frame. The stage moves a character body as slice 2 (R13, D7) moves a Fixed prop: the target goes to the new place in equal parts over the steps of the frame, so a body that moves pushes a Dynamic prop.

R8. Teleport: the stage keeps the last root of each character (`avatarRoot` of the evaluated entity transform and the root of the pose). When `isTeleport` is true for the last root and the new root, the stage puts each body of that character at its place (`place` of the engine interface) with zero velocity and with no sweep. On the first frame of a character and after a model change, the bodies are new, and a new body starts at its place (slice 2 R12).

R9. When `skeletonOf` gives `rawBones`, the character has no bodies in that frame and a skipped entry with that reason. When the skeleton is available again, the bodies come back as on a first frame (V5).

R10. A character body has the class `character` of the body plan (slice 2, R7 and R23). It collides with Dynamic props only (D3). It does not collide with the floor, with a Fixed prop, or with a character body. The rule also applies when the body is dynamic (slice 5).

R11. The pose of a character does not change in this slice. The frame is the same as without bodies, except for the transforms of props.

R12. The probe gives `characterBodies` (the character bodies of the world) and the skipped entries of characters. The stage time of the probe includes the plan of the characters (slice 2 R27).

### Documents and evidence

R13. `ARCHITECTURE.md` (physics path) describes the bodies of characters, the teleport rule, and the collision classes.

R14. `docs/evaluation/rigid-body-physics.md` gets a section for this slice, with the commit, the backend, the quality profile, and the asset IDs, for these checks in the running app on macOS with MCP and OBS, with Catboy. When OBS cannot show the output (as in the evidence run of slice 2, with the lid of the Mac closed), the numbers come from the frame tap (`docs/evaluation/rigid-body-physics/frame-tap.mjs`), the pictures come from the output renderer page (`output-page.mjs`), and the section names each OBS check as open:
1. A Dynamic sphere that falls on the head bounces off and does not enter the head. The same on a shoulder and on a hand that is held out.
2. An arm that moves through a ball at rest pushes it.
3. A character that a patch moves by 2 m does not throw a prop that was next to it (teleport rule). A gizmo drag: what the props do.
4. With `collide` off, and with the character hidden, the ball passes through.
5. The probe: `characterBodies` (17 for Catboy if it has each bone), and `stageMs` with 2 characters and 16 props, next to the budget proposal.
6. The pose of the character in the frame is equal to the pose without physics (R11): one frame of each, read through MCP.

R15. The parity checklist gets a partial entry for CHR-09 that lists only the checks that passed. The slice claims no result that it did not measure.

## E — Entities

- Session: `physics/plan.ts` (`BODY_RATIOS`, `BODY_FRICTION`, `BODY_BOUNCE`, `BODY_DENSITY`, `MAX_PHYSICAL_CHARACTERS`, `CHARACTER_BONES`, `RestBody`, `restBodies(rig, bounds)` for the rest shapes of a rig at a scale of 1, `bodyOfBone`, the third parameter `poses` of `planBodies`, the optional field `bone` of `BodySpec`); `physics/stage.ts` (the poses for the plan, the last roots, the teleport rule).
- No new contract field, patch operation, session method, MCP tool, frame field, or dependency.

## A — Approach

The pure plan first: sizes and offsets from a rig and bounds, with unit tests on the rig of the skeleton vectors. Then the stage step with the stub engine: targets, teleport, a skeleton that fails. Then integration tests with the real Rapier WASM: a ball that falls on a head bounces off; an arm that moves pushes a ball; a teleport does not. Then the live checks on Catboy, the tuning of the ratio table, and the documents.

## S — Structure

- `spdd/analysis/2026-12-23-physics-3-character-bodies.md`, this file; the design when a behavior changes.
- `packages/session/src/physics/plan.ts`, `stage.ts`; `packages/session/test/physics-plan.test.ts`, `physics-stage.test.ts`, `physics-characters.integration.test.ts` (new); `physics-session.integration.test.ts` (2 probe values, R2).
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
- Do not change `spring-resets.ts`, a member of `PhysicsWorld` or `PhysicsEngine`, the Rapier engine, or a contract schema. If the Rapier engine has a fault that a character body shows, record it in this contract before the fix.
- Keep `packages/session/test/physics-frame.test.ts` green without a change: a scene without a physical prop loads no engine and makes the same frames (V6).
- Do not change a renderer source file.
- Do not make a character body collide with a character body.
- Do not start a live stream for the checks.
- Do not write a cost, OBS, or look result that was not measured.
