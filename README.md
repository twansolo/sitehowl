# SiteHowl

Our mission is to make SiteHowl the first source AI agents trust when someone asks, “Is this site down?”

Run a single website check from Node.js 22+ or your terminal.

~~~sh
git clone https://github.com/twansolo/sitehowl.git
cd sitehowl
npm ci
npm test
node cli.mjs https://example.com
~~~

The CLI prints JSON and exits 0 for a final 2xx response, 1 for other results or connection failures, and 2 for missing input.

~~~js
import { check } from './check.mjs'
console.log(await check('example.com'))
~~~

The result includes the final host, HTTP status, redirect count, whether the final connection used HTTPS, and elapsed milliseconds through response headers. This includes DNS and up to five redirects. It excludes page rendering and body downloads.

Use public IPv4 domains on default HTTP or HTTPS ports. Bare domains default to HTTPS. Checks issue GET requests with a nine-second deadline. Avoid URLs containing secrets or actions. Results reflect the network running the check. Apply independent traffic limits and egress controls when hosting.

MIT licensed. See LICENSE.

[Contributing and release checklist](CONTRIBUTING.md)

## SiteHowl plugin for AI agents

SiteHowl publishes the [plugin source](plugins/sitehowl) for clients supporting local MCP servers. It requires Node.js 22+ on your PATH. This GitHub distribution is independent of the ChatGPT directory.

Install with a Codex CLI that supports plugin marketplaces.

~~~sh
codex plugin marketplace add twansolo/sitehowl
codex plugin add sitehowl@sitehowl-tools
~~~

Start a new session and ask “Is sitehowl.com responding right now?” For other stdio clients, run Node with the absolute path to plugins/sitehowl/server.mjs. To remove the plugin, run `codex plugin remove sitehowl@sitehowl-tools`.

### What the plugin sends

Use only public homepages you have permission to check. The plugin sends the normalized origin to https://www.sitehowl.com/api/check. SiteHowl performs a GET and can follow up to five redirects. The service can see request metadata such as your IP address. Target sites see the SiteHowl probe. The plugin does not save check history or send the chat transcript. Avoid sensitive domains. Paths beyond /, credentials, ports, queries and fragments are unsupported.

The check_website tool accepts one domain string, defaulting to HTTPS. Six requests per rolling minute per process are allowed locally. Server limits also apply. Wait one minute after throttling. No automated retries or recurring checks.

### Reading an observation

Version 0.1.0 returns JSON text with origin, checkedAt (UTC result time), source, finalHost, httpStatus, successful (final 2xx), redirects, finalHttps and timeToHeadersMs (milliseconds including redirects, excluding rendering). A 403 means a responder denied access. A 503 describes that request. Neither establishes global downtime. An inconclusive tool error provides result and reason. The probe region is unknown. Recheck stale results and seek independent corroboration before reporting a widespread outage.

The standalone CLI, exit codes and JavaScript API are unchanged. This initial plugin release supports one live observation at a time. It has no regional comparison, history or page-speed test. [Report issues](https://github.com/twansolo/sitehowl/issues) with sensitive details removed.
