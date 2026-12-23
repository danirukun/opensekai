# Physical props and hit reactions — dependency plan

**Spec:** [physical props design](../specs/2026-12-22-physical-props-design.md) (approved 2026-12-23). **Decision record:** [ADR 0003](../../adr/0003-rigid-body-physics-in-the-session.md) (Proposed). **Research:** [rigid body physics research](../../evaluation/rigid-body-physics/research/README.md).

The design has five slices. Each slice gets its own SPDD contract and its own implementation plan. The contracts are written now. Each implementation plan is written when its inputs are known, because later slices depend on facts that earlier slices measure: the cost of the stage in the WebView worker (slice 2), the body proportions on a real avatar (slice 3), and the result of the reaction spike (slice 5, operation 1).

## Slices

| # | Slice | Contract | Needs | Gives to later slices |
| --- | --- | --- | --- | --- |
| 1 | Session skeleton | `spdd/{analysis,prompt}/2026-12-23-physics-1-session-skeleton.md` | — | `bounds` and `rig.modelPositions` on asset records, `HUMANOID_PARENTS`, `skeletonOf` and the `Skeleton` type, the shared vectors `fixtures/pose/skeleton-vectors.json` |
| 2 | Physics stage, physical props, and the floor | `spdd/{analysis,prompt}/2026-12-23-physics-2-props-and-floor.md` | 1 (`bounds`) | The `physics` groups in the scene, `setMeshPhysics` and `setAvatarPhysics`, `LIMITS.physicalProps`, the engine interface, the Rapier engine, the stage with its states, `physicsProbe` and `physics_probe`, the first cost in the WebView worker |
| 3 | Bodies of characters | `spdd/{analysis,prompt}/2026-12-23-physics-3-character-bodies.md` | 1, 2 | The character part of the body plan, `BODY_RATIOS`, kinematic character bodies, the teleport rule for bodies |
| 4 | Launch Prop node and the Inspector sections | `spdd/{analysis,prompt}/2026-12-23-physics-4-launch-prop-and-inspector.md` | 2 (Inspector), 3 (Launch Prop) | The node `prop.launch`, the launch effect, the field kind `dynamicProp`, the Physics sections (Body, Shape, Mass, Bounce, Friction for a prop; Collide for a character), the handbook parts |
| 5 | Hit reaction, with its gate | `spdd/{analysis,prompt}/2026-12-23-physics-5-hit-reaction.md` | 3, 4 | The reaction spike, the reaction, the Reaction field of the Inspector, the gate result, the decision for or against approach 2 |

The contracts of slices 1 and 2 are firm. The contracts of slices 3 to 5 name a "revise when" condition. The integrator reads them again when that condition is true, and changes them before the plan of the slice is written.

## Order and parallel work

```
1 ── 2 ── 3 ──┬── 4 (Launch Prop) ── 5
     │        │
     └── 4 (Inspector sections)
spike (slice 5, operation 1) runs beside slice 1
```

- Slice 1 goes first. It changes the asset record contract in TypeScript and Rust, so the integrator owns it.
- The reaction spike (slice 5, operation 1) can run in a parallel worktree while slice 1 is in work. It touches only `docs/evaluation/rigid-body-physics/research/`. Its result tells us early whether a reaction that starts at the contact can work with approach 1.
- Slice 2 starts after slice 1 merges, because an asset prop takes its shape from `bounds`.
- Slice 3 starts after slice 2 merges.
- The Inspector part of slice 4 needs only the scene contract of slice 2. It can run in a parallel worktree with slice 3: it owns files in `apps/desktop/src` only. The Launch Prop part of slice 4 starts after slice 3 merges.
- Slice 5 starts after slice 4 merges, because the gate uses Launch Prop. Its contract is revised with the spike result before its plan is written. The Reaction field of the Inspector is in slice 5, because the setting has no effect before it.

## Shared contracts and owners

The integrator owns these, and changes them one at a time:

