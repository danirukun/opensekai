# Analysis: Bodies of characters

Date: 2026-12-23. Scope: slice 3 of the physical props design, issue #15 (CHR-09, first subset). Contract: [bodies of characters](../prompt/2026-12-23-physics-3-character-bodies.md). Design: [physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md). Dependency plan: [physical props](../../docs/superpowers/plans/2026-12-23-physical-props-dependency-plan.md).

Revised on 2026-12-23, after slice 2: the contract has the changes (V6 to V8). Slice 2 measured a stage time of 0.28 ms to 0.88 ms mean with 16 props in a debug build; the first frame of a world took 4 ms to 19 ms.

Revised on 2026-12-23, after the live checks of this slice: "Cost" has the measured values, and "Risks" has what the checks showed. The contract has the tuned ratio table.

## Request

A physical prop collides with a character. Each main bone of a character has one body, and the bodies follow the final pose. A ball that falls on a character bounces off. An arm that moves through a ball pushes it. The character does not react yet: its bodies are kinematic, so the pose is exactly the tracked pose.

## Sources

| Source | What it gives | Status |
| --- | --- | --- |
| [Physical props design](../../docs/superpowers/specs/2026-12-22-physical-props-design.md) | The body list, the shape rules, the teleport rule, no collision between characters | Approved by the owner on 2026-12-23 |
| [Slice 1 contract](../prompt/2026-12-23-physics-1-session-skeleton.md) | `skeletonOf`, `rig.modelPositions`, `bounds` | Contract written |
| [Slice 2 contract](../prompt/2026-12-23-physics-2-props-and-floor.md) | The plan, the engine interface, the stage, the probe | Contract written |
| [Research](../../docs/evaluation/rigid-body-physics/research/README.md) | The synthetic humanoid of 17 capsules and its sizes; the cost of kinematic bodies | Measured on 2026-12-06 and 2026-12-22 |
| VRM specification | The humanoid bones that a model must have. The chest and the neck are optional in VRM 1.0 | To confirm in the plan |

## Current state

- After slices 1 and 2, the session has `skeletonOf`, the body plan for props, the stage with its states, and the probe. The probe schema already has `characterBodies` and the reasons `noRig`, `noModelPositions`, and `rawBones`.
- `avatarRoot` and `isTeleport` (`packages/session/src/spring-resets.ts`) give the root of a character and the teleport rule: more than 0.1 m, 30°, or a scale ratio of 1.25 in one frame. `advanceSpringResets` keeps its own last root and runs after the place of the stage.
- A scene has at most 2 avatars. An avatar without a `physics` group has `collide` on (design).
- The research humanoid (`bench.mjs`) has these sizes at a height of about 1.7 m: torso capsules across the body with radii 0.10 to 0.12 m, head radius 0.10 m, upper arm radius 0.04 m, lower leg radius 0.045 m, density 1000 kg/m³. The start values of the ratio table are these sizes divided by the shoulder width (0.34 m), the hip width (0.18 m), and the bone lengths of that humanoid.

## Decisions

### Owner (2026-12-06 and 2026-12-23)

The design applies: one kinematic body for each main bone, 17 at most; a teleport moves bodies without velocity; characters do not collide with characters.

### Integrator (2026-12-23)

1. **Sizes come from the rest pose, one time for each model and scale.** The plan computes the size and the local offset of each body from `rig.modelPositions` and `bounds`. In each frame the stage only places the bodies on the skeleton.
2. **The ratio table has names and start values in the contract.** The builder tunes the values on Catboy. A change of a value goes into the contract with its reason.
3. **Character bodies collide with Dynamic props only.** They do not collide with the floor, with Fixed props, or with other character bodies. This is the `character` class of the body plan, which slice 2 declares. The rule matters most in slice 5: a dynamic arm must not hit the floor or a desk.
7. **The torso bodies are capsules across the body, and a hand is a sphere.** The design text says "a capsule from each bone to its child bone". A capsule along the spine is too thin for a torso, and the research used capsules across the body. The design gets this change in the same commit.
4. **The stage keeps its own last root for the teleport rule.** It calls `avatarRoot` and `isTeleport`. `spring-resets.ts` does not change.
5. **A character without `bounds` gets no bodies,** with the reason `noBounds`, because the head size needs the top of the bounds.
6. **The evidence is a drop.** Launch Prop does not exist before slice 4. A transform patch puts a Dynamic prop above the character, and it falls.

### Interpretations (reversible)

| Item | Chosen meaning | Alternative |
| --- | --- | --- |
| A hidden character | No bodies. A character is physical by default, and a hidden character that stops a ball is a surprise | Bodies stay, as for a hidden prop |
| A rig without a chest | The spine body reaches to the neck or the head. 16 bodies | An extra body with no bone |
| A rig without a neck | No neck body | A body between the chest and the head |
| The scale of the bodies | `skeleton.scale` (the mean of the absolute axis scales) | The scale of each axis |
| A character whose pose has `raw` bones on a rotated rig | No bodies while the pose has them. The bodies come back when the pose has none | No bodies until a model change |

## Cost

- Research: kinematic bodies for 2 characters and 2 balls take 0.05 ms mean in the JavaScriptCore shell.
- `skeletonOf` runs one time for each character in each frame. In Node, with the poses of Catboy from the running app, it takes 0.037 ms with the full rig (54 bones) and 0.014 ms with a rig of 22 bones. The plan gives it a rig of 20 bones (contract R7).
- Measured in the WebView worker with 2 characters (34 bodies) and 16 props, in a debug build: the mean stage time is 0.85 ms to 1.11 ms while the props move and 0.77 ms to 0.78 ms when most props are at rest. The same props without character bodies: 0.30 ms to 0.67 ms, and 0.40 ms at rest. The budget proposal is a mean of 1 ms. The time in a release build is unknown. The [evidence](../../docs/evaluation/rigid-body-physics.md#slice-3-bodies-of-characters) has the runs.

## Risks

- **Proportions.** The ratio table comes from a synthetic humanoid. On a real avatar with a large head or wide clothes, a body can be too small, and a prop then goes into the mesh. The check on Catboy records this. Result: 6 values changed (contract, "Tuning on Catboy"). The top of the bounds was not the top of the head on Catboy (ears and a hair strand). A ball still goes as much as 2.4 cm into loose clothes.
- **A fast limb.** A kinematic body that moves fast can pass through a small prop in one step. The stage moves targets in equal parts over the steps of a frame; a frame has one step in most cases.
- **A teleport that is below the limits.** A fast drag of the character moves the bodies as a sweep and can throw a prop. The acceptance check records what a gizmo drag does. Result: the drag was not run. A series of patches of 0.05 m threw the props 2.9 m to 7.8 m, and a prop at rest reacted one patch late (contract, "Found in the live checks").
- **Hair and skirts.** A prop passes through them. This is an accepted limit of the design.

## Out of scope

- The reaction of a character (slice 5). The pose does not change in this slice.
- Launch Prop and the Inspector sections (slice 4). `collide` is set through `scene_patch`.
- Collision between characters, and between a character and a Fixed prop or the floor.
- Bodies for fingers, toes, shoulders, and the upper chest.
- Bone scales in the body sizes (design call C4).
