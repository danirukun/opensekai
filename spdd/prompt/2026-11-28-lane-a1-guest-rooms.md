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
| D6 | The room controls are a rail panel, Collab. Settings keeps only the relay URL | Keep the controls in Settings |
| D7 | The panel uses the words of a game server for friends: host, invite link, join, accept, guests. See the term table in the analysis | Show the relay API words (knock, approve, participant) |
| D8 | The room state is module state of the Editor window (`collab.svelte.ts`). A panel shows it and does not own it | Keep the state in the panel component |
| D9 | The pose pump and the MediaPipe capture step run on the session clock tick | A window timer, which WebKit slows to 1 Hz for a covered window |
| D10 | A missing relay URL means the hosted relay, `DEFAULT_RELAY_URL` | Stop until the operator types a URL |
| D11 | The panel shows a control only when its path exists. Avatar sharing has its path since D17 | Show controls that do nothing |
| D14 | Each side can end its part. The guest leaves, or takes back its request. The host removes a guest, refuses a request, or stops hosting. The other side sees it in 2 s or less, from its relay read | A push message from the relay, which needs a new channel |
| D16 | The host can share the motion of its character with each guest of the room. It is one room option, off at the start of each room. The poses use the path of the guest poses: the relay already gives the data of one participant to each other participant | A pose path for each guest, or a choice for each guest |
| D15 | A guest source goes out of the scene when its guest is no longer in the room. A guest that comes back has a new participant ID, so the old source has no use | Keep the source and its character links |
| D17 | The guest shares the model of the character that the Character control names, with a consent of its own: **Share my avatar**. One **Remember** stores the two consents | One consent for the avatar and the motion |
| D18 | The avatar goes through the relay as one sealed blob for each guest. The relay keeps the blob in memory, behind one store module, until the host has it and for `AVATAR_TTL_MS` at most. ADR 0001 names object storage with a TTL for the blobs. That move needs a bucket and stays open | Add the object storage in this change |
| D19 | On the host, the model of a guest is a memory asset. The host process holds the bytes. It writes no library file and no show. Only a renderer reads the bytes, from the loopback service | Import the model into the library of the host |
| D20 | The host adds one character for the avatar of a guest and links it to the source of that guest. The character and the bytes go when the guest is no longer in the room or takes the avatar back | The host makes the character and the link by hand |
| D12 | A guest joins in one of two ways, as in ADR 0001. The guest types the room code in the app, or the guest opens the invite link and the link starts the join request in the running app. The two ways need the host approval | A join field for the link only, and no room code |
| D13 | A join request by room ID must send the link secret. A join request by room code has no secret, because a person types the code | Accept a join request that has only the room ID |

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
| `DEFAULT_RELAY_URL` | `https://opensekai-relay.fly.dev` | The relay when Settings has no URL |
| `REQUEST_POLL_MS` | 2000 | Time between two reads of the join requests while the host has a room |
| `GUEST_EXPRESSION_LIMIT` | 64 | Expression weights in one guest pose. The pose channel carries no more |
| `DEFAULT_REMOTE_SMOOTHING` | min cutoff 10 Hz, beta 0.5, derivative cutoff 1 Hz | Smoothing of a guest source without stored values. A local source has min cutoff 5 Hz |
| `GUEST_AVATAR_MAX_BYTES` | 268435456 | The largest model that a guest can share (256 MiB). It is the import limit of the app, so a guest can share each model that it can import |
| `AVATAR_TRIES` | 3 | The tries of one send or one take of an avatar |
| `HOST_TTL_MS` | 300000 | The time without a read of the join requests after which the relay ends a room. The host reads each `REQUEST_POLL_MS` |
| `AVATAR_TTL_MS` | 600000 | The time that the relay keeps a sealed avatar that the host did not take |
| `AVATAR_BUDGET_BYTES` | 301989888 | The sealed avatar bytes that one relay keeps in all rooms (288 MiB): one model of the largest size, and some models of a common size. The relay reads the environment variable of the same name |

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

R15. The relay keeps one sealed avatar for each guest, in memory only. It drops the bytes when the host says that it has them, after `AVATAR_TTL_MS`, when the guest takes the avatar back, when the guest is no longer in the room, and when the room ends.

R16. The settings file can store a relay URL. A YouTube save does not delete that URL.

R17. A change of the rail panel does not change the room state. The host keeps the invite link, the host secret, and the join requests. The guest keeps the participant ID, the words, the consent, and the connection.

R18. The words `knock`, `approve`, and `participant` do not show in the panel. The panel shows the terms of the analysis table.

