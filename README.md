[![SiteHowl — When your site goes quiet, we howl.](https://www.sitehowl.com/opengraph-image.jpg)](https://www.sitehowl.com/)

# SiteHowl deployment check

Get one HTTP observation from the runner after a deployment. A final 2xx passes by default. Use a fixed, authorized public URL on a trusted runner with restricted outbound access. Never pass secrets, untrusted pull request inputs or URLs that trigger actions. The summary displays the origin and final hostname. Workflow configuration and logs can expose the supplied input.

## Add a step

Add this after your existing deployment step. No checkout, npm installation, API key, repository write access or hosted SiteHowl quota is required for the check itself.

```yaml
- name: Check the deployment
  id: sitehowl
  uses: twansolo/sitehowl@v1.0.0
  with:
    url: https://example.com/
    fail-on-error: 'true'
```

Use a runner that supports Node 24 actions. The check makes a GET and may follow up to five redirects. The nine-second probe deadline covers DNS and redirects. Time to headers excludes body download and browser rendering. The action never polls or retries. Set `fail-on-error` to `'false'` for observation only. Invalid configuration still fails. Credentials, queries and fragments are rejected in the input URL.

## Read the evidence

| Output | Meaning |
| --- | --- |
| `verdict` | responding, redirect, restricted, throttled, http_error or inconclusive |
| `status` | Final HTTP status or an empty string |
| `time-to-headers-ms` | Elapsed milliseconds or an empty string |
| `diagnostic` | [Diagnostic JSON](https://github.com/twansolo/sitehowl/blob/v1.0.0/diagnostic.schema.json) including timestamps, failure stage and suggested action |

Use `steps.sitehowl.outputs.verdict` in later steps. A 403 means this runner was denied access. A 503 documents a server error on this request. A timeout leaves the result inconclusive. Check another network before drawing a wider conclusion. Honor the evidence expiry before reuse.

## Support and source

[Review the source and tests](https://github.com/twansolo/sitehowl/tree/90723080c3451368e82cb39cfa4534e37cf531f6/action) · [Report an issue](https://github.com/twansolo/sitehowl/issues) · [SiteHowl](https://www.sitehowl.com/)

Pin a reviewed commit SHA for reproducible deployments. To roll back, restore the previous SHA or remove the step. Keep private URLs and credentials out of issues. The MIT license covers the code. The linked SiteHowl artwork is separate.
