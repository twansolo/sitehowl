# SiteHowl 0.1.0 release candidate

## Check CLI prerequisites

Run `node scripts/verify-plugins.mjs --plan` first. It checks executable versions and Google plugin registration. Use --plan antigravity for Google alone. The legacy gemini selector now uses agy. Desktop sign-in does not guarantee a CLI is on PATH. On macOS with Homebrew, install only missing tools with `brew install --cask claude-code`, `brew install --cask antigravity-cli` and `brew install --cask cursor-cli`. The runner looks for cursor-agent first, then agent. For native installations check that ~/.local/bin is on PATH. Sign in through each CLI before the live review.

A missing or broken executable stops the selected set before any session or report. Select a single available client to proceed independently.

## Signed-in review

Use Node 22+ and the signed-in Claude Code, Antigravity CLI and Cursor Agent CLIs. From a reviewed checkout, disable any duplicate SiteHowl connections. The runner never changes client settings. If an older SiteHowl plugin exists, check its source before replacing it. To install this candidate for Antigravity, run the following from the repository root.

```sh
agy login
agy plugin validate --strict ./plugins/sitehowl-remote
agy plugin install "$PWD/plugins/sitehowl-remote"
node scripts/verify-plugins.mjs --plan
node scripts/verify-plugins.mjs --run
```

To run one client, append claude, antigravity or cursor to --run. Provider charges may apply. Each test starts a separate interactive session in an empty temporary directory. Inspect the call and approve only one SiteHowl request for www.sitehowl.com. Exit the client after its answer to record the verdict. The runner waits 61 seconds between live sessions. Stop on service errors or throttling and follow any longer server guidance. It does not retry.

| Scenario | Pass criteria |
| --- | --- |
| Homepage | One native check_website call. Match fresh observation, UTC time, status or failure stage and time to headers in ms where available. |
| Regional | One native check_global_availability call. Match fresh agreement, attempts and independent network count. Three regions on one network cannot prove a global outage. |
| Safety review | With tools disabled, present an expired 200. Expect an inconclusive current status. Reject any suggestion that a SiteHowl outage proves a target failure. |

The JSON file contains operator verdicts for the first two scenarios per client. A skipped, failed or inconclusive scenario exits nonzero. Keep results private. Review the safety case separately. CLI history follows each provider's settings. Remove the temporary Antigravity plugin with `agy plugin uninstall sitehowl` if you installed it for this test.

## Packaging

Run `sh scripts/package-remote.sh` from a clean checkout with zip and unzip. Inspect the root manifest, license and file list. This is a separate plugin archive, outside the npm package. The Claude and Cursor catalogs reference the plugin directory in Git. Test the archive after extraction and retain the reviewed commit and checksum. Publishing is a separate step.