R19. While the host has a room, the Editor reads the join requests each `REQUEST_POLL_MS`. A request that was not in the last read gives one toast.

R20. **Accept** approves the request and adds one enabled `remote` source with the guest's name and participant ID. A participant that already has a source gets no second source.

R21. The guest sends motion only while **Send my motion** is set and the host let the guest in. A clear stops the motion at once. **Remember** stores the consent and the name in the Editor window storage. Without it, the next start has no consent.

R22. A covered or minimized Editor window does not change the pose rate or the MediaPipe capture rate. The two steps run on each session clock tick.

R23. The hierarchy shows `remote` sources in a `Guests` group.

R24. The status of a `remote` source counts each accepted pose in `packets`.

R25. When Settings has no relay URL, the room calls use `DEFAULT_RELAY_URL`.

R26. The delay control writes each guest source one time for each release of the slider, not for each step of a drag.

R27. The panel lists the join requests oldest first. A new request goes below the rows that show.

R28. The guest sends the final pose of one character from the session frame: the idle base, the tracking of each source kind by its weight, the bone offsets, and the bone translations, as normalized rotations with the VRM 1 axes. A raw bone goes out only on a rig with identity rest rotations. Expression weights above 0 go out, `GUEST_EXPRESSION_LIMIT` at most, the largest first.

R30. The host passes the pose that it plays for a guest source through the smoothing filter of that source, after the jitter buffer and the delay. The Smoothing section of the source changes it. A guest source without stored values uses `DEFAULT_REMOTE_SMOOTHING`: enabled, with a higher minimum cutoff than a local source, because the guest already smoothed the pose. A lower cutoff gives more smoothing. Smoothing off gives the played pose with no change.

R31. The host panel shows the invite link and the room code of the room.

R32. The join field of the guest accepts a room code in any letter case, or an invite link. Other text gives a message and no relay call.

R33. An `opensekai://join/<room>#<secret>` link that the OS gives to the app opens the Collab panel and starts the join request at once, with the stored name. It does not set the motion consent. When the app is in a room, the link gives a toast and no join request.

R34. The relay finds a room by its code. Each room has its own code: when a room has the code that a host sent, the relay makes a new code. A join request with an unknown code gives 404. A join request by room ID without the correct link secret gives 403. A join request that ended does not count in the room size.

R35. **Leave** (and **Cancel** while the guest waits) stops the motion at once, closes the pose channel, and tells the relay. The guest side goes back to the join form.

R36. **Stop hosting** closes the room on the relay and the pose channel of the host. **Remove** takes one guest out of the room, and **Decline** refuses one join request. The relay closes the pose connection of a guest that is no longer in the room.

R37. While a guest is in a room or waits, it reads its place each `REQUEST_POLL_MS` (each second while it waits). When the room is gone, or its place is gone, the guest side stops the motion, closes the pose channel, and shows why. While a host has a room, its relay read gives the guests in the room; a guest that is no longer there gives one toast.

R38. When a guest is no longer in the room of a host, for each reason, the host removes the `remote` source of that guest from the scene.

R39. When the relay does not know the room of a host (a relay restart), the host side closes the room and shows a message.

R40. While a host has a room and **Share my motion with guests** is set, the host sends the final pose of its character (R28, R29) with its own participant ID, at the rate of R22. A clear stops the poses at once. Each new room starts with the option clear.

R41. A guest in a room takes the poses that come in. The first pose with the participant ID of the host adds one `remote` source named `Host`. That source goes out of the scene when the guest is no longer in the room. Poses of other guests have no source on a guest and are not played.

R42. The Collab panel has a Debug part, closed at the start. It shows the role, the relay, the room ID, the participant ID of this app, the host ID on a guest, the state of the pose channel, and the counts of the pose channel: poses, rate, and size sent and received, poses that the channel did not accept, and messages that did not open. It reads the counts each second only while it is open.

R43. The guest shares its avatar only while **Share my avatar** is set and the host let the guest in. This consent is apart from **Send my motion**. **Remember** stores the two consents and the name. A join that an invite link from the OS started (R33) does not use a stored avatar consent: **Share my avatar** is clear for that room until the guest sets it.

R44. With **Share my avatar** set, the panel shows the name of the model, its author, and the license facts of the VRM meta: who can use the avatar, and whether the license allows redistribution. It says that a person who can show a model can copy it. The license does not stop the share.

R45. The host process of the guest reads the stored VRM file of the shared character, seals it with a key that it derives from the room key (AES-256-GCM, with the participant ID as associated data), and sends it to the relay with the participant secret. A model larger than `GUEST_AVATAR_MAX_BYTES` does not go out, and the panel shows a message. A memory asset (R48) does not go out.

