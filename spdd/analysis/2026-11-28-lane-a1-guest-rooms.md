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
| room code | **Room code**, 4 characters that a person can say or type |
| knock (the action) | **Join** |
| knock (the list row) | "`name` wants to join" |
| approve | **Accept** |
| approved participant | a row in **Guests**, and a source in the **Guests** group of the hierarchy |
| safety words | "Words", with one line that tells both people to compare them |
| `sendMotion` consent | **Send my motion** |
| `rememberMotion` | **Remember** |
| participant ID, host secret, wait secret, keys | not shown |

### Flow

1. Host: Collab, **Start hosting**. The invite link and the room code show. **Copy link**, or say the code.
2. Guest: opens the link, or pastes it in Collab. Types a name. Ticks **Send my motion**. **Join**.
3. Guest sees "Waiting for the host" and 3 words. Host gets a toast and a row: "`name` wants to join", the same 3 words, **Accept**.
4. Host: **Accept**. A `remote` source with the guest's name appears in the hierarchy. The host selects it as the tracking source of a character.
5. Guest sees "Connected". Unticking **Send my motion** stops the motion at once.

### What the panel does not show yet

- Avatar sharing. The relay stores the ciphertext, but the desktop app does not send or read it. A control that does nothing is worse than no control. The section "Avatar transfer" adds the path and the control.

### Other findings of that QA run

- A covered window slowed the pose timer and the MediaPipe capture timer to 1 Hz (WebKit timer alignment for a hidden page). Both now run on the session clock tick, which comes from the host over the WebSocket and is not a window timer.
- The guest sent the newest MediaPipe sample only. A guest with a VMC, iFacialMocap, OpenSeeFace, or FaceKit source sent nothing, and the pose was not the final evaluated pose that issue 366 asks for. See the next section.

## Final evaluated pose (2026-11-29)

The guest now sends the final pose of one character, not a tracking sample. The session worker makes it from the frame that the renderers get (`guest-pose.ts`): the idle base, the tracking of each source kind by its weight, the bone offsets, and the bone translations. The host plays it as the tracking input of a character, so the host sees the idle motion, the arms, and the body of the guest, and not only the head.

- **Space.** The pose is normalized local rotations with the VRM 1 axes. A normalized value does not depend on the model, so the host can play it on a different model.
- **Raw bones.** A VMC receiver gives raw rotations. They convert to the normalized space only on a rig with identity rest rotations (the same rule as the VMC sender). On other rigs the raw bones stay out. The asset record has no rest rotations, so a full conversion is not possible in the session.
- **Expressions.** The weights are the final weights of the guest's character, with its expression names. Only weights above 0 go out, 64 at most, the largest first: the pose channel carries 64, and the host reads a missing name as 0. A host character with other expression names shows only the names that it has.
- **Character.** The guest shares the first character of the scene. With 2 or more characters, the panel has a Character control.
- **Path.** The session posts the pose to the Editor window for each clock while the guest sends. The window calls the `pose` command, as before. The pose does not go on the publisher WebSocket, so the host router and the wire protocol do not change. This keeps the window on the pose path; a move to the host router is a possible later change.

## Smoothing of guest motion (2026-11-29)

The Smoothing section of a guest source had no effect: the host played the pose with no filter. The owner wants to tune the smoothing of incoming guest motion, with a responsive default and the option to smooth more.

- The host passes the played pose through the One Euro filter of the source, after the jitter buffer and the delay. The Smoothing section of the source changes it, live, as for a local source.
- The guest already smoothed its pose before it sent it. A second filter with the same values adds lag. Thus a guest source has its own default, `DEFAULT_REMOTE_SMOOTHING`: minimum cutoff 10 Hz, and the beta and the derivative cutoff of a local source. A local source has 5 Hz. A lower cutoff gives more smoothing.
- A stale pose keeps the values that showed. The filter does not run on it, so the stale fade starts at the same time as before.

## Two ways to join (2026-11-29)

The owner tested the panel and found that the join flow did not match ADR 0001. The ADR has two ways, and the panel had one field for a pasted link and no room code.

| Way | Guest does | Relay call |
| --- | --- | --- |
| Room code | Types the 4 characters in the Collab panel, then **Join** | `POST /api/rooms/code/<code>/knock`. No secret |
| Invite link | Opens the link in a browser. The page gives `opensekai://join/<room>#<secret>` to the app, and the running app starts the join request | `POST /api/rooms/<room>/knock` with the link secret |

