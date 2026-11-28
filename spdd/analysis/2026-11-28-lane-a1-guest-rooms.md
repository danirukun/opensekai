# Analysis: Lane A1 guest rooms

Date: 2026-11-28. Scope: issue [#366](https://github.com/danirukun/opensekai/issues/366). Epic: [#364](https://github.com/danirukun/opensekai/issues/364). Source of truth: [ADR 0001](../../docs/adr/0001-multiplayer-collab-relay-and-transport.md). The transport spike [#365](https://github.com/danirukun/opensekai/issues/365) is merged. ADR 0001 stays **Proposed**. The Windows client run is still open.

## Request

A host starts a room. A guest joins. The guest shares a loaded avatar. The guest's motion and face go to the host. The host plays that motion through a jitter buffer and an optional delay. This slice is one way, guest to host. Visemes wait. Spectators stay out.

## What the issue already decides

| Topic | Decision |
| --- | --- |
| Room size | 4: 1 host + 3 guests |
| Pose rate | 60 Hz default. The host can switch to 30 Hz. An automatic drop is in this slice only when it is easy |
| Offset default | 0 ms. Delay only. The whole pose waits together |
| Jitter buffer | Adaptive, 30–100 ms, then interpolate, then at most 100 ms of damped bone extrapolation. Expressions hold. Then hold. Then the stale path after 1 s from the due time |
| Transport | `ex_webrtc` and `str0m` with the OpenSSL backend. LiveKit stays behind its feature flag |
| Link secret | 128 bits, URL fragment, server stores a hash |
| Approval | Every join, including a rejoin, needs one host approval |

## Questions that block the rest of the slice

These items are named and have no value. This slice does not pick a value for them.

1. **Delay slider range.** The offset default is 0. The ADR says the slider range belongs in the slice contract. Issue #366 does not give the minimum, the maximum, or the step.
2. **Host approval timeout.** The issue requires a timeout path. It does not give the duration.
3. **Safety words.** The issue requires matching words from both X25519 keys. It does not give the word count or the word list.
4. **Join-link domain.** The epic says the domain is still open. The ADR example `opensekai.app` is not a decision.
5. **Room code.** The issue says a code is short and always knocks. It does not give the length or the character set.
6. **Landing page.** The acceptance text requires an `https://` handoff. The page needs the domain in question 4.

## This change

`packages/session/src/remote-playout.ts` plays a remote pose with the buffer and the offset. It does not add a control, a room screen, or a link. Those wait on the questions above.
