---
name: windows-vm-client
description: Use when an OpenSekai check needs Windows or a second app instance — a Windows build or smoke test, a two-client flow (guest room, relay, knock, pose link, host and guest), or a peer that the Mac cannot be at the same time. Covers building a branch in the VMPal QA VM "Windows VM 1 QA", starting the app so it stays up, and reading its state and IPC from the Mac.
---

# Windows VM client

The VMPal VM "Windows VM 1 QA" runs a second OpenSekai instance. Use it as the Windows test machine, or as the second client in a two-client flow while the Mac is the first.

`$SKILL` is this skill's directory, `<repo>/.agents/skills/windows-vm-client`. Use it together with `local-qa-e2e`: that skill owns the checklist, verdicts, PR comment, and cleanup. This skill only gives you the second machine.

## Facts

| Item | Value |
| --- | --- |
| VM | "Windows VM 1 QA", id `396C0877-B2F2-4233-BD51-87DFA26C1B28` (check with `vmpal_list_vms`) |
| OS | Windows 11 24H2 ARM64, screen 1280×688 |
| Shared folder | VM `Z:\Agent` = Mac `~/Library/Application Support/VMPal/Virtual Machines/Windows VM 1 QA.vmpal/Agent` |
| Toolchain in VM | rustup `stable-aarch64-pc-windows-msvc`, VS 2022 Build Tools, Node 22 (global `fetch` and `WebSocket`), Git. **No pnpm.** |
| OpenSSL | Shining Light `C:\Program Files\OpenSSL-Win64-ARM` (4.1, ARM64) |
| Work folder | `C:\Users\danirukun\source\` — one `opensekai-<pr>` tree per run; reuse the last tree's `target` |
| Descriptors | `%LOCALAPPDATA%\com.oshi-connect.opensekai\operator.json` (and `renderer-output_main.json`) |
| Renderer | webgl2 (no WebGPU in the VM) |
| Camera | none. Put the camera side (MediaPipe guest) on the Mac. |

Run commands with `vmpal_exec` (`command: "powershell.exe"`, `args: ["-NoProfile","-Command", "..."]`). A job that waits longer than `waitSeconds` keeps running; read its output with `vmpal_exec_result` or from a log file.

## 1. Ship the source

The VM has no pnpm, so build the frontend on the Mac and send it with the source.

```sh
pnpm build                                   # makes apps/desktop/dist and apps/desktop/src-tauri/resources/output
git archive --format=tar -o <scratch>/src.tar HEAD
tar -rf <scratch>/src.tar apps/desktop/dist apps/desktop/src-tauri/resources/output
cp <scratch>/src.tar "$HOME/Library/Application Support/VMPal/Virtual Machines/Windows VM 1 QA.vmpal/Agent/opensekai-<pr>.tar"
cp $SKILL/scripts/*.js "$HOME/Library/Application Support/VMPal/Virtual Machines/Windows VM 1 QA.vmpal/Agent/"
```

`git archive` sends only committed files. Commit or add local changes to the tar first.

In the VM, extract it and move the previous tree's `target` into the new tree. A full ARM64 build takes a long time; an incremental one takes about 3 minutes.

```powershell
$d="$HOME\source\opensekai-<pr>"; New-Item -ItemType Directory $d | Out-Null
tar -xf Z:\Agent\opensekai-<pr>.tar -C $d
Move-Item $HOME\source\<previous tree>\target $d\target
```

## 2. Build

```powershell
cd $HOME\source\opensekai-<pr>
$o='C:\Program Files\OpenSSL-Win64-ARM'
$env:OPENSSL_LIB_DIR="$o\lib\VC\arm64\MD"; $env:OPENSSL_INCLUDE_DIR="$o\include"
$env:CARGO_PROFILE_DEV_DEBUG='0'
cargo build -p opensekai-desktop --features tauri/custom-protocol *> ..\win-build-<pr>.log
"EXIT $LASTEXITCODE" | Out-File -Append ..\win-build-<pr>.log
```

- Start it with `waitSeconds: 5` and a large `timeoutSeconds` (5400). Then read `Get-Content ..\win-build-<pr>.log -Tail 4` until you see `EXIT`.
- `tauri/custom-protocol` makes the binary serve the bundled `dist`, not a Vite dev server.
- The OpenSSL variables are necessary when the desktop dependency graph has `openssl-sys` (for example `str0m` with the `openssl` feature). Without them the `openssl-sys` build script stops the build. If the PR does not say that Windows needs OpenSSL, report it as a finding.
- Do not try vcpkg's OpenSSL. The VS-bundled vcpkg has no arm64 toolchain.

## 3. Start the app so it stays up

A process from `Start-Process` in a `vmpal_exec` job stops when the job ends. Write a `.cmd` file and start it through `explorer.exe`. Then it runs in the signed-in desktop session and survives.

```powershell
$c=@"
@echo off
set OPENSEKAI_EVALUATION=1
set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222
set PATH=C:\Program Files\OpenSSL-Win64-ARM\bin;%PATH%
cd /d %USERPROFILE%\source\opensekai-<pr>
target\debug\opensekai-desktop.exe > %USERPROFILE%\source\win-app-<pr>.out 2> %USERPROFILE%\source\win-app-<pr>.err
"@
Set-Content -Path $HOME\source\run-<pr>.cmd -Value $c -Encoding ascii
explorer.exe $HOME\source\run-<pr>.cmd
Start-Sleep 20; Get-Process opensekai-desktop | select Id,SessionId,MainWindowTitle
```

- `SessionId` must be 1 and `MainWindowTitle` must be `OpenSekai`.
- Stop any older `opensekai-desktop` first: the app writes its descriptors to one place.
- `PATH` gets the OpenSSL `bin` because the binary loads the OpenSSL DLLs.
- Port 9222 opens WebView2 remote debugging for `cdp.js` and `ipc-watch.js`.

## 4. Read and drive the VM app

Run the helpers in the VM with `node Z:\Agent\<script>`:

| Script | Use |
| --- | --- |
| `op.js appStatus` | Operator WebSocket. Gives revision, `trackingStatus`, `relayUrl`, outputs. |
| `op.js scenePatch '{"expectedRevision":"$REV",...}'` | Changes the scene. `"$REV"` and `$SCENE` are filled in. Use it for setup that the UI cannot do yet, and say so in the report. |
| `cdp.js "<expr>"` or `cdp.js @file.js` | Evaluates JavaScript in the page. |
| `ipc-watch.js <out.jsonl> [cmd,cmd]` | Logs Tauri IPC requests and responses (for example `relay_call,pose`) as JSON lines. Start it as its own background `vmpal_exec` job, then read the file with `Get-Content -Tail`. |

You cannot wrap `window.__TAURI_INTERNALS__.invoke` through CDP, because it is not writable. To see IPC traffic, use `ipc-watch.js` (CDP Network domain on `http://ipc.localhost/<command>`).

For UI steps, use `vmpal_act` with coordinates and `observe: "screenshot"`. The WebView gives only rough OCR text, so read values from the screenshot or from `op.js`, not from `newText`. Double-click the title bar to maximize the window. On the maximized window, the left rail has Assets at about (22, 68) and Settings at about (22, 614). To copy text, select it, press `ctrl+c`, then read it with `Get-Clipboard` through `vmpal_exec`.

## 5. Two-client flows

- Make the VM the side that needs no camera (host), and the Mac the camera side (guest). The owner must be in front of the Mac camera, so ask before a guided camera check.
- Both machines reach public relays directly. The Mac and the VM can reach each other on 192.168.128.0/24 (the VM is 192.168.128.2).
- Keep one timeline. Log Unix-ms timestamps on both sides (the `at` field in `ipc-watch.js` lines, `date +%s` on the Mac). When you report a time, include the time zone: the VM clock shows UTC+0 and the Mac shows CET.
- When the PR states a rate or a clock unit, check the logged frames against it. Do not assume that an arriving frame is a frame that plays.

## 6. Clean up

```powershell
Get-Process opensekai-desktop -ErrorAction SilentlyContinue | Stop-Process -Force
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -like '*ipc-watch*' } | % { Stop-Process -Id $_.ProcessId -Force }
```

On the Mac, delete the `opensekai-<pr>.tar` file from the Agent folder. Keep the newest VM tree, because the next run moves its `target`.

## Common mistakes

| Symptom | Cause | Fix |
| --- | --- | --- |
| The `openssl-sys` build script fails | No OpenSSL env for ARM64 | Set `OPENSSL_LIB_DIR` / `OPENSSL_INCLUDE_DIR` (step 2) |
| App window shows, then the process is gone | Started with `Start-Process` inside the job | Start through `explorer.exe <file>.cmd` (step 3) |
| `op.js` talks to the wrong instance | An older `opensekai-desktop` still runs | Stop all instances, start one |
| `cdp.js` fails to connect | App started without the `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` variable | Start through the `.cmd` file |
| Full rebuild takes very long | New tree has no `target` | Move the previous tree's `target` before you build |
