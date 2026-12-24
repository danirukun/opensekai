# REASONS: Launch Prop node and the Inspector sections

Date: 2026-12-23. Scope: slice 4 of the physical props design (#90 BP-10, #15 CHR-09, and BP-08). Analysis: [Launch Prop node and the Inspector sections](../analysis/2026-12-23-physics-4-launch-prop-and-inspector.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md). Needs: [slice 2](2026-12-23-physics-2-props-and-floor.md) for the Inspector part, and [slice 3](2026-12-23-physics-3-character-bodies.md) for the Launch Prop part.

Revise when: slice 3 merges. The owner approved the design on 2026-12-23. D1 to D7 are integrator decisions of the analysis. V1 to V7 are reversible choices of this contract.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | The Reaction field comes with slice 5. The Physics section of a character has only Collide in this slice | A control that has no effect |
| D2 | A launch is checked when its run applies, against the last frame of the stage. A launch that the stage cannot do in its frame gives an error on the graph | One check in the stage only, so a run with a bad launch applies its other effects |
| D3 | `launchProp` is its own effect kind. The session keeps accepted launches until the stage runs | A scene effect |
| D4 | The target is the centre of the body of the bone | The bone origin |
| D5 | The field kind `dynamicProp` lists each prop whose Body is Dynamic | The field kind `prop`, which lists only props with a model |
| D6 | The editor writes `null` for a group that has only default values | A group with default values in the saved scene |
| D7 | Number fields commit on change. A slider commits on release | A live drag |

### Interpretations (reversible)

| # | Chosen | Alternative |
| --- | --- | --- |
| V1 | Body from Off to Dynamic or Fixed gives the defaults of R2 | The last values of that prop |
| V2 | Mass is hidden for a Fixed prop (R3) | The field shows |
| V3 | Chest on a rig without a chest aims at the spine body (R13) | An error |
| V4 | Two launches of one prop in one tick: the last one applies (R11) | An error |
| V5 | A launch while the engine is not `ready` fails the run (R10) | The launch waits |
| V6 | Speed is a setting, 1 to 30 m/s, default 8 (R8) | An input port |
| V7 | The two sections start expanded (R1) | Collapsed for a character |

## Constants

| Name | Value | Use |
| --- | --- | --- |
| `LAUNCH_SPEED_MIN`, `LAUNCH_SPEED_MAX`, `LAUNCH_SPEED_DEFAULT` | 1, 30, 8 m/s | The Speed setting |
| `LAUNCH_BONES` | `head`, `chest`, `hips` | The Bone setting. Labels: Head, Chest, Hips |
| `LAUNCH_MIN_DISTANCE` | 1e-6 m | Below this horizontal distance, the throw is straight |
| Default prop group | `{ body, shape: 'box', mass: 1, bounce: 0.3, friction: 0.5 }` | A prop whose Body leaves Off |
| Default character group | `{ collide: true, reaction: 1 }` | A character without a group |

## R — Requirements

### Inspector

R1. `sectionsFor` gives a section with the ID `physics` and the label "Physics":
- for each `mesh` entity: after Prop when the prop has a model, and after Transform for a `box` prop; before Materials;
- for an `avatar` entity: after Tracking and before Debug.
The Inspector index lists it as it lists each section. The sections start expanded (V7). This changes R7 of the [prop import contract](2026-10-28-prop-import.md): a `box` prop had only Transform.

R2. Prop section. Body is a select with Off, Dynamic, and Fixed. Off is a prop without a `physics` group. A change from Off writes the default group with the chosen body (V1). A change to Off writes `null`. When Body is Off, no other field shows.

R3. When Body is not Off, the section shows: Shape (a select with Box, Sphere, Capsule), Mass in kg (only for Dynamic, V2; the label is "Mass (kg)"), Bounce, and Friction. Each number field is the slider field of the Inspector (`SliderField`) with the range of slice 2. A typed value commits on change; a typed value out of the range sends no patch, and the field shows the scene value again. The slider sends one patch on release, as Body Movement Intensity does; no patch goes out during a drag (D7). The mass slider stops at 100 kg, and a typed mass can go to the limit. Each edit writes the full group with `setMeshPhysics`.

R4. Character section. Collide is a checkbox in the `visibility-control` pattern. A character without a group shows Collide on. An edit writes `setAvatarPhysics` with the full group and keeps the stored `reaction`; it writes `null` when the group is equal to the default group (D6). No Reaction field in this slice (D1).

R5. The editor model gets `setMeshPhysics(entityId, physics | null, expectedRevision?)` and `setAvatarPhysics(entityId, physics | null, expectedRevision?)`. Each one parses its value with the contract schema and sends one patch, as `setMeshModel` does. A patch that fails shows in the Inspector as each other failed patch does. For the limit of slice 2 (R3), the alert shows the message "Too many physical props": the editor model keeps `PHYSICAL_PROPS_MESSAGE` as it keeps a light budget message. After a refused change, the Body select shows the scene value again.

R6. The sections have no helper text and no badge. Each control comes from `@oshi-connect/ui` when the kit has it; the builder confirms each import against `apps/desktop/node_modules/@oshi-connect/ui/dist/index.js`. Reset marks follow the pattern of the nearest section that edits a nullable group (`AvatarLightingFields`). The reset fields are Body (default Off; its reset writes `null`), each other field that shows (defaults of the Constants table), and Collide (default on). Each mark is at the right of the label row, as in the Materials section: a section clips a mark at the left of its fields, which the [character lighting evidence](../../docs/evaluation/character-lighting.md) records for the Lighting section.

R7. The transform fields of a Dynamic prop show the saved transform (design call C10). This slice adds no code for that; the UI check records what the fields show while the prop moves.

### Node

R8. The node type is `prop.launch`, with the label "Launch Prop" and the category Scene. Its settings are a strict object `{ entityId, avatarId, bone, speed }`: two IDs, `bone` one of `LAUNCH_BONES`, and `speed` a finite number in the speed range. Its fields are Prop (kind `dynamicProp`), Character (kind `avatar`), Bone (a choice), and Speed (m/s). It has one flow input and the usual flow output. Its keywords include launch, throw, ball, hit, and physics.

R9. `DefaultRefs` gets `dynamicPropId`: the first prop of the scene whose Body is Dynamic. The defaults of the node are that prop, `avatarId`, Head, and the default speed; they are not available without both IDs. The field kind `dynamicProp` lists each `mesh` entity whose `physics.body` is `dynamic` (D5). The two entity references follow the rules that `character.lookAt` has for its two references: a Blueprint file has each one as a reference, and an import maps it by ID and then by name. The Prop reference takes each `mesh` entity, because the Body of a prop is a setting of the scene and the launch checks it (R10). The Character reference takes an `avatar` entity. A saved prop that is not in the list (it is gone, or its Body is not Dynamic) shows as "Missing", as each other reference does.

R10. The evaluator emits one effect `{ kind: 'launchProp', entityId, avatarId, bone, speed, nodeId }`. It counts as one effect in the effect budget. When the run applies, the session checks the effect against the state and the body plan of the last frame of the stage (D2). The run fails, with the node ID in the error, with one of these messages:
- "Prop not found" or "Character not found", for an ID that is not that kind of entity;
- "Prop is not Dynamic";
- "Physics is not ready", when the state of the stage is not `ready` (V5);
- "Prop has no physics body", when the plan skipped the prop;
- "Character has no physics bodies", when the character has no bodies in the plan, or no body for the bone.
A failed run applies no effect and no launch, as each failed run does. The check is the pure function `launchProblem` in `physics/launch.ts`. It gets the evaluated scene, the effect, the state of the stage, and the plan of the last frame, and gives the first message that applies in the order of the list above, or nothing. The stage gives its state and the plan of its last frame through its read member `view()`; the plan has no body before the first frame and after a scene replace. `launchBodies` in the same file gives the body of the prop and the body of the bone, or the message. The check of the session and the launch of the stage use this one function, so they cannot disagree. It finds a body by its class, its entity, and its bone (`launchTarget`), and not by its ID: the ID of the body of a bone can have colons at its end (slice 3 R4), so the ID is not a safe key. Each launch of a run has this check.

R11. The session keeps the accepted launches, one for each prop at most (V4), with the graph ID and the node ID. The next frame of the stage takes them. A scene replace drops them.

### Launch in the stage

R12. The stage does a launch after it made the world equal to the plan and put each body that has no sweep at its place, and before the first step of the frame. (The stage sets the target of a body that has a sweep in each step, so the launch cannot come after the targets.) It puts the body of the prop at its input transform, with zero angular velocity, and sets its linear velocity to the result of R14. In a frame that makes no step, the prop is at its input transform in that frame, and the velocity applies from the next step.

R13. The start point is the centre of the shape of the prop at its input transform. The target is the centre of the shape of the body of the bone at its place of this frame (D4), which is the end of its sweep: the head body, the chest body (the spine body on a rig without a chest, V3), or the hips body.

R14. `launchVelocity(from, to, speed, gravity)` is a pure function in `physics/launch.ts`. With the horizontal distance `d`, the height difference `h` (the target height minus the start height), the speed `v`, and the gravity `g`:
- the root term is `v⁴ − g · (g · d² + 2 · h · v²)`;
- when `d` is `LAUNCH_MIN_DISTANCE` or more and the root term is 0 or more, the throw is the low arc: its angle above the horizontal has the tangent `(v² − √(root term)) / (g · d)`, toward the target;
- in each other case the throw is straight: the direction from the start point to the target, times `v`. A gravity that is not more than 0 is such a case;
- when the start point is the target, the velocity is zero.
The length of the result is `v`, except in the last case.

R15. If the stage cannot do a launch in its frame (the state is not `ready`, or the prop or the body of the bone is not in the plan of this frame), it drops the launch and reports it with the message of R10 for the scene and the plan of that frame. A frame that fails (slice 2 R19) drops its launches with "Physics is not ready". The stage does not keep a dropped launch for a later frame. The session records the error of R10 for the graph in `runtimeErrors`, with the node ID. The frame continues. The next run of the graph that applies removes the error, as it does for each runtime error.

R16. A launch changes no saved value, no override, and no revision. The input transform of the prop does not change.

### Catalog, documents, and evidence

R17. `docs/evaluation/blueprint-node-audit.json` gets a row for `prop.launch` (`tools/evaluation/test/node-audit.test.ts` needs it). The Warudo name candidate is the Warudo node that throws a prop at a character; the builder confirms its name in the Warudo node list, or writes `null`. The builder confirms that the host has no list of node types; if it has one, the node goes into it in the same change. Result of 2026-12-23: the repository has no list of the Warudo node names for a throw, so the candidate is `null` and the category "Interactions" is a candidate. The host has no list of node types: `node_type_ok` (`crates/contracts/src/lib.rs`) checks only the form of a type.

R18. The handbook gets: the Physics section of a prop (in the page that describes props), the Collide control (`docs/handbook/characters.md`), and Launch Prop (`docs/handbook/blueprints.md`). The text states the limits: the node aims at the place of the body at the launch, and a prop passes through hair and skirts.

R19. `docs/evaluation/rigid-body-physics.md` gets a section for this slice, with the commit, the backend, the quality profile, and the asset IDs, for these checks in the running app on macOS with Catboy:
1. Inspector, prop: Body Dynamic makes a `box` prop and a prop with a model fall. Shape, Mass, Bounce, and Friction change the behavior. Body Off hides the fields and puts the prop back at its saved place. Mass is hidden for Fixed.
2. Inspector, character: with Collide off, a prop passes through the character.
3. A show that is saved and opened again has the same settings. A scene with default values has no `physics` group in the file.
4. A graph with a key event and Launch Prop: the prop goes in an arc to the head and hits it, in the preview and in OBS. The same for Chest and Hips.
5. A speed that is too low for the distance gives a straight throw.
6. A launch at 30 m/s does not pass through the head.
7. A launch of a prop that is not Dynamic shows the error on the graph, and the other effects of that run do not apply.
8. The transform fields of a prop that moves (R7).

R20. The parity checklist gets partial entries for BP-08 (prop interactions: Launch Prop), BP-10, and CHR-09 that list only the checks that passed.

## E — Entities

- Contracts: the node `prop.launch` (`LAUNCH_BONES`, `LaunchBone`, the speed constants, its settings schema), the field kind `dynamicProp`, `DefaultRefs.dynamicPropId`, and `dynamicProp` as a reference kind of a Blueprint file (`blueprint-file.ts`).
- Session: `LaunchPropEffect` in the `BlueprintEffect` union with its type guard `isLaunchEffect`; `physics/launch.ts` (`launchVelocity`, `LAUNCH_MIN_DISTANCE`, the launch check `launchProblem` with `LAUNCH_PROBLEMS`, `launchBodies`, `launchTarget`); the launch list of the session; the launch input of the stage (`StageInput.launches`), its dropped-launch output (`StageOutput.dropped`, `DroppedLaunch`), and its read member (`PhysicsStage.view()`, `StageView`).
- Desktop: `MeshPhysicsFields.svelte`, `AvatarPhysicsFields.svelte`; the `physics` sections in `sectionsFor`; `EditorModel.setMeshPhysics`, `EditorModel.setAvatarPhysics`; the value rules in `apps/desktop/src/editor/physics-fields.ts` (`BODY_OPTIONS`, `SHAPE_OPTIONS`, `PHYSICS_NUMBER_FIELDS`, `DEFAULT_AVATAR_PHYSICS`, `bodyOf`, `meshPhysicsValues`, `withBody`, `withMeshValue`, `shownMeshFields`, `avatarPhysicsOf`, `withCollide`); the physics fields in `property-defaults.ts`; `dynamicPropOptions` and the `dynamicProp` branch of `BlueprintNodeFields.svelte`; `dynamicPropId` in `BlueprintPanel.svelte`.
- No new contract field of the scene, patch operation, session method, MCP tool, frame field, engine member, or dependency.

## A — Approach

Inspector part (after slice 2): the model methods, the section list, the two field components, and the UI check with the probe. Launch Prop part (after slice 3): the pure arc with unit tests; the node definition, the evaluator, and the effect with its check; the stage step with the stub engine; one integration test through the session API with the real Rapier WASM (a launch reaches the head body: the two bodies have a contact); then the field kind in the panel, the audit row, the live checks, and the handbook.

The two parts can be two pull requests. The Inspector part owns files in `apps/desktop/src` and `apps/desktop/test` only.

## S — Structure

- `spdd/analysis/2026-12-23-physics-4-launch-prop-and-inspector.md`, this file; the design when a behavior changes.
- Inspector part: `apps/desktop/src/editor/inspector-sections.ts`, `apps/desktop/src/editor/model.ts`, `apps/desktop/src/editor/physics-fields.ts` (new), `apps/desktop/src/editor/property-defaults.ts`, `apps/desktop/src/components/Inspector.svelte`, `MeshPhysicsFields.svelte` (new), `AvatarPhysicsFields.svelte` (new), and `apps/desktop/test/physics-inspector.test.ts` (new).
- Node part: `packages/contracts/src/blueprint-nodes/prop.ts`, `define.ts`, `index.ts`, `packages/contracts/src/blueprint-file.ts`; `packages/session/src/blueprint.ts`, `blueprint-eval/scene.ts` (the evaluator of the node), `session.ts`, `physics/launch.ts` (new), `physics/stage.ts`; `packages/contracts/test/launch-node.test.ts` (new), `packages/session/test/physics-launch.test.ts` (new), `physics-launch.integration.test.ts` (new); `apps/desktop/src/blueprints/fields.ts`, `apps/desktop/src/components/BlueprintNodeFields.svelte`, `BlueprintPanel.svelte`, `apps/desktop/test/launch-node-fields.test.ts` (new); `docs/evaluation/blueprint-node-audit.json`.
- `docs/handbook/` (the page for props, `characters.md`, `blueprints.md`); `docs/evaluation/rigid-body-physics.md`; `docs/warudo-parity.md`; `ARCHITECTURE.md` (the launch in the physics path).

## O — Operations

1. Inspector part: the model methods, the sections, the two components, and the unit tests of `sectionsFor` and of the value rules (R1 to R7).
2. UI check of the Inspector part in the running app (R19, checks 1 to 3 and 8).
3. The arc function and its unit tests (R14).
4. The node, the evaluator, the effect, and the check when the run applies (R8 to R11).
5. The launch in the stage, with the stub engine and with the real engine (R12, R13, R15, R16). Operations 3, 4, and 6 were built before slice 3 was done. Before this operation, the session did not call `launchProblem`: each run with a launch failed with "Physics is not ready" and the node ID. This operation replaced those lines in `session.ts` with the check of R10 and the launch list of R11.
6. The field kind, the default reference, and the audit row (R9, R17).
7. Live checks, the handbook, the evidence, and the parity entries (R18 to R20).

## N — Norms

- Unit tests for `launchVelocity` (a target at the same height, higher, and lower; the largest range; a speed that is too low; a vertical throw; the start point at the target), for the launch check (each message), for the node settings schema, for `sectionsFor`, and for the editor value rules (the default group, `null` for defaults).
- One integration test at the WASM boundary through the session API. It states its boundary.
- A UI check in the running app for each changed flow. OBS evidence for the launch.
- No test for static copy. Functional TypeScript. No new dependency.
- UI copy is only the labels of this contract. Long prose is Simplified Technical English.

## S — Safeguards

- Do not add helper text, a badge, or an empty-state text to the sections.
- Do not add a control that has no effect. The Reaction field waits for slice 5.
- Do not add a second primitive kit. Use an import only after it is confirmed in `apps/desktop/node_modules/@oshi-connect/ui/dist/index.js`.
- Do not make the physics patch operations live operations.
- Do not let a launch change the saved scene, an override, or the revision.
- Do not change the engine interface or a contract schema of the scene.
- Do not change a renderer source file.
- Do not start a live stream for the checks.
- Do not write a result that was not measured.
