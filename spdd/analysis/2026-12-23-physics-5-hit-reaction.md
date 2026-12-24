# Analysis: Hit reaction, with its gate

Date: 2026-12-23. Scope: slice 5 of the physical props design, issue #15 (CHR-09). Contract: [hit reaction](../prompt/2026-12-23-physics-5-hit-reaction.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md).

Revise when: slice 4 merges. The spike of operation 1 ran on 2026-12-23. Its result is in "Spike result" below and in the contract. The text above that section is the analysis from before the spike; where they differ, the spike result applies.

## Request

A character reacts when a prop hits it. A ball that hits the head turns the head and the upper body. The pose then goes back to the tracked pose, with no visible jump. The reaction is a layer on top of the tracked pose: the renderer, the VMC sender, and the guest pose get it through the bone offsets, with no change to them.

The reaction is a candidate until it passes a gate on Catboy in OBS. The slice starts with a spike, because one part of the design has no measurement: the bodies of a calm character are kinematic, and they become dynamic at the contact.

## Sources

| Source | What it gives | Status |
| --- | --- | --- |
| [Physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md) | The phases of the reaction, the offset formula, the limits, the gate, the fallback | Approved by the owner on 2026-12-23 |
| [Research](../../docs/evaluation/rigid-body-physics/research/README.md) | The pose spring and its follow error; the deflection and the recovery time for 4 hits; the check of the offset formula; the cost of dynamic bodies | Measured on 2026-12-06 and 2026-12-22. In each script, the bodies were dynamic before the hit |
| [Slice 2 contract](../prompt/2026-12-23-physics-2-props-and-floor.md) | The engine interface with the 4 members that this slice implements; the probe field `reacting` | Contract written |
| [Slice 3 contract](../prompt/2026-12-23-physics-3-character-bodies.md) | The bodies, their masses, the teleport rule | Contract written |
| [Slice 4 contract](../prompt/2026-12-23-physics-4-launch-prop-and-inspector.md) | Launch Prop for the gate; the Physics section of a character | Contract written |
| Rapier 0.21.0 type declarations | A contact manifold gives a normal, solver contact points, and a contact impulse. A contact force event gives no contact point | Read on 2026-12-23. The values against a kinematic body are not measured |

## Current state

- After slice 3, the bodies of a character are kinematic and follow the skeleton. A prop bounces off them. The pose does not change.
- After slice 4, a graph can launch a prop at the head, the chest, or the hips.
- The stage runs after `composeBoneOffsets`. The poses that leave the stage go into the frame and into `advanceSpringResets`. `guestPoseOf` and `vmcSendPose` read the poses of a frame, so they get what the stage writes.
- `previousPoses` is set before the stage. A Blueprint node that reads a pose reads it without the reaction.
- The pose spring of the research acts on the velocity of a body: `dw = (wn² · rotation error + 2 · wn · (tracked angular velocity − w)) · dt`, and the same for the linear velocity. With `wn` 20 rad/s it follows a 0.5 Hz motion within 1.0° to 2.6° RMS, and a 2 Hz motion within 3.2° to 8.2° RMS.
- Research hits with `wn` 20: a 0.3 kg prop at 6 m/s turns the head 2.8° to 3.5°; a 5 kg prop at 6 m/s turns it 16.8° and it is back after 0.53 s; at 12 m/s, 45.5° and 0.57 s.
- A spherical joint has no typed motor in the JavaScript API of Rapier. The pose spring needs no motor.

## Decisions

### Owner (2026-12-06 and 2026-12-23)

The design applies: approach 1 (kinematic bodies, a reaction on a hit); only the upper body reacts; the reaction goes out through bone offsets and thus through the guest pose (rule O5 b); the gate has 4 items with a 5-minute run; the fallback is dynamic bodies before the contact, then approach 2.

### Integrator (2026-12-23)

1. **Operation 1 is a spike in the research folder.** It needs no product code and can run while slice 1 is in work. It measures the switch at the contact. The contract is revised with its result before the plan of this slice is written.
2. **The contact point and the normal come from the contact manifold.** The contact force event of Rapier has no point. The source of the impulse is a candidate: the manifold value first, and the momentum change of the prop in the step as the fallback. The spike selects.
3. **The reaction logic is pure.** The states, the spring, the offset formula, the limit, and the weight are functions without the engine. The stage connects them to the engine.
4. **One weight replaces the separate fade.** Each character has a weight from 0 to 1 that scales the offset angles. It goes up and down at one rate. A hit during the fade thus makes no jump.
5. **The bodies stay dynamic during the fade.** They become kinematic when the weight is 0.
6. **The impulse scale for Reaction 1 is a gain constant.** The design leaves this scale to the builder. In the research, a 0.3 kg prop gave the same peak (2.8° to 3.5°) at 6 m/s and at 12 m/s, so the research cannot separate a light hit from the follow error. The gain aims to make the default prop visible. The Reaction setting of the character multiplies it.
7. **The Reaction field of the Inspector comes with this slice** (slice 4, decision 1).
8. **The slice does not merge while the gate fails,** unless the owner accepts the result.
9. **A hit needs speed, and the impulse has a maximum.** A prop at rest on a body has a contact impulse of `mass · g / 60` in each step: 0.16 N·s for 1 kg, and above the 0.5 N·s threshold from 3 kg. With the impulse threshold only, a heavy prop on a hand restarts the reaction in each step, without end. The stage thus also needs a speed of the prop toward the body. The mass of a prop goes to 1000 kg and the launch speed to 30 m/s, so the applied impulse has a maximum.

