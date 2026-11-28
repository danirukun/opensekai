# Transport spike runbook

Date: 2026-11-28. Issue: [#365](https://github.com/danirukun/opensekai/issues/365). Contract: [transport spike](../../spdd/prompt/2026-11-28-multiplayer-transport-spike.md). ADR 0001 stays **Proposed**. This run does not accept it.

The loopback table and the Fly table are separate. A loopback figure is not a Fly figure.

## What you run

The relay needs Elixir 1.17 and Erlang/OTP 27. The `str0m` client uses the `openssl` feature. The LiveKit client is `cargo run -p opensekai-transport-spike --features livekit`. That feature is not on the default desktop build.

```bash
export PATH="/opt/otp-27/bin:/opt/elixir/bin:$PATH"
# For the LiveKit pass, also:
# livekit-server --dev
# LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret LIVEKIT_URL=ws://127.0.0.1:7880
bash scripts/transport-spike.sh
```

`tc qdisc` is present and returns `Operation not permitted` on this host. Netem was not applied.

Fly `ams` from this Linux VM:

```bash
export SPIKE_PLACE=fly
export SPIKE_BIND=route
export RELAY_URL=https://opensekai-relay.fly.dev
export SPIKE_HZ=60
export SPIKE_SECONDS=2
cargo run -p opensekai-transport-spike --bin transport-spike
```

Repeat with `SPIKE_HZ=30`. The client binary in the numbers below is the cargo dev profile. The relay is the Fly release image.

## Why the handshake works

Two changes, both in this spike:

1. `str0m` 0.25.0 with its default `dimpl` backend does not finish DTLS against `ex_dtls` 0.18.0. As the DTLS server it returns `no client certificate received`. The spike crate builds `str0m` with the `openssl` feature. That handshake finishes.
2. `ex_webrtc` 0.18.0 starts SCTP only when it sent the SDP offer. `str0m` starts SCTP only when it is the DTLS client. The posted offer rewrites `a=setup:actpass` to `a=setup:active`, so `str0m` sends the SCTP INIT. The relay depends on `ex_sctp` 0.1.3. Without that dependency, `ex_webrtc` compiles the data channel out.

## Loopback result, 4 participants, 2 seconds

| Field | ex_webrtc 60 Hz | ex_webrtc 30 Hz | LiveKit 60 Hz | LiveKit 30 Hz |
| --- | --- | --- | --- | --- |
| iceSuccess | true | true | true | true |
| setupMs | 26 | 29 | 215 | 160 |
| lossPct | 0.81 | 0.42 | 0 | 0 |
| jitterMs | 10.83 | 10.71 | 0.66 | 0.59 |
| p95Ms | 24.5 | 28.1 | 2.58 | 2.81 |
| lostPacketHeldNext | false | false | false | false |

The relay BEAM used about 19% of one core at 60 Hz and about 14% at 30 Hz during the `ex_webrtc` pass. The client process CPU in that same run also includes the LiveKit pass, so it is not an `ex_webrtc`-only figure. CPU per 100 rooms was not measured.

LiveKit server was `livekit-server` 1.13.11 `--dev` on `127.0.0.1:7880`, key `devkey`. No TURN. The token comes from the relay after host approval.

## Why the loopback ex_webrtc jitter is about 11 ms

The relay does not hold the first DATA packet for a timer.

`ex_sctp` 0.1.3 adds 10 ms when it schedules an SCTP timer (`native/ex_sctp/src/lib.rs`, `Event::Timeout(Some(ms + 10))`). The comment there says `Process.send_after` fired early without the pad. `sctp-proto` 0.3.0 uses that timer for the delayed ACK (200 ms) and for retransmission (minimum RTO 1000 ms). `poll_transmit` emits queued DATA before that timer. `RoomServer` forwards with `PeerConnection.send_data`, which is a cast. There is no sleep on that path.

The old harness caused the 11 ms figure. It pumped four sockets in series. Each pump called `recv_from` with a 2 ms timeout, so one pass blocked for about 8 ms. An immediate UDP fan-out, with no Elixir and no SCTP, used that same loop for 2 seconds at 60 Hz:

| Poll | jitterMs | p95Ms | lossPct |
| --- | --- | --- | --- |
| 2 ms blocking `recv_from`, four sockets | 10.49 | 24.08 | 0.79 |
| non-blocking read, 0.5 ms sleep | 0.003 | 0.593 | 0 |

The recorded `ex_webrtc` loopback row is jitter 10.83 ms, p95 24.5 ms, loss 0.81%. It matches the blocking poll. The LiveKit path uses `try_recv`, so it did not take that 2 ms block. Its loopback jitter was 0.66 ms.

The harness now reads each socket without blocking and drains for 500 ms after the send window. The Fly table uses that poll.

## Fly `ams`, 4 participants, 2 seconds

App `opensekai-relay`, org `personal`, region `ams`. Machine `82d13d0c796068`, 1 shared CPU, 512 MB. Image `registry.fly.io/opensekai-relay:deployment-01M8GZF3W4XPSK044TFWCRSMYG`. The image is Elixir 1.17.3 on OTP 27.3.4.20. OTP 27.2 in the older Hex image rejected the current Hex certificate (`key_usage_mismatch`), so the image moved to OTP 27.3.4.20. The process is a Mix release. `RELAY_SRFLX_IP` is `172.86.148.32`.

Dedicated IPv4: `172.86.148.32` (ams, dedicated). It was already allocated when this run started. It was the same address after the redeploy. Shared IPv4 `66.241.125.45` makes `opensekai-relay.fly.dev` resolve. Before that allocation the name had no address record. The dedicated address serves HTTPS as well.

`fly-global-services` on the machine is `172.19.1.123`. The relay binds that address. It is the same family as the public IPv4, so `ex_ice` builds an srflx candidate for `172.86.148.32` and keeps the port. The answer also rewrites a host candidate address to that public IPv4.

A UDP port-range service did not deliver. The socket was on `172.19.1.123` and a port inside 50000–50099. This VM sent a datagram to every port in that range. The socket drop counter stayed 0. An explicit service for port 50000 received datagrams: the drop counter moved. `fly.toml` now has one UDP service per port from 50000 to 50099. The internal port and the external port are the same.

All four participants ran on this Linux VM (`SPIKE_BIND=route`). `p95Ms` is the time from the sender clock to the receiver clock on this same VM. The packet goes to `ams` and back. It is not a one-way home measurement.

| Field | ex_webrtc 60 Hz | ex_webrtc 30 Hz | ex_webrtc 60 Hz after redeploy |
| --- | --- | --- | --- |
| iceSuccess | true | true | true |
| setupMs | 622 | 623 | 623 |
| lossPct | 0 | 0 | 0 |
| jitterMs | 1.30 | 1.16 | 0.62 |
| p95Ms | 99.4 | 100.2 | 98.7 |
| lostPacketHeldNext | false | false | false |
| relayErlangRuntimePct | 17.9 | 15.6 | 18.8 |
| clientCpuPct | 6.1 | 5.0 | 6.3 |
| remotePorts | 50022, 50028, 50057, 50078 | 50033, 50084, 50085, 50097 | 50003, 50021, 50072, 50084 |

The redeploy used the same image. The machine came back in `ams`. The dedicated IPv4 did not change. ICE succeeded again, on ports spread through 50000–50099. `lostPacketHeldNext` is false: sequence 3 from sender 1 arrived while sequence 2 was skipped.

CPU per 100 rooms was not measured. One room used about 18% of one core at 60 Hz and about 16% at 30 Hz (`:erlang.statistics(:runtime)` over the harness wall clock).

## Not measured

| Item | Result |
| --- | --- |
| Netem | `tc` is installed. `RTNETLINK answers: Operation not permitted`. |
| macOS and Windows | null. This host is Linux. |
| EU, NA, and JP home paths | null. These numbers are this VM to `ams` and back. |
| CPU per 100 rooms | null. |
| LiveKit on Fly | null. This pass is `ex_webrtc` only. |

The primary stays `ex_webrtc`. The Fly path connects. The desktop runs are still absent, so the ADR stays Proposed.

## Still blocked

1. A Mac and a Windows machine for the client runs.
2. Home paths in the EU, in North America, and in Japan. CPU for 100 rooms.
