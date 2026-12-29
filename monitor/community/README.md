# Site Watch · Community edition

Run the same SiteHowl monitor on Linux amd64 or arm64 with Docker. The dashboard binds to localhost, serves its own fonts and keeps up to 30 days of history. No account, analytics or managed service is required.

[Dashboard preview](../preview.png) · [Release notes](RELEASE.md) · [Report a problem](https://github.com/twansolo/sitehowl/issues)

## One-command demo

```sh
docker run --rm -p 127.0.0.1:4747:4747 -e DEMO=true ghcr.io/twansolo/sitehowl-monitor:0.1.0
```

Open [Site Watch](http://127.0.0.1:4747/). The demo shows fictional results and sends no probes. Press Ctrl+C to stop it before starting another instance. If the port is in use, change the host mapping to `127.0.0.1:8088:4747`.

## Start monitoring

Replace the example with public hostnames you operate or have permission to check. This starts real, recurring HTTPS checks.

```sh
docker run -d --name sitehowl-monitor --restart unless-stopped \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  -p 127.0.0.1:4747:4747 -v sitehowl_history:/data \
  -e SITES=example.com,www.example.com \
  ghcr.io/twansolo/sitehowl-monitor:0.1.0
```

For Compose, download [compose.yaml](compose.yaml) into a dedicated directory, set `SITES` in a local `.env` and run `docker compose up -d --wait`. If migrating from a source build, stop that project first and reuse its Compose project name and named volume. Do not run simultaneous writers. Back up the stopped volume before upgrades and before removing any site from configuration.

The dashboard has no login. On a remote host, use a tunnel such as `ssh -N -L 4747:127.0.0.1:4747 user@server` from your computer. Avoid publishing the port on every interface. Use an authenticated proxy if you need shared access. Restrict container egress to public destinations.

## Portainer and Unraid

- **Portainer** · On a standalone Docker endpoint use Stacks → Add stack → Web editor. Paste [the prebuilt Compose file](compose.yaml) and set DEMO=true or supply SITES. An [app template](portainer.json) is included for custom catalogs that track the repository's main branch. Use the stack editor until the template has landed on main.
- **Unraid** · Download [sitehowl.xml](sitehowl.xml) as `my-SiteHowl.xml` in the server's Docker user templates directory. Review it in Add Container. The default is a demo with an explicit loopback mapping and named volume. Do not add another port mapping. Set DEMO to false and configure SITES for real monitoring.

These are manual templates. Native Portainer and Unraid imports have not been tested. They are not catalog listings.

## Update and recovery

Use a versioned tag or digest. For Compose, back up the volume, update the image reference, run `docker compose pull` and `docker compose up -d --wait`. Restore the previous reference and backup if necessary. For a standalone container stop and remove the container, then recreate it with the same named volume and settings. Avoid volume deletion. Verify the local `/healthz` endpoint and check the most recent timestamps.

Read the [operations guide](../README.md) for timing, certificate alerts, the optional outbound webhook and privacy. One probe cannot establish a global outage. For an independent manual check, visit [SiteHowl](https://www.sitehowl.com/) and enter a public hostname yourself. No site list is transferred.
