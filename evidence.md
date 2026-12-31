# Evidence and reproduction notes

This accompanies the [survey](survey.md). The [manifest](artifacts.csv) records SHA-256 over each **downloaded archive**. npm tarballs also matched registry SHA-512 integrity values, both Cursor CLI archives matched the vendor’s published SHA-256, and the two VS Code libraries matched its lockfile. Version tags identify source snapshots. I did not establish reproducible source-to-binary builds.

## How to read the evidence

1. **Loopback** means the released client actually wrote a request to a local HTTP server. Redirecting the provider changes the route.
2. **In-process** means a test transport or function saw the fields before any network delivery. The test uses invented inputs.
3. **Static** means an identifiable path in a package or tagged source. A feature flag, platform, credential or consent state may prevent execution.
4. **Disclosure** means the vendor’s account of production collection. Counting fields in client code cannot verify a server’s history.

## Loopback experiment

The [22 runs](traffic.csv) used Apple silicon macOS, Python 3.15 and Node 24.21 for the JavaScript CLIs. Cursor used its bundled Node and `dist-package/index.js`. Each product had a private temporary home, empty working directory, temporary directory and local port. The client environment was rebuilt from basic shell settings and synthetic credentials. A deny-by-default macOS sandbox using the system profile restricted TCP connections to the assigned loopback port and writes to the scratch area and standard devices. Access to user projects and profiles was excluded. The system Keychain utility, `ioreg` and `system_profiler` were blocked for these runs. This last restriction can suppress a hardware lookup or trigger a fallback. Do not extrapolate negative results to an unrestricted machine.

The server bound to `127.0.0.1`, accepted no external traffic and forwarded nothing. It returned HTTP 426 to upgrade attempts and HTTP 400 to POSTs. The output measures request construction up to the deliberate error. There was no model response or tool execution requested by a model. Counts can reflect retries and secondary requests. They do not measure successful calls, normal frequency, billing or vendor receipt.

For each client, start with an empty home, launch again unchanged, then apply the control where listed. Finally recreate the home and temporary directory at the same paths with baseline settings. Keep the working directory, machine, listener, dummy key and synthetic prompt fixed across that sequence. The prompt was a unique plain-text marker. Cursor stopped at the first attempted key exchange.

| Client | Local route and invocation settings | Fields compared |
|---|---|---|
| Claude Code | `ANTHROPIC_BASE_URL` at the server root, dummy `ANTHROPIC_API_KEY`, private `CLAUDE_CODE_TMPDIR`, print mode, `claude-sonnet-4-5` | Parse `metadata.user_id` a second time. Compare `device_id` to `.claude.json` → `userID`, plus `X-Claude-Code-Session-Id`. The account UUID field was empty. |
| Codex | `exec`, non-repository workspace, `openai_base_url` at `/v1`, isolated `CODEX_HOME`, dummy `CODEX_API_KEY`, `gpt-5.4` | Compare body `client_metadata["x-codex-installation-id"]` to `.codex/installation_id` and compare the `session-id` header. Each run had seven GETs before the HTTP POST. |
| Gemini | `GOOGLE_GEMINI_BASE_URL` at the server root, dummy `GEMINI_API_KEY`, `security.auth.selectedType` set to `gemini-api-key`, empty trusted test directory, print mode, `gemini-2.5-flash` | Compare `x-gemini-api-privileged-user-id` to `.gemini/installation_id`. |
| GitHub Copilot CLI | `COPILOT_PROVIDER_TYPE=openai`, `COPILOT_PROVIDER_BASE_URL` at `/v1`, dummy provider key, `gpt-5.4`, print mode | Check `X-Client-Machine-Id` and compare `x-client-session-id`. |
| OpenCode | `run`, `openai/gpt-5.4`, local `provider.openai.options.baseURL` at `/v1` with a dummy key | Compare `x-opencode-session-id`. Also saw session affinity, session and prompt-cache fields. |
| Pi | Print mode, `openai` provider, `gpt-5.4`, local base URL at `/v1` and a dummy key in a temporary `.pi/agent/models.json` | Compare `session-id`. The prompt-cache key also changed between launches. |
| Cursor CLI | Print mode, dummy API key, `--endpoint` and `CURSOR_API_ENDPOINT` at the server root | Look for `x-cursor-checksum`. Only a key-exchange POST arrived. |

