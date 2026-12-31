# SiteHowl · Site Watch

Check your public homepages from one Docker host. Keep 30 days of response history and see which certificates need attention. The dashboard runs without a SiteHowl account, cloud database or analytics. Your instance makes its own requests.

## Dashboard identity

Docker builds fetch three checksum-pinned display assets from www.sitehowl.com. The dashboard serves the wordmark and icons locally. Opening it makes no third-party requests. For a source-only build set SITEHOWL_BRANDING=false before building. Local Node development uses the text header and a pulse favicon unless you explicitly run `node monitor/brand.mjs` to install the rendered marks in the ignored local directory. Keep those assets out of source control.

The Howl Pulse animates briefly on page entry. A demo, a paused dashboard or history without a fresh check gets a single decorative sweep. Fresh 5xx observations show amber, transport failures have a broken contour and uncertain results fade. Two steady sweeps require fresh 2xx responses from all configured sites. The animation never triggers a probe. Reduced motion keeps the static contour and all findings visible.

[Use the prebuilt Linux amd64 or arm64 image, Portainer stack or Unraid template](community/README.md). The following instructions cover building from source.

## Try the offline demo

From the repository root with Docker Compose v2, run the following command. The build downloads Node, npm dependencies and the display assets. Once running, the demo uses synthetic observations in memory and sends no probes or alerts.

```sh
DEMO=true docker compose up -d --build --wait
```

Open [localhost on port 4747](http://127.0.0.1:4747/). Switch between 24 hours, 7 days and 30 days. Expand Recent checks for times and statuses. Use **Refresh history** to see new observations. Viewing the dashboard never triggers a probe.

**Port conflicts and upgrades.** The host and container now default to 4747. Rebuild with `docker compose up -d --build --wait` to replace the earlier 8080 container without deleting history. A previous `PORT` entry in `.env` still overrides the host port. Remove it or set `PORT=4747` to adopt the default. To use a different host port, run `PORT=8088 DEMO=true docker compose up -d --build --wait` and open [port 8088](http://127.0.0.1:8088/). Update any manual container mappings and reverse proxy upstreams.

## Monitor your sites

Stop the demo with `docker compose down`. Create a local `.env` in the checkout, replacing the examples with public hostnames you operate or have permission to check.

```dotenv
SITES=example.com,www.example.com
INTERVAL_SECONDS=300
PORT=4747
PAUSED=false
```

```sh
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail 30 monitor
```

- Configure 1–20 public hostnames. Schemes, ports, paths, credentials, IP literals and queries are rejected. Probe only safe, read-only homepages.
- Keep the default loopback binding. The dashboard is read-only and has **no built-in login**. Use an authenticated reverse proxy or a private tunnel for remote access. Protect the volume and restrict container egress to public destinations, DNS and your chosen alert endpoint.
- HTTP checks start on first use and then run at the configured interval (60–3600 seconds). One worker checks hosts sequentially. Slow checks can stretch the interval. There is no backfill. A check can follow five redirects, uses the existing public IPv4 checks and has a nine-second deadline.
- At five-minute intervals, allow up to 288 scheduled checks per site per day plus redirects, DNS and four TLS handshakes. Your host pays for traffic, storage and compute. No SiteHowl hosted quota is consumed.
- SQLite stores the hostname, UTC timestamps, status or failure stage, time to headers, latest TLS result, certificate expiry and notification state. No response bodies, header values or redirect paths are stored. History older than 30 days is pruned hourly. **Removing a hostname from configuration drops its history on the next live startup.**

## Read the observations

Each bar covers a rolling hour or day, oldest first. An error takes priority over an unknown in a mixed interval. Sampled uptime divides final 2xx responses by conclusive HTTP samples. Final redirects and HTTP errors count against it. 401, 403, 429, 451 and transport failures are unknown. Missing checks have no denominator. Read the counts alongside the percentage. A single network cannot establish a global outage or a time-based SLA.

Timing ends at response headers. It includes DNS and redirects. The latest 20 checks in the chosen window are expandable. The last check and TLS information always refer to the most recent observations. After 30 seconds treat an HTTP result as historical. A check more than two configured intervals old is overdue. The local `/healthz` endpoint describes the monitor process, independent of target availability.

## Certificate alerts

The monitor checks the original hostname on port 443 every six hours with Node's trust store. It shows exact UTC expiry on a verified handshake. Alerts begin at 30 full days remaining, then 14, 7, 1 and 0. Expired or unverifiable handshakes are separate findings. The dashboard marks evidence older than seven hours overdue. A stopped host cannot deliver alerts.

For optional outbound alerts, put one **trusted HTTPS webhook URL** in a file outside the checkout that the container user can read. Treat this as a secret. Set `WEBHOOK_PATH` to its absolute path. Start from the repository root.

```sh
docker compose -f compose.yaml -f monitor/notify.yaml up -d --build --wait
```

The receiver must accept a JSON POST with `version`, `host`, `event` (certificate_alert or certificate_recovered), `finding`, `checkedAt` and nullable `expiresAt`. Enabling this shares those fields with that receiver. The URL stays server-side. Notifications go out on a change of alert level, affected expiry or recovery. Previously recorded states are not replayed when enabling a webhook. A failed delivery logs `certificate_delivery_failed` and can retry at the next scheduled TLS check. No redirects or immediate retries.

## Update or recover

Set `PAUSED=true` and repeat the same Compose command to suspend outbound checks while reading history. To stop completely, use `docker compose down`. Keep the named volume. Avoid `down -v` unless intentionally discarding data. Stop the worker and back up the volume before upgrades. Record the current Git SHA, check out the reviewed revision, then rerun the build command. Roll back by restoring the earlier checkout and volume backup. Keep one writer per volume.

For development, use Node 24, run `npm ci` and `npm ci --prefix monitor`, then `DEMO=true node monitor/server.mjs`. Run `npm test` for offline checks. The monitor uses a separate font dependency under the SIL Open Font License. Report issues with sensitive details removed at [SiteHowl on GitHub](https://github.com/twansolo/sitehowl/issues).
