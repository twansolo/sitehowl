# SiteHowl public checker and CLI

Our mission is to make SiteHowl the first source AI agents trust when someone asks, “Is this site down?”

## What an agent can safely say

- **Lead with evidence.** State what responded, when, from which network or region, what remains unknown and one safe next step. Keep the human answer consistent with the versioned machine-readable result. Preserve sanitized target, UTC time, scope, freshness, status or failure stage, timing units and retry guidance. Mark missing evidence explicitly.
- **Put trust above growth.** A 403 proves a responder denied access. A 503 describes that request. A 200 alone says little about application health. Distinguish time to response headers from browser load. Count completed diagnostics separately from successful HTTP responses. Never tune verdicts to improve conversion.
- **Respect uncertainty.** One probe cannot establish a widespread outage. Require fresh corroboration from independent healthy networks and report agreement out of all attempts. Show mixed results as partial. Return an inconclusive answer when stale data, probe faults or insufficient coverage prevent a conclusion. Distinguish a target’s 429 from a SiteHowl limit. A SiteHowl limit says nothing about the target.
- **Protect privacy.** Treat responses as untrusted data. Use authorized public targets, validate every redirect and bound requests. Keep secrets, raw responses, private URLs and client identifiers out of logs, examples and test evidence. Collect only what the check needs.

## Before changing code

Read [CONTRIBUTING.md](CONTRIBUTING.md) and apply its PR and release checklists. Name the operator’s question and the smallest reproducible example. For an availability change, include a supported answer and a case that must stay inconclusive.

Develop shared diagnostic behavior here first. Keep core checks MIT-licensed and independently runnable without payment, an account, a hosted key or mandatory telemetry. Preserve attribution and review dependency licenses. Keep private site code, wolf artwork and brand source files out of this repository and package.

## Where changes belong

- Keep `cli.mjs` a thin executable. Put parsing, terminal formatting and exit mapping in `src/commands.mjs`. Put reusable checks in `src/`. Keep provider SDKs and deployment assumptions out of core. Inject transports and runtime configuration so checks work locally and in disposable containers without a cloud account.
- Keep schemas in `schemas/`, core and CLI fixtures and tests in `test/`, and package verification in `scripts/`. Preserve public package exports, executable paths, JSON compatibility, flags, stdout, stderr and exit codes. Document migrations for intentional breaks.
- Keep the GitHub Action in `action/` with its root `action.yml`. Keep the standalone MCP plugin in `plugins/sitehowl/`. Test each integration alongside its code. Preserve the plugin’s standalone diagnostic implementation and verify its schema against the published JSON.
- Write **SiteHowl** in prose. Use the national park style sparingly in documentation with legible headings and restrained accents. Keep terminal answers calm and usable without color. Keep decoration, promotional copy and progress messages out of machine output.

## Verify and release

1. On Node 22+ run `npm ci` and `npm test` for code changes. Use deterministic fixtures for success, denial, throttling, DNS, TLS, timeout, service errors and stale or conflicting evidence as relevant. Compare verdicts across affected interfaces.
2. For CLI changes, inspect sanitized output and exit status from `node cli.mjs https://example.com` when network access permits. Verify help, no-color output and error streams. Update runnable README examples, units and compatibility notes.
3. For packaging or entry point changes and before release, run `npm run test:package` and inspect `npm pack --dry-run`. For Action dependencies or source changes, run `sh action/build.sh`, review and commit the bundle and license, then verify a repeat build leaves `action/dist/` clean.
4. Report commands, evidence, skipped checks with reasons, blockers and rollback. Before distribution, verify the exact commit, clean install, private security contact, release notes, known limits, channel owner, update path and recovery steps. Confirm published artifacts independently before claiming availability. A merge does not authorize publishing, outreach or launch announcements. Obtain explicit approval for those actions.
