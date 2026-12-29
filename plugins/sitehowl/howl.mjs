const tool = {
  name: 'check_website',
  description:
    'Check whether one public website responds now via SiteHowl. Sends its origin to SiteHowl for a GET. Use only authorized domains. Report final status, redirects, HTTPS and time through headers, never full page load or global uptime.',
  inputSchema: {
    type: 'object',
    properties: {
      domain: {
        type: 'string',
        maxLength: 265,
        description:
          'Public domain or root HTTP(S) URL, e.g. commit.press. HTTPS by default. No paths, credentials, query or fragment.',
      },
    },
    required: ['domain'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: true,
  },
}
const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
function format(value, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }], isError }
}
async function check(args, send) {
  const fail = (reason) => format({ result: 'inconclusive', reason }, true)
  const raw = args?.domain
  if (
    typeof raw !== 'string' ||
    raw.length > 265 ||
    Object.keys(args).length !== 1 ||
    !/^(?:https?:\/\/)?[a-z0-9.-]+\/?$/i.test(raw)
  )
    return fail(
      'Provide one public root domain without credentials, path or parameters.',
    )
  const host = raw
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '')
    .toLowerCase()
  if (
    host.length > 253 ||
    !hostPattern.test(host) ||
    /\.(local|localhost|internal|lan|invalid|test|home|arpa|onion)$/.test(host)
  )
    return fail('A public domain is required.')
  const origin = (/^http:/i.test(raw) ? 'http://' : 'https://') + host
  try {
    const response = await send('https://www.sitehowl.com/api/check', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: origin,
      redirect: 'error',
      signal: AbortSignal.timeout(14000),
    })
    if (response.status === 429)
      return fail('SiteHowl rate limit reached. Retry in one minute.')
    if (response.status === 400)
      return fail('SiteHowl rejected the address or redirect.')
    if (response.status === 422) {
      const { error } = await response.json()
      return fail(
        /IPv4/.test(error)
          ? 'No IPv4 address found.'
          : /secure connection/.test(error)
            ? 'HTTPS handshake failed.'
            : /redirect/.test(error)
              ? 'Redirect loop or limit exceeded.'
              : 'SiteHowl could not reach this site from its server.',
      )
    }
    if (!response.ok) return fail('SiteHowl service unavailable.')
    const {
      status,
      host: finalHost,
      redirects,
      https,
      ms,
    } = await response.json()
    if (
      !Number.isInteger(status) ||
      status < 100 ||
      status > 599 ||
      typeof finalHost !== 'string' ||
      !hostPattern.test(finalHost) ||
      typeof https !== 'boolean' ||
      !Number.isInteger(redirects) ||
      redirects < 0 ||
      redirects > 5 ||
      !Number.isInteger(ms) ||
      ms < 0
    )
      return fail('Unexpected SiteHowl response.')
    return format({
      origin,
      checkedAt: new Date().toISOString(),
      source: 'SiteHowl single observation',
      finalHost,
      httpStatus: status,
      successful: status >= 200 && status < 300,
      redirects,
      finalHttps: https,
      timeToHeadersMs: ms,
    })
  } catch {
    return fail('No valid reply from the SiteHowl API. Website status unknown.')
  }
}
export async function rpc(request, send = fetch) {
  const { method, id, params } = request ?? {}
  const reply = { jsonrpc: '2.0', id: id ?? null }
  const error = (code, message) => ({ ...reply, error: { code, message } })
  if (request?.jsonrpc !== '2.0' || typeof method !== 'string')
    return error(-32600, 'Invalid request')
  if (id === undefined) return null
  const info = { name: 'SiteHowl', version: '0.1.0' }
  const capabilities = { tools: {} }
  let result
  switch (method) {
    case 'server/discover':
      result = {
        supportedVersions: ['2026-07-28'],
        capabilities,
        serverInfo: info,
      }
      break
    case 'initialize':
      result = { protocolVersion: '2025-06-18', capabilities, serverInfo: info }
      break
    case 'ping':
      result = {}
      break
    case 'tools/list':
      result = { tools: [tool] }
      break
    case 'tools/call':
      if (params?.name !== tool.name) return error(-32602, 'Unknown tool')
      result = await check(params.arguments, send)
      break
    default:
      return error(-32601, 'Unknown method')
  }
  return { ...reply, result }
}

// A per-process courtesy limit. Service-side quotas remain authoritative.
export function limitedFetch(send = fetch, now = Date.now) {
  let recent = []
  return (...args) => {
    const time = now()
    recent = recent.filter((t) => time - t < 60000)
    if (recent.length >= 6) return new Response(null, { status: 429 })
    recent.push(time)
    return send(...args)
  }
}
