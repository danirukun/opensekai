# Analysis: Launch Prop node and the Inspector sections

Date: 2026-12-23. Scope: slice 4 of the physical props design, issues #90 (BP-10) and #15 (CHR-09). Contract: [Launch Prop node and the Inspector sections](../prompt/2026-12-23-physics-4-launch-prop-and-inspector.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md).

Revise when: slice 3 merges. Check this analysis against the body plan as built, and against the body sizes that slice 3 tuned on Catboy.

## Request

A user makes a prop physical in the Inspector, without MCP. A Blueprint graph throws a Dynamic prop at a character: the node Launch Prop puts the prop at its saved place and gives it a velocity that reaches the head, the chest, or the hips. A user turns the collision of a character off in the Inspector.

The slice has two parts. The Inspector part needs only the scene contract of slice 2. The Launch Prop part needs the character bodies of slice 3.

## Sources

| Source | What it gives | Status |
| --- | --- | --- |
| [Physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md) | The fields of the node and of the two sections, the arc rule, design calls C6 and C10 | Approved by the owner on 2026-12-23 |
| [Slice 2 contract](../prompt/2026-12-23-physics-2-props-and-floor.md) | `setMeshPhysics`, `setAvatarPhysics`, the ranges and defaults, the stage, the engine interface | Contract written |
| [Slice 3 contract](../prompt/2026-12-23-physics-3-character-bodies.md) | The bodies of a character | Contract written |
| `packages/contracts/src/blueprint-nodes/`, `packages/session/src/blueprint-eval/` | How a node is defined and evaluated | Read on 2026-12-23 |
| `apps/desktop/src/editor/inspector-sections.ts`, `apps/desktop/src/components/` | How an Inspector section is listed and built | Read on 2026-12-23 |

## Current state

- A node is one `defineNode` call in `packages/contracts/src/blueprint-nodes/` and one evaluator in `packages/session/src/blueprint-eval/`. An evaluator emits effects. `BlueprintEffect` (`packages/session/src/blueprint.ts`) is the union of the effects.
- The session applies the effects of one run together in the Blueprint step (`packages/session/src/session.ts`). If one effect fails, the run fails, no effect of the run applies, and the error goes to `runtimeErrors` for the graph. The Blueprint step runs before the place of the physics stage in `advance()`.
- The field kind `prop` lists only props with an asset model (`propOptions` in `apps/desktop/src/blueprints/fields.ts`), because its first use was materials. A `box` prop can be Dynamic, so this list is not sufficient for Launch Prop.
- `DefaultRefs` gives the default settings of a new node. `BlueprintPanel.svelte` builds it. It has `avatarId` and `propId` (a prop with materials).
- `tools/evaluation/test/node-audit.test.ts` fails when a node type has no row in `docs/evaluation/blueprint-node-audit.json`.
- `sectionsFor` (`inspector-sections.ts`) gives the sections of an entity. A prop with an asset model has Transform, Prop, and Materials. A `box` prop has Transform only. A character has Transform, Model, Expressions, Meshes, Materials, Lighting, Animation, Tracking, and Debug. The snow entity already has a section with the ID `physics`; the collapse state uses the entity kind and the ID, so the IDs do not collide.
- The editor model (`apps/desktop/src/editor/model.ts`) has one method for each patch operation, for example `setMeshModel` and `setAvatarLighting`. A method parses its value with the contract schema before it sends the patch.
- The two physics patch operations are not live operations (slice 2, R6). Each edit is one saved patch.
- No Rust file with a list of Blueprint node types was found. The builder confirms this.

## Decisions

### Owner (2026-12-06 and 2026-12-23)

The design applies: the four fields of the node; the arc with the straight throw; the target is the bone at the moment of the launch (C6); the sections and their fields; no helper text; the Inspector shows the saved transform of a Dynamic prop (C10).

### Integrator (2026-12-23)

1. **The Reaction field comes with slice 5.** In this slice the reaction strength has no effect, and a control with no effect misleads the user. The Physics section of a character has only Collide in this slice.
2. **The check of a launch has two places.** When the run applies, the session checks the launch against the state and the body plan of the last frame of the stage; a failure fails the run, as each other effect does. In the frame, the stage can still fail to do the launch (the plan changed in that frame); the session then records the error on the graph.
3. **The launch is a new effect kind, not a scene effect.** It changes no saved value. The session keeps the accepted launches until the stage runs.
4. **The target is the centre of the body of the bone,** not the bone origin. The head bone is at the bottom of the head; its body is centred higher.
5. **A new field kind lists the Dynamic props.** It lists `box` props and props with a model, when their Body is Dynamic.
6. **The editor writes no group for default values.** Body Off writes `null`. A character with Collide on and Reaction 1 writes `null`. A scene that uses only defaults stays the same on disk.
7. **Number fields commit on change.** No live drag, because the operations are not live.

### Interpretations (reversible)

| Item | Chosen meaning | Alternative |
| --- | --- | --- |
| Body from Off to Dynamic or Fixed | The group gets the defaults: Box, mass 1, bounce 0.3, friction 0.5 | The last values of that prop, kept in the editor |
| Mass of a Fixed prop | The field is hidden. The value stays in the group | The field shows and has no effect |
| Chest on a rig without a chest | The spine body | An error |
| Two launches of one prop in one tick | The last launch applies | An error |
| A launch while the engine loads | The run fails with "Physics is not ready" | The launch waits for the engine |
| Speed | A setting from 1 to 30 m/s, default 8. No input port | A number input port |
| The start state of the sections | Expanded | Collapsed for a character |

## Cost

- A launch is one velocity write. The arc is a closed formula.
- The Inspector part adds no work to a frame.

## Risks

- **Arc error from the fixed step.** The engine integrates in steps of 1/60 s. The prop is below the continuous arc by about `g · t · dt / 2`: 3 cm after 0.4 s, 8 cm after 1 s. The integration test shows whether the launch hits. If it misses, the arc function uses the step sum.
- **A fast prop and thin bodies.** At 30 m/s a prop moves 0.5 m in one step. Dynamic props have continuous collision detection (slice 2). The live check launches at the highest speed.
- **The target moves.** The node aims at the place of the body at the launch. A character that moves can be missed. This is design call C6.
- **A launch through an obstacle.** The node does not look for a free path. A Fixed prop between the two stops the prop.
- **The list of Dynamic props is empty** in a scene without one. The node then has no default prop. The builder checks how the panel shows a node whose defaults are not available.

## Out of scope

- The Reaction field and the reaction (slice 5).
- A copy of the prop for each launch. The design throws scene props (owner decision O4); copies are a later spec.
- A prediction of the motion of the target. A number input port for the speed. A launch from a place other than the saved place.
- A gizmo that shows the shape of a body. An editor for the shape size.
- Physics fields for more than one selected entity, unless the Inspector already edits a group for a multiple selection.
