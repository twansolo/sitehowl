# SiteHowl Site Watch 0.1.1

This visual update adds the Howl Pulse ridge, a centered SiteHowl header, browser and touch icons, and contour panels for the latest observations. The animation runs briefly when you open or refresh the dashboard. Reduced motion leaves the ridge static. No additional probes or runtime downloads are needed.

The rendered SiteHowl wordmark and wolf icons are supplied for display in Site Watch. They remain separate from the MIT code license. No grant to reuse the marks for other products is implied.

The SQLite schema, port 4747 and monitoring intervals are unchanged. Update the image reference to 0.1.1 and recreate the container with the same volume and configuration. To roll back, use the 0.1.0 image.

# SiteHowl Site Watch 0.1.0

Initial standalone container release for Linux amd64 and arm64. Maintained by [twansolo](https://github.com/twansolo). The container and host default to port 4747. Existing Compose users can retain an explicit host port. The existing SQLite schema and volume layout remain compatible.

The read-only dashboard shows one location and sampled HTTP outcomes. It cannot confirm global uptime. Each worker requires its own local volume. Certificate notices can optionally use an operator-provided HTTPS receiver. No login, hosted account or telemetry is included.

Use versioned image tags or digests. Before updating, stop the service and back up the volume. To roll back this first image release, restore the backup and run the [source build](https://github.com/twansolo/sitehowl/tree/3e9e66e2f1cf8978532bd750512cfd7dd82fbd3e) under the same Compose project name. Never run two writers on one volume.

[Support](https://github.com/twansolo/sitehowl/issues) · [Report a vulnerability privately](https://github.com/twansolo/sitehowl/security/advisories/new)
