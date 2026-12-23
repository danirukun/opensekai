# REASONS: Hit reaction, with its gate

Date: 2026-12-23. Scope: slice 5 of the physical props design (#15 CHR-09). Analysis: [hit reaction](../analysis/2026-12-23-physics-5-hit-reaction.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md). Needs: [slice 3](2026-12-23-physics-3-character-bodies.md) and [slice 4](2026-12-23-physics-4-launch-prop-and-inspector.md). Operation 1 needs no other slice.

Revise when: the spike of operation 1 has a result, and again when slice 4 merges. R1 to R4 are firm. R5 to R30 are provisional until the spike result is in this contract.

The owner approved the design on 2026-12-23. D1 to D9 are integrator decisions of the analysis. V1 to V7 are reversible choices of this contract.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | Operation 1 is a spike script in the research folder. Its result is written into this contract before the plan | Product code before the measurement |
| D2 | The contact point and the normal come from the contact manifold. The impulse source is selected by the spike: the manifold value, or the momentum change of the prop | Contact force events, which have no point |
| D3 | `physics/reaction.ts` is pure: states, spring, offsets, limit, weight | Reaction logic in the stage or in the engine |
| D4 | One weight for each character scales the offset angles, up and down at one rate | A fade only at the end, which jumps on a new hit |
| D5 | The bodies stay dynamic until the weight is 0 | Kinematic bodies during the fade |
| D6 | `REACTION_GAIN` multiplies the impulse, and the `reaction` setting multiplies it again | The physical impulse only, which a light prop does not show |
| D7 | The Reaction field of the Inspector comes with this slice | A field in slice 4 with no effect |
| D8 | The slice does not merge while the gate fails, unless the owner accepts the result | A merge with a known gate failure |
| D9 | A hit needs a speed of the prop toward the body, and the applied impulse has a maximum (R6, R9) | The impulse threshold only, which a heavy prop at rest passes in each step |

### Interpretations (reversible)

| # | Chosen | Alternative |
| --- | --- | --- |
| V1 | Only a contact on an upper-body body starts a reaction (R6) | Each body |
| V2 | A reset, a teleport, a model change, Collide off, or a hidden character makes the character calm at once (R17) | A fade without bodies |
| V3 | `reaction` set to 0 during a reaction ends it as the time limit does (R17) | Calm at once |
| V4 | The joint anchors are set one time at the start (R8) | Moved in each tick |
| V5 | The time limit counts from the last hit that passed the threshold (R14) | From the first hit |
| V6 | The probe lists a character while its weight is above 0 (R19) | Only before the fade |
| V7 | Only the velocity of the prop counts for the speed rule. A tracked limb that strikes a prop at rest starts no reaction (R6) | The relative speed of the prop and the body |

## Constants

Start values. The spike and the checks on Catboy tune them. Each changed value goes into this table with its reason.

| Name | Value | Use |
| --- | --- | --- |
| `REACTION_SPRING` | 20 rad/s | `wn` of the pose spring (research value) |
| `REACTION_IMPULSE_MIN` | 0.5 N·s | A smaller contact impulse starts no reaction |
| `REACTION_SPEED_MIN` | 1 m/s | A prop that moves toward the body more slowly starts no reaction. Gravity adds 0.16 m/s in one step, so a prop at rest stays below this value |
| `REACTION_IMPULSE_MAX` | 40 N·s | The largest impulse that the stage applies to a body, after the gain. An estimate of the impulse of the research hit that turned the head 45° (5 kg at 12 m/s). Not measured |
| `REACTION_GAIN` | 4 | The impulse on the body is the contact impulse times this value times `reaction`. Estimate by linear scaling from the research hits: the default prop (1 kg at 8 m/s) then turns the head between 15° and 35°. Not measured |
| `REACTION_MAX_ANGLE` | 30° for spine, chest, neck; 45° for head and the arm bones | The largest angle of a physics offset |
| `REACTION_END_ANGLE`, `REACTION_END_DISTANCE`, `REACTION_END_TICKS` | 1°, 0.01 m, 10 | The end rule |
| `REACTION_MAX_SECONDS` | 3 | The time limit after the last hit |
| `REACTION_FADE_SECONDS` | 0.2 | The time of the weight from 1 to 0, and from 0 to 1 |
| Reacting bodies | spine, chest, neck, head, upper arms, lower arms, hands (10 at most) | The bodies that become dynamic, and the bones that get an offset |

## R — Requirements

### Spike (operation 1)

R1. `docs/evaluation/rigid-body-physics/research/switch.mjs` uses the research humanoid and Rapier 0.21.0. The bodies are kinematic and follow a target motion (no motion, 0.5 Hz, and 2 Hz). A ball hits the head. After the step with the contact, the script makes the upper-body bodies dynamic on spherical joints with gravity scale 0, gives each body its tracked velocity, applies the impulse at the contact point, and runs the pose spring.

R2. The script prints, for a 0.3 kg, a 1 kg, and a 5 kg ball, at 6 m/s and 12 m/s:
- the impulse that the manifold reports for the first contact, next to the momentum change of the ball in that step;
- the largest head angle and head distance from the target, and the time until the end rule passes;
- the largest change of an offset angle in one tick, at the start and at the end;
- how the reaction ends for each target motion: by the end rule or by the time limit, and the offset angles at that moment;
- the number of steps with a contact for one launch;
- for a 1 kg, a 10 kg, and a 1000 kg prop at rest on a hand body: the contact impulse of each step, and whether the trigger rule of R6 passes;
- for a hand that moves at 2 m/s into a 1 kg and a 1000 kg prop at rest: the contact impulse, and whether the trigger rule of R6 passes;
- the mean step time with 2 characters that react.

R3. `run.sh` runs the script. The raw output goes into `results.txt`, and `README.md` of the research folder gets a section with the results, the machine load, and the limits. The script changes no product file.

R4. Before the plan of this slice is written, the integrator writes into this contract: the impulse source (D2), the trigger rule (R6, or a different rule if a prop at rest passes it), the end rule (the rule of R14, or a weight that decreases with time), the constants that changed, and whether the start at the contact is usable. If it is not usable, the contract changes to the first fallback of the design (dynamic bodies before the contact) before any product code.

### Engine

R5. `rapier-engine.ts` implements the 4 members that slice 2 declared: change the kind of a body between kinematic and dynamic, with a gravity scale; set and remove spherical joints between two bodies with an anchor in each body; apply an impulse to a body at a world point; and read the contacts of the last step. A contact has the two bodies, a world point, a normal, and an impulse. The interface stays plain data.

### Trigger and start

R6. After each step, the stage reads the contacts between a Dynamic prop and the reacting bodies of each character whose `reaction` is above 0 (V1). A contact is a hit when both are true (D9):
- its impulse is `REACTION_IMPULSE_MIN` or more;
- before the step, the velocity of the prop had a part toward the body, along the contact normal, of `REACTION_SPEED_MIN` or more (V7).
A prop that rests on a body has a contact impulse of `mass · g / 60` in each step, which is above the impulse threshold for a prop of 3 kg or more. The speed rule stops that case.

R7. A hit on a calm character starts a reaction: each reacting body of that character becomes dynamic with gravity scale 0. Each body gets the linear and angular velocity of its tracked motion, from the last two target skeletons. After a teleport or on the first frame, that velocity is zero.

R8. The stage joins each reacting body to the nearest ancestor body with a spherical joint. The anchor is the origin of the bone of the child body in the target skeleton at the start (V4). The hips body stays kinematic and holds the chain.

R9. The stage applies the impulse `−normal × min(impulse × REACTION_GAIN × reaction, REACTION_IMPULSE_MAX)` to the body of the contact, at the contact point. The normal points from the body to the prop.

R10. A hit on a character that reacts or fades applies its impulse (R9), sets the target of the weight to 1, and starts the time limit again (design call C8).

### While it reacts

R11. Before each step, for each reacting body, the stage sets the velocities with the pose spring: `dw = (wn² · e_r + 2 · wn · (w_t − w)) · dt` and `dv = (wn² · e_p + 2 · wn · (v_t − v)) · dt`. `e_r` is the rotation from the body to its target as an axis times an angle in radians. `e_p` is the position difference. `w_t` and `v_t` are the tracked velocities. The targets of a frame with more than 1 step move in equal parts, as kinematic targets do.

R12. The hips, legs, and feet bodies stay kinematic. A reacting body collides with Dynamic props only, as before.

### Output

R13. For each reacting bone `b`, the physics offset is `O_b = conj(T_p) · conj(D_a) · D_b · T_p`, with `D_b = S_b · conj(T_b)`, as the design defines `T`, `S`, `a`, and `p`. The stage keeps the axis of `O_b`, limits its angle to `REACTION_MAX_ANGLE`, and multiplies the angle by the weight. The stage writes `O_b · B_b` to `boneOffsets[b]` of the pose that leaves the stage, where `B_b` is the offset that came in. Only rotations go out.

### End

R14. End rule: when each reacting body is within `REACTION_END_ANGLE` and `REACTION_END_DISTANCE` of its target for `REACTION_END_TICKS` ticks, or `REACTION_MAX_SECONDS` passed since the last hit (V5), the target of the weight becomes 0.

R15. The weight moves to its target at the rate `1 / REACTION_FADE_SECONDS`. A reaction that starts from calm has the weight 1 at once, because its offsets start at zero. When the weight is 0 and its target is 0, the stage removes the joints, makes the bodies kinematic at their targets, and the character is calm (D5).

R16. A calm character adds no dynamic body, no joint, and no bone offset. Its pose leaves the stage as the same value that came in.

R17. A world reset, a teleport of the character, a model change, Collide off, or a hidden character makes the character calm at once (V2). `reaction` set to 0 sets the target of the weight to 0 (V3).

R18. The values of a reacting body are part of the reset rule of slice 2: a value that is not finite makes a new world.

### Probe, Inspector, and documents

R19. The probe lists in `reacting` each character whose weight is above 0 (V6). `stageMs` includes the reaction.

R20. `AvatarPhysicsFields.svelte` gets the Reaction field: a number from 0 to 2, default 1, shown when Collide is on, committed on change. The value rules of slice 4 apply (`null` for the default group). No helper text.

R21. The frame carries the reaction only in `boneOffsets`. This slice changes no renderer file, no relay message, and no code of `guestPoseOf` or `vmcSendPose`.

R22. `ARCHITECTURE.md` (physics path) describes the reaction: the states, what goes out, and that the guest pose and the VMC sender get it through the bone offsets. `docs/handbook/characters.md` describes the Reaction setting and its limits (upper body only; a pose that a Blueprint reads has no reaction).

### Gate

R23. The reaction is a candidate until Catboy passes each item in OBS, in the running app on macOS, with the commit, the backend, the quality profile, and the asset IDs in `docs/evaluation/rigid-body-physics.md`:
1. A calm character has no physics offsets in the frame: with physical props in the scene, `boneOffsets` is equal to the value without physics.
2. A launched prop (a sphere, 1 kg, 8 m/s, at Head) turns the head visibly. The pose is back on tracking within 1 s. No jump shows at the start or at the end. The evidence has an OBS recording and, from frames read through MCP, the largest offset angle, the time until each offset is below 1°, and the largest change in one tick. The check runs with a character at rest and with a character that moves (tracking or an animation). It records how each reaction ended (R14).
3. A run of 5 minutes with one launch each 2 s stays finite and stable: the probe shows `ready` and 0 resets at the end, each reaction ended, and the stage time of the last minute is recorded next to the first minute. The motion continues with the editor minimized.
4. The stage time with 2 characters that react is measured and recorded next to the budget proposal of 2 ms.

R24. "Visibly" and "no jump" in item 2 are decisions of the owner on the recording ([quality assurance](../../docs/qa.md), "when a person must decide"). The numbers support the decision; they do not replace it.

R25. If the gate fails: first change this contract to dynamic bodies before the contact (the prop is near the character), and run the gate again. If that fails, record the result, and the owner decides on approach 2 of the design. That is a new contract.

R26. The design gets the gate result in its "Unknown" and "Limits" sections. The parity checklist gets a partial entry for CHR-09 that lists only the items that passed. The budgets stay proposals until the owner sets them from the measured values.

### Other checks

R27. A second launch during a reaction adds to the reaction with no jump (R10, R15).

R28. A prop that rests on a body starts no reaction, for each mass up to 1000 kg. A prop that a tracked limb strikes starts no reaction; the limb pushes the prop as in slice 3 (V7). A prop of 1000 kg at 30 m/s gives a reaction that stays finite (R9).

R29. The VMC output and the guest pose have the reaction: an integration test through the session API reads `guestPoseOf` and `vmcSendPose` for a frame of a reaction.

R30. The slice claims no result that it did not measure. Windows beyond the build is unknown.

## E — Entities

- Research: `switch.mjs`, a section in the research `README.md`, raw output in `results.txt`.
- Session: `physics/reaction.ts` (`ReactionState`, `REACTION_*` constants, `springStep`, `reactionOffsets`, `limitAngle`, `stepReaction`); `physics/stage.ts` (the reaction step, the contacts); `physics/engine.ts` and `rapier-engine.ts` (the 4 members); `physics/plan.ts` (the joint list of a character).
- Desktop: the Reaction field in `AvatarPhysicsFields.svelte`.
- No new contract field, patch operation, session method, MCP tool, frame field, Blueprint node, or dependency.

## A — Approach

The spike first, and the contract revision from its result. Then the pure reaction module with unit tests: the spring, the offset formula with the fixed poses of `offset-check.mjs`, the limit, the weight, and each state change. Then the 4 engine members with integration tests at the WASM boundary. Then the stage step with the stub engine, and integration tests through the session API with the real engine. Then the Reaction field, the tuning on Catboy, the gate, and the documents.

## S — Structure

- `spdd/analysis/2026-12-23-physics-5-hit-reaction.md`, this file; the design for each behavior change and for the gate result.
- `docs/evaluation/rigid-body-physics/research/switch.mjs` (new), `run.sh`, `README.md`, `results.txt`.
- `packages/session/src/physics/reaction.ts` (new), `stage.ts`, `engine.ts`, `rapier-engine.ts`, `plan.ts`; `packages/session/test/physics-reaction.test.ts` (new), `physics-reaction.integration.test.ts` (new), `physics-engine.integration.test.ts`.
- `apps/desktop/src/components/AvatarPhysicsFields.svelte` and its test.
- `ARCHITECTURE.md`; `docs/handbook/characters.md`; `docs/evaluation/rigid-body-physics.md`; `docs/warudo-parity.md`.

## O — Operations

1. The spike (R1 to R3). It can run while slice 1 is in work.
2. The contract revision from the spike result (R4). Stop here if the start at the contact is not usable, and change the contract first.
3. The reaction module and its unit tests (R7, R11, R13 to R17).
4. The engine members and their integration tests: a body changes its kind; a joint holds two bodies; an impulse at a point gives the expected velocity; a prop that hits a kinematic body gives one contact with a point, a normal, and an impulse (R5).
5. The stage step, with the stub engine and with the real engine: a hit makes bone offsets and they return to zero; a calm character has no offset; a second hit adds; a prop of 1000 kg at rest on a hand starts nothing for 600 ticks; a hand that strikes a prop at rest starts nothing; a prop of 1000 kg at 30 m/s gives no reset; a run of 18000 ticks with a launch each 120 ticks stays finite with 0 resets (R6 to R19, R27, R28).
6. The session checks of R21 and R29.
7. The Reaction field and its UI check (R20).
8. Tuning on Catboy, the gate, and the documents (R22 to R26).

## N — Norms

- Unit tests for the spring (it reaches a target at rest without overshoot above a stated tolerance; it follows a target with constant velocity with no steady error), the offset formula (fixed poses, with bones that have no body in the chain; error below 0.001°), the angle limit (the axis stays), the weight, the trigger rule (each side of each threshold), the impulse maximum, and each state change of R7, R10, and R14 to R17.
- Integration tests at the WASM boundary and at the session API boundary. Each test states its boundary. Fixed inputs and injected time.
- OBS evidence for the gate. A person decides the look (R24).
- Functional TypeScript and plain data. No new dependency. Long prose is Simplified Technical English.

## S — Safeguards

- Do not write product code for the reaction before R4 is done.
- Do not use a joint motor or a member of Rapier that is not public API. The pose spring sets velocities.
- Do not put a Rapier type in the engine interface. Do not import Rapier outside `rapier-engine.ts`.
- Do not send a velocity, a contact, or a body state in a frame. The reaction goes out only in `boneOffsets`.
- Do not change a renderer source file, a relay message, `guestPoseOf`, or `vmcSendPose`.
- Do not give a calm character a dynamic body, a joint, or an offset.
- Do not change the tracked pose, the saved scene, an override, or the revision.
- Do not claim the reaction as done before the gate passes. Do not change the parity status before the evidence exists.
- Do not start a live stream for the gate. Local recording in OBS is permitted.
- Do not write a cost, OBS, or look result that was not measured.
