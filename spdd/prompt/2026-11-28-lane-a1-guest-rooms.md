# REASONS: Lane A1 guest rooms

Date: 2026-11-28. Scope: issue [#366](https://github.com/danirukun/opensekai/issues/366). Analysis: [Lane A1](../analysis/2026-11-28-lane-a1-guest-rooms.md). Source of truth: [ADR 0001](../../docs/adr/0001-multiplayer-collab-relay-and-transport.md). Depends on the merged transport spike. Does not start #367. Does not set ADR 0001 to Accepted.

## Decisions

| # | Decided | Rejected alternative |
| --- | --- | --- |
| D1 | `ex_webrtc` and `str0m` with OpenSSL stay the pose path. LiveKit stays behind the `livekit` feature | Switch the primary path |
| D2 | The playout function lives in the session package. Renderers keep reading evaluated state | Play the pose in a renderer |
| D3 | The offset slider is 0 to 2000 ms, step 100 ms. The default is 0 | Invent a different range |
| D4 | Visemes, spectators, accounts, and the https landing page are out of this change | Build the landing page in this pull request |
| D5 | A missing sequence does not hold a later pose. Playout uses send time | Wait for the next sequence number |

## Constants

| Name | Value | Use |
| --- | --- | --- |
| `JITTER_MIN_MS` | 30 | Lower bound of the adaptive buffer |
| `JITTER_MAX_MS` | 100 | Upper bound of the adaptive buffer |
| `EXTRAPOLATE_MS` | 100 | Bone extrapolation limit. Expressions hold |
| `STALE_AFTER_MS` | 1000 | Time after the due instant before the stale phase |
| `ROOM_CAP` | 4 | Already in the relay. Unchanged |
| `JOIN_LINK_HOST` | `opensekai.oshi-connect.net` | The only join-link host |
| `ROOM_CODE_ALPHABET` | `A-Z` and `0-9` | 4 character room codes |
| `KNOCK_TTL_MS` | 300000 | Knock lifetime |
| `OFFSET_MIN_MS` | 0 | Slider minimum and default |
| `OFFSET_MAX_MS` | 2000 | Slider maximum |
| `OFFSET_STEP_MS` | 100 | Slider step |
| `SAFETY_WORD_COUNT` | 3 | Words from `packages/contracts/src/safety-words.ts` |

## R — Requirements

R1. `bufferDelayMs` returns a value from 30 to 100. One sample returns 30. A large arrival gap returns 100.

R2. `playRemote` does not show a pose before `arrivedAtMs + delay + offset`.

R3. The offset is added after the jitter delay. A positive offset does not make the pose stale at the old 500 ms tracking age.

R4. A gap in sequence numbers does not hold the later pose. The function interpolates by send time.

R5. Between two poses, bones use slerp, and positions, root, and expression weights use lerp.

R6. For 100 ms after the newest pose, bones extrapolate with damping. Expression weights stay at the newest pose. After that, the function holds the newest pose.

R7. The stale phase starts 1000 ms after the newest pose's due time. The due time includes the offset.

R8. A negative or non-finite offset throws. The function does not clamp it to 0.

R9. `joinLink` uses `JOIN_LINK_HOST` only. `parseJoinLink` rejects every other host.

R10. `roomCode` reads `ROOM_CODE_ALPHABET` only. A code is 4 characters.

R11. A knock is open for `KNOCK_TTL_MS` and then the relay refuses approval.

R12. `safetyWords` returns 3 distinct words from the review file. The two key orders return the same words.

R13. A `remote` tracking source does not open a UDP socket. Its `offsetMs` is the playout offset.

R14. `ingestRemotePose` feeds `playRemote`. The session shows the pose after the buffer and the offset.

R15. The relay stores avatar ciphertext in memory. Room exit deletes it. The caller supplies the TTL.

R16. The settings file can store a relay URL. A YouTube save does not delete that URL.

## E — Entities

- `packages/session/src/remote-playout.ts`: buffer delay and playout.
- `packages/session/test/remote-playout.test.ts`: R1–R8.

## A — Approach

Write the playout function first. Then add the room controls, the link, the code, the remote source, and the relay URL. The https page stays out. The avatar TTL stays an open duration.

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

- Keep `JOIN_LINK_HOST` and `ROOM_CODE_ALPHABET` as the only copies of those values.
- Do not treat `AVATAR_TTL_MS` as a decided product duration.
- Do not send audio.
- Do not add a spectator role.
- Do not mark ADR 0001 Accepted.