- The two ways need the host approval and show the same 3 words.
- The room ID is in the path of the invite link, so the server of the landing page sees it. The secret is in the fragment, and that server does not see it. Thus the relay must check the secret for a join request by room ID. Before this change it did not.
- A room code is short. A person who guesses a code can send a join request, and the host sees a name that it does not expect and words that do not match. A rate limit on the code route is a later change (ADR 0001, decision 8).
- The link starts the join request with no more input, because the person opened the link to join. It sends the name and the public key of the guest. It does not set the motion consent. **Remember** still sets it: a guest who stored the consent sends motion after the host of that room accepts. This is a difference from the text of ADR 0001, which says that the link opens a dialog only.
- The `https://` landing page is not in this change (D4), and the link host has no address yet. Until the page exists, the guest can paste the invite link in the join field, and `OPENSEKAI_OPEN_LINK` gives a link to the app at the start. Windows does not register the `opensekai://` scheme yet.

## Ending a room (2026-11-29)

The owner found that no side could disconnect. A guest that was in a room stayed there until the app stopped, and a host could not close a room or take a guest out.

| Who | Control | Relay call | Other side sees |
| --- | --- | --- | --- |
| Guest in the room | **Leave** | `POST /api/rooms/<room>/leave` with its wait secret | Toast "`name` left". The guest row and the guest source go |
| Guest that waits | **Cancel** | the same call | The request row goes |
| Host | **Decline** on a request | `POST /api/rooms/<room>/remove` with the host secret | "The host did not accept the request" |
| Host | **Remove** on a guest | the same call | "The host removed you from the room" |
| Host | **Stop hosting** | `POST /api/rooms/<room>/close` with the host secret | "The host ended the room" |

- The relay has no push channel to the apps, so each side sees the change at its next relay read: the guest reads its place each 2 s (each second while it waits), and the host reads the requests and the guest list each 2 s.
- The motion stops before the relay call. A relay that does not answer cannot keep a guest in a room that the guest left.
- **Stop hosting** has no confirm step. A new room has a new link and a new code, and each guest must join again.
- A guest source goes out of the scene with its guest. The character that used it has no tracking source after that.
- The app does not close its room when the app stops. The relay keeps that room until the relay starts again. A heartbeat is a later change.

## Motion from the host, and the Debug part (2026-11-29)

**Motion from the host.** Motion went from a guest to the host only. The owner wants the host to share the motion of its character with the guests, as one option for the room.

- The relay already sends the pose data of one participant to each other approved participant. Thus the host needs no new path: it sends the final pose of its character with its own participant ID, as a guest does.
- The option is **Share my motion with guests** in the host part of the panel, with the Character and Rate controls. It is off at the start of each room, so a host does not share by accident in a new room.
- A guest learns the participant ID of the host from the join reply (`hostParticipantId`). The first pose from the host adds a `Host` source on the guest side, and the guest selects it as the tracking source of a character. Without the avatar transfer, that character is a model that the guest has.
- A guest also gets the poses of the other guests, because the relay sends each pose to the room. They open with the room key. The guest side does not play them yet: it has no names for the other guests. This is the same data path, so a later change needs only the list of the guests.
- The character that the host shares can be one that a guest drives. Then that guest gets its own motion back. The Character control is the tool against that.

**Debug part.** For the test phase, the panel shows what the pose channel does: who this app is in the room, and the counts of poses sent and received. The host process counts them in the `pose` command, where the poses are sealed and sent, so a pose that the channel did not accept shows as dropped and not as sent.

## Avatar transfer (2026-11-29)

After Accept, the host got the motion of the guest, but no character moved: the host had to select the guest source on a model that it already had. The issue wants the guest to share its loaded avatar, and the host to see that avatar move.

**Guest side.**

- **Share my avatar** is a consent apart from **Send my motion**. One **Remember** stores the two. The shared model is the model of the character that the Character control names, because that is the character whose motion goes out.
- Under the control, the panel shows the name of the model, its author, and two license facts from the VRM meta: who can use the avatar, and whether the license allows redistribution. A VRM 0 file and a VRM 1 file name these facts differently, so one pure function reads the two shapes. The license does not stop the share (ADR 0001). The panel also says that a person who can show a model can copy it.
- An invite link from the OS starts the join request at once (R33). A stored avatar consent with such a link would send a model file to the host of a room that the guest did not select in the app. Thus that join starts with **Share my avatar** clear.
- The host process reads the stored file, seals it, and sends it. The file does not go through the window. The seal uses a key that comes from the room key, with the participant ID as associated data, so the relay cannot give the blob of one guest as the blob of another guest.

**Relay.**

