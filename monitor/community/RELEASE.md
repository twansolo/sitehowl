# SiteHowl Site Watch 0.1.0

Initial standalone container release for Linux amd64 and arm64. Maintained by [twansolo](https://github.com/twansolo). The container and host default to port 4747. Existing Compose users can retain an explicit host port. The existing SQLite schema and volume layout remain compatible.

The read-only dashboard shows one location and sampled HTTP outcomes. It cannot confirm global uptime. Each worker requires its own local volume. Certificate notices can optionally use an operator-provided HTTPS receiver. No login, hosted account or telemetry is included.

Use versioned image tags or digests. Before updating, stop the service and back up the volume. To roll back this first image release, restore the backup and run the [source build](https://github.com/twansolo/sitehowl/tree/3e9e66e2f1cf8978532bd750512cfd7dd82fbd3e) under the same Compose project name. Never run two writers on one volume.

[Support](https://github.com/twansolo/sitehowl/issues) · [Report a vulnerability privately](https://github.com/twansolo/sitehowl/security/advisories/new)
