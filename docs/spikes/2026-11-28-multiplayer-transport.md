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

The Nix flake dev shell supplies `livekit-server` 1.13.11. Run it through `direnv exec .`.

On macOS, run the LiveKit pass in its own process with `SPIKE_ADAPTER=livekit`. That mode makes the room through the relay and does not call `str0m` (see "LiveKit on macOS"). The relay must have the same `LIVEKIT_*` variables, because it mints the token.

```bash
export LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret LIVEKIT_URL=ws://127.0.0.1:7890
direnv exec . livekit-server --dev --bind 127.0.0.1 \
  --config-body $'port: 7890\nrtc:\n  tcp_port: 7891\n  udp_port: 7892' &
(cd apps/relay && PORT=4100 RELAY_LOOPBACK=1 mix run --no-halt) &
SPIKE_ADAPTER=livekit RELAY_URL=http://127.0.0.1:4100 SPIKE_HZ=60 \
  direnv exec . cargo run -p opensekai-transport-spike --features livekit --bin transport-spike
```

The script starts the relay on `RELAY_PORT` (default 4000). It stops when another process already answers on that port, and it stops when its relay exits. On the macOS run host, Cursor forwards ports 4000 and 7880, so that run used `RELAY_PORT=4100`.

On macOS with Homebrew, do this one time after `mix deps.get`. The precompiled `libsrtp` in Bundlex loads `@rpath/libcrypto.3.dylib` and looks only in `/opt/homebrew/lib`. Homebrew links `openssl@4` there and keeps `openssl@3` keg-only. Without this step, `signal` returns 500 and the relay log shows `Bundlex cannot load nif :srtp`. Do not run `brew link openssl@3` instead: the `ex_dtls` NIF links `openssl@4`.

```bash
lib=$(ls -d apps/relay/deps/bundlex/priv/shared/precompiled/*srtp_macos_arm*/lib)
install_name_tool -change @rpath/libcrypto.3.dylib \
  /opt/homebrew/opt/openssl@3/lib/libcrypto.3.dylib "$lib/libsrtp2.1.dylib"
codesign -f -s - "$lib/libsrtp2.1.dylib"
```

The relay BEAM then loads OpenSSL 3 (for SRTP) and OpenSSL 4 (for DTLS) in one process. The runs below worked with that setup.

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

## macOS client, 2026-11-28

Host: Apple silicon Mac, Darwin 27.2.0, in Vienna on T-Mobile Austria cable over 802.11ax Wi-Fi. Elixir 1.20.5 on OTP 29 (the runbook asks for 1.17 on OTP 27; the relay compiled and `mix test` passed, 12 tests). Client commit `cacecf8d` plus the script and `runtime.exs` change in this commit, cargo dev profile. Each cell is three runs of 2 seconds, in run order. `clientCpuPct` is null on macOS: the harness reads `/proc/self/stat`, and macOS has no `/proc`.

### macOS loopback, 4 participants, 2 seconds

Relay `MIX_ENV=dev` on `127.0.0.1:4100`. The Mac also ran other work during the runs (load average about 4 to 8).

| Field | ex_webrtc 60 Hz | ex_webrtc 30 Hz |
| --- | --- | --- |
| iceSuccess | true, true, true | true, true, true |
| setupMs | 76, 61, 81 | 61, 61, 81 |
| lossPct | 0, 0, 0 | 0, 0, 0 |
| jitterMs | 1.45, 0.96, 0.64 | 0.80, 0.75, 0.83 |
| p95Ms | 4.4, 10.3, 15.0 | 3.8, 4.8, 15.8 |
| lostPacketHeldNext | false, false, false | false, false, false |
| relayErlangRuntimePct | 11.9, 8.2, 9.1 | 6.9, 8.5, 9.3 |

The non-blocking poll removed the 11 ms jitter of the old Linux loopback row. The p95 spread (4 to 16 ms) follows the load on this Mac. It is not a relay figure.

### macOS to Fly `ams`, 4 participants, 2 seconds

