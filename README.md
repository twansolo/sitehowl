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
