# REASONS: Physics stage, physical props, and the floor

Date: 2026-12-23. Scope: slice 2 of the physical props design (#90 BP-10, first subset). Analysis: [physics stage](../analysis/2026-12-23-physics-2-props-and-floor.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Decision record: [ADR 0003](../../docs/adr/0003-rigid-body-physics-in-the-session.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md). Needs: [slice 1](2026-12-23-physics-1-session-skeleton.md) (`bounds`).

The owner approved the design on 2026-12-23. D1 to D9 are integrator decisions of the analysis; the owner can change each one in review. V1 to V12 are reversible choices of this contract. V7 to V10 came with the build. V11 and V12, and the last sentences of R13, R16, R19, and R22, came from an independent review of the stage on 2026-12-23; their code comes with the stage changes of slice 4.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | The stage has the states `off`, `loading`, `ready`, `failed`, `stopped`. A frame passes unchanged in each state except `ready` | A blocking load in `advance()` |
| D2 | The stage loads the engine file with a dynamic import, and the engine file loads Rapier | Rapier in the main worker bundle |
| D3 | The engine interface is plain data. It declares the members that slice 5 implements (R23); no other slice changes it | Rapier types in the stage |
| D4 | The prop `physics` group has 5 required fields. No group means Off | Optional fields with defaults |
| D5 | The shape comes from `bounds` and the entity scale by the rules R9 | A shape editor |
| D6 | The bounce of a contact is the larger value of the two bodies. Friction is the mean | The engine default for both |
| D7 | A kinematic target moves in equal parts over the steps of a frame | A jump in the first step |
| D8 | The probe schema is final in this slice | A schema change in slices 3 and 5 |
| D9 | The stage is tested with a stub engine. The engine is tested with the real Rapier WASM in Node | A mock of Rapier |

### Interpretations (reversible)

| # | Chosen | Alternative |
| --- | --- | --- |
| V1 | A tween on a Dynamic prop moves the body with zero velocity in each tick (R13) | The tween is ignored |
| V2 | A model change makes the body again at the input transform (R12) | The body keeps its motion |
| V3 | `mass` of a Fixed prop is kept and not used (R1) | The field is forbidden |
| V4 | A physical prop without bounds has no body, with a reason (R8) | A unit box |
| V5 | A sphere and a capsule stay a sphere and a capsule under a scale that is not uniform (R9) | An error |
| V6 | A second frame in the same tick makes no step (R14) | One step for each frame |
| V7 | A scene replace clears the one stage of the session. The engine stays loaded, and `failed` stays (R21) | A new stage that loads the engine again |
| V8 | `loadMs` is null after a load that failed (R18) | The time to the failure |
| V9 | The floor is a thick box with its top at height 0 (R16). The engine package has no half-space shape | A half-space |
| V10 | A prop body loses a part of its spin in each second (`PROP_ANGULAR_DAMPING`, R16). The engine has no rolling resistance, and a ball that rolled did not stop. The value is a first selection; the owner has not reviewed it | No spin loss; a `physics` field for each prop |
| V11 | A Fixed prop that moves more than the teleport limits in one frame, and each kinematic body in a frame that drops ticks, goes to its place without velocity (R13). Review of 2026-12-23: a shelf that one patch raised by 0.1 m threw the crate on it at 6 m/s, and a frame that was 30 ticks late made a shelf at 0.5 m/s throw its crate 0.53 m up. The owner has not reviewed this rule (design call C23) | Each move is a sweep with the speed of the move |
| V12 | The engine wakes each dynamic body after a body was made, a body was put at a place, or a kinematic body got a new target (R16). Review of 2026-12-23: a crate at rest stayed inside a Fixed prop that arrived in one step | No dynamic body sleeps |

## Constants

| Name | Value | Use |
| --- | --- | --- |
| `LIMITS.physicalProps` | 16 | The largest number of `mesh` entities with a `physics` group in a scene |
| `PHYSICS_STEP_SECONDS` | 1/60 | The fixed step |
| `PHYSICS_MAX_STEPS` | 4 | The largest number of steps in one frame |
| `PHYSICS_GRAVITY` | 9.81 m/s², down | The gravity of the world |
| `PHYSICS_MIN_HALF_EXTENT` | 0.005 m | The smallest half size of a shape |
| `PROP_ANGULAR_DAMPING` | 1 per second | The spin loss of a prop body (V10) |
| `PHYSICS_RANGE` | 100 m | A Dynamic prop farther from the scene origin returns to its input transform |
| `PHYSICS_RESET_LIMIT` | 3 resets in 10 s | More resets stop the stage |
| `FLOOR_FRICTION`, `FLOOR_BOUNCE` | 0.8, 0 | The floor surface |
| `mass` | 0.01 to 1000 kg, default 1 | The mass of a Dynamic prop |
| `bounce` | 0 to 1, default 0.3 | The restitution of a prop |
| `friction` | 0 to 2, default 0.5 | The friction of a prop |
| `reaction` | 0 to 2, default 1 | The reaction strength of a character (used in slice 5) |
| Probe window | 60 frames | The frames for the mean and the maximum of the stage time |

## R — Requirements

### Schema

R1. `MeshPhysicsSchema` is a strict object `{ body: 'dynamic' | 'fixed', shape: 'box' | 'sphere' | 'capsule', mass, bounce, friction }` with the ranges of "Constants". A `mesh` entity gets `physics?: MeshPhysics`. The patch operation is `{ kind: 'setMeshPhysics', entityId, physics: MeshPhysics | null }`; `null` removes the group. It fails with `INVALID_INPUT` for an entity that is not a prop.

R2. `AvatarPhysicsSchema` is a strict object `{ collide: boolean, reaction: number }`. An `avatar` entity gets `physics?: AvatarPhysics`. The patch operation is `{ kind: 'setAvatarPhysics', entityId, physics: AvatarPhysics | null }`. It fails with `INVALID_INPUT` for an entity that is not an avatar. In this slice the group is stored and has no effect.

R3. A scene with more than `LIMITS.physicalProps` props that have a `physics` group is invalid. A patch that makes one fails with `INVALID_INPUT` and the message "Too many physical props". The message is the constant `PHYSICAL_PROPS_MESSAGE`. The Rust scene check gives the same message. A prop without a group and a character group do not count.

R4. `physicsProbe` is a session method. Its parameters are a strict empty object. Its result is a strict object:
- `engine`: `off`, `loading`, `ready`, `failed`, or `stopped`;
- `error`: a string of at most 512 characters, or null;
- `loadMs`: the time of the engine load, or null when no load ended;
- `props`: the number of prop bodies, 0 to 16;
- `characterBodies`: the number of character bodies, 0 to 34 (0 in this slice);
- `reacting`: at most 2 avatar IDs, each one time (empty in this slice);
- `steps`: the steps of the last frame, 0 to 4;
- `stageMs`: `{ mean, max }` over the probe window, or null when the stage made no frame;
- `resets`: the number of world resets since the stage was made;
- `skipped`: at most 64 entries `{ entityId, reason }`, with `reason` one of `noModel`, `noBounds`, `noRig`, `noModelPositions`, `rawBones`.

Each count is an integer that is not negative. `resets` is at most the largest safe integer (2^53 - 1). Each time is a finite number of milliseconds that is not negative. The length of `error` is counted in UTF-16 code units in TypeScript and in Rust. `error`, `loadMs`, and `stageMs` are always in the result, as a value or as null.

R5. TypeScript (zod) and Rust accept and reject the same shapes, with shared vectors in `fixtures/protocol/physics.json`: each group, each patch operation with a value and with `null`, the limit (16 accepted, 17 rejected), each range limit, an unknown field, and the probe result (valid; an unknown `engine`; 3 `reacting` entries; a duplicate ID; an unknown `reason`). Rust omits a missing group. A scene without a group is the same on the wire and on disk as before. The `physics` field of an entity is a group or is absent; `null` is invalid there. The `physics` field of the two patch operations is always present, as a group or as null. The file also has vectors for full entities, for the probe parameters, and for each limit of the probe counts.

R6. The two patch operations change the saved scene and the revision as each other patch does. They touch no override key, and they are not live operations.

### Body plan

R7. `planBodies(scene, record)` is a pure function. It gives the bodies of the evaluated scene and the entities that it skipped. In this slice it plans props only. For a prop with a `physics` group, the body has the class `prop`, the kind (`dynamic`, or `kinematic` for a Fixed prop), the shape (R9), `mass`, `bounce`, `friction`, the spin loss `angularDamping` (`PROP_ANGULAR_DAMPING`), and the input transform. The second class is `character`; slice 3 makes the first body of that class. Each body has an ID that occurs one time in the plan; the body of a prop has the ID of its entity. A shape is a `box` (half extents), a `sphere` (radius), or a `capsule` (radius and half height, along the Y axis of the shape). `offset` and `orientation` give the centre and the rotation of the shape in the frame of the body. The input rotation is a unit quaternion. `bodyKey` gives each field of a body except the input transform; a body is made again when its key changes (R12).

R8. A prop with a `physics` group and no bounds gets no body. The reason is `noModel` for an `asset` source without an asset or without a record, and `noBounds` for a record without `bounds`. A `box` source has the bounds −0.5 to 0.5 on each axis.

R9. With the bounds `min` and `max`, the absolute entity scale `s`, the extents `e = (max − min) ⊙ s`, and the centre `c = ((min + max) / 2) ⊙ s`:
- `box`: half extents `e / 2`;
- `sphere`: radius `max(e) / 2`;
- `capsule`: its axis is the longest extent; its radius is half of the larger of the other two extents; its half height is half of the longest extent minus the radius, and 0 at least;
- the shape sits at the offset `c` from the entity origin, turned with the entity;
- each half extent and each radius is `PHYSICS_MIN_HALF_EXTENT` at least.

R10. The visibility of a prop does not change the plan. A hidden physical prop has a body. (A hidden character has no bodies: slice 3.)

### Stage

R11. The stage runs in `advance()` after `composeBoneOffsets` and before `advanceSpringResets`. Its input is the evaluated scene, the poses, the tick, and the scene revision. Its output is a scene and poses for the frame and for `advanceSpringResets`. In this slice it changes only the position and the rotation of Dynamic props in the scene. It never changes the saved scene, the overrides, or the revision.

R12. In the state `ready`, the stage makes the world equal to the plan in each frame: a new body for a new entry, no body for a removed entry, and a new body at the input transform for an entry whose kind, shape, mass, bounce, or friction changed.

R13. The input transform of a Dynamic prop is its start place. The stage keeps the last input transform of each Dynamic prop. When the input changes, the body goes to the new input with zero linear and angular velocity. A Fixed prop is a kinematic body: its target is its input transform in each frame (D7), so a Fixed prop that moves pushes Dynamic props. In a frame that makes no step, a new target waits for the next frame. Two cases have no sweep (V11): a Fixed prop whose input moves more than `TELEPORT_LIMITS` (`spring-resets.ts`: 0.1 m or 30°) in one frame, and each kinematic body in a frame in which more ticks passed than `PHYSICS_MAX_STEPS`. In these cases the stage puts the body at its new place (`place`), so the move gives no velocity to a Dynamic prop. A Dynamic prop that is then inside the body is pushed out by the engine.

R14. Steps: the stage makes `min(tick − last tick, PHYSICS_MAX_STEPS)` steps of `PHYSICS_STEP_SECONDS`. The first frame in the state `ready` makes 1 step. A frame in the same tick makes no step. The stage drops the ticks above the maximum.

R15. After the steps, each Dynamic prop in the output scene has the position and the rotation of its body. The scale and each other field do not change. A Fixed prop keeps its input transform.

R16. The world has gravity `PHYSICS_GRAVITY` and a floor: a fixed surface at height 0 with `FLOOR_FRICTION` and `FLOOR_BOUNCE`. The floor is a box 2 m thick and 2000 m wide (V9). Dynamic props have continuous collision detection, and the engine predicts the contact of a dynamic body 1 m ahead on its path, so a prop that lands does not go into the surface first. (Without the prediction, a crate of 40 cm went 7.8 cm into the floor at 5.9 m/s, in the engine test and in the app.) The bounce of a contact is the larger value of the two bodies, and the friction is the mean (D6). A dynamic body loses the part `angularDamping` of its spin in each second (V10), so a ball that rolls stops. In the engine test, a ball of radius 12.5 cm that rolls at 2 m/s stops after 5 m to 7.5 m; without the loss it is beyond 35 m after 20 s and does not slow down. (In the app, without the loss, a ball rolled 85 m from the scene origin.) A body at rest can sleep in the engine; a support that moves away or is removed wakes it. Limit: a contact is not fully rigid. In the engine test, a ball of radius 2 cm at 300 m/s goes about 6 cm into a surface, so it passes through a Fixed prop that is thinner. At 40 m/s the same ball stops on a Fixed prop 1 cm thick. A body at rest must not stay inside a body that arrived in one step: before a step, the engine wakes each dynamic body if, since the last step, a body was made, a body was put at a place, or a kinematic body got a target that is not its place (V12). Limit: a Dynamic prop whose input is below the floor falls, returns to its input at `PHYSICS_RANGE`, and falls again; this is not a reset.

### States and failures

R17. `off`: the plan has no body. The stage has no world and loads nothing. When the plan gets a body, the stage starts the load and goes to `loading`. When the plan loses its last body in `ready`, the stage frees the world and goes to `off`; the engine stays loaded. When the plan gets a body again, the stage makes a new world in the same frame and loads nothing.

R18. `loading`: the frame passes unchanged. When the load ends, the next frame builds the world from the plan and goes to `ready`; if the plan has no body then, the stage goes to `off`. When the load fails, the stage goes to `failed` with the error text, cut to the limit of R4 without half of a surrogate pair. `failed` stays until a new session, and `loadMs` stays null (V8).

R19. In `ready`, if a step throws, or a body has a position, a rotation, or a velocity that is not finite, the stage frees the world and counts one reset. The frame of that tick passes unchanged. The next frame builds a new world from the plan at the input transforms. More than `PHYSICS_RESET_LIMIT` puts the stage in `stopped`; the 10 s are session time (600 ticks). In `stopped`, the stage has no world, and `error` has the text of the last failure. `stopped` ends when the scene revision changes; the stage then builds a new world. A plan that loses its bodies does not end `stopped`: the state and the error text stay until the revision changes.

R20. A Dynamic prop farther than `PHYSICS_RANGE` from the scene origin goes to its input transform with zero velocity. This is not a reset.

R21. A new session makes a new stage in the state `off`. A scene replace clears the stage of the session: it frees the world, sets the counts and the times to zero, and goes to `off`, so the next scene starts at its saved places. The engine stays loaded with its load time, and `failed` stays (R18, V7).

R22. No failure of the stage stops a frame. An exception inside the stage is caught, logged one time for each scene, and counted as a reset (R19). A failure value that has no text form gives the error text "Unknown error"; the conversion to text cannot throw.

### Engine

R23. `physics/engine.ts` declares the interface in plain data: make a world (gravity, floor), set the bodies of the world from a list (each body has a class: a `character` body collides only with a dynamic `prop` body), put a body at a transform with zero velocity, set the target of a kinematic body, set the velocity of a body, make one step, read the transform, the velocity, and the mass of a body, and free the world. "Set the bodies" keeps a body whose key (R7) did not change, and makes each other body at the transform of its entry. It declares, for slice 5 and without an implementation in this slice: change the kind of a body with a gravity scale, set spherical joints, apply an impulse at a point, and read the contacts of the last step. A contact is plain data for one pair of a Dynamic prop and a character body: the two body IDs, a world point, a unit normal from the centre of the character body toward the prop, and the summed impulse of the pair in the step (the result of the slice 5 spike). The four members are `setKind`, `setJoints`, `applyImpulse`, and `contacts`; the Rapier engine of this slice throws for each of them. A change of the kind keeps the mass and the collision class of a body.

R24. `physics/rapier-engine.ts` is the only file that imports `@dimforge/rapier3d-compat`. It exports one asynchronous function that calls `init()` and returns an engine. The stage calls it through a dynamic import. The session entry and the worker entry have no static import path to this file.

R25. The session works in Node with the same code, because `apps/mcp` and the tests use the session package there.

### Probe and MCP

R26. `session.probePhysics()` returns the result of R4 from the stage. `props` and `characterBodies` count the bodies of the world; they are 0 while the stage has no world. It returns the result and not a reply, because it cannot fail. A session without a stage gives the `off` result of `physicsProbeOff()`: no error, no times, zero counts, and empty lists. The router relays `physicsProbe` to the publisher as it relays `trackingProbe`. The MCP tool `physics_probe` maps to it and has a description.

R27. The stage measures its own time for each frame in the state `ready` with a monotonic clock, and the time of the engine load. The stage time includes the plan. The times go to zero when the stage goes to `off`.

### Documents and evidence

R28. `ARCHITECTURE.md` gets a "Physics path" section (the stage, the states, the engine boundary, what goes in the frame) with a link to ADR 0003, and the workspace map names `packages/session/src/physics`. `docs/dependencies.md` records `@dimforge/rapier3d-compat` 0.21.0 with its license (Apache-2.0). `docs/mcp-client-setup.md` lists `physics_probe`.

R29. `docs/evaluation/rigid-body-physics.md` gets a section for this slice with the commit, the backend, the quality profile, and the asset IDs, for these checks in the running app on macOS with MCP and OBS:
1. A Dynamic box above the floor falls and rests. A Dynamic sphere with bounce 0.8 bounces more than one time.
2. A Dynamic prop rests on a Fixed prop. A Fixed prop that a transform patch moves pushes the Dynamic prop.
3. The preview and the OBS output show the same place of a prop that rests.
4. The motion continues in OBS while the editor is minimized.
5. A gizmo drag of a Dynamic prop: what the prop does, and what the transform fields show (design call C10).
6. A show open makes a new world: the props are at their saved places.
7. The probe values with 16 Dynamic props that move: `engine`, `loadMs`, and `stageMs`. This is the first cost in the WebView worker.

Open after the evidence run of 2026-12-23: check 3 and check 4 with OBS, the drag of check 5, and the Open dialog of check 6. OBS could not show the output in that run. The evidence gives the cause and the related results from the output renderer page.

R30. The parity checklist gets a partial entry for BP-10 that lists only the checks that passed. ADR 0003 has the decision of the owner before this slice merges. The budgets of the design stay proposals; this slice records the measured values next to them.

R31. The slice claims no result that it did not measure. The cost on Windows is unknown.

## E — Entities

- Contracts: `MeshPhysicsSchema`, `MeshPhysics`, `AvatarPhysicsSchema`, `AvatarPhysics`, the `physics` field of the `mesh` and `avatar` entities, the patch operations `setMeshPhysics` and `setAvatarPhysics`, `LIMITS.physicalProps`, `PhysicsProbeParamsSchema`, `PhysicsProbeSchema`, `AppApi.physicsProbe`; the Rust mirrors with `MAX_PHYSICAL_PROPS`, `PatchOp::SetMeshPhysics`, `PatchOp::SetAvatarPhysics`, `PhysicsProbe`.
- Contracts, the other names of `packages/contracts/src/physics.ts`: `MAX_PHYSICAL_PROPS`, `PHYSICAL_PROPS_MESSAGE`, `physicalPropsError`, `PHYSICS_RANGES`, `PHYSICS_DEFAULTS`, `MESH_PHYSICS_BODIES`, `MESH_PHYSICS_SHAPES`, `PHYSICS_ENGINE_STATES`, `PHYSICS_SKIP_REASONS`, `PHYSICS_PROBE_LIMITS`, `PhysicsProbe`, `PhysicsProbeParams`, `PhysicsEngineState`, `PhysicsSkipReason`, `physicsProbeOff`. `types.ts` has `PhysicsPatchOp`, which is a part of `PatchOp` and not a part of `LivePatchOp`.
- Contracts, the other names of `crates/contracts/src/physics.rs`: `MeshPhysics`, `MeshPhysicsBody`, `MeshPhysicsShape`, `AvatarPhysics`, `PhysicsEngineState`, `PhysicsSkipReason`, `PhysicsSkipped`, `PhysicsStageMs`, `PHYSICAL_PROPS_MESSAGE`, `MAX_CHARACTER_BODIES`, `MAX_REACTING`, `MAX_PHYSICS_STEPS`, `MAX_PHYSICS_SKIPPED`.
- Session (`packages/session/src/physics/`): `plan.ts` (`BodySpec`, `BodyPlan`, `BodyClass`, `BodyKind`, `Shape`, `SkipReason`, `bodyKey`, `planBodies`, `PHYSICS_MIN_HALF_EXTENT`, `PROP_ANGULAR_DAMPING`); `engine.ts` (`PhysicsEngine`, `PhysicsWorld`, `WorldOptions`, `BodyState`, `JointSpec`, `Contact`, `EngineLoader`); `rapier-engine.ts` (`loadRapierEngine`); `stage.ts` (`PhysicsStage`, `StageInput`, `StageOutput`, `StageOptions`, `createPhysicsStage`, the `PHYSICS_*` and `FLOOR_*` constants, `PHYSICS_PROBE_WINDOW`). `Session.probePhysics(): PhysicsProbe`. `SessionOptions.loadPhysicsEngine`, the fourth parameter of `createSession`. `SESSION_METHODS` gets `physicsProbe`.
- Host: `physicsProbe` in the two relay lists of `service/router.rs`.
- MCP: `physics_probe`.
- No new entity kind, frame field, property key, quality profile, Blueprint node, or Inspector control.

## A — Approach

Contract first, in TypeScript and Rust with shared vectors. Then the pure plan. Then the engine interface and the stage with a stub engine: states, step count, input changes, resets. Then the Rapier engine with integration tests in Node. Then the wiring in `advance()`, the probe, the router, and the MCP tool. Then the live checks on the owner's Mac and the documents.

`createSession` gets an optional engine loader (`options.loadPhysicsEngine`), so a test can give a stub or a loader that fails. The default loader is the dynamic import of R24.

## S — Structure

- `spdd/analysis/2026-12-23-physics-2-props-and-floor.md`, this file; the design when a behavior changes.
- `fixtures/protocol/physics.json` (new); `packages/contracts/src/physics.ts` (new), `schema.ts`, `types.ts`, `index.ts`; `crates/contracts/src/physics.rs` (new), `lib.rs`; `packages/contracts/test/physics.test.ts` (new); `crates/contracts/tests/physics.rs` (new); a show file test in `apps/desktop/src-tauri/src/show.rs`.
- `packages/session/package.json`, `pnpm-lock.yaml`, `docs/dependencies.md`.
- `packages/session/src/physics/plan.ts`, `engine.ts`, `rapier-engine.ts`, `stage.ts` (new); `session.ts`, `session-api.ts`, `scene-ops.ts`; `packages/session/test/physics-patch.test.ts` (new, the patch operations and the probe surface), `physics-plan.test.ts`, `physics-stage.test.ts`, `physics-frame.test.ts` (the frames of a scene without a physical prop), `physics-engine.integration.test.ts`, `physics-session.integration.test.ts` (new).
- `apps/desktop/src-tauri/src/service/router.rs` and a relay test in `apps/desktop/src-tauri/tests/service_integration.rs`; `apps/mcp/src/tools.ts`, `server.ts`; `apps/mcp/test/physics.integration.test.ts` (new) for `physics_probe` and for the two patch operations through `scene_patch`.
- `ARCHITECTURE.md`; `docs/mcp-client-setup.md`; `docs/evaluation/rigid-body-physics.md`, its evidence scripts `docs/evaluation/rigid-body-physics/frame-tap.mjs` (new) and `output-page.mjs` (new), and its raw output in `docs/evaluation/rigid-body-physics/slice-2/` (new); `docs/warudo-parity.md`; `docs/adr/0003-rigid-body-physics-in-the-session.md` and `docs/adr/README.md` (the status line only, after the owner decides).

## O — Operations

1. Contract and vectors (R1 to R6).
2. Body plan (R7 to R10).
3. Engine interface and the stage with a stub engine (R11 to R15, R17 to R23).
4. Rapier engine and its integration tests: a box falls and rests on the floor; a sphere bounces by its bounce value; a prop rests on a Fixed prop; a Fixed prop that moves pushes a prop; a failed load gives `failed` (R16, R24, R25).
5. Session wiring, the probe, the router, and the MCP tool, with one integration test through the session API: a patch makes a prop Dynamic, the frames show it fall, and the revision does not change (R11, R26, R27).
6. `ARCHITECTURE.md`, `docs/dependencies.md`, `docs/mcp-client-setup.md` (R28).
7. Live checks on the owner's Mac, the evidence, the measured cost, the parity entry, and the ADR status (R29 to R31).

## N — Norms

- Unit tests for the schemas and their Rust mirrors, the plan, and the stage (each state change, the step count, an input change, a plan change, each reset rule, the range rule). No test for static copy.
- Integration tests at the WASM boundary and at the session API boundary. Each test name states its boundary. Tests use fixed inputs and injected time.
- Functional TypeScript and plain data. One new dependency, with an exact pin.
- Long prose is Simplified Technical English. No UI change in this slice.

## S — Safeguards

- Do not import Rapier outside `rapier-engine.ts`. Do not put a Rapier type in the engine interface.
- Do not send a velocity, a contact, or a body state in a frame. Do not add a frame field.
- Do not change a renderer source file.
- Do not let the stage change the saved scene, the overrides, or the revision.
- Do not change a frame of a scene that has no physical prop: it is the same as before, byte for byte.
- Do not start a live stream for the checks. Use isolated test sources in OBS.
- A show with a `physics` group does not open in a build without this slice. Write this in the pull request.
- Do not write a cost, OBS, or look result that was not measured. Write an unavailable measurement as unknown.