Same Fly machine and image as the Linux table. `SPIKE_PLACE=fly`, `SPIKE_BIND=route`. All four participants ran on this Mac, behind the home NAT. This is the first run with a client behind a consumer NAT. ICE succeeded in all six runs with no TURN. `p95Ms` is Vienna to `ams` and back on one clock. It is not a one-way figure.

| Field | ex_webrtc 60 Hz | ex_webrtc 30 Hz |
| --- | --- | --- |
| iceSuccess | true, true, true | true, true, true |
| setupMs | 331, 346, 306 | 328, 244, 328 |
| lossPct | 0, 0, 0 | 0, 0, 0 |
| jitterMs | 12.2, 2.45, 3.93 | 7.46, 7.45, 7.46 |
| p95Ms | 111.7, 114.3, 118.7 | 112.4, 113.7, 113.4 |
| lostPacketHeldNext | false, false, false | false, false, false |
| relayErlangRuntimePct | 24.5, 23.9, 18.9 | 23.5, 22.8, 25.6 |

ICMP from this Mac to `172.86.148.32` right after the runs, 100 pings: minimum 27.5 ms, p50 29.9 ms, p95 102.5 ms, maximum 120.2 ms. The router alone was about 4.8 ms. The pose p95 is near the ICMP p95 of this path, so most of the tail is the home Wi-Fi and the path, not the relay. The harness does not report p50.

The relay logged `Requested ICE agent to move to the failed state but keepalives are not empty` 19 times. Each came after a run ended, when the client exited without a close. No other warning or error came during the runs.

### LiveKit on macOS, loopback, 4 participants, 2 seconds

`livekit-server` 1.13.11 from the Nix flake, `--dev`, on `127.0.0.1:7890` (Cursor holds 7880). Key `devkey`. No TURN. The relay mints the token after host approval. The client is the cargo dev profile with `--features livekit` and `SPIKE_ADAPTER=livekit`.

| Field | LiveKit 60 Hz | LiveKit 30 Hz |
| --- | --- | --- |
| iceSuccess | true, true, true | true, true, true |
| setupMs | 3302, 579, 747 | 746, 771, 739 |
| lossPct | 0, 0, 0 | 0, 0.28, 0 |
| jitterMs | 0.18, 0.43, 0.70 | 0.66, 1.86, 1.18 |
| p95Ms | 1.51, 2.24, 3.24 | 4.15, 9.30, 3.60 |
| lostPacketHeldNext | false, false, false | false, false, false |

The first `setupMs` (3302) was the first connection after the server started. The 0.28% loss is about 1 packet of 357. `relayErlangRuntimePct` was about 0.07%: in this mode the relay only mints tokens. The LiveKit server CPU was not measured.

Two macOS link problems had to be solved:

1. libwebrtc keeps Objective-C categories in a static library. Without `-ObjC`, the macOS linker drops them, and `Room::connect` stops the process with `+[NSString stringForStdString:]: unrecognized selector`. `crates/transport-spike/build.rs` adds `-ObjC` to the spike binary only when the `livekit` feature is on and the target is macOS.
2. The prebuilt libwebrtc has BoringSSL in it. In the linked binary, `_SSL_CTX_new` and the other OpenSSL names are local BoringSSL symbols, and there is no undefined `_SSL_CTX_new` for `libssl.4.dylib`. So the `openssl` calls of `str0m` go to BoringSSL. Before the `-ObjC` change, `str0m` panicked with `DTLS to init without problem: CryptoError(OpenSsl(ErrorStack([])))`. After it, the same run stops with SIGSEGV (exit 139). Thus one macOS process cannot run both passes. The `ex_webrtc` macOS rows come from the default build. The LiveKit rows come from `SPIKE_ADAPTER=livekit`.

## Windows client to Fly `ams`, 4 participants, 2 seconds

Host: Windows 11 24H2 (build 26100) ARM64 in a VMPal VM on the same Mac, 4 vCPU, 8 GB. The VM has a bridged network on the home LAN (`192.168.0.40`, gateway `192.168.0.1`), so it uses the same Wi-Fi and the same home NAT as the macOS run. It is a Windows client on the Vienna path. It is not separate hardware. Client commit `12c65fc`, cargo dev profile, Rust 1.93.1 `aarch64-pc-windows-msvc`, MSVC Build Tools 2022 (14.44). `cargo test -p opensekai-transport-spike`: 6 passed. `clientCpuPct` is null on Windows (no `/proc`).

