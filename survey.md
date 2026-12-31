# Which coding agents can recognize the same computer?

**29 December 2026 · 7 command-line clients and 3 desktop products or integrations**

**Cursor has the closest overlap with Claude Desktop in this sample.** In a [mock metrics request](desktop-review.md), Cursor’s bundled code kept a synthetic Windows Defender status label and both machine identifiers together even with Privacy Mode on. I could not verify the live configuration or actual delivery. I found no other confirmed instance of the full set of checks Anthropic disclosed.

**Which identifiers survive an opt-out?** The [follow-up network tests](opt-outs.md) found that Codex sent its installation UUID and Git metadata to a custom model provider with analytics disabled. Claude Code also kept its profile ID. Gemini’s usage-statistics switch worked on the tested route, with a separate caveat for people who enable OpenTelemetry. The [desktop review](desktop-review.md) covers Copilot, process monitoring and encryption.

The [evidence and methods](evidence.md) include bundle offsets, source references and the controls used. The [traffic measurements](traffic.csv) contain counts and equality checks. The [release manifest](artifacts.csv) gives the archive URLs and SHA-256 digests.

## What happened with Claude

[Anthropic says](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude) its December 15–27 fraud experiment reached fewer than 10% of Free, Pro, Max and Ultra accounts using **Claude Desktop**. It excluded Team, Enterprise, API accounts and terminal Claude Code. It also disclosed a similar mobile test. Anthropic says the tests are off and it is deleting the data, subject to legal retention requirements. I cannot verify server-side deletion.

The company acknowledges collecting machine IDs, hardware serials, TPM public keys, hardware details, antivirus and disk-encryption state, VPN or proxy use, region, remote access, device management and indicators of specific tools. It says the device identifiers were hashed locally, except for an app-created public key hashed before storage. A repeatable hash can still link visits.

I unpacked the official Windows releases on either side of the change. **20.3155.1** contains a 255,597-byte `umber-finch.bin`, a server-controlled reporting path and code that can count categories of input events in an app window for five seconds. That handler counts events without recording the characters. **20.3155.2** lacks the resource and the named reporting hooks. A separate linked-computer feature still derives a value from Windows MachineGuid.

The widely cited **136 fields** came from [LiteLoaderCC’s offline Windows experiment](https://github.com/LiteLoaderCC/claude-risk-control-report/blob/main/README.en.md). That is a capability measurement. It cannot tell us which fields reached Anthropic for any particular account. Anthropic says the test did not read chats, documents or typed text. Neither the file alone nor this audit can establish an individual’s exposure.

## Desktop clients and extensions

| Product | Identifier and destination | What I verified |
|---|---|---|
| **Cursor IDE 3.36.19** | A hash of the OS machine ID and, when available, a hash of a MAC address in `x-cursor-checksum`. The request builder sets this independently of its privacy-mode field. | Windows and Linux bundles, plus a synthetic comparison. Separately, the Windows agent can add Defender status, CPU and RAM ranges to timing metrics for searches, shell commands and hooks. Feature state and delivery unknown. |
| **VS Code 1.151.1 with Copilot** | Desktop VS Code normally derives its machine ID from a MAC address and caches it. Copilot’s API client puts that ID and a separate developer-device ID in chat headers. | Microsoft [documents MAC hashes](https://code.visualstudio.com/docs/configure/telemetry). We tested the editor switch and the API library’s HTTP transport separately. See the [synthetic adapter comparison](metadata.org). |

## What reached the local model server

I ran the released clients against a loopback server with fake credentials and an empty workspace. A repeat launch used the same profile. A fresh launch kept the Mac, workspace, endpoint and profile path fixed while clearing the disposable home and temporary state. No production account was used.

| Client | Field in a prompt request | Same profile, new session | Fresh profile | Control tested |
|---|---|---|---|---|
| **Claude Code 2.1.358** | `device_id` inside the JSON string `metadata.user_id` | Same | Changed | Still present with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` |
| **Codex CLI 0.180.0** | `client_metadata["x-codex-installation-id"]` plus a copy inside `x-codex-turn-metadata` in both the header and body | Same | Changed | Still present with `analytics.enabled=false` |
| **Gemini CLI 0.74.1** | `x-gemini-api-privileged-user-id` header | Same | Changed | Absent with `privacy.usageStatisticsEnabled=false` |
| **GitHub Copilot CLI 1.0.129** | `x-client-session-id` on a custom OpenAI-compatible provider | Changed | Changed | No `X-Client-Machine-Id` on this route. GitHub-hosted route untested. |
| **OpenCode 1.19.6** | `x-opencode-session-id` on the OpenAI provider | Changed | Changed | Its own provider can also receive a project ID. |
| **Pi 1.12.0** | `session-id` on the OpenAI API-key route | Changed | Changed | Its ChatGPT login flow separately uses a stored random device UUID. |
| **Cursor CLI 2026.12.23-045d656** | Stopped at the local key exchange | — | — | Static inspection found a machine-derived checksum in the self-hosted worker path. No ordinary prompt was captured. |

Three clients sent an ID that exactly matched profile storage. **A field named `device_id` does not establish hardware fingerprinting.** In particular, Claude Code’s value tracked the profile on this Mac. Conversely, a changing session ID only describes that field on that route. Other requests could carry persistent identifiers.

**Gemini had a second reporting path.** In a separate test I intercepted its analytics call in memory. A prepared event included fields for CPU model, core count, GPU information and RAM alongside the installation ID. With a synthetic cached Google account, the event instead contained the fixture email. With [usage statistics disabled](https://geminicli.com/docs/reference/configuration/), I observed neither the analytics call nor the installation header on the tested model route. The GPU field can contain a placeholder.

All six clients that reached a prompt request included the absolute working directory in at least one body. Even a changing session ID can accompany a path that identifies a person or project.

## What to do with these results

- **Claude Desktop users** can remove the inactive test code by updating. Anthropic lists stable 20.3155.2, latest 20.9373.0 and staggered 19.39161.8 as the first fixed releases. Check the [release channel guidance](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude).
- **Gateway operators** should check JSON metadata and headers. In this test, stripping only headers would have missed the persistent Claude Code and Codex IDs. [Anthropic describes its traffic switch](https://code.claude.com/docs/en/llm-gateway-connect) as controlling background requests. It also disables automatic updates.
- **When evaluating an opt-out**, test the exact client, login method and route. Analytics, model calls, sign-in and product features can use different identifiers. These results do not establish that a vendor violated a setting, retained the fields or combined them with other data.

This was a targeted privacy survey. I did not decrypt the historical payload, intercept anyone’s live TLS traffic, test signed-in production sessions or audit every plugin, operating system or remotely enabled feature.
