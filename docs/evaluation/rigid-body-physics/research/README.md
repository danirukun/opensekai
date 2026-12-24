# Rigid body physics research

These scripts supply the measurements in the [physical props design](../../../superpowers/specs/2026-12-22-physical-props-design.md) and in [ADR 0003](../../../adr/0003-rigid-body-physics-in-the-session.md). They are research tools, not product code. [results.txt](results.txt) has the raw output.

## Setup

- Machine: Apple M3 Pro, macOS 27.2.1.
- Engines: Node v26.15.1 (V8) and the macOS `jsc` shell (JavaScriptCore).
- Library: `@dimforge/rapier3d-compat` 0.21.0 (Rapier, WASM inside the package). esbuild 0.28.2 makes one file for the JavaScriptCore run. The repository does not have these packages. Install them in a folder outside the repository and put a `node_modules` symlink next to these files.
- Date of the recorded run: 2026-12-22. The scripts are from 2026-12-06. `switch.mjs` and its part of the results are from 2026-12-23.
- Model: a synthetic humanoid of 17 capsules (hips, spine, chest, neck, head, 2 arms of 3 parts, 2 legs of 3 parts), about 1.7 m tall, density 1000 kg/m³. The head is 4.82 kg. The scripts use no avatar file.

## Scripts

| Script | Measurement |
| --- | --- |
| `bench.mjs` | Time of one 60 Hz tick for 2 to 96 characters in 3 models: `kinematic` (bodies follow a pose), `pinned` (hips kinematic, 16 dynamic bodies with joint motors), `free` (17 dynamic bodies with joint motors). One ball for each character hits the chest again and again. The time includes the pose write, the step, and the read of each body |
| `jsc-main.mjs`, `jsc-shims.js` | The same measurement in the JavaScriptCore shell |
| `fidelity.mjs` | How well a `pinned` character with joint motors follows a moving pose: RMS error, lag, and head height |
| `reaction.mjs` | The hit reaction model of the design: a pose spring on the velocity of each upper-body body, no joint motor, no gravity on these bodies. Follow error with no hit, then head deflection and recovery time after a ball hits the head |
| `switch.mjs` | The start of a reaction at the contact: kinematic bodies become dynamic after the step with the hit. Contact data, the trigger rule, the size and the end of the reaction, and the step time |
| `jsc-switch.mjs` | The step time part of `switch.mjs` in the JavaScriptCore shell |
| `run.sh` | Runs all of the above in sequence |
| `offset-check.mjs` | A check of the reaction offset formula of the design with 200 random poses. It needs no package. Run it with `node offset-check.mjs`. The poses change in each run. Two runs on 2026-12-22 gave a worst error of 1.9e-5° and 1.7e-5° |

## Notes on the results

- The machine had other work during the recorded run (load averages near 9). The first run, on 2026-12-06, gave step times 19% to 46% lower (for example 0.92 ms for 96 kinematic characters in JavaScriptCore). The raw output of that run was not kept, and the cause of the difference was not isolated. Use the recorded values as an upper estimate for this machine.
- The first row of a process includes warm-up of the WASM code. The `kinematic` row for 2 characters in V8 shows this (0.14 ms with 1 step, 0.045 ms with 2 steps).
- `headMinM` and `headMaxM` are the head heights at the end of the run. The rest height is 1.57 m. A value near 0.5 m means that the `pinned` character hangs from its hips. A value near 0.1 m means that the `free` character is on the floor.
- A joint from `JointData.spherical` reports `type()` 6 (Generic) in the 0.21.0 JS package, so the motor methods of the typed class are not available. The scripts call `joint.rawSet.jointConfigureMotorPosition` and `joint.rawSet.jointConfigureMotor`, which are not public API.
- In `reaction.mjs` the upper-body bodies are dynamic before the ball arrives. The design starts a reaction from kinematic bodies at the moment of the contact. `switch.mjs` measures that start.
- No script ran in the WebView worker of the app. That cost is unknown.

## Reaction that starts at the contact (`switch.mjs`)

`switch.mjs` is the spike of operation 1 in the [hit reaction contract](../../../../spdd/prompt/2026-12-23-physics-5-hit-reaction.md). The values below are from the run of 2026-12-23.

### What the script does

