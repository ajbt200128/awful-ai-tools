# Device checks, process monitoring and encrypted traffic

**29 December 2026 · [Release manifest](artifacts.csv) · [Network measurements and controls](opt-outs.md)**

## Cursor IDE 3.36.19

**Cursor can put Windows Defender status and stable machine identifiers on the same metrics request.** I tested the final reporting code with invented inputs. The live feature settings, Windows execution, actual uploads and retention are unknown. [Privacy Mode](https://cursor.com/data-use) describes training and retention commitments. Its setting and the code’s Private Inference state are different inputs.

### Windows security status and performance reports

The [Windows agent](evidence.md#cursor-ide-and-cli) schedules a hidden, noninteractive PowerShell call to `Get-MpComputerStatus` 60 seconds after initialization. It reads real-time protection and running mode. The feature gate `exec_machine_profile_tags_disabled` suppresses the probe when true. The code treats a rejected gate lookup as false. The output becomes a label such as `on` or `passive` on tool execution timings alongside CPU and RAM ranges. I saw no attempt in this function to change Defender settings.

The extension host batches the measurements for the workbench, which can buffer or drop metrics based on server configuration. The registered provider in `cursor-always-local` aggregates distributions and calls `reportDistribution`. It configures compressed binary HTTP/2 with a default base of `api3.cursor.sh`, a possible isolated backend, authorization and a shared header interceptor. The common header contains the OS machine-ID hash and, when available, the MAC-address hash. A changing prefix does not make those underlying values rotate.

**In-process experiment.** I passed one artificial `agent_exec.controlled.exec.machine_duration_ms` sample to the bundled provider. I used its test client interface, replaced protobuf constructors with field containers, and connected the mock report method to the shipped interceptor, extension-host bridge and header builder. Fake accessors supplied the two machine values. A placeholder replaced the prefix encoder. No device or authentication data was needed. I exercised all four Boolean combinations as independent inputs, without assuming they are all selectable in the UI.

| Private Inference | Privacy Mode | Defender, CPU, RAM and operation tags at mock report | Extra file-path and repo-URL control tags | Both synthetic machine values in header |
|---|---|---|---|---|
| Disabled | Off | Kept | Kept | Yes |
| Disabled | On | Kept | Kept | Yes |
| Enabled | Off | Kept | Dropped | Yes |
| Enabled | On | Kept | Dropped | Yes |

The controls were tags I added to exercise the filter. They do not show that Cursor collects paths on this metric. This test starts **after** metric generation and workbench admission. It ends **before** protobuf serialization and transport. I found no user-facing switch for this specific header or probe in the reviewed paths. The observed remote gates prevent a claim that it is always on.

### Separate process monitor

A native module can sample processes, CPU and memory. The `extension_monitor_control` configuration has separate gates for local collection, backend reports and network diagnostics. All three default to false when missing. The main process has a local sample writer and a pending-upload queue that can replay samples when transport returns. The workbench can also request a remote workspace sample. I could not establish the exact process population from the native module. A Linux symbol refers to descendant PIDs.

I ran the workbench’s argument filter and `ReportProcessMetricsV2` row mapper on two invented rows using a mock message constructor and hash callback.

- With Privacy Mode on and Private Inference disabled, arguments disappeared. A custom process name, third-party extension ID and a field for a hash of the original process name remained. The real hash routine uses SHA-256. The report builder includes session ID, OS, architecture, app version, process IDs and resource use.
- Enabling Private Inference removed the custom name, name hash and third-party extension ID. The recognized process name `git` remained.
- With both settings off, the Git argument filter retained `status` and replaced an invented path with a placeholder. It discarded the other process’s arguments.

These are conditional capabilities. I found no basis to claim a bulk upload of arbitrary command lines or an inventory of every program on the computer.

### How to locate the Cursor code

Decimal, zero-based byte offsets. I checked for complete byte-for-byte copies of these Linux files in the decompressed Windows installer stream. Paths start at Linux `resources/app/`. The second column is the start of the matching file in the Windows stream. The final column uses offsets **within the file**.

| File | Windows start | Relevant offsets |
|---|---:|---|
| `extensions/cursor-agent-host/dist/8057.js` | 463765361 | 258 Defender command, 10230 profile setup |
| `out/vs/workbench/workbench.desktop.main.js` | 668712141 | 17789529 batch receiver, 22760821 metrics admission, 32701295 server config, 33342372 process row, 33348670 gates, 33350810 polling, 33354786 replay and report, 33357378 argument filter |
| `extensions/cursor-always-local/dist/main.js` | 507716733 | 414533 tag filters, 432360 interceptor, 432539 aggregation helpers and provider, 438018 report, 438498 client, 973018 host bridge, 983602 provider registration |
| `out/vs/workbench/api/node/extensionHostProcess.js` | 745412394 | 1389134 header helpers, 1389835 checksum, 1828894 batching, 2275596 request-header API |

Linux `out/main.js` near 2825070 loads the process scanner. At 2832561 it tracks samples, at 2834472 it creates rows and at 2837229 it handles pending uploads. The packaged native module is `node_modules/cursor-proclist/build/Release/cursor_proclist.node`.

## More IDs outside ordinary analytics

**VS Code 1.151.1 with Copilot.** [Telemetry support](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/platform/telemetry/common/telemetryUtils.ts#L96-L103) and the configured event level differ. In a build with telemetry support active, [the service retains IDs](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/platform/telemetry/common/telemetryService.ts#L93-L138) while [event logging checks the level](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/platform/telemetry/common/telemetryService.ts#L226-L238). The [extension host](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/workbench/services/extensions/electron-browser/localProcessExtensionHost.ts#L560-L572) exposes these values to [Copilot](https://github.com/microsoft/vscode/blob/1.151.1/extensions/copilot/src/platform/env/vscode/envServiceImpl.ts#L18-L29). I found no `telemetry.telemetryLevel=off` check on the [tested chat-header path](evidence.md#vs-code-and-copilot). A build or startup mode that disables telemetry support can supply placeholders. This is a source finding plus a library test. I did not run a full editor opt-out session.

## Encryption, hardware and OS calls

I searched the pinned code and unpacked binaries for device and serial APIs, security-product checks, process inspection, input hooks, screen capture, network tables, encryption functions and telemetry transports. I traced selected matches to their callers. This is static triage plus the experiments above, without a whole-system syscall trace or decryption.

| Lead | What the code or test established |
|---|---|
| Cursor hardware-backed signing | Linux `out/main.js` around 2118908–2122441 and `@anysphere/auth-linux` connect TPM key creation and signing to proof-of-possession authentication. I found no TPM inventory attached to the timing metric. |
| Cursor encryption | Workbench 26437520 encrypts stored secrets. `extensions/cursor-retrieval/dist/main.js` around 1594563–1595650 encrypts path components. These uses are separate from binary metrics transport. |
| Cursor CLI | The first local POST exchanged a dummy API key for authentication. Its body was an empty JSON object, with no checksum header or prompt. See macOS `dist-package/index.js` at 4220884. The rejecting server stopped the run before a model call. |
| Codex hardware check | [Remote control](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/app-server-transport/src/transport/remote_control/host_device.rs#L10-L65) runs macOS `system_profiler` and checks for a Mac mini. The [WebSocket header](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/app-server-transport/src/transport/remote_control/websocket.rs#L1404-L1410) carries that category. This path did not select a serial number. |
| Codex crypto and Linux memory access | [Local secrets](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/secrets/src/local.rs#L500-L510) and [encrypted executor transport](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/exec-server/src/noise_channel.rs#L250-L277) explain encryption calls. Its [Linux sandbox](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/linux-sandbox/src/seccomp.rs#L138-L151) **denies** the process-memory syscall. |
| VS Code | VS Code reads the [Linux socket table for tunneling](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/workbench/api/node/extHostTunnelService.ts#L246-L267) and [seals agent credentials](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/platform/agentHost/common/agentHostCredentialSealing.ts#L60-L83). |
| Gemini CLI | The core package uses AES-GCM in `dist/src/services/fileKeychain.js` near line 25. Its optional analytics and collector paths are [separately observable](opt-outs.md). |
| Unresolved matches | The Claude Code native executable contains Mac input-event and screen-capture symbols plus platform-ID strings. Cursor CLI’s packaged Node runtime also has Windows input-hook names. These may be runtime dependencies or user-initiated features. I could not connect them to an always-on report. [Copilot CLI’s native machine-ID header](evidence.md#additional-cli-checks) and OpenCode’s registry attempt remain unresolved. |

No finding here establishes a second opaque device inventory comparable to the historical Claude Desktop experiment. Native code, remote configuration, authenticated sessions and later successful turns remain coverage gaps.
