# What survives a telemetry opt-out?

**29 December 2026 · [Survey](survey.md) · [Pinned releases](artifacts.csv) · [Original test design](evidence.md)**

A persistent ID lets a recipient associate requests even when a session changes. The strongest evidence here is a match to local storage on a real request, followed by tests of isolated functions, then source inspection. None establishes retention, downstream use or intent. I found no second confirmed instance of Claude Desktop’s packaged fraud probe.

## Codex CLI 0.180.0 sent a repository fingerprint to a custom provider

With `analytics.enabled=false`, the local Responses server received a prompt carrying **three copies of the installation UUID**. The nested objects themselves said `analytics_enabled: false`.

| Location | What matched the fixture |
|---|---|
| HTTP header `x-codex-turn-metadata` | Installation UUID and workspace metadata |
| JSON body `client_metadata["x-codex-turn-metadata"]` | Same data inside a JSON string |
| JSON body `client_metadata["x-codex-installation-id"]` | Installation UUID |
| Standalone HTTP header `x-codex-installation-id` | Absent on loopback |

The workspace map used the **absolute repository path** as its key. It included the remote name, full HTTPS remote URL with organization and repository, exact HEAD commit hash and `has_changes: true`. The remote was an invented, credential-free `.invalid` URL. [Git URL handling](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/protocol/src/sanitized_git_url.rs#L69-L114) removes user information in many cases. This test makes no claim about credentials. The path also appeared outside the metadata. I did not see the modified file’s content in the request.

[The destination check](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/client.rs#L3223-L3242) covers the standalone ID header. [The other three locations](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/responses_metadata.rs#L451-L514) carry the ID independently of that check. A gateway or request logger may therefore see identifying data without examining the prompt text.

### Repeat test with background features disabled

Five fresh profiles per row, one prompt POST each. All ran `codex exec` with `analytics.enabled=false`, `feedback.enabled=false`, `features.statsig_gates=false`, `features.plugins=false`, `check_for_update_on_startup=false` and `otel.metrics_exporter="none"`. These settings affect functionality. They are test controls.

| Local Responses route | Mode | UUID in all three locations | Git fields in both nested locations | External proxy attempts |
|---|---|---:|---:|---:|
| Built-in provider with `openai_base_url` overridden | Standard | 5/5 | 5/5 | 0 |
| Same | `--ephemeral` | 5/5 | 5/5 | 0 |
| Separate provider defined in `model_providers` | Standard | 5/5 | 5/5 | 0 |
| Same | `--ephemeral` | 5/5 | 0/5 | 0 |

For the separate provider I selected a new provider name and configured `base_url`, `env_key` and `wire_api="responses"`. [Git metadata arrives asynchronously](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/turn_metadata.rs#L689-L789). The last row gives no guarantee about later requests. Two extra empty-directory controls, with analytics off alone and with the full settings above, still had all three UUID copies. The [earlier repeat launches](traffic.csv) established that the ID stays the same across sessions and changes with a fresh profile.

### Background connections are a different control

| Built-in provider, one run each | Hosts the client asked the local proxy to connect to |
|---|---|
| Default or analytics disabled alone | `ab.chatgpt.com`, `github.com`, `api.github.com`, `chatgpt.com` |
| Analytics and `features.statsig_gates` disabled | The same list except `ab.chatgpt.com` |
| Full settings above with plugins left on | `github.com`, `api.github.com`, `chatgpt.com` |
| Full settings above | None observed |

[OpenAI’s configuration reference](https://developers.openai.com/codex/config-reference/) describes analytics and metrics export. [Flag initialization](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/statsig.rs#L43-L144) separately uses the installation ID and computes an exposure-logging preference. The [API-key evaluation code](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/statsig/src/evaluations.rs#L359-L372) builds a stable identity. The other hosts match [plugin startup sync](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core-plugins/src/startup_sync.rs#L22-L35) and its [fallbacks](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core-plugins/src/startup_sync.rs#L96-L157). The proxy refused every tunnel in this test. A [second run with local HTTPS endpoints](background.csv) captured the feature and plugin requests.

## Other command-line clients

I compared the last POST containing the prompt marker in each run. All six responding clients, including Codex, included the absolute directory. None of those final bodies contained the dirty file’s content marker, the synthetic Git email or the unrelated environment variable’s value. Ordinary model context can identify a project even if analytics are off.

| Client | Baseline proxy destinations | What changed with the control |
|---|---|---|
| Claude Code 2.1.358 | `api.anthropic.com` | [Disabling nonessential traffic](https://code.claude.com/docs/en/llm-gateway-connect) stopped the observed attempts. The prompt retained the profile ID, branch, modified filename, commit subject and Git name. The [HTTPS follow-up](reports/claude-code.org) separated evaluation, directory and event requests. |
| Gemini CLI 0.74.1 | `play.googleapis.com` | `privacy.usageStatisticsEnabled=false` removed that attempt and the installation header. The modified filename remained. The [earlier Clearcut test](evidence.md#geminis-separate-usage-statistics-experiment) also found the hardware event stopped. |
| GitHub Copilot CLI 1.0.129 | `api.github.com` | `COPILOT_OFFLINE=true` stopped the observed attempt. The custom OpenAI-compatible provider still received the prompt. The follow-up found a release check in the client log. GitHub-hosted inference remains untested. |
| OpenCode 1.19.6 | `models.opencode.ai`, `registry.npmjs.org` | Setting `OPENCODE_DISABLE_MODELS_FETCH`, `OPENCODE_DISABLE_AUTOUPDATE` and `OPENCODE_DISABLE_DEFAULT_PLUGINS` to `1` left the npm registry attempt. The [HTTPS follow-up](background.csv) identified a GET for the plugin package metadata. |
| Pi 1.12.0 | None observed | Baseline only, OpenAI API-key route. |

Cursor CLI stopped before a prompt. I excluded it from the proxy comparison.

**Claude Code follow-up.** With `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1`, four of four prompt POSTs still included the Git markers and the exact profile ID in `metadata.user_id`. Adding `includeGitInstructions: false` in invocation settings removed the Git markers in four of four. Separately, adding `--bare` removed them in three of three. Both variations retained the profile ID and absolute path. The ID is profile-derived in these tests. This is separate from the [December Desktop experiment](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude).

## Gemini CLI has an optional second exporter

With usage statistics off, I configured an HTTP OpenTelemetry collector on loopback and put an invented email in the disposable account cache. Merely setting the endpoint and protocol generated **no export**. I then explicitly enabled `GEMINI_TELEMETRY_ENABLED=true`. [Google documents](https://geminicli.com/docs/cli/telemetry/) this exporter as off by default and prompt logging as on by default once enabled.

| Prompt supplied via | Prompt logging | Logs contained marker | Metrics contained marker | Traces contained marker |
|---|---|---|---|---|
| `-p` argument | Default | Yes | Yes | Yes |
| `-p` argument | `GEMINI_TELEMETRY_LOG_PROMPTS=false` | Yes | Yes | Yes |
| Standard input with a generic `-p` instruction | Default | Yes | No | No |
| Same standard input | `GEMINI_TELEMETRY_LOG_PROMPTS=false` | No | No | No |

With logging disabled and the marker on the command line, the only copy in each export was an exact array element under `resource.attributes` → `process.command_args`. In the last row the model received the marker while the collector did not. **For this build, keep sensitive text out of arguments even with prompt logging disabled.**

In all four enabled cases, logs and metrics also contained the local installation ID and cached email. The resource fields included host name, process owner, PID and executable path. This was a user-configured local destination. It does not establish a default upload to Google. See the pinned `@google/gemini-cli-core` package under `dist/src/`, particularly `config/config.js` lines 486–497, `telemetry/telemetryAttributes.js` lines 10–20 and `core/contentGenerator.js` lines 217–224.

## How the network tests worked

I rechecked the relevant [archive digests](artifacts.csv) and used the [original macOS sandbox and provider settings](evidence.md#loopback-experiment). Each new run had a disposable home and a tiny Git repository with distinct markers for its remote, branch, commit, author, email, tracked filename and uncommitted contents. The prompt contained only an unrelated marker. The stdin variant added a generic instruction. No user repositories, production accounts or real API keys were used.

The model endpoint accepted only loopback traffic and rejected prompts with HTTP 400. The collector accepted the three OTLP JSON routes and returned 200. The same local listener acted as an HTTP and HTTPS proxy, configured with uppercase and lowercase environment variables and a localhost exception. It returned 403 on CONNECT before TLS and never forwarded traffic. A host entry means a tunnel request only. Clients may ignore proxy variables, and the sandbox can block probes before the proxy sees them. No model responses, later turns, successful remote traffic or vendor retention were measured. Raw requests, identifiers, headers and scratch profiles were excluded from the repository.
