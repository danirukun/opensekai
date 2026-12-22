# 0003. Rigid body physics runs once in the session

Status: Proposed
Date: 2026-12-22
Owner: danirukun
Related: [#15](https://github.com/danirukun/opensekai/issues/15) (CHR-09), [#90](https://github.com/danirukun/opensekai/issues/90) (BP-10), [physical props design](../superpowers/specs/2026-12-22-physical-props-design.md), [spring bones design](../superpowers/specs/2026-11-18-spring-bones-design.md), [ADR 0001](0001-multiplayer-collab-relay-and-transport.md)

## Context

OpenSekai has no rigid body physics. The owner wants props that fall and bounce, characters that react when a prop hits them, and later a crowd and characters that step and walk after a nudge.

The architecture already gives physics to the session: "Use one authoritative session for motion, animation, physics, and graphs" (foundation contract, R4), and no second authoritative physics loop in a renderer. That rule does not say which engine, where the engine runs, or what goes to the renderers.

Three facts set the limits:

- The session worker is JavaScript. It owns scene state and the simulation tick. The Rust host owns sockets and assets and has no scene state.
- A later product sends the live scene from one origin hub to about 100 client devices, and each device renders the scene.
- Spring bones use a different rule (spring bones design, decision O1): each renderer runs the same solver on inputs that the session owns. That works because a spring chain converges: two solvers with different start states agree again within 1° after 0.8 s to 2.1 s (spring bones research). Rigid contacts do not converge. A small difference in one contact changes where a prop ends, and two clients then show different scenes.

Measurements with Rapier 0.21.0 (WASM) on the owner's Mac, in the JavaScriptCore shell: kinematic bodies for 2 / 24 / 96 characters of 17 bodies each cost 0.05 / 0.46 / 1.47 ms for each 60 Hz tick. The machine had other work during the run, so these are upper estimates. The cost in the WebView worker of the app is unknown.

## Decision

1. Rigid body physics runs one time, in the session worker, as a stage of the session tick. The stage runs after the pose of each character is final.
2. The engine is Rapier, from the npm package `@dimforge/rapier3d-compat`, with a pinned version. One file imports it. The other session code uses an engine interface in plain data, with no Rapier type.
3. Only results go to the renderers, in the frame fields that exist: the transform of a prop in the evaluated scene, and the reaction of a character in its bone offsets. No velocity, contact, or joint state goes on the wire.
4. No renderer and no hub runs rigid body physics.
5. The number of physical props has a limit. The first limit is 16.
6. Physics state is runtime state. It is never saved, and it never changes the scene revision.

Spring bones keep their own rule. They stay in each renderer.

## Options considered

1. **Selected: the Rapier npm package in the session worker, behind an interface.** It is the smallest change. It needs no new process, no build step, and no change to a renderer. The measured cost fits the tick for the planned use.
2. **Not selected now: an own Rust crate on Rapier, built to WASM.** It gives the full Rapier API, which the JS package does not (no motor API on multibody joints; a spherical joint reports a generic type, so its typed motor methods are not available). The same crate can run native later. It costs a build step and a binding layer. It is the planned replacement if the hit reaction fails its gate with the npm package. The engine interface makes that replacement a change of one file.
3. **Not selected now: move the final pose blend into the session first.** A crowd needs it. The first spec does not, because the reaction fits the bone offset layer that the renderer, the VMC sender, and the guest pose already read.
4. **Rejected: native Rapier in the Rust host.** The host has no scene state. Each tick would need a round trip between the host and the session worker.
5. **Rejected: each client simulates props from session inputs (as spring bones do), or lockstep.** Rigid contacts do not converge, so clients would show different scenes. Lockstep needs the same inputs at each tick on each client, a full state transfer for a client that joins late, and an engine build with cross-platform determinism. The selected package is not that build (Rapier has a separate `@dimforge/rapier3d-deterministic` package).
6. **Rejected as the first step: an active ragdoll that is always on.** In the measurements, a ragdoll with joint motors did not hold a pose under gravity, and it followed a moving pose with an error of 1.4° to 15.3° at the elbow. The selected design makes bodies physical only during a hit. The always-on mode is the same system with the weight fixed at 1, so a later test on a real avatar stays possible.

## Consequences

Easier:

- Each renderer, the VMC sender, and the guest pose show the same physics result with no new code, because the result is in fields that they already read.
- A client device needs no physics engine and no WASM for props.
- The engine can change (option 2) without a change to the stage, the contracts, or a renderer.

Harder:

- The session worker pays the whole cost. A crowd of characters with bodies adds to the tick of the session.
- Each moving prop adds to the stream for a remote client. The estimate for a binary wire that does not exist yet: 28 B for each prop at 60 Hz, about 13 kbit/s for each client; 16 moving props are about 215 kbit/s for each client. One character pose is about 163 kbit/s of payload (340 B at 60 Hz, ADR 0001). The limit of physical props is the control for this cost.
- A prop does not collide with hair or a skirt, because the session does not have the spring bone result.
- The session bundle gets a 4.1 MB module (1.66 MB with gzip). It loads only when a scene has a physical prop.

Follow-up work:

- Measure the cost of the stage in the WebView worker, on macOS and on Windows.
- Add a "Physics path" section to `ARCHITECTURE.md` in the change that adds the stage.
- Decide on this ADR before the physics module merges.

## Open questions

- Does the hit reaction pass its gate with the npm package? The design starts a reaction from kinematic bodies at the contact, and no measurement of that start exists.
- What is the cost in the WebView worker of the app?
- Where does the session run later: a worker in the app, or an own runtime process? The engine interface keeps both possible.
- Is the 16-prop limit right for remote viewing? The spec for thrown copies decides the next limit.

## Sources

- [Physical props design](../superpowers/specs/2026-12-22-physical-props-design.md)
- [Rigid body physics research](../evaluation/rigid-body-physics/research/README.md), with [raw output](../evaluation/rigid-body-physics/research/results.txt)
- [Spring bones design](../superpowers/specs/2026-11-18-spring-bones-design.md), decision O1 and its research on convergence
- [ADR 0001](0001-multiplayer-collab-relay-and-transport.md), bandwidth of a pose
- [Foundation contract](../../spdd/prompt/2026-10-02-opensekai-foundation.md), R4
- [Architecture map](../../ARCHITECTURE.md)
