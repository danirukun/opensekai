# REASONS: Lane A1 guest rooms

Date: 2026-11-28. Scope: issue [#366](https://github.com/danirukun/opensekai/issues/366). Analysis: [Lane A1](../analysis/2026-11-28-lane-a1-guest-rooms.md). Source of truth: [ADR 0001](../../docs/adr/0001-multiplayer-collab-relay-and-transport.md). Depends on the merged transport spike. Does not start #367. Does not set ADR 0001 to Accepted.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | `ex_webrtc` and `str0m` with OpenSSL stay the pose path. LiveKit stays behind the `livekit` feature | Switch the primary path |
| D2 | The playout function lives in the session package. Renderers keep reading evaluated state | Play the pose in a renderer |
| D3 | The offset is a non-negative number of milliseconds. The default call uses 0. There is no slider in this change | Invent a slider range |
| D4 | Visemes, spectators, accounts, and a landing page are out of this change | Build them while the domain and the words are open |
| D5 | A missing sequence does not hold a later pose. Playout uses send time | Wait for the next sequence number |

## Constants

| Name | Value | Use |
| --- | --- | --- |
| `JITTER_MIN_MS` | 30 | Lower bound of the adaptive buffer |
| `JITTER_MAX_MS` | 100 | Upper bound of the adaptive buffer |
| `EXTRAPOLATE_MS` | 100 | Bone extrapolation limit. Expressions hold |
| `STALE_AFTER_MS` | 1000 | Time after the due instant before the stale phase |
| `ROOM_CAP` | 4 | Already in the relay. Unchanged |

## R — Requirements

R1. `bufferDelayMs` returns a value from 30 to 100. One sample returns 30. A large arrival gap returns 100.

R2. `playRemote` does not show a pose before `arrivedAtMs + delay + offset`.

R3. The offset is added after the jitter delay. A positive offset does not make the pose stale at the old 500 ms tracking age.

R4. A gap in sequence numbers does not hold the later pose. The function interpolates by send time.

R5. Between two poses, bones use slerp, and positions, root, and expression weights use lerp.

R6. For 100 ms after the newest pose, bones extrapolate with damping. Expression weights stay at the newest pose. After that, the function holds the newest pose.

R7. The stale phase starts 1000 ms after the newest pose's due time. The due time includes the offset.

R8. A negative or non-finite offset throws. The function does not clamp it to 0.

## E — Entities

- `packages/session/src/remote-playout.ts`: buffer delay and playout.
- `packages/session/test/remote-playout.test.ts`: R1–R8.

## A — Approach

Write this contract first. Implement only the playout function. Leave the host screen, the guest screen, the link, the code, and the slider until the open questions in the analysis have answers.

## S — Structure

| Area | Create | Modify |
| --- | --- | --- |
| Contract | this file, the analysis | — |
| Session | `remote-playout.ts`, the unit test | — |

## O — Operations

1. Land this contract.
2. Land the playout function and the unit test.
3. Run the unit test for `remote-playout`.

## N — Norms

- Unit tests for the pure playout rules.
- No test for static copy.
- Long prose is Simplified Technical English.
- ADR 0001 stays Proposed.

## S — Safeguards

- Do not add a slider range, a timeout, a word list, a code shape, or a join domain in this change.
- Do not send audio.
- Do not add a spectator role.
- Do not mark ADR 0001 Accepted.
