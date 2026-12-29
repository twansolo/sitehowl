# SiteHowl changes

## 0.2.0 · npm CLI

- Added check, health, dns and ssl commands, terminal summaries, explicit JSON and color controls.
- Retained the compact piped URL format, --diagnostic and --health. Bare URLs in a terminal now show a readable report. For automation use a named command with --json.
- Added local archive verification and the sitehowl/health export. Requires Node 22 or newer.

One network cannot establish global availability. DNS snapshots and health checks send hostnames to Google Public DNS. See the [CLI field guide](README.md#cli-field-guide) for scope and exit codes.

This is the first npm release. It was built from [24ae5b8](https://github.com/twansolo/sitehowl/commit/24ae5b8235d442fa3c96b8681ff9e8eb776f71fe). If a regression appears, stop relying on the package and use the [previous source revision](https://github.com/twansolo/sitehowl/tree/52b801fa829cad74f6f8ea07eb0037fe24feb5ed) for legacy CLI commands. Maintainers should deprecate a broken release and publish a corrected version.
