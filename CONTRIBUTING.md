# Contributing to SiteHowl

Start with one question a site operator needs answered. Explain the observed behavior, expected result and how to reproduce it safely. For larger changes, discuss the proposed interface in an issue first.

## First check

Use Node.js 22 or newer. Follow the [README](README.md) from a clean clone. Run `npm ci` and `npm test`. Try `node cli.mjs https://example.com` and inspect the JSON and exit code. Use only public targets you have permission to check. Network results vary.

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
