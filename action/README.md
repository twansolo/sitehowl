# SiteHowl deployment check

Get one HTTP observation from the runner after a deployment. A final 2xx passes by default. Use a fixed, authorized public URL on a trusted runner with restricted outbound access. Never pass secrets, untrusted pull request inputs or URLs that trigger actions. The summary displays the origin and final hostname. Workflow configuration and logs can expose the supplied input.

## Add a step

Add this after your existing deployment step. The example pins the tested preview revision. No checkout, npm installation, API key, repository write access or hosted SiteHowl quota is required for the check itself.

```yaml
- name: Check the deployment
  id: sitehowl
  uses: twansolo/sitehowl@57acbb0cc7385ded459269e4770393821f9d7e45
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
| `diagnostic` | [Diagnostic JSON](../schemas/diagnostic.schema.json) including timestamps, failure stage and suggested action |

Use `steps.sitehowl.outputs.verdict` in later steps. A 403 means this runner was denied access. A 503 documents a server error on this request. A timeout leaves the result inconclusive. Check another network before drawing a wider conclusion. Honor the evidence expiry before reuse.

## Maintenance

From the repository root run `npm ci`, `sh action/build.sh` and `npm test`. Review changes to the generated bundle and the bundled ipaddr.js MIT notice. The build uses a pinned esbuild version. The action runtime has no installation step. To roll back, restore the previous reviewed SHA or remove the step. For support, [open an issue](https://github.com/twansolo/sitehowl/issues) with sensitive details removed.
