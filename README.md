<p align="center">
  <a href="https://www.sitehowl.com/"><img width="100%" src="https://www.sitehowl.com/opengraph-image.jpg" alt="SiteHowl — When your site goes quiet, we howl. A wolf overlooks the Grand Canyon at sunset."></a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-BB410E?labelColor=0A233B"></a>
  <a href="#quick-start"><img alt="Node.js 22 or later" src="https://img.shields.io/badge/Node.js-22%2B-763E37?labelColor=0A233B"></a>
  <a href="CONTRIBUTING.md"><img alt="Contributions welcome" src="https://img.shields.io/badge/contributions-welcome-0A233B?labelColor=BB410E"></a>
</p>

# SiteHowl

**Is this site down?** Check what responded from your network, how long the headers took and where a request failed. Run one check locally without a SiteHowl account or API key.

[Quick start](#quick-start) · [Self-hosting](#self-host-with-docker) · [CLI field guide](#cli-field-guide) · [GitHub Action](action/README.md) · [AI agents](#sitehowl-plugin-for-ai-agents) · [Contribute](CONTRIBUTING.md) · [Report an issue](https://github.com/twansolo/sitehowl/issues)

## Quick start

Use Node.js 22 or later. Run [SiteHowl from npm](https://www.npmjs.com/package/sitehowl) without a global install.

```sh
npx sitehowl@0.5.0 example.com
npx sitehowl@0.5.0 health example.com
npx sitehowl@0.5.0 dns example.com MX
npx sitehowl@0.5.0 ssl example.com
npx sitehowl@0.5.0 check example.com --json
npx sitehowl@0.5.0 email sitehowl.com --json
npx sitehowl@0.5.0 seo https://www.sitehowl.com --json
npx sitehowl@0.5.0 redirects http://sitehowl.com --json
```

For a project, install with `npm install --save-dev --save-exact sitehowl@0.5.0` and commit the lockfile.

<details>
<summary>Build and test from source</summary>


```sh
git clone https://github.com/twansolo/sitehowl.git
cd sitehowl
npm ci
npm test
npm pack
npm exec --package=./sitehowl-0.5.0.tgz --yes -- sitehowl --help
```

</details>

Here is an illustrative terminal result for a server error.

```text
 SiteHowl  / CHECK / single location
https://example.com
HTTP 503 · http_error · example.com
240 ms to headers · 0 redirects · HTTPS
Verify from another network.
Checked 2026-12-29T12:00:00.000Z
```

One probe received HTTP 503. That confirms an HTTP responder answered from this location. A global outage remains unconfirmed.

## Self-host with Docker

Run **Site Watch** on your own Docker host. Explore 30 days of uptime history, inspect response times and get certificate expiry warnings. Start with an offline demo in a source checkout.

```sh
DEMO=true docker compose up -d --build --wait
```

Open [the local dashboard](http://127.0.0.1:4747/). The sample runs without network probes. [See the dashboard, configure domains and enable alerts](monitor/README.md).

## CLI field guide

| Command | What it checks | Exit 0 |
| --- | --- | --- |
| `check URL` | Final status, redirects, HTTPS and time to headers | Final 2xx |
| `email DOMAIN [SELECTOR]` | Public mail DNS via Google Public DNS | All requested signals observed without a review item |
| `seo URL` | Static HTML, robots.txt and sitemap.xml | All measured with no review item |
| `redirects URL` | Each attempted origin, status and time to headers | Final 2xx |
| `health DOMAIN` | Homepage, certificate, A and AAAA, five headers | Final 2xx and a numeric score |
| `dns HOST [TYPE]` | A by default, or AAAA, CNAME, MX, NS, TXT with remaining TTL in seconds | At least one displayed answer |
| `ssl HOST` | One public IPv4 endpoint on port 443, expiry and negotiated TLS version | Verified certificate, including short lifetimes |

Named commands print text by default. Add `--json` for the diagnostic, homepage report, DNS snapshot or TLS object documented below. Exit 1 means a negative or incomplete result. Exit 2 means invalid usage. Usage errors go to stderr. Use `--help`, `--version`, `--no-color` or the `NO_COLOR` environment variable. Only interactive terminals get color.

**Compatibility.** A bare URL now shows a report on a terminal. Piping a bare URL retains the original compact JSON on success and exit 1 on check failure. Use `check --json` for structured failures. The original `--diagnostic` and `--health` JSON modes remain available.

**Privacy.** DNS and health send the hostname and requested types to Google Public DNS. DNS and SSL accept hostnames only. Health accepts a homepage origin or domain. HTTP checks can follow redirects. Use authorized targets and leave secrets out of URLs. No automatic retries or telemetry.

## JavaScript checker

~~~js
import { check } from 'sitehowl'
console.log(await check('example.com'))
~~~

The result includes the final host, HTTP status, redirect count, whether the final connection used HTTPS, and elapsed milliseconds through response headers. This includes DNS and up to five redirects. It excludes page rendering and body downloads.

Use public IPv4 domains on default HTTP or HTTPS ports. Bare domains default to HTTPS. Checks issue GET requests with a nine-second deadline. Avoid URLs containing secrets or actions. Results reflect the network running the check. Apply independent traffic limits and egress controls when hosting.

MIT licensed. See LICENSE.

[Contributing and release checklist](CONTRIBUTING.md)

## SiteHowl plugin for AI agents

For hosted checks and regional comparisons, see [remote plugins and client setup](plugins/sitehowl-remote/README.md) for Claude, Gemini, ChatGPT, Codex, Copilot, Cursor, Kiro and other MCP clients. The hosted connection needs no SiteHowl key.

### Local Codex plugin

SiteHowl publishes the [plugin source](https://github.com/twansolo/sitehowl/tree/main/plugins/sitehowl) for clients supporting local MCP servers. It requires Node.js 22+ on your PATH. This GitHub distribution is independent of the ChatGPT directory.

Install with a Codex CLI that supports plugin marketplaces.

~~~sh
codex plugin marketplace add twansolo/sitehowl
codex plugin add sitehowl@sitehowl-tools
~~~

Start a new session and ask “Is sitehowl.com responding right now?” For other stdio clients, run Node with the absolute path to plugins/sitehowl/server.mjs. To remove the plugin, run `codex plugin remove sitehowl@sitehowl-tools`.

### Agent authorization

The local MCP server requires an approved SiteHowl agent token in the server process environment under SITEHOWL_AGENT_KEY. Configure it in your client's secret manager. Never paste it into a prompt or commit it. Without a key the server returns agent_access without sending a request. The standalone local CLI requires no key.

### What the plugin sends

Use only public homepages you have permission to check. The plugin sends the normalized origin to https://www.sitehowl.com/api/check. SiteHowl performs a GET and can follow up to five redirects. The service can see request metadata such as your IP address. Target sites see the SiteHowl probe. The plugin does not save check history or send the chat transcript. Avoid sensitive domains. Paths beyond /, credentials, ports, queries and fragments are unsupported.

The check_website tool accepts one domain string, defaulting to HTTPS. Six requests per rolling minute per process are allowed locally. Server limits also apply. Respect retryAfterSeconds after throttling. No automated retries or recurring checks.

## Reading an observation

Version 0.2.0 adds [diagnostic schema 1.0.0](schemas/diagnostic.schema.json). The check_website MCP tool returns the same object as structuredContent and JSON text. The original successful response fields and the error result and reason fields remain available. Clients that reject additional fields must update. See the CLI field guide for terminal output changes.

~~~sh
node cli.mjs --diagnostic https://example.com
~~~

~~~js
import { diagnose, currentVerdict } from 'sitehowl/diagnostic'
const sample = await diagnose('example.com')
console.log(sample.verdict, currentVerdict([sample]))
~~~

The diagnostic CLI exits 0 for a final 2xx, 1 for other observations or failures and 2 for missing input. It prints a JSON object even on failed checks with input. The origin omits paths, queries and fragments. Compare only observations of the same requested resource.

| Field | Interpretation |
| --- | --- |
| scope, probeRegion | One probe. Region is unknown (null). No global or regional outage claim. |
| checkedAt, observedAt, timestampBasis | UTC adapter receipt or local completion. Hosted observedAt uses the API response Date as a proxy for completion of this synchronous check. Missing Date means unknown age. |
| freshness, expiresAt | Evaluate again at use time. The 30-second evidence window is a conservative client policy. Stale or future timestamps yield inconclusive. |
| httpStatus, successful, finalHost, finalHttps, redirects, timeToHeadersMs | Target response only. Time through final headers includes redirects and DNS. No page render or certificate lifetime measurement. Missing evidence is null. |
| result, verdict | observed with responding (2xx), redirect (3xx), restricted (401/403/451), throttled (429) or http_error (other 4xx/5xx). An inconclusive result has no reliable final response. |
| failureStage, reason, nextAction, retryAfterSeconds | Sanitized explanation, advice and optional delay in seconds. No automatic retries. A SiteHowl denial, throttle or service failure gives no target HTTP status. |

Example interpretation for a 503: “One probe received HTTP 503. Check an independent network before drawing a wider conclusion.” A target 403 proves an HTTP responder answered. A DNS or TLS error does not settle whether the service is down. currentVerdict abstains on missing, stale or conflicting evidence. It never promotes observations to a global verdict.

The plugin runs one check at a time. No regional comparison, history or browser speed test. [Report issues](https://github.com/twansolo/sitehowl/issues) with sensitive details removed.

## Compare trusted regional evidence

The optional `sitehowl/regions` export is offline. It never contacts a probe. Pass samples for the same normalized origin from trusted operators. Assign the same network name to probes sharing a failure domain. Never derive independent networks from city names or accept network labels from callers.

~~~js
import { compareRegions } from 'sitehowl/regions'
const origin = 'https://example.com'
const at = Date.now()
const samples = ['west','east','south'].map((region,i) => ({
  region, network:'provider1', origin, at, status:i===1?503:200, ms:120,
  controlPassed:i===1?true:null
}))
console.log(compareRegions(origin,samples,at).verdict) // regional_difference
~~~

These are fixtures. Use UTC epoch milliseconds for at, elapsed milliseconds through headers for ms, and stage instead of status for transport failures. A separate recent successful control on the same probe is required for 5xx, DNS, TLS, connection or timeout failures to count. Mixed responses indicate a regional difference without proving its cause. Three or more fresh usable regions must agree for an all-clear or broad failure. A widespread outage additionally requires two independent networks. Treat blocked, throttled, missing and stale checks as unknown. Only compare equivalent public homepages. Never interpret an expired report as current. The CLI does not aggregate regional samples.

## Domain checks from source

The source export `sitehowl/domain` adds a one-host diagnostic for Node 22+. Available in the npm package and source checkout.

```js
import {inspectDomain} from 'sitehowl/domain'
const dns = await inspectDomain('example.com', 'A')
const certificate = await inspectDomain('example.com', 'TLS')
```

Use only authorized public domains. Each call selects one of A, AAAA, CNAME, MX, NS, TXT or TLS. Version 1 returns host, kind, observedAt (UTC), elapsedMs, region (unknown unless supplied), single_location scope and outcome. DNS answers include up to 24 records and an omitted count. Resolver caches can differ. TLS checks one public IPv4 address on port 443 with the hostname and Node trust store. Verified results include issuer, chain subject names, negotiated protocol, validFrom, validTo and whole daysRemaining. No HTTP request or revocation lookup is made.

Invalid input throws. Other failures include a dns or tls stage and an outcome such as no_data, not_found, no_public_ipv4, expired, not_yet_valid, untrusted, hostname_mismatch, timeout or inconclusive. Check the affected configuration and retry after changes. An absent record or failed handshake alone cannot determine website availability.

### DNS snapshots from source

Use `await dnsSnapshot('example.com','MX')` from `sitehowl/domain` for a single type with remaining TTL in seconds. The default transport sends only the public hostname, record type and zero client subnet to Google Public DNS over HTTPS. Supply a compatible JSON query function for another resolver. Responses are capped at 64 KiB and five seconds. Each version 1 record has owner, value and ttl. An alias may lead to another owner. Query each of the six supported types separately for a summary of one name. This cannot list a zone.

Pass three fresh snapshots for the same name and type from distinct regions to `dnsAgreement(samples)`. Results are match, different, absent or incomplete. Order and TTL differences are ignored. Routing, cache age and shared resolver infrastructure limit conclusions. Agreement cannot establish worldwide propagation. Existing inspectDomain and CLI output are unchanged.

### Homepage health from source

Use `await homepage('example.com')` from `sitehowl` for a homepage-only HTTP observation with a sanitized chain and five final header presence flags in order (HSTS, CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy). Raw values and paths are excluded. Use the health command above for the combined report.

Pass that observation (or null), an inspectDomain TLS result and A and AAAA dnsSnapshot results to `healthPoints(http,tls,dns)` in `sitehowl/domain`. This heuristic awards 35 for a 2xx final response, 25 for a verified certificate with 14 full days remaining (15 if shorter), 15 for a public address, 15 for final HTTPS within one redirect (8 for longer HTTPS routes) and two per observed header. Missing required evidence or 401/403/429 yields a null score. Header presence alone cannot establish policy quality. This snapshot cannot establish global availability or site security.

### Run a homepage health report locally

From a source checkout after npm ci, run:

```sh
node cli.mjs --health example.com
```

No SiteHowl key is required. Use an authorized public domain or HTTP(S) origin with an optional trailing slash. Bare domains use HTTPS. Paths, queries, fragments and credentials are rejected. This opt-in command makes one homepage GET per hop, checks TLS on the original host at port 443 and sends that hostname to Google Public DNS for A and AAAA snapshots. These checks run concurrently. The final HTTP host can differ from the DNS and certificate host.

Version 1 JSON includes origin, single_location scope, UTC checkedAt, the HTTP diagnostic above (http), sanitized redirect chain including the final response (chain), five header flags in the order above (fields), certificate evidence (tls) and address snapshots (dns). Timings are milliseconds through headers or operation completion. The score uses the 100-point rubric above. Each parts entry is [label, maximum, earned]. A null score means the evidence cannot support a total. Read http.verdict separately, since a server error can still earn certificate and DNS points. Check http.expiresAt before reusing an observation. Treat all results as one snapshot.

Exit 0 requires a final 2xx and a numeric score, with no minimum score. Exit 1 means another response, incomplete evidence or a failed check. Exit 2 means missing or invalid input. The --diagnostic mode retains its original JSON format.


## Summit log

<!-- ART:BEGIN -->
[![Default\-branch commit artwork for twansolo/sitehowl](https://readme.commit.press/api/repository?repo=twansolo%2Fsitehowl&art=summit&palette=custom-fef7e7-0a233b-fa6926-e8ab76-b85b39-763e37)](https://github.com/twansolo/sitehowl)
<!-- ART:END -->

[README.art](https://readme.commit.press/repository?repo=twansolo%2Fsitehowl&art=summit&palette=custom-fef7e7-0a233b-fa6926-e8ab76-b85b39-763e37) turns commits on `main` into this mountain range. To see [SiteHowl’s theme](https://github.com/twansolo/sitehowl#art-everywhere-repo-v1=fef7e7.fef7e7.0a233b.bb410e.e8ab76.sans.8), enable **Follow published repository themes** in ART Everywhere.

The checker is MIT licensed. SiteHowl branding and linked artwork are separate from the code license.

## Redirect diagnostics

Run `node cli.mjs redirects http://example.com --json` from source or import
`redirects` from `sitehowl/diagnostic`. Omit `--json` for terminal output.
One local probe follows up to five redirects within the existing nine-second
deadline. A 301 followed by a 200 shows a successful response from the last
origin. A 301 followed by a timeout leaves the final status unknown.

Version 1 returns the standard single-probe diagnostic in `http` and ordered
`hops` with `origin`, `status` and per-request `timeToHeadersMs`. This includes
resolution and connection time. Missing headers leave both measurements null.
Paths, query strings and raw Location values are omitted. Two different paths
may display the same origin. The walker detects loops using the full URL
without its fragment. The `stop` field is null on ordinary completion, or
`loop`, `limit`, `missing_location`, `invalid_location` or the failure stage.
A missing Location retains the observed 3xx. Exit 1 indicates an incomplete
or non-2xx result and exit 2 indicates invalid input. Existing commands and
the diagnostic schema are unchanged.

The MCP tool `check_redirects` accepts a single domain or root HTTP(S) URL.
It returns the diagnostic fields at the top level alongside version, hops and
stop. For example, pass `{"domain":"http://example.com"}`. A tool error can
retain partial hops. Never infer a final status from an intermediate response.
Older client allowlists must opt into the additional tool.

## SEO signals in 0.4.0

Run `sitehowl seo https://www.sitehowl.com --json` or import `seo` from
`sitehowl/seo`. MCP `check_seo` accepts a public homepage in `domain`.
Only check authorized pages. Keep secrets out of URLs. The CLI accepts paths.
One location requests the page and, after a 2xx, the final origin’s robots.txt
and sitemap.xml. Each request follows up to five redirects with one shared
10 second deadline. Read limits are 128 KiB for the page and 64 KiB per file.
No scripts run. Declared sitemap and canonical destinations are never fetched.

Version 1 returns origins, UTC timestamps, HTTP statuses or failure stages,
total elapsedMs, titleChars and descriptionChars (Unicode code points),
canonical relationship, noindex indicators, a wildcard root Disallow signal,
sitemap declaration presence and the XML root at the default path.
Unknown or null means insufficient evidence. Zero means no nonempty value
was found in the inspected HTML head. The wildcard signal does not evaluate
exceptions. A detected directive may be crawler-specific. A different canonical
or a missing default sitemap may be intentional. XML root recognition does
not validate entries. Search ranking and actual indexing remain unverified.
Exit 0 means observed, 1 means review or partial, and 2 means invalid usage.
Existing commands and their schemas are unchanged.

## Email health in 0.5.0

Run `sitehowl email sitehowl.com --json` or import `email` from `sitehowl/email`.
For DKIM supply the known selector as a second argument. The MCP tool
`check_email_health` takes `{"domain":"sitehowl.com"}` with an optional
`selector` string. Use an authorized public domain. Never send a mailbox or
message. Google Public DNS receives the queried names. Three parallel questions
cover MX, SPF and exact-domain DMARC. An explicit selector adds one DKIM TXT
question. Each response is capped at 64 KiB and all share a five-second deadline.

Version 1 reports domain, optional selector, UTC timestamps, total elapsedMs,
query count, MX count and publication, the first SPF all mechanism, exact
DMARC p policy and selected DKIM p presence. A null MX declines mail. Missing
MX alone cannot establish delivery failure. A missing child DMARC record does
not rule out an inherited policy. No selector means no DKIM lookup. No raw
record contents are returned. These are publication signals only. No SMTP,
message authentication, SPF expansion, policy inheritance or key validation.
Exit 0 means observed, 1 means review, partial or inconclusive, and 2 means
invalid input. Existing commands retain their contracts.

## AI readiness · 0.6.0

Run `npx sitehowl@0.6.0 ai www.sitehowl.com --json` or import `scan` from
`sitehowl/ai`. MCP clients can call `check_ai_readiness` with
`{"domain":"www.sitehowl.com"}`. Use an authorized bare public hostname.
Choose the canonical host. Four HTTPS GETs run from one location with a
shared seven-second deadline and a 64 KiB limit per file. No redirects,
linked resources or discovered endpoints are followed.

Version 1 reports UTC checkedAt and expiresAt (30 seconds), elapsedMs,
origin, scope, per-file HTTP status (null on network failure), findings,
verdict, result and nextAction. Exit 0 means observed, 1 means review,
partial or inconclusive, and 2 signals invalid input. Missing optional
files are observations. A redirect or denial leaves the content unknown.
The robots.txt parser compares common rules for / only, including repeated
groups and wildcard fallback. Unsupported syntax can leave rules unknown.
The llms.txt heading, OpenAPI 3 paths and agent card name and skills are
discovery hints. They cannot establish indexing, training, citations,
actual bot access, protocol compliance or endpoint health.
Prior commands are unchanged. Pin sitehowl@0.5.0 to roll back.

## Unified website audit (unreleased · Phase 8.4)

From a source checkout, run `node cli.mjs audit example.com --json` or
import `audit` from `sitehowl/audit`. The proposed hosted MCP tool is
`audit_website` with `{"domain":"example.com"}`. Enter one authorized
canonical public hostname (HTTPS assumed). Mail DNS is checked at that
exact hostname; use the separate email command for the actual mail domain
or a known DKIM selector.

Version 1 combines the existing homepage/DNS/TLS/header evidence, SEO,
email and AI reports. Four bounded checks run concurrently; no browser,
crawling, monitoring, retry, raw DNS values or certificate names.
A single location cannot confirm a global outage, indexing, mail delivery
or overall security. HTTP timings end at headers. The audit expires 30
seconds after it starts; retain timestamps when quoting past results.
Null sections mean evidence was unavailable. Exit 0 means all four
sections were observed without review findings; exit 1 covers review,
partial or inconclusive evidence; exit 2 is invalid input. No combined
grade. Prior commands retain their contracts.