### Interpretations (reversible)

| Item | Chosen meaning | Alternative |
| --- | --- | --- |
| Which contacts start a reaction | A Dynamic prop on the spine, chest, neck, head, arm, or hand body | Each body, with the legs |
| A world reset, a teleport, a model change, Collide off, or a hidden character during a reaction | The character is calm at once, with no fade | A fade without bodies |
| Reaction set to 0 during a reaction | The reaction ends as the time limit ends it | Calm at once |
| The joint anchors | They follow the target skeleton in each tick, so a shoulder or an upper chest that moves after the hit moves the arm or the neck with it | Set one time at the start of a reaction (the first code; it put the arms at their limit when the shoulders turned fast) |
| The time limit | It counts from the last hit that passed the trigger rule | It counts from the first hit |
| `reacting` in the probe | The characters whose weight is above 0 | Only the characters before the fade |
| A tracked limb that strikes a prop at rest | No reaction. Only the velocity of the prop counts. The limb pushes the prop, as in slice 3 | A reaction from the relative speed, so a hand recoils when it hits a heavy prop |

## Cost

- Research, JavaScriptCore shell, 2 characters with kinematic hips and 16 dynamic bodies each on spherical joints with motors, 1 step: 0.13 ms mean. A reaction has fewer dynamic bodies (10 for each character) and no motors.
- The spring and the offsets are about 20 quaternion operations for each body in each step. Not measured.
- The cost in the WebView worker with 2 characters that react is unknown. Gate item 4 measures it.

## Risks

- **The start at the contact.** In the first step, the prop bounces off a kinematic body. The bodies become dynamic after that step, and the stage applies the impulse. No script measured this. The spike measures it first.
- **The impulse against a kinematic body.** The manifold impulse can be zero or of a different size against a kinematic body. The fallback (the momentum change of the prop) needs only velocities.
- **The end rule.** The follow error of the spring on a character that moves is above the 1° of the end rule. The 3 s limit then ends each reaction, and the character shows the follow error for 3 s. The candidate fix is a weight that decreases with time after the hit. The spike and gate item 2 measure this.
- **A second contact.** After the bodies become dynamic, the prop can touch a body again and add a second impulse. The spike counts the contacts of one launch.
- **A contact that is not a hit.** A prop at rest on a body, and a limb that strikes a prop, both give contact impulses. The trigger rule must reject them. The spike prints both cases, and the contract changes if the rule fails.
- **Shoulders.** The upper arm joins the chest body, and the shoulder bone between them has no body. A shoulder that moves during a reaction moves the tracked place of the arm away from the joint. The research humanoid has no shoulder bones. The check on Catboy records the error.
- **The angle limit.** With a strong hit, the shown pose and the bodies differ. A prop can then seem to touch nothing.
- **Blueprint reads.** A node that reads a pose gets the pose without the reaction.

## Spike result (2026-12-23)

`switch.mjs` in the research folder measured the start of a reaction at the contact. The raw output is in `results.txt` of that folder.

- The start at the contact is usable and stable. The fallback of the design (dynamic bodies before the contact) is not necessary for the start.
- The manifold impulse against a kinematic body is correct: it agrees with the momentum change of the prop within 0.1%.
- The trigger rule with the speed of the prop rejects a prop at rest and a limb strike.
- The first impulse rule was too strong and in the wrong order. The maximum is now a velocity change of the hit body (2 m/s), applied in 4 parts after the pose spring. On a character at rest this gives a neck offset of 20.6° with 6.3° as the largest change in one tick.
- The effect of one hit is gone after 0.07 s to 0.38 s. The time limit of the design (3 s) keeps a character that moves on the spring for no reason, so the limit is now 0.5 s. The gate of the design asks for a pose that is back on tracking within 1 s, which a limit of 3 s cannot give on a character that moves.
- On a character that moves, the largest change of an offset in one tick was higher (8.2° at 0.5 Hz, up to 21.7° in long runs at 2 Hz), and the cause is not isolated. Two rules limit this: one prop gives one hit on a character in 0.2 s, and the shown offset changes by 8° at most in one tick.
- The cost with 2 characters that react is 0.07 ms to 0.12 ms for a step in the two shells. The cost in the WebView worker is unknown.

## Out of scope

- A reaction of the hips and the legs, balance, a step, or a fall. A character that stays physical with no tracking (spec 2 and later).
- A push from a kinematic limb is already in slice 3. A reaction from a Fixed prop or from a character is not in this design.
- A prediction of a hit, except as the fallback when the gate fails, after a contract change.
- A change to the renderer, to the relay protocol, or to the VMC sender.
- Windows beyond the build. Remote clients.