- `AssetRecord` (`bounds`, `rig.modelPositions`) in `packages/contracts` and `crates/contracts`. Slice 1.
- The scene contract (`physics` on `mesh` and `avatar`), the patch operations, `LIMITS.physicalProps`, and the `physicsProbe` method with its result schema, in `packages/contracts` and `crates/contracts`. Slice 2. The probe schema has its final shape in slice 2, with the fields that slices 3 and 5 fill, so later slices do not change the contract.
- The dependency `@dimforge/rapier3d-compat` 0.21.0, `pnpm-lock.yaml`, and `docs/dependencies.md`. Slice 2.
- The engine interface (`packages/session/src/physics/engine.ts`). Slice 2 defines it, with the body classes `prop` and `character` and with the declarations of the 4 members that slice 5 implements. No other slice changes it.
- The Blueprint node `prop.launch` and its effect. Slice 4.

## Rules for every slice

- Read the contract of the slice and the design before code. Record a behavior change in the design and the contract before coding it.
- Each slice ends with OBS evidence in `docs/evaluation/rigid-body-physics.md`, its parity entry in `docs/warudo-parity.md` (verified behavior only), and an `ARCHITECTURE.md` update when it adds a data path.
- Use the Catboy avatar for live checks. Use the running app, MCP, and OBS. A running editor preview is not evidence for the OBS output.
- An unavailable measurement is unknown, never zero. The budgets of the design stay proposals until slice 2 measures the stage in the WebView worker.
- No renderer change in any slice. If a slice seems to need one, stop and record the reason first.
- ADR 0003 gets its decision from the owner before slice 2 merges.
- Do not push or open a pull request until the slice is complete.

## Plans

The owner asked on 2026-12-23 to build the feature in one run. No separate plan document exists for a slice: the Operations section of each contract is the plan of that slice, and the Structure section is its file list.

On one branch, "slice N merges" means: slice N is committed and each test suite is green. At that point the integrator reads the next contract again and changes it before code. No product code of the reaction comes before requirement R4 of the slice 5 contract is done.

| Slice | State |
| --- | --- |
| Reaction spike | Done on 2026-12-23. The result is in the slice 5 contract |
| Slice 1 | Done on 2026-12-23. Evidence: `docs/evaluation/rigid-body-physics.md` |
| Slice 2 | Done on 2026-12-23, with open checks: OBS (checks 3 and 4), the gizmo drag on macOS (it ran on Windows), and the Open dialog. The lid of the Mac was closed in the evidence run, and OBS could not start its renderer. Evidence: `docs/evaluation/rigid-body-physics.md` |
| Slice 3 | Done on 2026-12-23, with open checks: OBS, and the gizmo drag on macOS (it ran on Windows). Evidence: `docs/evaluation/rigid-body-physics.md` |
| Slice 4 | Done on 2026-12-23, with open checks: OBS, the key event on macOS (it ran on Windows), and the Inspector on the Mac. The Inspector and the node fields were checked in the running app on Windows. Evidence: `docs/evaluation/rigid-body-physics.md` and `docs/evaluation/rigid-body-physics/slice-4/ui-check-windows.md` |
| Slice 5 | Built and tested on 2026-12-23. The gate passed on 2026-12-23: each item has numbers from the frame values of the running app with Catboy, the OBS parts of items 1 to 4 and "the editor minimized" ran in OBS on macOS (`1c7bf3fd`), and the owner decided the look of item 2 on the OBS clips. In the 5-minute run in OBS on macOS, the session stopped answering for about 2.5 s and 2 launch calls failed; the owner accepted item 3 as stable, and [issue #379](https://github.com/danirukun/opensekai/issues/379) tracks the stop. With the window minimized on Windows, and with the app hidden on macOS, each reaction ran. With OBS in the Windows VM as the renderer, the pictures and a local recording of OBS showed a reaction, also with the window minimized; these are related results, because the gate names OBS on macOS. A release bundle on macOS and a debug build in the Windows VM gave the same offsets for a launch at the head; in 2 of the 11 launches of the release bundle, no frame had the tick of the largest offset. A tracked run with fast shoulders gave one correction of the contract: the joint anchors of a reaction follow the targets (V4, `54600910`). The live checks on macOS and a pass on Windows ran again after that change. Approach 2 is not necessary for this gate. Evidence: `docs/evaluation/rigid-body-physics.md` and `docs/evaluation/rigid-body-physics/slice-5/` |