- The old routes kept one avatar for a room, as base64 in JSON. A room has 3 guests at most. ADR 0001 estimates a model at 10 MB to 50 MB. The models of the owner are larger: 77 MB, 79 MB, 92 MB, and 244 MB. Thus the limit of one avatar is the import limit of the app, 256 MiB (owner decision, 2026-11-29). The routes now take and give raw bytes, and the room keeps one blob for each guest.
- The relay has 512 MB of memory. A blob stays only until the host says that it has the model, and for 10 minutes at most. One budget of 288 MiB counts the blobs of all rooms: one model of the largest size, and some models of a common size. The relay reserves the size of a body from its `content-length` header before it reads the body, and it keeps the body in the parts in which it came. Thus the bytes on their way in count against the budget, and no blob is in the memory two times. Without the budget, a person could fill the memory of the relay with rooms and blobs, and each room would end. With one model of the largest size on its way, the relay takes no second model until the host has the first one.
- The first read of a blob of 100 MiB from the relay on Fly stopped after 46 MB: the relay gave the full data to the socket in one send. The relay now sends the parts one at a time (a chunked reply), and its idle time for a connection is the transfer time of the app (11 minutes), because a host sends nothing while it reads. A blob of 240 MiB then went in (35 s) and out (49 s).
- A call to a room that ended between the registry read and the call gave an exit, which is a 500 reply. It now gives 404, as for a room that is not there.
- ADR 0001 puts the blobs in object storage with a TTL. The relay code has one store module for the blobs, so that move changes one module. It needs a bucket and its keys, so it is not in this change.

**Host side.**

- The host reads the guest list each 2 s. The list now names the avatar of each guest. The host process downloads a new blob, opens it, and checks the bytes with the checks of a VRM import. The model is from another person, so no check is left out.
- The model is a memory asset. It has no file in the library and it is not in the asset list of the operator API. The loopback service gives its bytes only to a renderer, and tells the client not to store them. The operator token of the MCP server cannot read them. This is deterrence, as the ADR says: a person who can show a model can copy it.
- The host adds one character with the name of the guest at the next free place, and links the source of the guest to its body, face, and fingers. Thus Accept, then the avatar, gives a character that moves, with no step by hand.
- When the guest leaves, is removed, or takes the avatar back, the character and the bytes go. **Save Show** leaves out a character that uses a memory asset, because a show is a file.

**Time of a transfer (2026-11-29).** In the first run between the Mac and the Windows VM, a model of 92 MB showed on the host 2 minutes after the join, and the owner read that as a failure.

- A dev build compiles the cipher without optimization. The seal of 92 MB took 24 s, and the open took 21 s. With the cipher crates at the release level in the dev profile, each takes less than 1 s. A release build did not have this cost.
- The host had no sign of the transfer. The row of the guest now shows "Loading avatar…" while the host takes the model, and the start gives one toast.
- The rest of the time is the network: about 15 s up and 30 s down for 92 MB in that run.
- In the next run the host could not reach the relay for about 2 minutes: TCP connections from the Windows VM to the shared address of the relay timed out, while the dedicated address of the relay and other hosts answered. The Mac on the same network reached the shared address in that time. The cause is not known. The app opened a new TCP and TLS connection for each read of the room state, each 1 s to 2 s for each app, which a router or an edge can read as a flood. The app now uses one HTTP client and one open connection for the relay. A send or a take that fails starts again, 3 times at most, because a host that missed one read had no avatar and no second try.

**The relay ran out of memory (2026-11-29).** The third transfer of the 92 MB model ended the relay: the kernel killed it at 381 MB.

- The room process kept the bytes of an avatar after the host had the model. The state no longer named them, but a process that only passes poses does not run a full collection for a long time. The store counted the bytes as free. The room now hibernates after each call that drops bytes, which runs the collection at once. A test reads the binary data that the room process holds.
- A host app that stopped without Stop hosting left its room on the relay until the next start of the relay, with those bytes. The relay now ends a room whose host did not read the join requests for 5 minutes. The host reads them each 2 s, so 5 minutes is a host that is gone, not a short network fault.
- After the restart of the relay, the host of an open room gets "The relay closed the room. Start hosting again." (R39).

**A join again that stayed at "Waiting for the host" (2026-11-29).** The host had accepted, but the guest side showed "Waiting for the host" with no end.

- The motion channel of the guest did not open at its first try. The cause of that first failure is not known: 24 later tries from the same machine opened, and each pose port of the relay answered.
- The relay kept the failed connection of that participant and gave each later offer to it, so each later try failed too. An offer is a new session of the client. The relay now closes the old connection and makes a new one for each offer. A relay test joins, leaves, and joins again 3 times, each time with one lost first try.
- The guest side kept the failure to itself. It now shows "The motion channel did not open. Trying again" while it tries, and one try waits 8 s, not 20 s.

**Not in this change.** The avatar of the host on the guest side (the issue has it as a later step). Object storage. A progress value for the transfer. The avatar of one guest on the side of another guest.
