# Analysis: Lane A1 guest rooms

Date: 2026-11-28. Scope: issue [#366](https://github.com/danirukun/opensekai/issues/366). Epic: [#364](https://github.com/danirukun/opensekai/issues/364). Source of truth: [ADR 0001](../../docs/adr/0001-multiplayer-collab-relay-and-transport.md). The transport spike [#365](https://github.com/danirukun/opensekai/issues/365) is merged. ADR 0001 stays **Proposed**. The Windows client run is still open.

## Request

A host starts a room. A guest joins. The guest shares a loaded avatar. The guest's motion and face go to the host. The host plays that motion through a jitter buffer and an optional delay. This slice is one way, guest to host. Visemes wait. Spectators stay out.

## What the issue already decides

| Topic | Decision |
| --- | --- |
| Room size | 4: 1 host + 3 guests |
| Pose rate | 60 Hz default. The host can switch to 30 Hz. An automatic drop is in this slice only when it is easy |
| Offset default | 0 ms. Delay only. The whole pose waits together. The slider is 0 to 2000 ms in steps of 100 ms |
| Jitter buffer | Adaptive, 30–100 ms, then interpolate, then at most 100 ms of damped bone extrapolation. Expressions hold. Then hold. Then the stale path after 1 s from the due time |
| Transport | `ex_webrtc` and `str0m` with the OpenSSL backend. LiveKit stays behind its feature flag |
| Link secret | 128 bits, URL fragment, server stores a hash |
| Approval | Every join, including a rejoin, needs one host approval |
| Knock lifetime | 5 minutes |
| Safety words | 3 words from `packages/contracts/src/safety-words.ts` |
| Join link | `https://opensekai.oshi-connect.net/j/<room>#<secret>`. The host is the constant `JOIN_LINK_HOST` |
| Room code | 4 characters. The alphabet is `ROOM_CODE_ALPHABET`: `A-Z` and `0-9` |
| Landing page | A later pull request |

## Avatar ciphertext

The blob stays in the room process memory until the room stops. There is no TTL.

## Pose path

The desktop build links the `str0m` client. A guest sends one VMC/OSC bundle after approval. A 4-byte sequence and an 8-byte sender timestamp sit in front of the bundle, then the participant id. AES-256-GCM seals that body. The host plays the decoded pose through `ingestRemotePose`. The `sekai-pose/1` binary layout is deferred. The pose key is an X25519 wrap of a room key. The relay stores the wrap and the ciphertext. It does not store the room key.

## This change

The session plays a remote pose. A `remote` tracking source carries the delay. Settings stores the relay URL and holds the room controls: open, knock, approve, consent, and the delay slider. The https page is not in this change.
