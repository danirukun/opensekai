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

## Collab panel (2026-11-29)

The local QA of commit `3203734e` found that the room controls did not work as a product. The words came from the relay API (`knock`, `approve`, `participant`), the room state stopped when the operator left Settings, and the host had to add a source and type an ID by hand. This section sets the operator view. The relay API and the code keep their names.

### Job and outcome

- Host job: "My friend's character moves in my scene for our stream."
- Guest job: "I get into my friend's scene with my tracking, and I send only what I agreed to send."
- Outcome: a guest moves in the host's scene 5 minutes or less after the two people open OpenSekai (the target of issue 366). The measure is the time to the first motion, and the number of steps that need the handbook. The target for those steps is 0.
- Other tools hired for this job: VNet in Warudo, a Discord screen share of an avatar window, and VDO.Ninja. Each of them starts with "send a link to a friend".

### Model: a game server for friends

The operator already knows this model from games such as Minecraft. One person hosts. That person sends an address to a friend. The friend joins. The host sees who is there. The panel uses that model and its words.

| Relay or code term | Operator sees |
| --- | --- |
| room | Collab (the rail panel) |
| create room | **Start hosting** |
| join link | **Invite link**, with **Copy link** |
| knock (the action) | **Join** |
| knock (the list row) | "`name` wants to join" |
| approve | **Let in** |
| approved participant | a row in **Guests**, and a source in the **Guests** group of the hierarchy |
| safety words | "Words", with one line that tells both people to compare them |
| `sendMotion` consent | **Send my motion** |
| `rememberMotion` | **Remember** |
| participant ID, host secret, wait secret, keys | not shown |

### Flow

1. Host: Collab, **Start hosting**. The invite link shows. **Copy link**.
2. Guest: opens the link, or pastes it in Collab. Types a name. Ticks **Send my motion**. **Join**.
3. Guest sees "Waiting for the host" and 3 words. Host gets a toast and a row: "`name` wants to join", the same 3 words, **Let in**.
4. Host: **Let in**. A `remote` source with the guest's name appears in the hierarchy. The host selects it as the tracking source of a character.
5. Guest sees "Connected". Unticking **Send my motion** stops the motion at once.

### What the panel does not show yet

- Avatar sharing. The relay stores the ciphertext, but the desktop app does not send or read it. A control that does nothing is worse than no control.
- The room code. The relay has no join by code.
- Deny, remove, leave, and stop hosting. The relay has no call for them.

### Other findings of that QA run

- A covered window slowed the pose timer and the MediaPipe capture timer to 1 Hz (WebKit timer alignment for a hidden page). Both now run on the session clock tick, which comes from the host over the WebSocket and is not a window timer.
- The guest sends the newest MediaPipe sample only. A guest with a VMC, iFacialMocap, OpenSeeFace, or FaceKit source sends nothing, and the pose is not the final evaluated pose that issue 366 asks for. This stays open. The correct place is the session worker, on the path that `vmcPoses` already uses.