Build setup for `str0m` with `openssl`:

```powershell
winget install --id ShiningLight.OpenSSL.Dev --architecture arm64   # OpenSSL 4.1.0
$env:OPENSSL_DIR = 'C:\Program Files\OpenSSL-Win64-ARM'
$env:OPENSSL_LIB_DIR = "$env:OPENSSL_DIR\lib\VC\arm64\MD"
$env:OPENSSL_INCLUDE_DIR = "$env:OPENSSL_DIR\include"
$env:PATH = "$env:OPENSSL_DIR;$env:PATH"   # libssl-4-arm64.dll at run time
cargo build -p opensekai-transport-spike --bin transport-spike
```

Each cell is three runs, in run order. `SPIKE_PLACE=fly`, `SPIKE_BIND=route`.

| Field | ex_webrtc 60 Hz | ex_webrtc 30 Hz |
| --- | --- | --- |
| iceSuccess | true, true, true | true, true, true |
| setupMs | 286, 309, 333 | 266, 271, 311 |
| lossPct | 0, 0, 0 | 0, 0, 0 |
| jitterMs | 3.19, 3.61, 10.97 | 3.59, 5.62, 14.01 |
| p95Ms | 115.6, 117.3, 113.0 | 112.2, 115.5, 114.9 |
| lostPacketHeldNext | false, false, false | false, false, false |
| relayErlangRuntimePct | 17.9, 18.7, 15.8 | 20.3, 17.1, 24.6 |

ICMP from the VM to `172.86.148.32` right after the runs, 100 pings: minimum 25 ms, p50 29 ms, p95 102 ms, maximum 116 ms. That is the same path profile as the macOS run. The Windows results agree with the macOS results to within a few milliseconds.

A Windows loopback run was not done. It needs the relay on Windows, and its NIFs (`ex_dtls`, `ex_libsrtp`, `ex_sctp`) were not built for Windows. LiveKit on Windows was not attempted.

## Windows ARM64 desktop build

Windows ARM64 has no system OpenSSL. `str0m` uses the `openssl` feature, so `openssl-sys` stops the desktop build until these variables point at a Shining Light Productions OpenSSL 4.1 install for that architecture:

- `OPENSSL_LIB_DIR` is the directory that contains the OpenSSL import library.
- `OPENSSL_INCLUDE_DIR` is the directory that contains `openssl/ssl.h`.

Set both in the shell that runs the Windows `cargo` build. A Windows x64 build uses the same variable names with an x64 OpenSSL 4.1 install.

## Not measured

| Item | Result |
| --- | --- |
| Netem | `tc` is installed. `RTNETLINK answers: Operation not permitted`. |
| macOS netem | null. `dnctl` and `pfctl` need `sudo`, and `sudo` asks for a password on the macOS host. |
| Windows loopback | null. The relay NIFs were not built for Windows. |
| LiveKit on Windows | null. Not attempted. |
| Windows on separate hardware | null. The Windows run used a VM on the macOS host. |
| NA and JP home paths | null. The EU path is the Vienna run above. |
| CPU per 100 rooms | null. |
| LiveKit on Fly | null. This pass is `ex_webrtc` only. |

An earlier Fly run with a separate spike relay measured LiveKit on Fly, CPU for 1 to 25 rooms, 1% loss with 30 ms jitter at the receiver, and a relay restart: [2026-11-27-multiplayer-transport-fly.md](2026-11-27-multiplayer-transport-fly.md). That relay is not the relay in this run, so its values do not fill this table.

The primary stays `ex_webrtc`. The Fly path connects from Linux, from a macOS client, and from a Windows client behind a home NAT. This run does not accept the ADR. It stays Proposed until the owner decides.

## Still blocked

1. A Windows client on separate hardware and its own network.
2. Home paths in North America and in Japan. CPU for 100 rooms.
3. One macOS process with both `str0m` and LiveKit. The BoringSSL symbol clash stops it. A desktop build that links both stacks must solve this first.
