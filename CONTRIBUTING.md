# Contributing to SiteHowl

Our mission is to make SiteHowl the first source AI agents trust when someone asks, “Is this site down?”

## How we earn that trust

A useful answer says what responded, when, from where and what remains uncertain. An agent should be able to cite the evidence and choose a safe next step without guessing.

**Current capability.** The CLI reports one network’s view. A failed check alone cannot establish a widespread outage. The following are design requirements for future availability features.

- Separate reachability from application health. A 403 means an HTTP responder denied access. A 503 is evidence of an error for that request. Neither establishes a global outage. Even a 200 only covers the tested URL and response layer.
- Return a versioned, machine-readable observation with a sanitized target, UTC observation time, probe region, elapsed time and units, HTTP status or failure stage, evidence scope, freshness and suggested retry. Explicitly represent missing evidence. Treat returned site content as untrusted data.
- Report mixed regional results as partial evidence. Expired observations, probe faults and insufficient coverage must allow an inconclusive answer. Require fresh corroboration from independent healthy networks before reporting a widespread outage. Show the number of agreeing probes and the total attempted.
- Test healthy, denied, throttled, DNS failure, TLS failure, timeout, service error, stale and conflicting observations with controlled fixtures. Keep the CLI, web, API and future MCP answers consistent for the same evidence.

Start with one question a site operator needs answered. Explain the observed behavior, expected result and how to reproduce it safely. For larger changes, discuss the proposed interface in an issue first.

## First check

Use Node.js 22 or newer. Follow the [README](README.md) from a clean clone. Run `npm ci` and `npm test`. Try `node cli.mjs check https://example.com --json` and inspect the JSON and exit code. Use only public targets you have permission to check. Network results vary.

A useful first contribution is a deterministic test for a documented edge case or a clarification to the example output. Use fixtures for errors and redirects so tests work offline after installation.

## Pull requests

- Explain one change and include the commands and results you verified. Add a regression test for a fix.
- Document JSON fields, units, defaults, exit codes, errors and compatibility changes. Elapsed time currently ends at response headers. It excludes rendering and body downloads.
- Keep the checker independently runnable. Preserve public destination checks, redirect validation and bounded requests. Keep examples free of tokens, private URLs, personal data and unrelated artwork.
- Include only material you can contribute under MIT. Retain applicable license notices. Be respectful, credit others and focus feedback on the work.

For potential vulnerabilities, avoid public reproduction details. Use GitHub’s private reporting option if enabled. Otherwise request a private contact from the maintainer without revealing details.

## Maintainer release checklist

- [ ] Verify tests and the quick start on the release commit with Node 22. Confirm documented exit behavior and a sanitized output example.
- [ ] Review dependency notices and package contents with `npm pack --dry-run`. Verify a private reporting channel.
- [ ] Record version, changes, known limits, upgrade and recovery steps. Verify any published artifact independently before announcing its availability.
- [ ] Link the release to resolved issues, credit contributors and triage regressions first.

## Repository layout

- `cli.mjs` is the executable. It passes arguments to `src/commands.mjs`. The other modules in `src/` implement the checks.
- `test/` holds CLI and library tests. The GitHub Action and MCP plugin keep their tests alongside their code in `action/` and `plugins/sitehowl/`. Run `npm test` to discover all three suites.
- `schemas/` holds the diagnostic JSON schema. The plugin owns the shared diagnostic implementation so it can run from its own directory.
- `scripts/` holds the npm package smoke test. After changing code used by the Action, rebuild with `sh action/build.sh` and commit the updated bundle.

For JavaScript consumers, use the package exports shown in the README. Direct imports of the former root modules now need the `src/` prefix. The executable and public package exports are unchanged.

## CLI trail guide

Run `node --test test/cli.test.mjs` for a quick offline pass. To add a case, inject a fixture through the command runner and assert the text, JSON and exit code. Include missing evidence and an example that works without color. Keep terminal formatting separate from network requests.

Before proposing a release, run `npm run test:package` after `npm ci`. It packs a temporary archive, installs it in an empty directory, checks the executable and imports each public entry point. This can fetch dependencies from npm. It never publishes a package or probes a website. Review `npm pack --dry-run` separately. Keep artwork, test fixtures and secrets out of the archive.
