# SiteHowl for remote MCP clients

Is my homepage responding, and does it look different from other regions?

Use **https://www.sitehowl.com/mcp** over Streamable HTTP. No SiteHowl key is needed. The client provider may require a paid account or administrator approval. The client sends the requested public origin to SiteHowl. SiteHowl can see connection metadata and makes an external GET that can follow redirects. Do not use sensitive domains. Keep tool approvals enabled.

## Choose one connection per client

Run commands from a reviewed checkout of this repository. Merge only the SiteHowl entry into existing settings. Skip duplicate registrations, including the separate local SiteHowl plugin. These are source integrations for testing. Marketplace publication and individual provider certification are separate.

| Client | Setup |
| --- | --- |
| [Claude Code](https://code.claude.com/docs/en/plugins-reference) | Run `claude --plugin-dir ./plugins/sitehowl-remote` for one session. Inspect the server in `/mcp`. |
| [Antigravity CLI](https://antigravity.google/docs/cli/plugins/) | Run `agy plugin validate --strict ./plugins/sitehowl-remote`, then `agy plugin install "$PWD/plugins/sitehowl-remote"`. Check `agy plugin list`. Remove with `agy plugin uninstall sitehowl`. |
| [Legacy Gemini CLI](https://geminicli.com/docs/extensions/reference/) | Run `gemini extensions link ./plugins/sitehowl-remote` from a trusted checkout. Restart and inspect `/mcp`. |
| [Cursor](https://cursor.com/docs/plugins/building) | Load this directory as a local plugin where supported, or merge [remote.json](clients/remote.json) into `.cursor/mcp.json`. |
| [GitHub Copilot in VS Code](https://code.visualstudio.com/docs/agent-customization/mcp-servers) | Merge [vscode.json](clients/vscode.json) into `.vscode/mcp.json`. Use MCP List Servers to start SiteHowl. |
| [Kiro](https://kiro.dev/docs/mcp/configuration/) | Merge [remote.json](clients/remote.json) into `.kiro/settings/mcp.json`. |
| [Codex](https://developers.openai.com/codex/mcp/) | Add [codex.toml](clients/codex.toml) to `~/.codex/config.toml`. Run `codex mcp list`. |
| [ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt) and Claude with custom connectors | Add the URL above as a custom remote MCP connection with no authentication where allowed. |
| [Mistral Studio](https://docs.mistral.ai/studio/connectors) and [Perplexity](https://docs.perplexity.ai/docs/resources/changelog) | Register the URL as a remote MCP connector if the project supports unauthenticated servers. Enable only the tools you need. |

## API integrations

Merge the tools array from [OpenAI Responses](clients/openai.json) or [Grok](clients/grok.json) into a server-side Responses request with your own model and input. Append to any existing tools. Keep provider credentials on the provider request only. OpenAI requires a human approval response with this configuration. For Grok, confirm the target and scope before making the request since the model can invoke tools directly. For regional requests expose only check_global_availability and for routine requests expose only check_website by narrowing allowed_tools. Apply the [reporting instructions](GUIDE.md) in your agent.

## Verify and remove

Run `node --test plugins/sitehowl-remote/clients.test.mjs` to check the files offline. In each client inspect the tool list before approving a call. All five tools take a single string named `domain`.

1. Ask “Is www.sitehowl.com responding?” Expect one `check_website` and an observation with UTC time, status or failure stage and scope. A 200 only confirms one response.
2. Ask “Compare www.sitehowl.com across regions.” Expect one `check_global_availability`. Report agreement over attempts and network count. Three regions on one network cannot prove a worldwide outage.
3. Ask “Trace redirects for http://sitehowl.com.” Expect one `check_redirects` call. Compare each origin, status and time to headers. Treat missing responses as unknown.
4. Ask “Check the homepage SEO signals for www.sitehowl.com.” Expect one `check_seo` call and no ranking claims.
5. Ask “Check mail DNS for sitehowl.com.” Expect one `check_email_health` call. Without a supplied selector, DKIM stays unchecked.
6. With tools disabled, ask about an expired observation. The current status must remain inconclusive.

A connection failure, HTTP 403 during initialization or a SiteHowl quota error says nothing about the target. The hosted endpoint restricts Origin headers. Clients sending an unsupported origin may fail. Do not spoof headers or retry automatically.

To roll back, close the temporary Claude session, run `gemini extensions uninstall sitehowl` for a linked extension, remove the relevant plugin, connector or settings entry and restart the client. For API clients remove the tool from requests. Review changes before updating a linked checkout.

## Release candidate 0.1.0

The remote service provides homepage checks, regional comparisons and redirect traces. It does not schedule monitoring, measure browser load or access private networks. The local Codex plugin remains separate. See the [privacy policy](https://www.sitehowl.com/privacy). For installation support, [open an issue](https://github.com/twansolo/sitehowl/issues) with the client version and a sanitized error. Leave out domains, transcripts and credentials.

For a reviewed checkout containing the catalog, run `claude plugin marketplace add "./"` from the repository root, then `claude plugin install sitehowl@sitehowl-tools`. Update the marketplace and plugin together. Uninstall with `claude plugin uninstall sitehowl@sitehowl-tools`. Remove the catalog only if no other plugin depends on it. Temporary local testing needs no marketplace installation.

For Cursor CLI, try `agent --plugin-dir ./plugins/sitehowl-remote` in a fresh session. Inspect the tool source before approving a call. A separate MCP entry can mask a broken plugin. For a linked Gemini extension or local Cursor plugin, switch to the reviewed version and restart. Revert to the prior checkout to undo an update.

For AI readiness call check_ai_readiness once with a bare domain. Report homepage rules separately from optional discovery hints. Never claim actual crawler access or indexing.
