# Physical props and hit reactions (rigid body physics, spec 1)

Date: 2026-12-22. Status: approved by the owner on 2026-12-23. The design calls C11 to C24 came with the slice contracts, the reaction spike, the build and the review of slice 2, and the stage check of slice 5 on the same date; the owner has not reviewed them. Plan: [dependency plan](../plans/2026-12-23-physical-props-dependency-plan.md), with one contract for each slice. Issues: [#15](https://github.com/danirukun/opensekai/issues/15) (CHR-09), [#90](https://github.com/danirukun/opensekai/issues/90) (BP-10). Parity: CHR-09 (first subset), BP-08 (prop interactions, first subset), BP-10 (physics, first subset). Decision record: [ADR 0003](../../adr/0003-rigid-body-physics-in-the-session.md) (Proposed). Research evidence: [rigid body physics research](../../evaluation/rigid-body-physics/research/README.md).

## Intent

The owner wants characters that react to the scene. The words of the owner: the characters must "react to physics from props in the scene, like throwing a ball at them". They must "keep moving naturally" when they lose tracking for a short time. Later, characters run idle animation loops, and when something nudges them, they "naturally walk and move using realistic IK". The owner also wants this to work for dozens of characters in one scene, and for a later product in which many client devices render the same live scene.

OpenSekai has no rigid body physics today. This document is the design of the first step: a physical prop that hits a character. It also records the order of the steps that follow, because the first step must not block them.

## The four specs

| # | Spec | Needs | State |
| --- | --- | --- | --- |
| 1 | A physical prop hits a character | Nothing | This document |
| 2 | Motion continues when tracking stops for a short time | Nothing. It does not need the physics engine | Later, own design |
| 3 | A crowd of characters that play animation | The final pose in the session (approach 3 below) | Later, own design |
| 4 | A nudge makes a character step and walk, with foot IK | Specs 1 and 3 | Later, own design |

## Goals

1. A prop can be a physical object. It falls, bounces, rolls, and stops on the floor and on other physical props.
2. A physical prop collides with a character. The body shapes of the character follow the final pose, with tracking and animation.
3. A prop that hits the upper body of a character makes a visible reaction: the head or the body gives way and returns to the tracked pose. A character that nothing hits shows exactly the tracked pose.
4. A Blueprint can throw a prop at a character.
5. The session simulates physics one time. Each renderer, the VMC sender, and the guest pose show the same result. No renderer runs rigid body physics.
6. The OBS output keeps the motion while the editor is minimized.
7. A physics failure never stops a frame.
8. The cost has a budget, and the cost is measured in the running app.

## Non-goals

These items are later work. This design keeps each one possible.

- Thrown copies of a prop (many balls from one prop). Spec 1 throws the scene prop itself.
- A knockout, a fall, or a reaction of the legs. Hips and legs stay on tracking.
- Hit events as Blueprint triggers.
- Colliders from a stage mesh. The floor is a plane at height 0.
- Collision between two characters.
- The host's physical props in the view of a guest.
- A crowd (spec 3), tracking-loss continuation (spec 2), and walking (spec 4).
- Collision between a prop and hair or a skirt. Spring bones stay in each renderer ([spring bones design](2026-11-18-spring-bones-design.md)), and the session does not have their result.
- More than 2 posed characters. The frame allows 2 avatar poses (`RuntimeFrameSchema`, `packages/contracts/src/schema.ts`).

## Anti-goals

- A calm character that moves differently from its tracking because physics is on.
- A prop or a reaction that looks different in the preview and in OBS for the same session frames.
- A stream of solver state (velocities, contacts, joint state) from the session to a renderer.
- A jump of the pose when a reaction starts or ends.
- A frame that fails or stops because the engine failed.

## Decisions made with the owner

| # | Decision | Rejected alternative | Date |
| --- | --- | --- | --- |
| O1 | The hit reaction is a hybrid. The bodies of a character are kinematic and follow tracking. They become physical only when a prop hits them, for a short time | A procedural push only (no bodies and joints); an active ragdoll that is always on. The always-on mode is the same system with the weight fixed at 1, and it stays a later test on a real avatar | 2026-12-06 |
| O2 | "Dozens of characters" means a crowd of characters that play animation, plus a few tracked performers. The crowd is its own spec | Dozens of tracked guests with live motion; both | 2026-12-06 |
| O3 | Physical scene props come first. Thrown copies come later | Thrown copies first; both in spec 1 | 2026-12-06 |
| O4 | Approach 1: the Rapier npm package in the session worker, behind a small interface. Physics is one more layer after the pose | Approach 2 (own Rust crate, built to WASM) as the first step; approach 3 (move the final pose into the session first) | 2026-12-06 |
| O5 | Three rules for remote viewing. (a) No renderer runs rigid body physics, and no solver state goes on the wire. (b) The reaction is part of the flattened pose, and a test proves it. (c) The number of physical props has a limit | Each client simulates props from session inputs, as spring bones do | 2026-12-06 |
| O6 | The limit is 16 physical props. The owner expects more props later. The limit is one constant. The real walls are the 64-entity scene limit and the JSON frame, and the spec for thrown copies is the place to lift them | None discussed | 2026-12-06 |
| O7 | The stability run of the reaction gate is 5 minutes | 10 minutes (the proposal of the designer) | 2026-12-06 |
| O8 | The order of the four specs in the table above | None discussed | 2026-12-06 |

## Research facts

All measurements are on the owner's Mac (Apple M3 Pro, macOS 27.2.1), with `@dimforge/rapier3d-compat` 0.21.0, in Node v26.15.1 (V8) and in the macOS `jsc` shell (JavaScriptCore). Raw output and scripts: [research](../../evaluation/rigid-body-physics/research/README.md).

Limits of the evidence:

- The character is a synthetic humanoid of 17 capsules. No avatar file was used.
- No script ran in the WebView worker of the app. The cost there is unknown.
- The recorded run is from 2026-12-22. The machine had other work during that run (load averages near 9). The first run, on 2026-12-06, gave step times 19% to 46% lower. Its raw output was not kept, and the cause of the difference was not isolated. Read the times below as an upper estimate for this machine. The follow errors and the hit results do not depend on the load, and they are the same in the two runs.

### Rapier is not in the repository

No JavaScript manifest and no Rust manifest names Rapier or another rigid body engine. The physics-like code today is: VRM spring bones in each renderer, the Blueprint nodes Pendulum and Bouncy Spring, and the snow GPU compute. The bitecs adapter of the session (`packages/session/src/ecs.ts`) passes transforms through.

### Cost of one 60 Hz tick

Mean time in ms for 2 / 24 / 96 characters. Each character has 17 bodies and one ball that hits it again and again. The time includes the pose write, the step, and the read of each body.

| Model | JavaScriptCore | V8 |
| --- | --- | --- |
| Kinematic: the bodies follow a pose | 0.05 / 0.46 / 1.47 | 0.14 (warm-up) / 0.35 / 1.26 |
| Active ragdoll, hips pinned, 1 step | 0.13 / 1.41 / 5.95 | 0.11 / 1.36 / 4.45 |
| Active ragdoll, hips pinned, 4 steps, stiff motors | 0.45 / 5.22 / 22.2 | 0.36 / 4.18 / 18.0 |
| Active ragdoll, free, 1 step | 0.17 / 1.95 / 8.91 | 0.13 / 1.60 / 7.95 |
| Active ragdoll, free, 4 steps, stiff motors | 0.61 / 7.52 / 35.7 | 0.48 / 6.06 / 27.2 |

A tick at 60 Hz is 16.7 ms. All 80 recorded bench runs ended with finite values. Kinematic bodies for 96 characters use about 1.5 ms. An active ragdoll that is always on for 96 characters uses about 6 ms with 1 step, and it does not fit in the tick with 4 steps.

### An active ragdoll with joint motors does not hold a pose

- With gravity, a pinned ragdoll hangs from its hips. The head ends at 0.50 to 0.56 m with soft motors, and at 0.78 to 1.51 m with stiff motors. The rest height is 1.57 m.
- Each free ragdoll falls. The head ends at 0.10 to 0.11 m in each run.
- Without gravity, a pinned ragdoll with joint motors follows a moving pose with an elbow error of 1.4° to 15.3° RMS and a lag of 0 to 150 ms. The spine error is 9.8° to 15.4° RMS with a lag of 83 to 500 ms.

The gains were not tuned for each joint. The result is a fact about this simple setup. It is not proof that an always-on active ragdoll cannot work.

### The reaction model: a pose spring on velocity

`reaction.mjs` uses a different model. Hips and legs are kinematic. The spine, chest, neck, head, and arms are dynamic bodies on spherical joints, with gravity scale 0. In each tick, a spring pulls each dynamic body to its tracked position and orientation. The spring changes the velocity of the body, so it does not depend on the mass. It adds the velocity of the tracked pose (feed-forward). It uses no joint motor.

    dw = (wn² · rotation error + 2 · wn · (tracked angular velocity − w)) · dt
    dv = (wn² · position error + 2 · wn · (tracked linear velocity − v)) · dt

Follow error with no hit, RMS for head / chest / elbow / hand:

| Motion | wn 20 rad/s, with feed-forward | wn 20 rad/s, without feed-forward |
| --- | --- | --- |
| 0.5 Hz swing of 14° | 2.0° / 1.0° / 2.1° / 2.6°, head position 1.5 cm max | 10.4° / 5.2° / 10.3° / 12.9° |
| 2 Hz swing of 14° | 4.7° / 3.2° / 6.6° / 8.2°, head position 4.4 cm max | 32.4° / 15.2° / 29.8° / 37.3° |

A ball of 0.1 m radius hits a head of 4.82 kg:

| Ball | wn | Head turns | Head moves | Back within 1° and 1 cm |
| --- | --- | --- | --- | --- |
| 0.3 kg at 6 or 12 m/s | 10, 20, 40 | 2.8° to 3.5° | 1.5 to 2.1 cm | 67 to 500 ms |
| 5.03 kg at 6 m/s | 20 | 16.8° | 8.9 cm | 533 ms |
| 5.03 kg at 12 m/s | 20 | 45.5° | 16.6 cm | 567 ms |
| 5.03 kg at 12 m/s | 10 | 123.5° | 30.9 cm | 1867 ms |
| 5.03 kg at 6 m/s | 40 | 6.5° | 4.1 cm | 183 ms |

The last column is the first frame after the hit in which the head alone is within 1° and 1 cm. It is not the end rule of the design, which needs all bodies within the limits for 10 ticks.

What these numbers tell us:

- The model needs no joint motor. It uses public API only.
- The follow error is not zero. A character must stay kinematic while nothing hits it (goal 3).
- The follow error hides the effect of a light prop: with the 0.3 kg ball, the peak is the same at 6 m/s and at 12 m/s. The reaction needs a strength scale.
- A heavy and fast prop turns the head too far. The reaction needs an angle limit for each bone.

**In each hit run, the upper-body bodies were dynamic before the ball arrived.** The design starts a reaction from kinematic bodies at the moment of the contact and adds the impulse by a call. No script measures that start. The reaction stays a candidate until the gate in "Verification" passes. The gate passed on 2026-12-23 (see "Unknown").

### Facts about the Rapier JS package

- The package is `@dimforge/rapier3d-compat` 0.21.0, license Apache-2.0. `rapier.mjs` is 4.1 MB with the WASM inside (1.66 MB with gzip).
- A joint from `JointData.spherical` reports `type()` 6 (Generic). The motor methods of the typed class are then not available. The raw call `joint.rawSet.jointConfigureMotorPosition` works, but it is not public API.
- Multibody joints have no motor API in the JS package.
- Contact force events are available (`drainContactForceEvents`, with a threshold for each collider).
- The content security policy of the app already allows WASM (`'wasm-unsafe-eval'`, `apps/desktop/src-tauri/tauri.conf.json`).

### Remote viewing

The later plan is one origin hub that sends the live scene to about 100 client devices, and each device renders the scene ([spring bones design](2026-11-18-spring-bones-design.md)). For spring bones, each renderer runs the same solver, because a stream of spring results makes the hub egress 4 to 7 times larger. Rigid contacts are different: a small difference in one contact changes where a prop ends. Clients that simulate props do not agree with each other.

Payload estimates for a binary wire that does not exist yet:

- A moving prop: position and rotation as 7 float32 values, 28 B, at 60 Hz: about 13 kbit/s for each client.
- 16 moving props: about 215 kbit/s for each client.
- A character pose: about 340 B at 60 Hz, about 163 kbit/s of payload ([ADR 0001](../../adr/0001-multiplayer-collab-relay-and-transport.md)).
- A hit reaction adds nothing: it is in the pose.

## Current code facts

- The session worker is the one authority for scene state and the simulation tick (`packages/session`). The host clock runs at 60 Hz. A late tick is skipped, so the step is variable: `tick = floor(elapsedMs · 60 / 1000)`.
- `advance()` in `packages/session/src/session.ts` evaluates in this order: Blueprint step, tweens and idle, the shown scene (`adapter.evaluate`), snow cover, expressions, look-at, tracking (`tracking.evaluate`), animation (`composeAvatarAnimation`), expressions and blend shapes, bone offsets (`composeBoneOffsets`), spring resets, then the frame.
- An `AvatarPose` holds rotations: `baseBones`, `bones` with a weight and a space (`raw` or `normalized`), `root`, `boneOffsets`, `boneTranslations`, `boneScales`. The session has no world-space skeleton, no velocities, and no body shapes.
- The renderer makes the final blend (`createAvatarBinding().apply`, `packages/renderer/src/avatar-pose.ts`). `guestPoseOf` (`packages/session/src/guest-pose.ts`) and `vmcSendPose` (`packages/session/src/vmc-send.ts`) repeat that blend in data.
- A bone offset turns the bone in the frame of its parent after the pose: `local = offset · local`. `boneOffsets` allows 55 bones. The renderer, `guestPoseOf`, and `vmcSendPose` all read it.
- `guestPoseOf` drops a `raw` bone when the rig does not have identity rest rotations (`rig.identityRest`).
- `AvatarRig.restPositions` are local node translations (`vrm_rig`, `apps/desktop/src-tauri/src/assets/vrm.rs`). They are not model-space positions. An asset record has no bounds.
- A prop is a `mesh` entity with a source (`box`, 1 × 1 × 1, or `asset`) and a transform. Entities have no parent.
- Limits: 64 entities in a scene, 2 avatars, 2 avatar poses in a frame, 256 KiB for a JSON frame (`packages/contracts/src/schema.ts`).
- Tracking loss: a source keeps full weight for 500 ms, then fades to idle in 250 ms (`packages/session/src/tracking.ts`). A remote pose is extrapolated for 100 ms at most (`packages/session/src/remote-playout.ts`).
- `trackingProbe` is a read-only session method that the host router relays (`SESSION_METHODS`, `packages/session/src/session-api.ts`; `service/router.rs`). The MCP tool `tracking_probe` maps to it (`apps/mcp/src/tools.ts`).

## Approaches

1. **Selected: the Rapier npm package in the session worker, as a layer after the pose.** The session computes a skeleton from the final pose data, moves kinematic bodies, steps the world, and writes results into the frame fields that exist. It is the smallest change, and it needs no new process and no change to a renderer.
2. **Own Rust crate on Rapier, built to WASM.** It gives the full Rapier API (motors on each joint type, multibody joints) and the same code can run native later. It costs a build step, a binding layer, and more time before the first result. It is the planned replacement if the gate of the reaction fails with the npm package.
3. **Move the final pose into the session first.** The session then owns the final blend that the renderer, `guestPoseOf`, and `vmcSendPose` repeat today. A crowd needs this. Spec 1 does not: the reaction fits the bone offset layer, and the skeleton only reads pose data. This approach belongs to spec 3.

Rejected: native Rapier in the Rust host. The host does not own scene state, and each tick would need a round trip between the host and the session worker.

## Design

### Scope of spec 1

In scope:

- A prop has a physics setting: Off, Dynamic, or Fixed. The shape is a box, a sphere, or a capsule from the bounds of the model. A prop has a mass, a bounce, and a friction.
- The world has a floor at height 0. A Fixed prop is a platform or a wall.
- A character collides with physical props. It has one kinematic body for each main bone.
- A hit on the upper body (spine, chest, neck, head, arms) makes a reaction. Each character has a reaction strength.
- The Blueprint node Launch Prop.
- A Physics section in the Inspector for a prop and for a character. MCP uses the same scene patch.
- Physics state is runtime state. The saved transform of a prop is its start place. Physics never changes the scene revision.

### Where physics runs in a tick

A new physics stage runs in `advance()` after `composeBoneOffsets` and before `advanceSpringResets`. At that point the pose of each character is final for the tick.

1. Compute the skeleton of each character that has bodies, from the pose before the stage adds physics offsets.
2. Move the kinematic bodies to the skeleton. Apply launches.
3. Step the world. The step is fixed: 1/60 s. The stage makes one step for each session tick since the last frame, and 4 steps at most. It drops the ticks above 4, so a long pause causes no catch-up.
4. Write the transform of each Dynamic prop into the evaluated scene of the frame. Write the reaction of each character into its bone offsets.

Rules:

- The engine loads only when a scene has a physical prop. A scene without one costs nothing. The load is asynchronous: while the engine loads, the props stay at their saved places and the frames continue.
- Code that runs before the stage reads the input transform of a Dynamic prop, not the simulated one: look-at, camera follow, Blueprint reads, and `scene_inspect`. This is a limit of spec 1.
- The stage never commits. It changes only the evaluated scene and the poses of the frame.
- The input transform of a Dynamic prop (the saved transform with overrides, before the stage) is its start place. When that input changes (a patch, a gizmo drag, a Blueprint move), the body goes there with zero velocity.
- A Fixed prop follows its input transform in each tick, so a tween can move a platform. The engine moves it as a kinematic body, so a Fixed prop that moves pushes Dynamic props.
- A scene replace or a new session makes a new world.
- The renderers do not change. They draw the evaluated scene and the poses as before.

### Units

All units are in `packages/session/src`.

| Unit | Purpose |
| --- | --- |
| `skeleton.ts` | Pure. From a pose, a rig, a root, and the entity transform, it gives the world-space position and rotation of each humanoid bone. It takes the flattened local rotations from `blendBones`, the function that `guestPoseOf` also uses (normalized frame, VRM 1 axes). It does not make a new copy of the blend. It adds three things that `guestPoseOf` does not do: on a rig without a chest it puts the chest value on the spine, as `resolveChest` in the renderer does; it changes the rest positions of a VRM 0 model to the VRM 1 axes; and it moves only the hips with a normalized position, as three-vrm does. The rotation of a bone is its rotation from the rest pose, so it is the identity at rest on VRM 0 and on VRM 1 (slice 1, 2026-12-23) |
| `physics/plan.ts` | Pure. From the scene, the asset records, and the limits, it gives the plan of bodies: shapes, sizes, masses, and the reason for each entity that gets no body |
| `physics/engine.ts` | The interface to an engine, in plain data: make a world, set bodies, step, read transforms and contacts. No Rapier type is in it |
| `physics/rapier-engine.ts` | The only file that imports Rapier |
| `physics/reaction.ts` | Pure. The state of a reaction, the pose spring, and the offsets with their limits |
| `physics/stage.ts` | The stage: it connects the units to `advance()` |

`skeleton.ts` has the same limit as `guestPoseOf`: a character with `raw` bones on a rig without identity rest rotations has no skeleton. That character gets no bodies, and the probe gives the reason.

### Data

Scene (`packages/contracts`, with the Rust mirror):

- A `mesh` entity gets an optional `physics` group: `body` (`dynamic` or `fixed`), `shape` (`box`, `sphere`, or `capsule`), `mass`, `bounce`, `friction`. No group means Off. The patch operation is `setMeshPhysics`; `null` removes the group.
- An `avatar` entity gets an optional `physics` group: `collide` (boolean) and `reaction` (0 to 2). No group means `collide` on and `reaction` 1. With `collide` off, the character has no bodies, and it does not react. The patch operation is `setAvatarPhysics`.
- `LIMITS.physicalProps` is 16. A patch that makes a 17th physical prop fails with a structured error.
- Visibility does not change physics. A hidden physical prop still collides.

Asset records. The host computes these at import and fills them for older records at startup:

- `bounds`: the model-space box of the model at rest, for props and for avatars.
- `rig.modelPositions`: the model-space position of each humanoid bone at rest.

Both values are in the frame of the file, as `rig.restPositions` is. A VRM 0 file faces the other way: `skeleton.ts` changes the sign of x and z for it, as the renderer and `guestPoseOf` do. Catboy is a VRM 0 model, so the fixture of slice 1 must have a VRM 0 case.

Frame: no new field. A prop transform is in the evaluated scene. A reaction is in `boneOffsets`.

Never saved: velocities, body states, and reaction state.

### Bodies of a character

- Bodies: hips, spine, chest, neck, head, upper arms, lower arms, hands, upper legs, lower legs, feet. That is 17 at most. A rig without a chest has 16.
- Shapes: a capsule from each limb bone to its child bone; a capsule across the body for the hips, the spine, and the chest; a sphere for the head and for each hand (C14).
- Sizes: from the shoulder width, the hip width, the bone lengths, and the top of the bounds, multiplied by the entity scale. One table of ratio constants holds the proportions.
- The bodies are kinematic. They follow the skeleton in each tick.
- A teleport (a jump of the entity transform or of the root) moves the bodies without velocity, so a teleport does not hit a prop.
- A body of a character collides with Dynamic props only. It does not collide with a body of a character, with a Fixed prop, or with the floor (C15).
- A hidden character, or a character with Collide off, has no bodies (C16).

### Hit reaction

| Phase | Rule |
| --- | --- |
| Trigger | A Dynamic prop hits an upper-body body, and the impulse of the contact is above a threshold |
| Start | The upper-body bodies of that character become dynamic, on spherical joints, with gravity scale 0. Each body keeps the velocity of its tracked motion. The stage applies the impulse of the hit to the body at the contact point, multiplied by `reaction` |
| While it reacts | The pose spring of "Research facts" pulls each body to its tracked position and orientation. The anchor of each joint follows the tracked pose, so a shoulder or an upper chest, which have no body, can move the arm or the neck. Hips and legs stay kinematic |
| Output | The rotation difference of each bone goes into the bone offset layer, with a maximum angle for each bone |
| End | All bodies are within 1° and 1 cm of the tracked pose for 10 ticks, or the time limit passed. The time limit was 3 s in the approved design; the spike changed it to 0.5 s (C19). The offsets fade out in 0.2 s. The bodies become kinematic again |

- `reaction` 0 means that the character collides and never reacts.
- A calm character has no dynamic body and no joint, so it adds no solver work.
- A new hit during a reaction adds its impulse and starts the time limit again.
- The fade is one weight for each character, from 0 to 1, that scales the offset angles. A hit during the fade moves the weight back up at the same rate, so the offsets do not jump. The bodies stay dynamic until the weight is 0 (C13).
- The impulse scale for `reaction` 1 is a gain constant (C11). The research cannot separate a light hit from the follow error, so the start value is an estimate.
- A contact is a hit only when the prop moves toward the body faster than a threshold. A prop that rests on a body, and a limb that strikes a prop at rest, start no reaction. The impulse that the stage applies has a maximum (C12).

### The reaction offset

The offset of a bone is local. It is not the world difference of the bone, because a world difference on each bone of a chain turns the chain two times.

For a bone `b` with a body:

- `T_b` is its rotation in the target skeleton (the tracked pose with Blueprint offsets, in model space). `S_b` is the rotation of its body, in model space.
- `D_b = S_b · conj(T_b)` is the difference of the bone. For the hips, `D` is the identity.
- `a` is the nearest ancestor of `b` that has a body. `p` is the humanoid parent of `b`. A bone without a body (a shoulder, the upper chest) follows its ancestor.
- The physics offset is `O_b = conj(T_p) · conj(D_a) · D_b · T_p`.

Rules:

- The offset is in the pose frame (the normalized frame with the VRM 1 axes), as each bone offset is. The renderer applies the VRM 0 sign as it does today.
- The maximum angle applies to `O_b`: the stage keeps the axis and reduces the angle.
- The fade at the end scales the angle of `O_b` to 0.
- The layer value of the bone is `O_b · B_b`, where `B_b` is the offset that Blueprints and look-at wrote. The physics offset is on top.
- The stage writes 10 bones at most for each character (spine, chest, neck, head, 6 arm bones). The limit of `boneOffsets` is 55.
- Only rotations go out. The joints hold the positions.

`offset-check.mjs` in the research folder checks this formula with 200 random poses, with bones that have no body in the chain. The worst error is below 0.0001°.

### Limits of the reaction in spec 1

The gate runs of slice 5 on Catboy (2026-12-23, [evidence](../../evaluation/rigid-body-physics.md#slice-5-hit-reaction)) and the session tests gave the numbers of this list. The gate passed on 2026-12-23 with these limits: the owner decided the look on the OBS clips of a launch at the head, and accepted the 5-minute run as stable with one stop of the minimized session ([issue #379](https://github.com/danirukun/opensekai/issues/379)). The look of a reaction during fast tracked shoulder motion was not in those clips.

- The first contact is against a kinematic body, which does not move. A heavy prop bounces back more than it would from a body that gives way. A prop does not push a body that reacts either, because of the mass scale (C24).
- A limit of the offset angle means that the shown pose and the body can differ during a strong hit.
- The end rule does not always pass for a character whose shoulders or arms move fast, and the time limit of 0.5 s (C19) then ends the reaction. With shoulders that turned by 20° at 1 Hz, 7 of 20 reactions on Catboy had the length of the time limit (42 or 43 ticks in the frames, with an error of 1 tick), and each offset was below 1° after 18 to 31 ticks. In each case the pose was back on its source 0.65 s to 0.72 s after the hit. With the first code of slice 5 (joint anchors that stayed at their places of the hit), the end rule did not pass with arms that turn 41° in a second or more. The first design had a time limit of 3 s here; the spike changed it.
- The reaction of the head is near its maximum for a ball of 1 kg at 8 m/s (C12): the neck turned 21.1° and the head 19.0°. A heavier or a faster prop gives about the same reaction, and a lighter prop gives less. In the running app, 10 kg to 1000 kg at 8 m/s and 1 kg at 30 m/s gave 20° to 21° on the neck; only 1000 kg together with 30 m/s gave less (2.6°, and 4.2° on the head). A trace in Node gives the cause: from 15 m/s the ball can touch the neck and the head in one step, the largest contact then can be on the neck, and the limit of R9 uses the small mass of the neck. The mass of the prop is not a factor. The choice of the hit body is a candidate design question for the owner.
- A hit on a hand or on an arm turns the hand far: 29.6° for a ball of 1 kg. The velocity change of a hit is the same for each body, and for a small body near its joint that is a large angle.
- Reaction 2 is at the limits for that ball: the neck at 30°, and 8° in one tick.
- Corrected on 2026-12-23: with the first code of slice 5, shoulders that turned fast put the arms at their limit. A VMC source turned the two shoulders by 20° at 1 Hz, and the hands and the lower arms were at 45° in 2 of 10 launches at the head. The cause was the anchor of the joint of an upper arm, which stayed at its place of the hit while the shoulder moved the arm ([slice 5 contract](../../../spdd/prompt/2026-12-23-physics-5-hit-reaction.md), V4). The anchors now follow the tracked pose: in 20 launches of the same case no arm bone had more than 1.7°.
- A ball that bounces on a body can hit it two times.
- A prop of about the scaled mass of a body still pushes a body that reacts. In the session test, a box of 1000 kg on a hand pushed the arm to its limit during a reaction.
- A frame of the session can have 2 ticks. The output then shows the change of 2 ticks in one picture: 12° at most with Reaction 1 on a Mac under load.
- The skeleton ignores `boneScales`. A scaled bone has a body of the size without the scale.
- The size of the reaction changes with the scale of the character. In the running app, a ball of 1 kg at 8 m/s turned the neck 30° (its limit) at scale 0.5, 21.1° at scale 1, and 4.1° at scale 1.5. Two things change. The first is the mass of a prop at which a hit is at its maximum: about 1 kg at scale 1, between 1 kg and 10 kg at scale 1.5, and 0.1 kg or less at scale 0.5. The mass of a body comes from its volume, and the limit of the impulse of a hit comes from that mass. The second is the maximum itself: 15.2° at scale 1.5 (with 10 kg and with 100 kg) against 21.1° at scale 1. No rule of spec 1 makes the reaction equal for each scale; if it must be equal is a decision for the owner.
- A change that makes the character calm at once (Collide off, a hidden character, a teleport, a model change, a scene replace) puts the shown offsets at zero in one frame: 14.4° in the running app. The limit of 8° in one tick applies to a reaction that continues.
- A character with `raw` bones on a rig without identity rest rotations has no bodies.

### Launch Prop node

Fields: Prop, Character, Bone (Head, Chest, or Hips), Speed.

- The node puts the prop at its saved place and gives it a velocity. The velocity makes an arc that reaches the bone. If the speed is too low for the distance, the node throws the prop straight at the bone.
- The target is the position of the bone at the moment of the launch. The node does not predict the motion of the character.
- A launch is one effect in the tick budget of the Blueprint runtime.
- The target point is the centre of the body of the bone. The origin of the head bone is at the bottom of the head (C17).
- A prop that is not Dynamic, a character without bodies, or an engine that is not ready gives a runtime error on the graph. The run of the graph fails, as for each other effect that fails (C17).

### Editor and MCP surface

- Inspector, prop: a Physics section with Body (Off, Dynamic, Fixed), Shape, Mass, Bounce, Friction. The other fields are hidden when Body is Off.
- Inspector, character: a Physics section with Collide and Reaction. The Reaction field comes with slice 5, because the setting has no effect before it (C18).
- No helper text. Controls come from `@oshi-connect/ui`. A boolean uses the `visibility-control` checkbox pattern.
- MCP: `scene_patch` carries `setMeshPhysics` and `setAvatarPhysics`.
- One new read-only session method, `physicsProbe`, which the router relays as it relays `trackingProbe`. An MCP tool `physics_probe` maps to it. The probe returns the engine state, the number of bodies, the characters that react, the time of the stage, and the reason for each entity that has no body.

### Failures

- If Rapier does not load, the props stay at their saved places, and the probe gives the reason. The frame continues.
- If a step throws, or a body gets a value that is not finite, the stage makes a new world from the saved places.
- After 3 resets in 10 s, the stage stops until the scene revision changes.
- A Dynamic prop that is more than 100 m from the scene origin returns to its saved place.

### Budget

These are proposals. They become limits when the cost is measured in the WebView worker.

- 1 ms mean for the stage with 16 physical props and 2 calm characters.
- 2 ms mean with 2 characters that react.

Measured on 2026-12-23 in the worker of the WebView on macOS, with other work on the Mac, the lid closed, and the screen locked: with 16 props, 2 calm characters have 1.2 ms to 1.4 ms, and the frames in which 2 characters react have 1.9 ms to 2.3 ms as an estimate. Both are above the proposals. With 2 props, the values are 0.9 ms and 1.7 ms to 1.9 ms. The numbers and their conditions are in "Unknown" and in [the evidence](../../evaluation/rigid-body-physics.md#after-the-anchor-change). The owner sets the limits from measured values; until then these stay proposals.

## Calls made by the designer

The owner approved the design sections. These details were not discussed one by one. The owner can change each of them in review.

| # | Call | Reason |
| --- | --- | --- |
| C1 | The pose spring acts on velocity, with feed-forward and no joint motor | It is independent of mass, it follows a 0.5 Hz motion within 1.0° to 2.6° RMS, and it uses public API only |
| C2 | The reaction offset is local and sits on top of the Blueprint offsets | One layer that the renderer, the VMC sender, and the guest pose already read |
| C3 | `skeleton.ts` and `guestPoseOf` read one shared blend function, `blendBones` (changed in slice 1: the output of `guestPoseOf` has no chest fold, and it adds a position to each bone) | No fourth copy of the blend |
| C4 | The skeleton ignores `boneScales` in spec 1 | Bone scales are from 0.5 to 1.5 and are rare. The error is a body of a slightly wrong size |
| C5 | A Dynamic prop more than 100 m away returns to its saved place | The floor has no edge, so a prop can roll away without end |
| C6 | Launch Prop aims at the bone position at launch time | A prediction needs velocities of the pose, which spec 2 adds |
| C7 | `physics_probe` is an MCP tool, as `tracking_probe` is | The live checks read the probe through MCP |
| C8 | A new hit during a reaction starts the time limit again | A second ball must not cut the first reaction |
| C9 | The floor is always on while the world exists | A Dynamic prop without a floor falls without end |
| C10 | The Inspector shows the saved transform of a Dynamic prop, not the simulated one. A gizmo drag sets a new saved transform | Blueprint overrides already work this way: the saved scene and the shown scene can differ |
| C11 | The impulse scale for `reaction` 1 is a gain constant (start value 2 after the spike, C20) | In the research, a 0.3 kg prop gave the same peak at 6 m/s and at 12 m/s. A light or default prop must give a visible reaction |
| C12 | A hit needs a speed of the prop toward the body (start value 1 m/s), and the velocity change of the hit body has a maximum (start value 2 m/s, times `reaction`) | A prop at rest on a body has a contact impulse in each step, which passes an impulse threshold from about 3 kg. A prop can have 1000 kg |
| C13 | The fade is one weight that goes up and down at one rate. The bodies stay dynamic until the weight is 0 | A hit during a fade that only goes down makes the offsets jump |
| C14 | The hips, the spine, and the chest have a capsule across the body. Each hand has a sphere | A capsule along the spine is too thin for a torso. The research humanoid used capsules across the body |
| C15 | A body of a character does not collide with a Fixed prop or with the floor | A reacting arm must not hit a desk or the floor, which would hold it away from the tracked pose |
| C16 | A hidden character has no bodies. A hidden prop keeps its body | A character is physical by default. A hidden character that stops a ball is a surprise |
| C17 | Launch Prop aims at the centre of the body of the bone. A launch that fails makes the run of the graph fail | The head bone is at the bottom of the head. Each other effect that fails makes its run fail |
| C18 | The Reaction field of the Inspector comes with slice 5, not with slice 4 | A control with no effect misleads the user |

| C19 | The time limit of a reaction is 0.5 s, not 3 s | Spike: the effect of one hit is below 1° after 0.07 s to 0.38 s. With 3 s, a character that moves fast stays on the spring and is not calm between launches. The gate asks for a pose that is back within 1 s |
| C20 | The stage applies the impulse of a hit after the pose spring, in 4 equal parts over 4 steps. The gain start value is 2 | Spike: the spring removed 67% of an impulse that came before it, and one part gave 27.4° of a 28° offset in one tick |
| C21 | One prop gives one hit on a character in 0.2 s. The shown offset of a bone changes by 8° at most in one tick | Spike: 13 to 33 of 140 launches hit more than one time, and the largest change in one tick was 21.7° on a character that moves fast |
| C22 | A prop body loses a part of its spin in each second (start value 1 in each second). The loss also acts in the air | Build of slice 2: the engine has no rolling resistance. In the app, a ball that rolled did not stop and went 85 m from the scene origin |
| C23 | A Fixed prop that moves more than the teleport limits (0.1 m or 30°) in one frame moves without velocity, as a character does. In a frame that drops ticks, each kinematic body moves without velocity | Review of slice 2: a shelf that one patch raised by 0.1 m threw the crate on it at 6 m/s. A frame that was 30 ticks late made a moving shelf throw its crate |
| C24 | While a body of a character is dynamic for a reaction, the engine gives it 1000 times its mass. A prop then does not push it, and it pushes a prop as before. The reaction comes only from the limited impulse of the hit | Stage check of slice 5: with the mass of the plan, a second ball during a reaction took the neck to its limit (30° against 20° from a first ball), also with Reaction 0.25 (24° against 4.8°), and a box of 3 kg on a hand pushed the arm to its limit. A dominance group of the engine stopped the push, but a hand with the group went through a ball (0.04 m against 0.58 m). Limit: a prop of about 1000 times the mass of a body still pushes it |

C11 to C18 came with the slice contracts on 2026-12-23, after the owner approved the design sections. C19 to C21 came from the reaction spike on the same date. C22 and C23 came from the build and the review of slice 2 on the same date. C24 came from the stage check of slice 5 on the same date. The owner has not reviewed C11 to C24.

## Left to the builder

- The constants: spring frequency (start value: 20 rad/s), impulse threshold, impulse scale for `reaction` 1, and the maximum angle for each bone (start values: 30° for spine, chest, and neck; 45° for the head and the arm bones). The builder tunes them on Catboy.
- The table of body proportions.
- The ranges and defaults of `mass`, `bounce`, and `friction` (start values: mass 1 kg, bounce 0.3, friction 0.5).
- The spin loss of a prop body, which makes a prop that rolls stop (goal 1). The engine has no rolling resistance. Slice 2 selected 1 in each second from one check; the owner has not reviewed this value.
- How a sphere and a capsule get their size from the bounds, and how a scale that is not uniform applies.
- How kinematic targets move when a frame has more than 1 step. The candidate is interpolation between the last pose and the new pose.
- How the stage reads the impulse of a contact from Rapier. The contact point and the normal come from the contact manifold, because a contact force event has no point. The spike of slice 5 selects the impulse source: the manifold value, or the momentum change of the prop in the step.
- The names of the reasons in the probe.

## Verification

Unit tests (pure logic):

- The skeleton against vectors from three-vrm, for a VRM 0 model, a VRM 1 model, and a rig without a chest.
- The body plan: shapes, sizes, the limit, and each reason for no body.
- The reaction: the spring, the offset formula, the angle limit, the fade, and the end condition.
- The arc of Launch Prop, with the straight throw when the speed is too low.
- The new schema fields and patch operations, in TypeScript and in Rust.

Integration tests with the real Rapier WASM in Node. The boundary is the WASM engine; a mock cannot show that a ball rests or bounces.

- A ball falls and rests on the floor.
- A ball bounces off a body of a character.
- A launch reaches the head.
- A hit makes bone offsets, and they return to zero.
- The output of `guestPoseOf` has the reaction (rule O5 b).

Live checks on macOS, with the running app, MCP, OBS, and the Catboy avatar:

- OBS evidence for each slice, with the backend, the quality profile, the fixture revision, and the commit.
- Continued motion with the editor minimized.

The gate of the reaction. The reaction is a candidate until Catboy passes each item in OBS (it passed on 2026-12-23; see "Unknown"):

1. A calm character has no physics offsets in the frame.
2. A launched prop turns the head visibly. The pose is back on tracking within 1 s. No jump shows at the start or at the end.
3. A run of 5 minutes with one launch each 2 s stays finite and stable.
4. The time of the stage with 2 characters that react is measured and recorded.

If the gate fails: first make the bodies dynamic before the contact (the prop is near the character). Then use approach 2.

Not verified in spec 1: Windows beyond the build, and remote clients.

Parity: this design changes no status in [the parity checklist](../../warudo-parity.md). Each slice adds a partial entry for CHR-09, BP-08, or BP-10 only for behavior that it verified.

## Candidate slices

Each slice gets its own contract and plan, and each ends with OBS evidence.

1. **Session skeleton.** The asset records get `bounds` and `rig.modelPositions`. `skeleton.ts` is pinned against three-vrm by a fixture.
2. **Physics module, physical props, and the floor.** Settings through MCP, the probe, the failure rules. [ADR 0003](../../adr/0003-rigid-body-physics-in-the-session.md) needs its decision before this slice merges. This slice adds a "Physics path" section to `ARCHITECTURE.md` with a link to the ADR.
3. **Bodies of characters.** Props collide with characters.
4. **Launch Prop node and the Inspector sections.** With a handbook part for props.
5. **Hit reaction, with its gate.** It starts with a spike of the switch from kinematic to dynamic bodies at the contact. The spike needs no product code and can run beside slice 1.

The [dependency plan](../plans/2026-12-23-physical-props-dependency-plan.md) lists the contract of each slice (requirements in `spdd/analysis/`, the seven REASONS sections in `spdd/prompt/`). No code comes before the contract of its slice. The contracts decide the items of "Left to the builder"; where a contract and this section differ, the contract applies.

## Unknown

State after the slices (2026-12-23). The numbers are in [the evidence](../../evaluation/rigid-body-physics.md).

- **The gate of the reaction (slice 5) passed on 2026-12-23.** Each gate item has numbers from the frame values of the running app with Catboy, and no number is against a requirement. OBS on macOS, with its Metal renderer and the new code, showed the transparent background, and 4 local recordings showed a turn of the head after each launch, with the editor visible, hidden, and minimized, at about 53 new pictures in a second from the page. Gate items 3 and 4 ran there with the window minimized. The owner decided on the clips of those recordings that the turn is visible and has no jump. In the 5-minute run, the session stopped answering for about 2.5 s, the app closed and opened its connection, and 2 launch calls failed; the owner accepted the run as stable, and [issue #379](https://github.com/danirukun/opensekai/issues/379) tracks the stop. Thus spec 1 (approach 1) stays, and approach 2 is not necessary for this gate (the rule "If the gate fails" did not apply). The budgets stay proposals until the owner sets them.
- The cost of the stage is measured on one Mac (M3 Pro) with other work on it (load average 5 to 10), with the lid closed and the screen locked. Release bundles of the code before and after the anchor change, run in turn, gave equal values. With 2 characters that react, the mean of the probe windows is 1.2 ms to 1.3 ms with 2 props and 1.5 ms to 1.8 ms with 16 props, and the estimate for the frames of a reaction only is 1.7 ms to 1.9 ms and 1.9 ms to 2.3 ms. **Against the budget proposals, with 16 props:** that estimate is above 2 ms in 5 of 6 runs, and 2 calm characters have 1.2 ms to 1.4 ms, above 1 ms. With 2 props the values are below the proposals. One earlier release run gave lower values (0.9 ms and 1.1 ms with 16 props); the condition of that run is not known. The development build gave about 1.4 ms and 1.8 ms for the estimate. Single frames of 9 ms to 85 ms came in each state, and their cause is unknown. In Node the same stage has 0.13 ms for 2 calm characters and 0.21 ms to 0.23 ms for 2 characters in a reaction. A candidate cause of the factor of about 10 between Node and the app: in these runs each thread of the web content process of the app had the background priority of the scheduler, and at that priority the same code is 5.8 times slower in Node (0.79 ms and 1.28 ms). The cause of that priority is not known, and the priority for a visible window was not read. The cost with the screen unlocked and the app in front, with no other work, on a different Mac, and in a release bundle on Windows is unknown. In a debug build in the Windows VM, the mean with 1 character and 1 prop was below 0.3 ms. The budgets stay proposals until the owner sets them from measured values.
- The load time of the Rapier module was 172 ms to 182 ms in the development build, 271 ms to 456 ms in release bundles on the Mac with other work on it (702 ms in one start), and 456 ms in WebView2 in the Windows VM (364 ms in a later pass). The first frame of a world had 4 ms to 19 ms, and the first launch after the start of the application had a stage frame of 10 ms to 12 ms.
- The look of a reaction on a character that a person moves with a tracker, and for a hit from behind. The runs used the rest pose, the idle animation, a pose preset, transform patches, and a scripted VMC source (a still pose, slow motion, fast shoulders, and a source that stops). Videos of those cases are in the evidence.
- Body proportions on real avatars are measured for Catboy only.
- Whether an always-on active ragdoll with tuned gains for each joint can hold a tracked pose. The research used one gain for all joints.
- The place of the session in a later architecture (a worker in the app, or an own runtime process). The engine interface keeps both possible.