- All 17 bodies are kinematic and follow a tracked pose: no motion, 0.5 Hz, or 2 Hz. In a moving pose, each upper-body joint turns ±0.25 rad, so the head swings approximately ±57°.
- A ball (radius 0.1 m, restitution 0.3; 0.3 kg, 1 kg, or 5 kg; 6 m/s to 12 m/s) hits the head. One part of the run hits a hand. The character bodies collide only with the ball.
- After the step with the hit, the script reads the contact with `world.contactPair`. It makes the 10 upper-body bodies dynamic with `setBodyType`, sets their gravity scale to 0, connects each body to its parent with a spherical joint, and gives each body its tracked velocity. Then it applies the impulse at the contact point.
- Before each step, the pose spring (`wn` 20 rad/s) changes the velocity of each dynamic body. After each step, the script calculates the bone offsets with the formula of the design.
- The reaction ends with the end rule (each body within 1° and 1 cm of its target for 10 ticks) or with a time limit. Then the weight goes to 0 in 0.2 s, and the bodies become kinematic again.

### Results

- **Impulse.** Against a kinematic body, the manifold impulse (the sum of `contactImpulse`), the momentum change of the ball, and the force event multiplied by the step time agree within 0.1%. For a body that does not move, the value is `m · 1.3 · v` (7.8 N·s for 1 kg at 6 m/s).
- **Normal and point.** `manifold.normal()` has the same value for each order of the arguments of `contactPair`. In the 2 cases of the script, it points from the collider that was made first to the other collider, and `flipped ? −normal : normal` points from the first argument to the second argument. `solverContactPoint(0)` is a world point on the surface. The force event gives no point.
- **Trigger rule.** A ball of 1 kg, 10 kg, or 1000 kg at rest on a hand has an impulse of `m · g · dt` in each step and no velocity toward the body. The rule passes in 0 of 600 steps. A hand that moves at 2 m/s into a ball at rest gives 2.6 N·s (1 kg) or 2600 N·s (1000 kg). The rule does not pass, because the ball had no velocity. One launch gives 2 or 3 steps with a contact, and the rule passes in 1 of them. In the long runs with 2 Hz, 13 to 33 of 140 launches gave more than 1 hit.
- **Switch.** The change to dynamic bodies with no impulse changes each offset by 0.1° or less in one tick for no motion and for 0.5 Hz, and by 1° or less for 2 Hz. Each run stays finite. This includes 9 runs of 18000 ticks with 140 launches.
- **Reaction with the contract values** (gain 4, maximum 40 N·s). The default ball (1 kg at 8 m/s) gets the maximum. The neck offset goes to 28° and the head moves 5.2 cm. 27.4° of the offset occurs in one tick. A ball that is thrown at a hand (0.28 kg) touches the lower arm and the hand in the same step. The script adds the 2 impulses and applies the sum to the body with the larger impulse. The hand then moves 34.6 cm in one tick.
- **Order of the impulse and the pose spring.** In the order of the contract, the pose spring acts on the new velocity before the body moves. It removes `2 · wn · dt` = 67% of that velocity. With a maximum velocity change of 2 m/s on the hit body, the neck offset is 8.6° in that order. It is 22.6° when the impulse goes in after the pose spring.
- **Softer start.** The script applies a maximum velocity change of 2 m/s in 4 equal parts, one for each tick, after the pose spring. The neck offset is then 20.6°, the head moves 3.5 cm, and the largest change in one tick is 6.3°. On a hand, the values are 26.9° and 7.6°. With 8 parts and 1 m/s, they are 9° and 1.6°. These values are for a character that does not move. With the 0.5 Hz pose, the largest change in one tick is 8.2°. In the runs of 18000 ticks, it is 11.1° with 0.5 Hz and 21.7° with 2 Hz. The cause of the larger values was not isolated.
- **End.** The effect of one hit is less than 1° after 0.07 s to 0.38 s. With no motion, the end rule passes 0.27 s to 0.5 s after a hit on the head. With 0.5 Hz, it passes after 0.55 s to 1.35 s. With 2 Hz, it does not pass, because the bodies follow that motion with an error of approximately 10°. The limit of 3 s then ends the reaction, the largest offset is 3° to 3.8° at that time, and the fade changes an offset by 0.8° in one tick.
- **Time limit.** With one launch each 2.1 s and the limit of 3 s, the 2 Hz character has one reaction that does not end in 5 minutes. With a limit of 0.5 s, each character is calm for approximately 65% of the time.
- **Step time** for 2 characters that react: mean 0.073 ms in V8 and 0.118 ms in JavaScriptCore. For 2 calm characters: 0.022 ms and 0.036 ms.

### Limits

- The humanoid is synthetic. It has no shoulder bones, and each bone has a body.
- The ball comes from the front, and a launched ball has a gravity scale of 0.
- The 2 Hz pose is an extreme case. The head turns at a maximum of 720° in one second.
- The machine had other work during the run (load averages near 8). Use the step times as an upper estimate.
- The script shows no picture. It is unknown if the reaction looks correct on an avatar.