The `off` run changed one setting in the existing profile or invocation. Claude used `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, Codex used `analytics.enabled=false`, and Gemini used `privacy.usageStatisticsEnabled=false`. These controls have different purposes.

In the CSV, `http_requests` counts everything the listener saw. `prompt_posts` counts bodies containing the marker. `prompt_posts_with_workdir` also requires the full test directory in that body. The comparison columns use the first run as reference. `absent` means the named field was missing, while `n/a` means there was no corresponding comparison. A local match required equality on **every** prompt POST in the run. The six responding clients generated 36 prompt POSTs, 33 containing the directory. In each OpenCode run one of the two prompt bodies omitted it. No raw traffic, keys, actual IDs or user data are included.

## Desktop evidence

All offsets below are decimal, zero-based **byte** offsets within the indicated file or unpacked stream. Minified names are build-specific.

### Claude Desktop for Windows

Open each official NuGet package as ZIP and inspect `lib/net45/resources/app.asar`. Read the ASAR index and check both the file table and JavaScript. The artifact `resources/umber-finch.bin` begins at 155610836 in 20.3155.1. Its SHA-256 is `9f95cf5235891c154b92b2ab55afce0bc15e7ec924621aa1d5cce6fa2f3a3a08`.

| ASAR marker | 20.3155.1 | 20.3155.2 |
|---|---:|---:|
| Indexed Umber Finch binary | 1 | 0 |
| `device_check_token` | 1 | 0 |
| `umberFinchAsk` | 1 | 0 |
| `sendUmberFinch` | 2 | 0 |
| `MachineGuid` | 1 | 1 |

In the earlier build, `.vite/build/index.chunk-e7pacadj.js` includes CPU, memory, GPU and locale getters. At 4675 the input-event map and nearby listener count key-down, mouse-down, movement and wheel events on Electron web contents. At 7121 the worker receives the packaged resource. At 8228 and 9378 the wrapper requests and then submits data to the organization’s device-check endpoint. Server responses select fields and additional processing. I inspected the wrapper and did not decrypt or execute its payload. In the fixed build, the registry read at ASAR 30700396 feeds a linked-computer derivation returned by `getLocalDeviceInfo` near 30732876. This is evidence of a separate local use.

### Cursor IDE and CLI

The Windows 3.36.19 installer returned by Cursor was named GrokBuild. The Linux Debian package reports Cursor 3.36.19. Both download URLs carry the same build revision. Windows offsets refer to the 775,734,690-byte decompressed Inno Setup data stream. Linux paths start at `resources/app/`.

- **Windows security status.** The Windows stream contains an exact copy of the Linux package’s `extensions/cursor-agent-host/dist/8057.js` at 463765361. The Windows branch queries Defender's real-time protection and running mode at 463765619. It maps results to on, off, passive or unknown. Other platforms use an inapplicable label. The function delays the Windows probe by 60 seconds and checks a remote feature gate. At 463776101 and 463777272 it adds `defender_rt` to CPU and RAM ranges and passes a reader to the execution context.
- **Metric path.** The metric `agent_exec.controlled.exec.machine_duration_ms` at 471391576 has labels for operation, CPU, RAM and Defender. Near 471396439, search, shell and hook timing code spreads the profile into a histogram. The backend calls `metricsDistribution` at 463780407. The extension host batches metrics for the workbench. The [follow-up test](desktop-review.md) traced a synthetic report through the metrics provider and common header builder. Live gate state, collection rate and actual uploads remain unknown.
- **Machine identifiers.** Linux `out/main.js` near 642675 and 643267 hashes a network MAC address and normalized OS machine ID separately. Platform branches refer to Windows MachineGuid, Mac platform UUID and Linux machine-id files. In `out/vs/workbench/workbench.desktop.main.js` the common header builder uses these values at 30667514 and 30792319. That entire workbench file also occurs at 668712141 in the Windows stream. Privacy mode is a separate argument. A code path alone cannot establish which requests ran.
- **CLI worker.** In the macOS CLI, `dist-package/5792.index.js` near 7407 handles the platform UUID, with a MAC or hostname fallback. Offsets 80962 and 82900 pass the computed value into worker configuration. `5175.index.js` at 109922 sets the header. The Windows CLI also packages a Defender helper in `1933.index.js`. I could not establish an ordinary CLI invocation of that helper.

### VS Code and Copilot

The [desktop ID generator](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/base/node/id.ts#L82-L128) hashes a MAC address, with a generated fallback. The [telemetry properties](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/platform/telemetry/common/commonProperties.ts#L34-L39) also include an SQM ID on Windows and a developer-device ID. The latter’s pinned library reads storage or generates a random UUID. The [startup timer](https://github.com/microsoft/vscode/blob/1.151.1/src/vs/workbench/services/timer/electron-browser/timerService.ts#L55-L84) also calculates a VM likelihood from network adapter prefixes. These are separate from the Copilot API call.

[Copilot’s adapter](https://github.com/microsoft/vscode/blob/1.151.1/extensions/copilot/src/platform/endpoint/common/capiClient.ts#L24-L39) passes editor identifiers to [the locked library](https://github.com/microsoft/vscode/blob/1.151.1/pnpm-lock.yaml#L5524-L5529). In `@vscode/copilot-api` 0.5.2, `dist/index.js` at 13465 selects request types and 24517 assigns headers. I instantiated its exported client with three different synthetic identifiers and a fake fetch/WebSocket transport. The transport compared each supplied value with the corresponding header.

| Library operation | `VScode-MachineId` | `Editor-Device-Id` | `VScode-SessionId` |
|---|---|---|---|
| ChatResponses, ChatMessages, ChatCompletions, Models | Matched | Matched | Matched |
| Responses WebSocket creation | Matched | Matched | Matched |
| Telemetry request type | Absent | Absent | Absent |

The control only tests the library’s header injection. Telemetry event bodies can carry IDs separately. The VS Code application, GitHub-hosted client and a user opt-out were not exercised in this test.

## Additional CLI checks

- **Claude Code.** I searched the native binary and measured the request. I found no literal Umber Finch endpoint or resource name. Platform UUID and Linux machine-ID strings exist, but I did not trace them to the observed `device_id`. Bytecode and native dependencies limit negative conclusions.
- **Codex.** The [UUID generator](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/runtime-agent-instance/src/installation_id.rs#L19-L74) and [metadata builder](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/responses_metadata.rs#L451-L514) explain the match. The [destination check](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/client.rs#L3223-L3242) applies to the standalone `x-codex-installation-id` HTTP header. On a repeat empty-directory run with analytics off, the listener found the same UUID inside the `x-codex-turn-metadata` header, inside the corresponding serialized JSON body field and in the original flat body field. The profile comparison in [traffic.csv](traffic.csv) covers the flat field. Security-product names also appear in [doctor diagnostics](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/cli/src/doctor/security.rs). That does not show a security inventory in routine prompts.
- **Copilot CLI.** The Mac executable packages a gzip archive in its Node SEA section, beginning at byte 93711580. In `package/cli-main.js` near 5626740 and 5627479, an OS-derived value namespaces a local supervisor directory. The native `runtime.node` also contains `X-Client-Machine-Id` at 143627136. I could not connect that local value to the header. The custom-provider result does not rule out additional [GitHub telemetry](https://docs.github.com/en/copilot/responsible-use/agents).
- **OpenCode.** The [provider header builder](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/opencode/src/session/llm/request.ts#L176-L203) explains the session fields and the conditional project header. Machine-ID readers in an embedded dependency were insufficient to establish transmission. The [observability setup](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/core/src/observability/otlp.ts) checks for a configured exporter.
- **Pi.** In `dist/core/settings-manager.js` lines 835–862, analytics and device IDs are separately generated. `dist/core/settings-defaults.js` defaults analytics off. In `dist/bundle/chunks/openai-chatgpt.js`, `loginOpenAIChatGPT` uses the stored device UUID as `ext_agent_host_id` during sign-in. The API-key run did not perform this login.

### Gemini’s separate usage-statistics experiment

I tested three **additional** disposable Gemini profile configurations separately from the 22 loopback comparisons. A Node preload intercepted the Google Clearcut fetch before network I/O and returned a synthetic success response. The model call still went to the local rejecting server. The test parsed `log_event` entries and their nested `source_extension_json`, comparing values in memory. I repeated the experiment to check that hardware fields contained nonempty strings. The observations below summarize both passes.

| Temporary profile | Analytics call intercepted | Identifier matched | CPU model, cores, GPU, RAM fields together |
|---|---|---|---|
| Baseline, no cached account | Yes | Installation file | Yes |
| Invented active email in the account cache | Yes | Fixture email in `client_email`, no install ID in those events | Yes |
| Same synthetic account setup with statistics off | No | No event to compare | No event to compare |

The published `@google/gemini-cli-core` package has the relevant JavaScript under `dist/src/`. Check `utils/installationManager.js` lines 36–43, `core/contentGenerator.js` lines 217–224 and `telemetry/clearcut-logger/clearcut-logger.js` lines 164–180, 226–248, 289–365, 383–411 and 534–556. The event-key table maps fields 137–140 to CPU, core count, GPU and RAM. The GPU field may say unavailable. Bundled system-information code also contains serial-number readers, but I found no evidence of serial-number transmission in these events.

## Independent profiles for the background test

We ran [the receiver](experiments/background.py) twice on the same Mac with new profiles and test certificates. Both runs covered 13 client and setting combinations. The 34 grouped rows matched except for the event count in [row 4](background.csv). Every event in each Claude batch carried its own run’s profile ID. Two Copilot tunnels remained incomplete in each run. The second CSV can be reconstructed by replacing the events value 134 with 132 at line 4 and keeping the LF line endings.

| Run | Background HTTP requests | Claude events | CSV SHA-256 |
|---|---:|---:|---|
| Published | 23 | 134 | `3262a5ac5d3b40ee52d3f75c618d9ffccd33460a654e3bd0fb53a7dfb1369698` |
| Repeat from a clean checkout | 23 | 132 | `87129462388f1ffffec1732617bd48e081cc4a06c144ecf91cf6b2169e8367df` |

## Routine traffic excluded from ratings

The request ledgers include controls and operational requests so the results can be checked against the [full set of destinations](background.csv).

- Codex rows 11–13 and 17–19 were plugin discovery. The OpenCode request at rows 30 and 32 asked npm for metadata on `@opencode-ai/plugin` (`pacote-req-type: packument`). See the [dependency install](https://github.com/anomalyco/opencode/blob/f4e363c8295fa90a03dddc451882fffe8fbce357/packages/opencode/src/config/config.ts#L450-L470).
- Copilot’s disposable client log recorded a failed fetch of `https://api.github.com/repos/github/copilot-cli/releases?per_page=100`. The path starts at byte 145609051 of `package/prebuilds/darwin-arm64/runtime.node`. Neither tunnel in row 33 yielded an HTTP payload.
- [Pi documents](https://pi.dev/privacy) version and catalog checks. We did not observe them. [Launch comparisons](traffic.csv) cover rotating session IDs. The Cursor CLI key exchange is recorded in row 23. The server rejected it before a prompt.

## Gemini CLI account cache and hardware fields over HTTP

We ran Gemini CLI 0.74.1 in API-key mode with no Google login, twice through a nine-profile matrix on Apple silicon. Only the local receiver saw the test traffic. In each pass the three default profiles each produced two Clearcut POSTs. The six profiles with usage statistics disabled produced none. All nine reached the model endpoint. A retry can duplicate an event.

| Account cache | Default startup identifier | Default model ID header | Usage statistics off | Strict |
|---|---|---|---|---|
| Missing | Installation ID | Installation ID | No log or header | No log or header |
| Past address only | Installation ID | Installation ID | No log or header | No log or header |
| Active and past addresses | Active email | Installation ID | No log or header | No log or header |

To reproduce with the [background receiver](experiments/background.py), use its three Gemini controls. Between creating the CLI settings and starting each client, leave the cache absent or create `home/.gemini/google_accounts.json` in the disposable profile. The two file variants are `{"active":null,"old":["old@account.invalid"]}` and `{"active":"example@account.invalid","old":["old@account.invalid"]}`. Supply no OAuth tokens. Use a new home for every run.

Before summarizing, inspect the in-memory `POST /log` JSON in the receiver. In each nested `log_event`, parse `source_extension_json` and select `event_name == "start_session"`. Compare `client_email` with the active fixture and `client_install_id` with the local installation file. Compare the model header separately. Neither address appeared literally in the model request, and the past address appeared in none of the inspected bodies. The standard CSV does not retain field values.

In the second pass all three default startup events included a nonempty CPU model field, an integer core count, a memory total with two decimal places and the GPU placeholder `NA`. The sandbox blocks hardware utilities. See the core archive under `dist/src/`, `utils/userAccountManager.js` lines 92–96 and `telemetry/clearcut-logger/clearcut-logger.js` lines 162–183, 289–290, 352–365 and 534–553.

## Switching model endpoints with reporting disabled

Two passes, each with three independent series of launches. A and B are local HTTP receivers on different loopback ports, each configured with a different dummy key. The third launch reused the B configuration on a new port after clearing the home directory. The Git workspace and temporary path stayed in place. No real provider received a request.

| Series | Prompt POSTs per launch | A vs B, same home | A vs B, cleared home | B with the original home, Git fields in turn header |
|---|---:|---|---|---|
| Claude Code 2.1.358, bare | 3 | Same profile ID | Different | No Codex turn header |
| Codex 0.180.0, standard | 1 | Same installation ID | Different | Remote, commit and dirty flag in both passes |
| Codex 0.180.0, ephemeral | 1 | Same installation ID | Different | Absent in both passes |

1. Start each series with a fresh sandbox root. Create a local Git commit, change a tracked file without staging it and add `https://example.invalid/fixture/repository.git` as origin. Do not push. Use isolated Git configuration and dummy identity values. Add the directory of Git 2.56.0 to the client PATH.
2. Use the [comparison runner](experiments/compare.py) settings for strict mode. Keep the same home and work directories for the first two launches. Start a new receiver each time. Change the dummy key along with the endpoint. For Claude vary `ANTHROPIC_BASE_URL` and `ANTHROPIC_API_KEY`. For Codex replace the base URL override with `model_provider` and a matching `model_providers` entry, first alpha and then beta. Set the provider name, base URL ending in `/v1`, `env_key` and `wire_api="responses"`. Omit `--ephemeral` only for the standard Codex series.
3. Check the expected key in memory. Check every marked POST for the profile ID in Claude’s nested metadata or all three Codex fields. Compare to the local profile file and the first launch. Delete only the disposable home, recreate it and repeat B.
4. Read Codex’s `x-codex-turn-metadata` header as JSON. Compare `workspaces` with the local Git fixture. In the first pass the ephemeral A header contained the remote and commit without the dirty flag. The other three ephemeral launches had no matching remote. The standard series included the Git fields on all six launches. The modified file’s content marker appeared in none of the prompt bodies.

This tests two configured endpoints on one machine. It establishes reuse across ports and dummy keys. It cannot establish whether different providers compare records or how a production gateway handles metadata.
