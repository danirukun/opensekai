# Rigid body physics research

These scripts supply the measurements in the [physical props design](../../../superpowers/specs/2026-12-22-physical-props-design.md) and in [ADR 0003](../../../adr/0003-rigid-body-physics-in-the-session.md). They are research tools, not product code. [results.txt](results.txt) has the raw output.

## Setup

- Machine: Apple M3 Pro, macOS 27.2.1.
- Engines: Node v26.15.1 (V8) and the macOS `jsc` shell (JavaScriptCore).
- Library: `@dimforge/rapier3d-compat` 0.21.0 (Rapier, WASM inside the package). esbuild 0.28.2 makes one file for the JavaScriptCore run. The repository does not have these packages. Install them in a folder outside the repository and put a `node_modules` symlink next to these files.
- Date of the recorded run: 2026-12-22. The scripts are from 2026-12-06.
- Model: a synthetic humanoid of 17 capsules (hips, spine, chest, neck, head, 2 arms of 3 parts, 2 legs of 3 parts), about 1.7 m tall, density 1000 kg/m³. The head is 4.82 kg. The scripts use no avatar file.

## Scripts

| Script | Measurement |
| --- | --- |
| `bench.mjs` | Time of one 60 Hz tick for 2 to 96 characters in 3 models: `kinematic` (bodies follow a pose), `pinned` (hips kinematic, 16 dynamic bodies with joint motors), `free` (17 dynamic bodies with joint motors). One ball for each character hits the chest again and again. The time includes the pose write, the step, and the read of each body |
| `jsc-main.mjs`, `jsc-shims.js` | The same measurement in the JavaScriptCore shell |
| `fidelity.mjs` | How well a `pinned` character with joint motors follows a moving pose: RMS error, lag, and head height |
| `reaction.mjs` | The hit reaction model of the design: a pose spring on the velocity of each upper-body body, no joint motor, no gravity on these bodies. Follow error with no hit, then head deflection and recovery time after a ball hits the head |
| `run.sh` | Runs all of the above in sequence |
| `offset-check.mjs` | A check of the reaction offset formula of the design with 200 random poses. It needs no package. Run it with `node offset-check.mjs`. The poses change in each run. Two runs on 2026-12-22 gave a worst error of 1.9e-5° and 1.7e-5° |

## Notes on the results

- The machine had other work during the recorded run (load averages near 9). The first run, on 2026-12-06, gave step times 19% to 46% lower (for example 0.92 ms for 96 kinematic characters in JavaScriptCore). The raw output of that run was not kept, and the cause of the difference was not isolated. Use the recorded values as an upper estimate for this machine.
- The first row of a process includes warm-up of the WASM code. The `kinematic` row for 2 characters in V8 shows this (0.14 ms with 1 step, 0.045 ms with 2 steps).
- `headMinM` and `headMaxM` are the head heights at the end of the run. The rest height is 1.57 m. A value near 0.5 m means that the `pinned` character hangs from its hips. A value near 0.1 m means that the `free` character is on the floor.
- A joint from `JointData.spherical` reports `type()` 6 (Generic) in the 0.21.0 JS package, so the motor methods of the typed class are not available. The scripts call `joint.rawSet.jointConfigureMotorPosition` and `joint.rawSet.jointConfigureMotor`, which are not public API.
- In `reaction.mjs` the upper-body bodies are dynamic before the ball arrives. The design starts a reaction from kinematic bodies at the moment of the contact. No script measures that start.
- No script ran in the WebView worker of the app. That cost is unknown.
