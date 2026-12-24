# Analysis: Physics stage, physical props, and the floor

Date: 2026-12-23. Scope: slice 2 of the physical props design, issue #90 (BP-10, first subset). Contract: [physics stage](../prompt/2026-12-23-physics-2-props-and-floor.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Decision record: [ADR 0003](../../docs/adr/0003-rigid-body-physics-in-the-session.md) (Proposed). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md).

## Request

A prop can be a physical object. It falls, bounces, and rests on a floor and on Fixed props. The session simulates it one time, and each renderer draws the result. This slice adds the engine, the stage in the session tick, the scene settings, and a probe. It adds no character bodies, no Blueprint node, and no Inspector section: the settings go through `scene_patch`.

This slice is also the first measurement of the cost in the WebView worker of the app.

## Sources

| Source | What it gives | Status |
| --- | --- | --- |
| [Physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md) | The tick order, the units, the data, the failure rules, the budget proposals | Approved by the owner on 2026-12-23 |
| [ADR 0003](../../docs/adr/0003-rigid-body-physics-in-the-session.md) | Rapier in the session worker behind an interface; results only on the wire | Proposed |
| [Research](../../docs/evaluation/rigid-body-physics/research/README.md) | Rapier 0.21.0 runs in Node and in the JavaScriptCore shell. Step cost for kinematic bodies | Measured on 2026-12-06 and 2026-12-22 |
| `@dimforge/rapier3d-compat` 0.21.0 type declarations | `init(): Promise<void>`; `setNextKinematicTranslation`, `setNextKinematicRotation`, `setBodyType`, `applyImpulseAtPoint`; `world.contactPair` with `solverContactPoint` and `contactImpulse` | Read on 2026-12-23 |

## Current state

Each fact was read in the code on 2026-12-22 or 2026-12-23.

- `advance()` (`packages/session/src/session.ts`) is synchronous. It makes `shown = applyOverrides(persistent, overrides)`, `scene = adapter.evaluate(shown, elapsedMs)`, the poses, `avatarPoses = composeBoneOffsets(faces, looked.offsets)`, then `advanceSpringResets(springResets, scene, avatarPoses)`, then the frame with `scene` and `avatarPoses`.
- Look-at reads `sceneLookup(shown)`. Blueprint reads and `sceneInspect` read the saved or the shown scene. All of them run before the place of the new stage.
- A `mesh` entity has `source` (`box` or `asset`) and optional `materials` (`packages/contracts/src/schema.ts`). The Rust mirror rejects unknown fields.
- A patch operation is one member of a strict union (`setMeshModel`, `setAvatarLighting` with a nullable group). `scene-ops.ts` applies it and checks the entity kind. After the operations, the scene must pass `SceneViewSchema`; if it does not, the reply is `INVALID_INPUT` with "Invalid scene references or budget". The scene refine holds the count limits (`LIMITS.screens` and others).
- `overrides.ts` maps a patch operation to the override keys that it touches. `LivePatchOp` in `types.ts` lists the operations that the editor can send live.
- A session method is listed in: `ParamSchemas`, `ResultSchemas`, and the method list (`schema.ts`); `AppApi` (`types.ts`); `SESSION_METHODS` and `sessionApi` (`session-api.ts`); `validate_call` and `validate_result` (`crates/contracts/src/lib.rs`); two relay lists in `service/router.rs`; `toolMethods` and `descriptions` (`apps/mcp`).
- The session worker is a module worker, and Vite builds workers as ES modules (`worker: { format: 'es' }`), so a dynamic import makes a separate chunk. The app content security policy allows WASM.
- `apps/mcp` and `apps/desktop` depend on the session package. The session tests run in Node.
- JavaScript dependencies have exact pins, and `docs/dependencies.md` records them.
- The frame is JSON, at most 256 KiB. The evaluated scene is in each frame, with the transform of each entity.

## Decisions

### Owner (2026-12-06 and 2026-12-23)

