# REASONS: Hit reaction, with its gate

Date: 2026-12-23. Scope: slice 5 of the physical props design (#15 CHR-09). Analysis: [hit reaction](../analysis/2026-12-23-physics-5-hit-reaction.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md). Needs: [slice 3](2026-12-23-physics-3-character-bodies.md) and [slice 4](2026-12-23-physics-4-launch-prop-and-inspector.md). Operation 1 needs no other slice.

Revised on 2026-12-23 against the plan, the stage, and the engine interface that slices 2 to 4 built: V8 to V10, R5 to R9, R11, R13, R20, R23, R24, and the Norms changed. The spike of operation 1 ran on 2026-12-23, and its result is in this contract ("Spike result"). R5 to R30 follow that result. The constants stay start values until the checks on Catboy.

Revised again on 2026-12-23 with the reaction module, the engine members, the check with the plan bodies, and the Reaction field (operations 3, 4, and 7): V10, R5 to R7, R11, R13 to R15, R17, R20, the Entities, the Structure, and the Operations changed, and "Spike result" got the part "Check with the plan bodies". The reason for the change of R11 is in that part.

Revised again on 2026-12-23 with the stage step (operations 5 and 6): R6, R7, R13, R15, R17, R18, R27, R28, the Entities, the Structure, and the Operations changed. The result is in "Check through the stage".

Revised again on 2026-12-23 with the mass scale of a reacting body: V11, the constant `REACTING_MASS_SCALE`, R5, R27, R28, the Entities, the Operations, and the Safeguards changed. "Check through the stage" has the numbers of the new code, 4 new rows, and the part "Check of the mass scale". The reason is in that part: with the mass of the plan in the engine, a prop pushed a reacting body, and the Reaction setting did not scale a hit during a reaction.

The owner approved the design on 2026-12-23. D1 to D12 are integrator decisions of the analysis. V1 to V11 are reversible choices of this contract.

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
| D9 | A hit needs a speed of the prop toward the body, and the velocity change of the hit body has a maximum (R6, R9) | The impulse threshold only, which a heavy prop at rest passes in each step |
| D10 | The stage applies the impulse after the pose spring, in 4 equal parts, one for each step (R9). Spike: in the first order of this contract, the spring removed 67% of the impulse before the body moved; and one part gave 27.4° of a 28° offset in one tick | The whole impulse before the spring |
| D11 | The time limit is 0.5 s (R14). Spike: the effect of one hit is below 1° after 0.07 s to 0.38 s; with 3 s, a character that moves fast stays on the spring and does not become calm between launches | 3 s, the value of the design |
| D12 | One prop gives one hit on a character in 0.2 s, and the shown offset of a bone changes by 8° at most in one tick (R6, R13). Spike: 13 to 33 of 140 launches hit more than one time, and the largest change in one tick was 21.7° on a character that moves fast | Each contact step that passes the rule adds its impulse; no limit of the change |

### Interpretations (reversible)

| # | Chosen | Alternative |
| --- | --- | --- |
| V1 | Only a contact on an upper-body body starts a reaction (R6) | Each body |
| V2 | A reset, a teleport, a model change, Collide off, or a hidden character makes the character calm at once (R17) | A fade without bodies |
| V3 | `reaction` set to 0 during a reaction ends it as the time limit does (R17) | Calm at once |
| V4 | The anchor of a joint in its parent body follows the targets in each step (R8). The first code set the anchors one time at the start. Then a shoulder that turned after the hit moved the target of the arm while the joint held the arm at the old place, and the arm bones went to their limit (see "Shoulders" in the checks) | Set one time at the start |
| V5 | The time limit counts from the last hit that passed the threshold (R14) | From the first hit |
| V6 | The probe lists a character while its weight is above 0 (R19) | Only before the fade |
| V7 | Only the velocity of the prop counts for the speed rule. A tracked limb that strikes a prop at rest starts no reaction (R6) | The relative speed of the prop and the body |
| V8 | The plan keeps the kind `kinematic` for each character body. The stage changes the kind of a reacting body in the world (`setKind`) and keeps the list of reacting bodies itself (R7) | A plan that changes with the reaction, which makes each body again |
| V9 | In a frame that drops ticks (slice 2 V11), a reaction continues: the pose spring moves the reacting bodies to the new targets, and the limit of R13 applies to the shown offsets | The character becomes calm at once |
| V10 | The mass of a reacting body is the mass of the plan (density times volume). If the mass ratio of two joined bodies makes the chain unstable on Catboy, the builder sets the masses of the reacting bodies from a table and records it here. Result of 2026-12-23: the chain is stable with the masses of the plan, and there is no table ("Check with the plan bodies") | Masses from a table from the start |
| V11 | While a character body is dynamic, the engine gives it `REACTING_MASS_SCALE` times the mass of the plan. A prop then does not push it, and it pushes a prop (R5, design call C24). The motion of a reaction does not change: the pose spring sets velocities, each reacting body has the same scale, and an impulse gives the velocity change of the plan mass | The mass of the plan in the engine, with which a prop pushes a reacting body. A dominance group of the engine, with which a reacting limb does not push a prop ("Check of the mass scale") |
| V12 | The count of the rehit rule (D12) is a plain record per character, with the prop ID as the key. Only an own entry of the record is a count. A prop ID that is also a member name of an object (`constructor`, `toString`, `__proto__`) then has the same rule as each other prop (R6). Found in the code review of 2026-12-23: the code before this rule read an inherited member for such an ID, and that prop got no hit. The ID `ball` of the checks has no such member, so the live results do not change | Each key that the record gives, inherited members too |

## Constants

Start values. The spike and the checks on Catboy tune them. Each changed value goes into this table with its reason.

| Name | Value | Use |
| --- | --- | --- |
| `REACTION_SPRING` | 20 rad/s | `wn` of the pose spring (research value) |
| `REACTION_IMPULSE_MIN` | 0.5 N·s | A smaller contact impulse starts no reaction |
| `REACTION_SPEED_MIN` | 1 m/s | A prop that moves toward the body more slowly starts no reaction. Gravity adds 0.16 m/s in one step, so a prop at rest stays below this value |
| `REACTION_SPEED_MAX` | 2 m/s | The largest velocity change of the hit body from one hit, times `reaction`. Spike: 2 m/s in 4 parts gives a neck offset of 20.6° and a head motion of 3.5 cm on a character at rest. The first value of this contract (40 N·s) gave 8.3 m/s on the head and moved a hand 34.6 cm in one tick |
| `REACTION_IMPULSE_STEPS` | 4 | The number of steps over which the stage applies one hit, in equal parts |
| `REACTION_REHIT_SECONDS` | 0.2 | One prop gives one hit on one character in this time |
| `REACTION_MAX_STEP` | 8° | The largest change of the shown offset of a bone in one tick. Spike: 6.3° for a character at rest, 8.2° at 0.5 Hz, up to 21.7° in long runs at 2 Hz |
| `REACTION_GAIN` | 2 | The impulse on the body is the contact impulse times this value. Spike: with gain 1, the default prop (1 kg at 8 m/s) already gives the maximum velocity change on a 4.8 kg head, and a 0.3 kg prop at 6 m/s gives a quarter of it |
| `REACTION_MAX_ANGLE` | 30° for spine, chest, neck; 45° for head and the arm bones | The largest angle of a physics offset |
| `REACTION_END_ANGLE`, `REACTION_END_DISTANCE`, `REACTION_END_TICKS` | 1°, 0.01 m, 10 | The end rule |
| `REACTION_MAX_SECONDS` | 0.5 | The time limit after the last hit (D11) |
| `REACTION_FADE_SECONDS` | 0.2 | The time of the weight from 1 to 0, and from 0 to 1 |
| `REACTION_ANCHOR_STEP` | 0.000001 m | A joint gets a new anchor when the anchor of the targets is farther than this from the anchor that the joint has (R8, V4). A character whose bones without a body do not move keeps the anchors of the start, and the engine gets no joint list |
| `REACTING_MASS_SCALE` | 1000 | The mass of a dynamic character body in the engine is the mass of the plan times this value (R5, V11). It is in `physics/engine.ts`. Check: with 100, a second hit gave 20.8° against 20.2° from the first hit, and 5.0° against 4.8° with Reaction 0.25; with 1000, 20.6° and 4.8° |
| Reacting bodies | spine, chest, neck, head, upper arms, lower arms, hands (10 at most) | The bodies that become dynamic, and the bones that get an offset |

## Spike result (2026-12-23)

`switch.mjs` ran on 2026-12-23 with load averages near 8. The raw output is in `results.txt`, and the research `README.md` has the summary. This is the R4 record.

- **Impulse source:** the contact manifold (the sum of `contactImpulse`). Against a kinematic body it agrees within 0.1% with the momentum change of the prop and with the force event times the step time, in 18 cases.
- **Contact data:** `world.contactPair` after the step gives a world point (`solverContactPoint(0)`) and a normal. The direction of the normal does not follow the argument order in a way that the spike could trust, so the engine turns it with geometry: from the centre of the character body to the centre of the prop. One prop can touch 2 bodies of one character in a step (a lower arm and a hand).
- **Trigger rule:** R6 works. A prop of 1 kg, 10 kg, or 1000 kg at rest on a hand passes in 0 of 600 steps. A hand that moves at 2 m/s into a prop at rest does not pass. One launch gives 2 or 3 contact steps, and 1 passes.
- **Start at the contact:** usable. The change to dynamic bodies with no impulse changes an offset by 0.1° or less in one tick (1° at 2 Hz). Each run stays finite, with 9 runs of 18000 ticks.
- **End rule:** it passes 0.27 s to 0.5 s after a hit on a character at rest, and 0.55 s to 1.35 s at 0.5 Hz. At 2 Hz it does not pass, and the time limit ends the reaction. The fade then changes an offset by 0.8° or less in one tick.
- **Changes from the first text of this contract:** D10 (order and 4 parts), D11 (0.5 s), D12 (one hit in 0.2 s, 8° in one tick), `REACTION_SPEED_MAX` in place of an impulse maximum, and `REACTION_GAIN` 2.
- **Step time,** 2 characters that react: 0.073 ms mean in V8 and 0.118 ms in the JavaScriptCore shell. 2 calm characters: 0.022 ms and 0.036 ms. The cost in the WebView worker is unknown.
- **Unknown:** why the change in one tick is larger on a character that moves (8.2° at 0.5 Hz; 11.1° and 21.7° in long runs). The look on an avatar. The humanoid of the spike has no shoulder bones.

### Check with the plan bodies (2026-12-23)

`packages/session/test/physics-reaction.integration.test.ts` runs the reaction module on the real engine, without the stage, with one step for each tick. The character has the 17 bodies of the plan for a rig with the sizes of Catboy (`docs/evaluation/rigid-body-physics/slice-3/bodies.json`, `catboy.finalRatios`, turned back into bone positions). The masses are those of the plan: a head of 6.92 kg on a neck of 0.28 kg, a chest of 8.72 kg, and hands of 0.13 kg. The rig has an upper chest and shoulders at estimated places, and they have no body. The contact impulse of a test hit is 1000 N·s, so the impulse on the body is the maximum of R9. The machine load was not recorded.

| Case | Largest shown offset | Largest change in one tick | Each offset below 1° after | Largest joint gap | End of each reaction |
| --- | --- | --- | --- | --- | --- |
| Target at rest, hit on the head each 120 ticks, 18000 ticks | head 15.8°, neck 3.5° | 5.0° | 20 ticks | 2 mm | end rule |
| Target at 0.5 Hz, same hits, 18000 ticks | head 17.5° | 5.2° | 21 ticks | 1 mm | end rule |
| Target at 2 Hz, same hits, 18000 ticks | head 20.3° | 5.5° | 39 ticks | 1 mm | time limit |
| Target at rest, hit on a hand, 2400 ticks | 20.6° on an arm bone | 6.3° | 21 ticks | below 1 mm | end rule |
| Target at rest, hit on the chest, 2400 ticks | neck 18.9° | 6.7° | 20 ticks | 4 mm | end rule |
| Target at rest, a ball of 1 kg at 8 m/s at the head, 10 launches | neck 21.1°, head 20.5° | 5.8° | 21 ticks | 1 mm | end rule |
| Target at 0.5 Hz, same launches | neck 18.8°, head 16.0° | 5.4° | 20 ticks | 2 mm | end rule |
| Shoulders that go up and down by 20° at 1 Hz with the arms 70° down, a ball of 1 kg at 8 m/s at the head, 10 launches at 10 points of the shoulder motion (added on 2026-12-23 with the anchor rule of V4) | neck 21.2°, head 20.7°. An arm bone: 0.8° at most | 5.9° | 22 ticks | 1 mm | end rule in 8 reactions, time limit in 2 |
| The same launches with anchors that stay at their places of the hit (the first code) | lower arms and hands 45° (their limit), upper arms 29.8°, neck 24.6°, chest 11.7° | 6.7° | 42 ticks | 2 mm | time limit |

- **Stable:** each run stays finite. The 3 runs of 18000 ticks have 150 hits each.
- **V10:** a mass table is not necessary. With the masses of the plan the joints hold, and the bodies are back inside the end tolerances 20 ticks after a hit on a target at rest.
- **Hits through the engine:** in the launch cases the hits come from `contacts()` and `findHits`, not from the test. Each of the 10 launches gives 1 hit, and the character is calm at the end.
- **Change in one tick:** 6.7° at most, so the limit of 8° (R13) did not act in these runs. Each part of an impulse changes the velocity of the hit body by 0.5 m/s (`REACTION_SPEED_MAX / REACTION_IMPULSE_STEPS`).
- **Proof of R13 on the engine:** in the ticks with the weight 1, `skeletonOf` of the pose that leaves gives each reacting bone the rotation of its body within 0.01°.
- **Centre of mass (R11):** the pose spring must use the centre of mass of a body. The origin of a plan body is its bone, and the centre of the shape of a reacting body is 4.7 cm (neck) to 13.6 cm (chest) from there in this check. With the spring at the origin of the body and no impulse, the bodies went up to 60° from a target that moves at 0.5 Hz, the offsets reached their maximum, and the end rule did not pass. With the spring at the centre of mass, the bodies stay within 0.40° and 2 mm of that target, the shown offsets are 0.54° at most, and the end rule passes each time. The spike did not show this, because the origin of each of its bodies is the centre of its shape.
- **A target that accelerates:** the pose spring has no term for the acceleration of the target, so a body is behind its target by about the acceleration divided by `wn²`. That is the 0.40° and 2 mm at 0.5 Hz. At 2 Hz the bodies are up to 2.9 cm from the target, the end rule does not pass, and the time limit ends each reaction, as in the spike.
- **Unknown:** the look on an avatar. The step time in the WebView worker. A character with a scale that is not 1. A frame with more than 1 step. The effect of the real places of the shoulders.

### Check through the stage (2026-12-23)

`packages/session/test/physics-reaction-session.integration.test.ts` runs the stage with the real engine through the session API: `createSession` with its loader option, `advance`, a Blueprint launch, `probePhysics`, `guestPose`, and `vmcPoses`. The time is the tick count of the test. The character is the VRM 1 rig of `fixtures/pose/skeleton-vectors.json`: 17 bodies, a head of 2.57 kg on a neck of 0.31 kg, hands of 0.13 kg, and no shoulder bones. The last row and the time measurement call the stage directly, with the rig that has the sizes of Catboy. "Calm after" is the number of ticks from the hit to the first tick in which the probe does not list the character. Each number is from the code with the mass scale of R5, measured again on 2026-12-23.

| Case | Largest shown offset | Largest change in one tick | Calm after | Other results |
| --- | --- | --- | --- | --- |
| A ball of 1 kg at 8 m/s at the head, idle animation | neck 19.1° | 5.3° | 41 ticks | Each offset is below 1° after 20 ticks. 4 impulse parts of 0.5 m/s on the head. |
| A second launch, which hits 19 ticks after the first hit | neck 20.6° (20.2° from the first hit) | 5.6° | 41 ticks after the second hit | The offset is 1.5° before the second hit. 8 impulse parts. |
| The same two launches with Reaction 0.25 | neck 4.8° from each hit | 1.3° | 34 ticks after the second hit | The offset is 0.4° before the second hit. 8 impulse parts of 0.125 m/s. |
| A box of 1000 kg at rest on a hand, 600 ticks | none | none | no reaction | 1204 contacts. The contact impulse on the hand is 123 N·s to 163 N·s in each step. |
| A hand at 3 m/s into a ball at rest | none | none | no reaction | The contact impulse is 4.7 N·s at most. The ball goes 0.53 m. |
| A ball of 1000 kg at 30 m/s at the head | head 21.5° | 7.9° | 41 ticks | The contact impulse is 23488 N·s. 4 impulse parts of 0.5 m/s on the neck. 0 resets. |
| 18000 ticks, a launch each 120 ticks, idle animation | neck 21.1° | 5.9° | each time before the next launch | 150 reactions, 600 impulse parts, 0 resets. Each value is finite. |
| `reaction` 0 from a patch 6 ticks after a hit | 18.8° | 5.2° | 12 ticks after the patch | 16.0° at the patch and 12.3° in the next tick. |
| 3 ticks in each frame | neck 19.5° | 3.4° in one step, 10.2° in one frame | 39 ticks (13 frames) | 4 impulse parts. |
| Entity scale 1.3, a character without a pose | neck 16.6° | 4.6° | 40 ticks | The frame gets a pose that has only `boneOffsets`. |
| A box of 3 kg on a hand, and a ball of 1 kg at 8 m/s at the head | neck 19.2°. The arm bones: 0.35° at most (the hand) | 5.3° | 41 ticks | The box stays 0.128 m above the bone of the hand, within 0.1 mm, in the reaction and in the 340 ticks after it. |
| A box of 1000 kg on a hand, and the same ball at the head | left hand 45° (its limit), left lower arm 7.8° | 8° (the limit) | 42 ticks | The box falls to the floor. 0 resets. This is the limit of R28. |
| A hand at 3 m/s into a ball at rest, during a reaction from a hit on the head | neck 20.5° (from the hit on the head) | 5.7° | 42 ticks after the hit on the head | The ball goes 0.59 m in 18 ticks. Its contact impulse is 5.0 N·s at most. The strike starts no hit: 4 impulse parts. |
| Sizes of Catboy, shoulders that go up and down by 20° at 1 Hz with the arms 40° down (stage API) | neck 21.0°. An arm bone: 0.87° at most | 5.9° | 41 ticks | With the shoulders at rest: neck 21.1°, calm after 41 ticks. With anchors that stayed at their places of the hit (the first code): left lower arm 34.9°, 6.1° in one tick, 42 ticks (time limit). |

- **Calm (R16, gate item 1):** for 60 frames with a Dynamic prop in the scene, each part of the frame except the props is equal to the frame of a session without physics. During a reaction, only `boneOffsets` of the pose is different from that frame.
- **Proof of R13 through the stage:** in the first 8 ticks of a reaction, `skeletonOf` of the pose in the frame gives each reacting bone the rotation of its body within 0.01°. This is true with the scale 1.3, with 3 ticks in a frame, and with shoulders that move.
- **R29:** in 41 frames of a reaction, each bone rotation of the guest pose and of the VMC pose is different from that of a session without physics by the angle of the physics offset of the bone, and by nothing else. The largest angle is 20.2°.
- **A prop does not push a reacting body (R5, R27, R28).** A reacting body is dynamic. With the mass of the plan in the engine (the code of the first stage check), a prop that touched it during a reaction also pushed it: a second ball of 1 kg took the neck to its limit of 30°, with the limit of one tick active for 3 ticks, and a ball of 1000 kg took the head to its limit of 45°. With the mass scale, the second ball gives what a first ball gives, and the Reaction setting scales it. The numbers of each variant are in "Check of the mass scale". The check with the plan bodies did not show the push, because each of its hits came to a calm character.
- **A heavy prop at rest:** on a calm character (kinematic bodies), the box of 1000 kg does not come to a full rest in the engine. It rocks on the hand and the end of the lower arm, tilted by about 4°, and its centre moves 8 cm at most, at 0.11 m/s at most. Its contact impulse is far above `REACTION_IMPULSE_MIN` in each step, so only the speed rule of R6 prevents a hit.
- **Shoulders (V4):** a shoulder has no body, so the joint of an upper arm is on the chest body. When the shoulder turns by 20°, the origin of the upper arm moves 8 cm in the frame of the chest. With the first code, the joint kept the anchor of the hit while the pose spring pulled the arm to its target. The arm then turned about the old anchor: the offsets of the arm bones were larger (34.9° against 21.1° through the stage, and 45° on the lower arms and the hands in the check with the plan bodies), the end rule did not pass, and the time limit ended the reaction. On Catboy in the running app, with a VMC source that turned the shoulders by 20° at 1 Hz, the hands and the lower arms were at 45° in 2 of 10 launches, and the video shows a swing of the two arms. With anchors that follow the targets in each step, an arm bone has 0.87° at most in the same checks, and the numbers of the neck and the head are those of shoulders at rest. The joint of the neck has the same rule for an upper chest that turns. The shoulders of the test rig are at estimated places.
- **Stage time in Node:** `advance` of the stage with 2 characters (sizes of Catboy, 34 bodies) and 16 props (2 balls for the launches and 14 boxes at rest), in Node 26.15.1 on an Apple M3 Pro with load averages of 4.2 to 4.9, in 3 runs with the mass scale. With 2 calm characters that can react: 0.126 ms to 0.134 ms mean, 0.37 ms to 0.59 ms maximum (600 frames). With 2 characters in a reaction: 0.207 ms to 0.215 ms mean, 2.9 ms to 3.0 ms maximum (4753 frames); half of the frames are below 0.20 ms, 99% are below 0.34 ms to 0.45 ms, and 99.9% are below 0.46 ms to 0.70 ms. This time includes the body plan, the reads of the prop velocities, the contacts, and the output. The step time of the spike (0.073 ms and 0.022 ms in V8) was for one tick of the spike script with 2 characters and 2 balls, so the two times are not for the same work. The mean is below the budget proposal of 2 ms (gate item 4), and 1 or 2 frames of 4753 are above it. With the anchor rule of V4 (3 runs, load averages of 9.1 to 9.6): 0.123 ms to 0.133 ms calm, and 0.215 ms to 0.217 ms mean and 2.6 ms to 3.0 ms maximum in a reaction. With shoulders that turn by 20° at 1 Hz, so that 4 joints get a new anchor in each step (3 runs, load averages of 7.7 to 8.0): 0.225 ms to 0.232 ms mean and 3.0 ms to 3.2 ms maximum in a reaction. This is not the time in the WebView worker, which is unknown.
- **The slow frames:** in each of the 3 runs, the frame of the first hit of the run has 2.5 ms to 3.0 ms, and the frame after it has 1.4 ms to 1.9 ms. That frame makes 20 bodies dynamic and makes 20 joints for the first time, and it runs the reaction code for the first time. A second measurement started each reaction from a calm character (a launch each 120 ticks, 54 starts in a run, 3 runs): the first start frame has 2.6 ms to 2.9 ms, the next two have 0.5 ms to 0.9 ms, and each later start frame has 0.31 ms to 0.33 ms mean and 0.45 ms to 1.03 ms maximum. So the start of a reaction is not slow after the first one. Apart from the first hit, 2 of the 6 runs had one more frame above 2 ms (2.9 ms in a frame of a hit, and 2.3 ms), with no pattern that the check found. Unknown: which part of the first frame is slow (the first run of the code, or the first joints in the engine), and the cause of the other single frames.
- **Now measured:** a scale that is not 1, a frame with more than 1 step, and shoulders that move. **Unknown:** the look on an avatar, the stage time in the WebView worker, the real places of the shoulders of an avatar, and Windows.

### Check of the mass scale (2026-12-23)

The first stage check showed that a prop pushes a reacting body. A temporary copy of the session test compared 4 variants of the engine, with the same character, the idle animation, and 30 ticks before the first launch. In this copy a first hit of 1 kg at 8 m/s gives 20.1° to 20.2° on the neck in each variant, with 5.6° in one tick.

| Case | Plan mass in the engine | Dominance group on each character body | Dominance group only while dynamic | Mass scale 100 | Mass scale 1000 |
| --- | --- | --- | --- | --- | --- |
| A second hit, 19 ticks after the first | 30.0° (the limit), 8° in one tick | 20.1°, 5.6° | 20.2°, 5.6° | 20.8°, 5.6° | 20.6°, 5.6° |
| The same with Reaction 0.25 (a first hit gives 4.8°) | 24.0°, 8° in one tick | 4.8°, 1.3° | 4.8°, 1.3° | 5.0°, 1.3° | 4.8°, 1.3° |
| A ball of 5 kg at 8 m/s, first hit | 16.1° | 20.1° | 20.2° | 20.2° | 20.2° |
| A ball of 1000 kg at 30 m/s | head 45.0° (the limit) | head 25.8° | head 21.5° | head 19.8° | head 21.5° |
| A box of 3 kg on a hand, a ball at the head | hand 45.0° (the limit), the box falls | not measured | arm 0.0°, the box stays in the reaction and falls in the ticks after it | the largest offset is on the neck, the box stays in the reaction and falls in the ticks after it | arm 0.35° at most, the box stays |
| A box of 1000 kg on a hand, a ball at the head | hand 45.0°, the box falls | not measured | arm 0.0°, the box stays in the reaction and falls in the ticks after it | lower arm 45.0°, the box falls | hand 45.0°, the box falls |
| A hand at 3 m/s into a ball at rest, during a reaction, 18 ticks | the ball goes 0.66 m | not measured | the ball goes 0.041 m | 0.59 m | 0.59 m |
| The same with a calm hand (kinematic) | 0.58 m | 0.04 m (the test of the stage check failed: 0.53 m there) | 0.58 m | 0.58 m | 0.58 m |
| The tests of the engine, the plan bodies, the characters, the session, and the stage check | pass | 2 fail: the hand does not push the ball, and the box of 1000 kg at rest on a calm hand falls to the floor in 600 ticks | pass | not run | pass |

- **Plan mass:** the Reaction setting does not scale a hit during a reaction, and a light box on a hand pushes the arm to its limit. A stream of props at one character gives most of its hits during a reaction, so this is the usual case.
- **Dominance group:** the engine has a dominance group for a body (`setDominanceGroup`), and a body with a higher group gets no push from a body with a lower group. It was rejected in both forms. A body with the group does not push a prop with its motion: a kinematic hand, and a dynamic hand in a reaction, moved the ball 0.04 m where a hand without the group moves it 0.53 m to 0.58 m. In the trace of the dynamic hand, the hand went through the ball at 3.1 m/s, the ball got 0.6 m/s at most, and it was pressed down onto its plate. The cause in the engine is unknown.
- **Mass scale (V11):** each row is as with a dominance group, and the hand pushes the ball. A scale of 100 leaves a small push from a ball of 1 kg (20.8° against 20.2°, and 5.0° against 4.8°). A scale of 1000 does not (20.6° with 1.5° from the first hit still there, and 4.8°).
- **Engine tests of the rule** (`physics-engine.integration.test.ts`): a ball of 1 kg at 8 m/s on a dynamic character body of 5 kg comes back at 4.0 m/s, the contact has an impulse of 12.0 N·s, and the body gets 0.0024 m/s (2 m/s for the same body as a prop). A dynamic hand of 0.13 kg at 3 m/s and a ball of 1 kg at rest go on together at 2.98 m/s. `read().mass` is the mass of the plan in each kind, immediately after `setKind` and after a step. An impulse of 10 N·s gives 2 m/s to the dynamic body of 5 kg, and an impulse at its top gives the spin of the plan mass.
- **Limit:** a prop of about the scaled mass of a body still pushes it (the box of 1000 kg against a hand of 130 kg in the engine). The limits of R13 hold, the reaction ends, and there is no reset.
- **A box on a hand is a balance.** The box is on the sphere of the hand and the end of the lower arm. In 2 variants it stayed through the reaction and fell in the 340 ticks after it. With the scale 1000 it stays for those ticks. The check did not find what moves it after the reaction; the end of a reaction puts the bodies at their targets (R15).
- **Not measured:** the mass scale on Catboy in the app, and a scale other than 100 and 1000.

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

R5. `rapier-engine.ts` implements the 4 members that slice 2 declared in `engine.ts`: `setKind(id, kind, gravityScale)` changes the kind of a body between kinematic and dynamic and keeps its collision class and the mass that `read` gives (the mass in the engine has a scale while a character body is dynamic, see the rules below); `setJoints(joints)` makes the spherical joints of the world equal to a list, each with an anchor in the frame of each body, and the two bodies of a joint do not collide; `applyImpulse(id, impulse, point)` applies an impulse to a body at a world point; `contacts()` gives the contacts of the last step between a Dynamic prop body and a character body. A `Contact` has `propId`, `bodyId`, a world `point`, a unit `normal` from the centre of the character body toward the prop (turned with geometry, as the spike found), and the summed `impulse` of the pair. The interface stays plain data. A body whose kind changed stays in the wake rule of slice 2 (V12).

Rules of the 4 members, from the engine tests of operation 4:
- `setKind` wakes a body that becomes dynamic. In the engine, a new gravity scale alone does not start the sleep time of a body at rest again, and such a body slept in the next step. A body that becomes kinematic stays at its place until it gets a target. `read` gives the mass of a body also while the body is kinematic, so R9 can use it at the hit.
- Mass scale (V11): `setKind(id, 'dynamic', …)` on a character body gives the body `REACTING_MASS_SCALE` times the mass of its plan entry in the engine, and `setKind(id, 'kinematic', …)` gives it the mass of the plan again. The engine makes the angular inertia from the shape and the mass, so the inertia has the same scale. `read().mass` is the mass of the plan in each kind, immediately after a change of the kind and after a step. `applyImpulse` gives the linear and the angular velocity change that the impulse gives to the mass of the plan (the engine multiplies the impulse by the scale of the body). A prop body has no scale: a change of its kind keeps its mass. `contacts()` gives the contact impulse of a prop on a scaled body as on a kinematic body.
- `setJoints` keeps a joint that is in the old list and in the new list. The world has one joint for a pair of bodies. When the new list has a different anchor for a pair that has a joint, the joint stays and its anchor moves (`setAnchor1`, `setAnchor2`). The engine removes the joints of a body with the body; the same list then makes such a joint again. A joint of an unknown body is ignored.
- `contacts()` lists a pair only when it has an impulse, or when its surfaces are 2 mm or less apart. The engine also has pairs for a prop that is still on its way (the contact prediction of slice 2 R16), and they are not contacts. The point and the normal are those of the contact manifold with the largest impulse. The engine turns the normal so that the centre of the prop is on the prop side of the contact point.

### Trigger and start

R6. After each step, the stage reads the contacts (`contacts()`) between a Dynamic prop and the reacting bodies of each character whose `reaction` is above 0 (V1). A character without a `physics` group has `reaction` 1. The stage finds the bone of a body with the `bone` field of the plan. For one prop and one character, the stage takes the contacts of the step together: the impulse is the sum, and the body and the point are those of the contact with the largest impulse. This is a hit when each of these is true (D9, D12):
- the impulse is `REACTION_IMPULSE_MIN` or more;
- before the step, the velocity of the prop had a part toward the body, along the contact normal, of `REACTION_SPEED_MIN` or more (V7). The stage keeps the velocity of each Dynamic prop from before each step;
- the same prop gave no hit on this character in the last `REACTION_REHIT_SECONDS`.
A prop that rests on a body has a contact impulse of `mass · g / 60` in each step, which is above the impulse threshold for a prop of 3 kg or more. The speed rule stops that case. The time of the third rule is a count of steps (12 steps at 60 steps in a second), and the count is in the reaction state of the character. A reaction that ends by R14 and R15 is 20 steps or longer, so a calm character needs no count. The stage reads the velocities and the contacts only when a character with bodies has a `reaction` above 0. A launch of the same frame comes before the first step, so the speed rule has the velocity of the launch.

R7. A hit on a calm character starts a reaction: each reacting body of that character becomes dynamic with gravity scale 0 (`setKind`; the plan does not change, V8). Each body gets the linear and angular velocity of its tracked motion (`setVelocity`), from the last two targets of the body. The linear velocity is that of the centre of mass of the body (R11). A target is the input transform of the body in the plan: the frame of its bone. The two targets are those of the start and the end of the step that had the contact (R11). After a teleport, on the first frame, and in a frame that drops ticks, that velocity is zero. While a body reacts, the stage does not set a kinematic target for it and does not put it at a place, except for R17.

R8. The stage joins each reacting body to the nearest ancestor body with a spherical joint (`setJoints`). The nearest ancestor body is the body of the nearest ancestor bone that has a body (`HUMANOID_PARENTS`; a shoulder has no body, so an upper arm joins the chest, or the spine on a rig without a chest). The frame of a body is the frame of its bone, so the anchor in the child body is the zero vector, and the anchor in the parent body is the origin of the child bone in the frame of the parent body, from the targets (V4). At the start, the targets are those of the step of the hit. Before each later step, the stage calculates each anchor again from the targets at the end of that step, which are the targets that the pose spring goes to (R11). When an anchor is more than `REACTION_ANCHOR_STEP` (0.001 mm) from the anchor that the joint has, the joint gets the new anchor, and the stage gives the joint list to the engine before the step. Thus a bone without a body between two bodies (a shoulder, an upper chest) can move the child body, and a character whose bones without a body do not move keeps the anchors of the start. The hips body stays kinematic and holds the chain. When the reaction ends, the joint list is empty again.

R9. The impulse of a hit on the body of the contact is `−normal × min(impulse × REACTION_GAIN × reaction, mass of the body × REACTION_SPEED_MAX × reaction)`, at the contact point (`applyImpulse`). The mass is the mass that the engine reads for the body (V10). The normal points from the body to the prop. The stage applies it in `REACTION_IMPULSE_STEPS` equal parts, one in each of the next steps, each part after the pose spring of that step (D10). The point of a later part moves with the body.

R10. A hit on a character that reacts or fades applies its impulse (R9), sets the target of the weight to 1, and starts the time limit again (design call C8).

### While it reacts

R11. Before each step, for each reacting body, the stage sets the velocities with the pose spring, and then applies the impulse parts that are due (R9): `dw = (wn² · e_r + 2 · wn · (w_t − w)) · dt` and `dv = (wn² · e_p + 2 · wn · (v_t − v)) · dt`. `e_r` is the rotation from the body to its target as an axis times an angle in radians. `e_p` is the position difference. `w_t` and `v_t` are the tracked velocities. The engine has the linear velocity of a body at its centre of mass, and the origin of a plan body is its bone. Thus `e_p`, `v`, and `v_t` are for the centre of mass: the centre of the shape of the body (`offset` of the plan), on the body and on the target. `e_r` and `e_p` compare the body with its target at the start of the step. `w_t` and `v_t` are the velocities that take the target from its place at the start of the step to its place at the end of the step. The targets of a frame with more than 1 step move in equal parts, as kinematic targets do. In a frame that drops ticks, the targets go to the new places over the steps of the frame in the same way, and the reaction continues (V9).

R12. The hips, legs, and feet bodies stay kinematic. A reacting body collides with Dynamic props only, as before.

### Output

R13. For each reacting bone `b`, the physics offset is `O_b = conj(T_p) · conj(D_a) · D_b · T_p`, with `D_b = S_b · conj(T_b)`, as the design defines `T`, `S`, `a`, and `p`. The stage keeps the axis of `O_b`, limits its angle to `REACTION_MAX_ANGLE`, and multiplies the angle by the weight. The shown offset of a bone then moves toward this value by `REACTION_MAX_STEP` at most in one tick (D12); a frame with n steps permits n times that angle. The n is the number of steps of the frame, also when the reaction started in a later step of that frame: with Reaction 2 on Windows, a reaction that started in the second tick of a frame showed 10.03° in its first frame. The rule limits the change for each step, not the change that one frame shows: with Reaction 1 on Windows, a frame with 3 ticks showed the neck go from 0° to 17.09° (the fourth pass of the check on Windows), which is the sum of the 3 steps (5.09°, 6.35°, and 5.65°). The stage writes `O_b · B_b`, with the shown offset as `O_b`, to `boneOffsets[b]` of the pose that leaves the stage, where `B_b` is the offset that came in. On a rig without a chest bone, a `chest` offset of the pose acts on the spine after the `spine` offset (`blendBones`); if the pose has a `chest` offset, the stage writes the value of the spine there. Only rotations go out. `p` is the nearest ancestor of `b` that the rig has, as `skeletonOf` uses it, so the stage needs the target rotation of each bone above a reacting bone, also of a bone without a body. The proof of the formula is a test with `skeletonOf`: with the weight 1 and below the limits, `skeletonOf` of the pose that leaves the stage gives each reacting bone the rotation of its body, within 0.01°. The stage makes a new pose object for a character that reacts; it does not change the pose that came in. While no shown offset is above zero, the pose of a reacting character leaves as the object that came in. The plan gives the stage the frame of each bone of a character with bodies (`skeletons`), also of a bone without a body. A frame without a step keeps the shown offsets. A character without a pose in the frame is in its rest pose: its reaction goes out in a pose that has only the bone offsets, as the bone offset layer makes one. The frame has 2 poses at most; if it has 2 poses of other characters, the stage adds no pose, and the reaction of that frame does not show.

### End

R14. End rule: when each reacting body is within `REACTION_END_ANGLE` and `REACTION_END_DISTANCE` of its target for `REACTION_END_TICKS` ticks, or `REACTION_MAX_SECONDS` passed since the last hit (V5), the target of the weight becomes 0. The times of R14 and R15 are counts of steps: 30 steps for `REACTION_MAX_SECONDS` and 12 steps for `REACTION_FADE_SECONDS`.

R15. The weight moves to its target at the rate `1 / REACTION_FADE_SECONDS`. A reaction that starts from calm has the weight 1 at once, because its offsets start at zero. When the weight is 0 and its target is 0, the stage removes the joints, makes the bodies kinematic at their targets, and the character is calm (D5). If the limit of R13 kept a shown offset above zero, that offset first goes to zero in the next frames, with the bodies kinematic. The character is calm when each shown offset is zero. A hit in that time starts a reaction again and keeps the shown offsets. When the bodies become kinematic in a step of a frame with more steps, they follow their targets in the other steps as each kinematic body does; in a frame that drops ticks they go to their places with no sweep (slice 2 V11).

R16. A calm character adds no dynamic body, no joint, and no bone offset. Its pose leaves the stage as the same value that came in.

R17. A world reset, a teleport of the character, a model change, Collide off, or a hidden character makes the character calm at once (V2). `reaction` set to 0 sets the target of the weight to 0 (V3). A character that became calm at once has no count of R6 for the next hit. The stage finds a model change, a scale change, Collide off, a hidden character, and a scene without a Dynamic prop in one way: a body of the reaction, or a body that holds one of its joints, is gone from the world or was made again. The bodies that stay become kinematic at their places of the frame, and the stage gives the joint list to the engine again. A world reset and a scene replace make a new world, and the stage only drops the states.

R18. The values of a reacting body are part of the reset rule of slice 2: a value that is not finite makes a new world. The stage checks them before each step, so that such a value does not go back into the engine, and after the steps of the frame.

### Probe, Inspector, and documents

R19. The probe lists in `reacting` each character whose weight is above 0 (V6). `stageMs` includes the reaction.

R20. `AvatarPhysicsFields.svelte` gets the Reaction field: the slider field of the Inspector (`SliderField`) with the range 0 to 2 of the contract constants, default 1, shown when Collide is on. It commits as the number fields of a prop do (slice 4 R3): a typed value on change, the slider on release, and no patch for a value out of the range. The value rules of slice 4 apply (`null` for the default group; an edit of Collide keeps the stored reaction, and an edit of Reaction keeps Collide). The field has a reset mark as Collide has. No helper text. The value rule is `withReaction` in `editor/physics-fields.ts`: it gives the full group with the stored Collide, `null` for the default group, and no group for a value out of the range. The field and its mark do not show when Collide is off; the stored reaction stays in the group.

R21. The frame carries the reaction only in `boneOffsets`. This slice changes no renderer file, no relay message, and no code of `guestPoseOf` or `vmcSendPose`.

R22. `ARCHITECTURE.md` (physics path) describes the reaction: the states, what goes out, and that the guest pose and the VMC sender get it through the bone offsets. `docs/handbook/characters.md` describes the Reaction setting and its limits (upper body only; a pose that a Blueprint reads has no reaction).

### Gate

R23. The reaction is a candidate until Catboy passes each item in OBS, in the running app on macOS, with the commit, the backend, the quality profile, and the asset IDs in `docs/evaluation/rigid-body-physics.md`. When OBS cannot show the output (the lid of the Mac is closed, as in the evidence runs of slices 2 and 3), the numbers come from the frame tap and the probe, the pictures and a frame series for a video come from the output renderer page, and the evidence names the OBS part of each item as open. The gate is then not complete: it has not passed and it has not failed. The items:
1. A calm character has no physics offsets in the frame: with physical props in the scene, `boneOffsets` is equal to the value without physics.
2. A launched prop (a sphere, 1 kg, 8 m/s, at Head) turns the head visibly. The pose is back on tracking within 1 s. No jump shows at the start or at the end. The evidence has an OBS recording and, from frames read through MCP, the largest offset angle, the time until each offset is below 1°, and the largest change in one tick. The check runs with a character at rest and with a character that moves (tracking or an animation). It records how each reaction ended (R14).
3. A run of 5 minutes with one launch each 2 s stays finite and stable: the probe shows `ready` and 0 resets at the end, each reaction ended, and the stage time of the last minute is recorded next to the first minute. The motion continues with the editor minimized.
4. The stage time with 2 characters that react is measured and recorded next to the budget proposal of 2 ms.

R24. "Visibly" and "no jump" in item 2 are decisions of the owner on the recording ([quality assurance](../../docs/qa.md), "when a person must decide"). The numbers support the decision; they do not replace it. Without an OBS recording, the owner decides on the video from the output renderer page, or on a later OBS recording.

R25. If the gate fails: first change this contract to dynamic bodies before the contact (the prop is near the character), and run the gate again. If that fails, record the result, and the owner decides on approach 2 of the design. That is a new contract.

R26. The design gets the gate result in its "Unknown" and "Limits" sections. The parity checklist gets a partial entry for CHR-09 that lists only the items that passed. The budgets stay proposals until the owner sets them from the measured values.

### Other checks

R27. A second launch during a reaction adds to the reaction with no jump: no shown offset changes by more than `REACTION_MAX_STEP` in one tick (R10, R13, R15). The prop does not push the reacting bodies (R5), so the second hit gives the turn that a first hit gives, on top of the offset that is there. The `reaction` setting scales a hit during a reaction as it scales a first hit (R9).

R28. A prop that rests on a body starts no reaction, for each mass up to 1000 kg. A prop that a tracked limb strikes starts no reaction; the limb pushes the prop as in slice 3 (V7), also while the limb is a dynamic body of a reaction (R5). A prop of 1000 kg at 30 m/s gives a reaction that stays finite and below the limits of R13, and the velocity change that the impulse of the reaction gives to the hit body is `REACTION_SPEED_MAX × reaction` at most (R9). A prop does not push a reacting body when its mass is small against the scaled mass of that body: a prop of 3 kg that rests on a hand stays there through a reaction, and the arm stays on its targets. Limit: a prop of about the scaled mass of a body or more still pushes it. A box of 1000 kg on a hand (0.13 kg in the plan, 130 kg in the engine during a reaction) pushes the hand to its limit of R13 during a reaction, and the box falls. The limits of R13 apply in each case.

R29. The VMC output and the guest pose have the reaction: an integration test through the session API reads `guestPoseOf` and `vmcSendPose` for a frame of a reaction.

R30. The slice claims no result that it did not measure. On Windows, the third to the eighth pass of the UI check measured the reaction in a debug build in the QA VM (the evidence names the code of each pass); each result on Windows that those passes do not have is unknown.

## E — Entities

- Research: `switch.mjs`, a section in the research `README.md`, raw output in `results.txt`.
- Session: `physics/reaction.ts` (`ReactionState`, the `REACTION_*` constants, `REACTING_BONES`, `springStep`, `trackedMotion`, `reactionJoints`, `followJoints`, `jointsOf`, `findHits`, `hitImpulse`, `hitReaction`, `stepReaction`, `endReaction`, `reactionOffsets`, `limitAngle`, `scaleAngle`, `turnToward`, `showReaction`, `runCommands`); `physics/stage.ts` (the reaction step, the contacts); `physics/engine.ts` and `rapier-engine.ts` (the 4 members, and `REACTING_MASS_SCALE` with the mass rule of R5). The joint list of a character is in `reaction.ts`. `plan.ts` changes in one point: the plan has the bone frames of each character with bodies (`skeletons`), which `planBodies` already calculated.
- The reaction module gives a new state and a list of commands for the engine (`setKind`, `setVelocity`, `applyImpulse`, `place`). The stage calls `stepReaction` before each step, `findHits` and then `hitReaction` after each step, and `showReaction` one time in each frame after the steps.
- The stage keeps one `ReactionState` for each character that is not calm, for one world. It gives `stepReaction` and `hitReaction` the targets of each step, and it calls `endReaction` for R17.
- Desktop: the Reaction field in `AvatarPhysicsFields.svelte`; `REACTION_RANGE`, `withReaction`, and `shownAvatarFields` in `editor/physics-fields.ts`; the reset field `reaction` in `editor/property-defaults.ts`.
- No new contract field, patch operation, session method, MCP tool, frame field, Blueprint node, or dependency.

## A — Approach

The spike first, and the contract revision from its result. Then the pure reaction module with unit tests: the spring, the offset formula with the fixed poses of `offset-check.mjs`, the limit, the weight, and each state change. Then the 4 engine members with integration tests at the WASM boundary. Then the stage step with the stub engine, and integration tests through the session API with the real engine. Then the Reaction field, the tuning on Catboy, the gate, and the documents.

## S — Structure

- `spdd/analysis/2026-12-23-physics-5-hit-reaction.md`, this file; the design for each behavior change and for the gate result.
- `docs/evaluation/rigid-body-physics/research/switch.mjs` (new), `run.sh`, `README.md`, `results.txt`.
- `packages/session/src/physics/reaction.ts` (new), `stage.ts`, `plan.ts`, `engine.ts`, `rapier-engine.ts`; `packages/session/test/physics-reaction.test.ts` (new), `physics-reaction.integration.test.ts` (new), `physics-reaction-session.integration.test.ts` (new), `physics-stage.test.ts`, `physics-engine.integration.test.ts`. The slice 3 tests of `physics-characters.integration.test.ts` give their character the reaction 0, because they are for the kinematic bodies.
- `apps/desktop/src/components/AvatarPhysicsFields.svelte`, `apps/desktop/src/editor/physics-fields.ts`, `apps/desktop/src/editor/property-defaults.ts`; `apps/desktop/test/physics-inspector.test.ts`, `apps/desktop/test/property-defaults.test.ts`.
- `ARCHITECTURE.md`; `docs/handbook/characters.md`; `docs/evaluation/rigid-body-physics.md`; `docs/warudo-parity.md`.

## O — Operations

1. The spike (R1 to R3). Done on 2026-12-23.
2. The contract revision from the spike result (R4). Done on 2026-12-23: the start at the contact is usable.
3. The reaction module and its unit tests (R6 to R11, R13 to R17). Done on 2026-12-23.
4. The engine members and their integration tests: a body changes its kind; a joint holds two bodies, and a new anchor moves it (added on 2026-12-23 with V4); an impulse at a point gives the expected velocity; a prop that hits a kinematic body gives one contact with a point, a normal, and an impulse (R5). Done on 2026-12-23. In the tests, the summed impulse of the contact steps of one hit is within 0.5% of the momentum change of the prop, for 0.3 kg at 6 m/s, 1 kg at 8 m/s, and 5 kg at 12 m/s.
5. The stage step, with the stub engine and with the real engine: a hit makes bone offsets and they return to zero; a calm character has no offset; a second hit adds; a prop of 1000 kg at rest on a hand starts nothing for 600 ticks; a hand that strikes a prop at rest starts nothing; a prop of 1000 kg at 30 m/s gives no reset; a run of 18000 ticks with a launch each 120 ticks stays finite with 0 resets (R6 to R19, R27, R28). Done on 2026-12-23. The numbers are in "Check through the stage". The mass scale of R5 (V11) came from this check on the same date, with tests at the WASM boundary and through the session API: a prop does not push a dynamic character body; a second hit adds what a first hit gives; the Reaction setting scales it; a box of 3 kg stays on a hand through a reaction; a hand in a reaction pushes a ball.
6. The session checks of R21 and R29. Done on 2026-12-23, in the same test file.
7. The Reaction field and its UI check (R20). The field and its unit tests were done on 2026-12-23. The UI check in the running app was done on Windows (the second and the third pass of `docs/evaluation/rigid-body-physics/slice-5/ui-check-windows.md`). The UI check on macOS is open.
8. Tuning on Catboy, the gate, and the documents (R22 to R26). State on 2026-12-23: the live runs on Catboy are done on macOS at `ef80ae47`, without OBS, because the lid of the Mac was closed. The numbers, the videos, and the limits are in [the evidence](../../docs/evaluation/rigid-body-physics.md#slice-5-hit-reaction). No constant of the tuning changed. The look decision of R24 came later (see the end of this paragraph). One run gave a correction: with a tracked character whose shoulders turned fast, the arms went to their limit of R13, because the joints kept the anchors of the hit. The anchor rule of V4 and R8 corrects that (`54600910`). The live runs of items 1 to 4 and the tracked runs then ran again on macOS with a release bundle of that commit, and the evidence has them in "After the anchor change". Release bundles of the two codes, run in turn, gave equal stage times. With 16 props the stage time is above the two budget proposals in the conditions of those runs (other work on the Mac, the lid closed); the budgets stay proposals (R26). The gate passed on 2026-12-23 (R23). The OBS parts of items 1 to 4, and "the editor minimized" of item 3, then ran on macOS in OBS with its Metal renderer, with `1c7bf3fd` ("OBS on macOS, new code" in the evidence). In the 5-minute run of that pass, the session stopped answering for about 2.5 s and 2 launch calls failed. The owner decided on the clips of the OBS recordings that the turn is visible and has no jump (R24), and accepted item 3 as stable; [issue #379](https://github.com/danirukun/opensekai/issues/379) tracks the stop. With the window minimized on Windows, the session kept its rate and each of 300 reactions ran (no renderer drew the frames). In 2 later passes with OBS in the Windows VM as the renderer, the pictures and a local recording of OBS showed a reaction with the window visible and minimized; these are related results, because R23 names OBS on macOS. On macOS, with the app hidden, each of 90 reactions ran, with each of the two codes. The frame values of item 2 are from the frame tap, which is a renderer client of the output, because no MCP tool gives the bone offsets of a frame. The case of R28 with a prop of 3 kg at rest on a hand did not run live: such a box does not rest on the hand body of Catboy. `ARCHITECTURE.md` has the reaction (R22). The documents are done: the Reaction setting in `docs/handbook/characters.md` (R22), and the gate result in the design ("Limits of the reaction in spec 1" and "Unknown") and in the parity checklist (R26). The cases of R17 and of R28 with a prop of 1000 kg then ran in the running app on macOS with the new code ("Edge cases in the running app, new code" in the evidence): each result agrees with its requirement. That run also showed that the size of the reaction changes with the scale of the character (a ball of 1 kg: neck 30° at scale 0.5 and 4.1° at scale 1.5; a ball of 10 kg at scale 1.5: 15.2°), for which this contract has no rule; the stage proof above has one value at scale 1.3. After the live runs, a release bundle on macOS and the running app on Windows gave the offsets of the debug build for a launch at the head (in 2 of the 11 launches of the release bundle, no frame had the tick of the largest offset); both are in the evidence.

## N — Norms

- Unit tests for the spring (it reaches a target at rest without overshoot above a stated tolerance; it follows a target with constant velocity with no steady error), the offset formula (fixed poses, with bones that have no body in the chain; error below 0.001°; and the `skeletonOf` proof of R13 on a VRM 0 rig and a VRM 1 rig), the angle limit (the axis stays), the weight, the limit of the change in one tick, the trigger rule (each side of each threshold, and the 0.2 s rule), the maximum and the parts of the impulse, and each state change of R7, R10, and R14 to R17.
- Integration tests at the WASM boundary and at the session API boundary. Each test states its boundary. Fixed inputs and injected time.
- OBS evidence for the gate. A person decides the look (R24).
- Functional TypeScript and plain data. No new dependency. Long prose is Simplified Technical English.

## S — Safeguards

- Do not write product code for the reaction before R4 is done.
- Do not use a joint motor or a member of Rapier that is not public API. The pose spring sets velocities.
- Do not give a character body a dominance group of the engine. A body with a dominance group does not push a prop ("Check of the mass scale").
- Do not put a Rapier type in the engine interface. Do not import Rapier outside `rapier-engine.ts`.
- Do not send a velocity, a contact, or a body state in a frame. The reaction goes out only in `boneOffsets`.
- Do not change a renderer source file, a relay message, `guestPoseOf`, or `vmcSendPose`.
- Do not give a calm character a dynamic body, a joint, or an offset.
- Do not change the tracked pose, the saved scene, an override, or the revision.
- Do not claim the reaction as done before the gate passes. Do not change the parity status before the evidence exists.
- Do not start a live stream for the gate. Local recording in OBS is permitted.
- Do not write a cost, OBS, or look result that was not measured.