R46. In the room, a clear of **Share my avatar** takes the avatar back from the relay. A change of the shared character sends the model of the new character.

R47. The relay takes a sealed avatar only from an accepted guest (participant secret) and gives it only to the host (host secret). The relay reads the body only after the store reserved its size, from the `content-length` header: a request without the header gives 411, a size larger than `GUEST_AVATAR_MAX_BYTES` plus the seal gives 413, and a size that goes over `AVATAR_BUDGET_BYTES` gives 507. A body that does not have the size of its header gives 400. The relay keeps the body in the parts in which it came, with no copy. It gives the avatar to the host in the same parts, as a chunked reply. The reply to the read of the join requests has the avatar ID of each guest that shares an avatar.

R48. When that read names an avatar that the host does not have, the host process downloads the blob, opens it with the room key, and checks the bytes as a VRM import does: the container, no external URI, the VRM version, the humanoid, and the required extensions. Then it keeps the model as a memory asset with a `guest_` ID. A blob that does not open, or a model that does not pass, gives a toast and no character.

R49. A memory asset has no file. It is not in the reply of `assetList`. `GET /assets/{id}` gives its bytes only to a renderer ticket, with `cache-control: no-store`.

R50. For each avatar that the host took, the host adds one character with the name of the guest, at the next free character place. Its body, face, and fingers sources are the `remote` source of that guest.

R51. When a guest is no longer in the room, for each reason, or takes its avatar back, the host removes the character of that guest and drops the memory asset. When the host has no room, it has no memory asset.

R52. **Save Show** writes no character that uses a memory asset.

R54. A send or a take of an avatar that fails starts again, `AVATAR_TRIES` times at most. After the last failure, the guest sees the reason in the panel, and the host gets one toast. The room calls and the avatar calls of one app use one HTTP client, so the reads of the room state use one open connection.

R55. When the relay drops the bytes of an avatar, the room process frees them at once, so the memory of the relay agrees with the count of the store. A room whose host did not read the join requests for `HOST_TTL_MS` ends, with its code, its connections, and its avatar bytes.

R56. An offer of a participant always gets a new connection on the relay, and the relay closes the connection that the participant had. When the motion channel of a guest does not open, the guest side tries again each second and shows the reason while it waits.

R53. While the host takes the avatar of a guest, the row of that guest in the panel shows "Loading avatar…", and the start of the take gives one toast. A large model needs a minute or more, and the host sees the scene, not the panel.

R29. The guest shares the first character of the scene, or the character that the Character control names. Without a character, or without a pose for it in the frame, no pose goes out.

## E — Entities

- `packages/session/src/remote-playout.ts`: buffer delay and playout.
- `packages/session/test/remote-playout.test.ts`: R1–R8.
- `apps/desktop/src/editor/collab.svelte.ts`: the room state and the relay calls (R17, R19, R21, R25).
- `apps/desktop/src/components/CollabPanel.svelte`: the panel (R18, R20, R26).
- `packages/session/src/worker.ts` and `apps/desktop/src/bootstrap.ts`: the `clockTick` message and `tracking.onTick` (R22).
- `packages/session/src/guest-pose.ts` and `packages/session/test/guest-pose.test.ts`: the final pose of the shared character (R28, R29).
- `apps/desktop/src-tauri/src/guest_avatar.rs`: the `guest_avatar` command: describe, send, take, drop (R44, R45, R48, R51).
- `apps/desktop/src-tauri/src/assets/registry.rs`: the memory assets and the check of a guest model (R48, R49).
- `crates/transport-spike/src/room_key.rs`: the seal of an avatar (R45).
- `apps/relay/lib/relay/avatar_store.ex` and `room_server.ex`: the sealed avatars, the budget, and the TTL (R15, R47).
- `apps/desktop/src/editor/guest-avatar.ts`: the license facts, the share decision, and the show without guest characters (R44, R46, R52).

## A — Approach

Write the playout function first. Then add the room controls, the link, the code, the remote source, and the relay URL. The https page stays out. The avatar transfer comes last: the relay store, the seal, the memory asset, then the panel.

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
- A sealed avatar stays on the relay for `AVATAR_TTL_MS` at most. Room exit deletes the blob.
- Do not write the model of a guest to a file, to the library, or to a show. Do not give its bytes to the operator API.
- Do not send audio.
- Do not add a spectator role.
- Do not mark ADR 0001 Accepted.