The design decisions apply: approach 1 (O4), results only on the wire and a limit of 16 physical props (O5, O6). ADR 0003 is Proposed. The owner decides on it before this slice merges.

### Integrator (2026-12-23)

1. **Stage states.** The engine load is asynchronous and `advance()` is not. The stage has the states `off`, `loading`, `ready`, `failed`, and `stopped`. In each state except `ready`, the frame passes unchanged.
2. **Two dynamic imports.** The stage imports the engine file with a dynamic import, and the engine file imports Rapier. A scene without a physical prop loads no physics code.
3. **The engine interface has the members of this slice and names the members of slice 5.** Slice 5 adds body kind changes, joints, impulses, and contacts. The interface has no Rapier type.
4. **All five fields of the prop group are required.** The group has no partial state. No group means Off.
5. **The shape rules** are in the contract (box, sphere, and capsule from `bounds` and the entity scale). They were "left to the builder" in the design.
6. **The bounce of a contact is the larger value of the two bodies.** The floor has bounce 0, so the Bounce of a prop decides. Friction is the mean, which is the engine default.
7. **A kinematic target moves in equal parts** when a frame has more than one step: a lerp of the position and a slerp of the rotation from the last target to the new target.
8. **The probe schema is final in this slice.** It has the fields that slices 3 and 5 fill (`characterBodies`, `reacting`). They are 0 and empty here.
9. **A stub engine for the stage tests.** The stage state machine and the step count are tested with a stub of the engine interface. The engine itself is tested with the real Rapier WASM in Node.

### Interpretations (reversible)

| Item | Chosen meaning | Alternative |
| --- | --- | --- |
| A tween on a Dynamic prop | The input transform changes in each tick, so the body goes to it with zero velocity in each tick. When the tween ends, the prop falls from there | The tween is ignored |
| A Dynamic prop whose model changes | Its body is made again at the saved place | The body keeps its motion |
| `mass` of a Fixed prop | The value stays in the group and is not used | The field is forbidden for Fixed |
| A physical prop with no bounds (no model, or a record without `bounds`) | No body. The probe gives the reason | A unit box |
| Scale of a prop that is not uniform | A box uses the 3 axis scales. A sphere and a capsule use the scaled extents, so they stay a sphere and a capsule | An error |
| Two frames in one tick | The second frame makes no step | One step for each frame |

## Cost

- Research, kinematic bodies and one ball for each character, JavaScriptCore shell: 0.05 ms mean for 36 bodies. This slice has at most 16 prop bodies and a floor.
- Budget proposal of the design: 1 ms mean for the stage with 16 props and 2 calm characters. It stays a proposal.
- The cost in the WebView worker is unknown. Operation 7 measures it with the probe in the running app, on the owner's Mac. The cost on Windows stays unknown in this slice.
- The Rapier module is 4.1 MB (1.66 MB with gzip). Its load time in the worker is unknown; operation 7 records it.
- The frame does not grow: a prop transform is already in the evaluated scene.

## Risks

- **Readers before the stage.** Look-at, camera follow, Blueprint reads, and `scene_inspect` see the input transform of a Dynamic prop. A camera that follows a ball follows its saved place. The design lists this limit.
- **The Inspector and the gizmo.** The viewport draws the simulated place, and the transform fields show the saved place (design call C10). The acceptance check records what a gizmo drag does.
- **An older build.** A show with a `physics` group does not open in a build without this slice, because the Rust mirror rejects unknown fields. The same is true for each earlier optional group.
- **Load failure.** If the WASM does not start in the worker, the stage is `failed`, and the props stay at their saved places. The probe gives the reason.
- **Tunnelling.** A small and fast prop can pass through a thin Fixed prop. Continuous collision detection is on for Dynamic props; the cost is in the measurement.
- **Node and the worker differ.** The integration tests run in Node. Only the live check proves the worker.

## Out of scope

- Character bodies (slice 3), Launch Prop and the Inspector sections (slice 4), the hit reaction (slice 5).
- Colliders from a stage mesh, thrown copies, hit events.
- A view of the host's props for a guest.
- A change to a renderer.
