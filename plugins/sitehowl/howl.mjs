import { diagnostic, diagnosticSchema } from './diagnostic.mjs'
const tool = {
  name: 'check_website',
  description:
    'Check whether one public website responds now via SiteHowl. Sends its origin to SiteHowl for a GET. Use only authorized domains. Treat unknown freshness and tool failures as inconclusive for current uptime. Report final status, redirects, HTTPS and time through headers, never full page load or global uptime.',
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
  outputSchema: diagnosticSchema,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: true,
  },
}
const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
function format(value, isError = false) {
  return { structuredContent:value, content: [{ type: 'text', text: JSON.stringify(value) }], isError }
}
async function check(args, send) {
  let origin=null
  const fail = (stage,retry=null) => format(diagnostic({origin,stage,retry}),true)
  const raw = args?.domain
  if (
    typeof raw !== 'string' ||
    raw.length > 265 ||
    Object.keys(args).length !== 1 ||
    !/^(?:https?:\/\/)?[a-z0-9.-]+\/?$/i.test(raw)
  )
    return fail('invalid_input')
  const host = raw
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '')
    .toLowerCase()
  if (
    host.length > 253 ||
    !hostPattern.test(host) ||
    /\.(local|localhost|internal|lan|invalid|test|home|arpa|onion)$/.test(host)
  )
    return fail('invalid_input')
  origin = (/^http:/i.test(raw) ? 'http://' : 'https://') + host
  try {
    const response = await send('https://www.sitehowl.com/api/check', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: origin,
      redirect: 'error',
      signal: AbortSignal.timeout(14000),
    })
    if ([401,403].includes(response.status)) return fail('agent_access')
    if (response.status===429 || response.status===503) {
      const header=response.headers.get('retry-after')
      const seconds=header && /^\d{1,8}$/.test(header)?Number(header):null
      return response.status===429?fail('agent_limit',seconds??60):fail('service',seconds)
    }
    if (response.status===400) return fail('rejected')
    if (response.status===422) {
      const { error } = await response.json()
      return fail(/IPv4/.test(error)?'dns':/secure connection/.test(error)?'tls':
        /redirect/.test(error)?'redirect':/timed out/i.test(error)?'timeout':'connection')
    }
    if (!response.ok) return fail('service')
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
      return fail('malformed')
    const value=diagnostic({origin,responseDate:response.headers.get('date'),
      data:{host:finalHost.toLowerCase(),status,https,redirects,ms}})
    return format(value,value.result==='inconclusive')
  } catch (error) {
    return fail(error instanceof SyntaxError?'malformed':'service')
  }
}
export async function rpc(request, send = fetch) {
  const { method, id, params } = request ?? {}
  const reply = { jsonrpc: '2.0', id: id ?? null }
  const error = (code, message) => ({ ...reply, error: { code, message } })
  if (request?.jsonrpc !== '2.0' || typeof method !== 'string')
    return error(-32600, 'Invalid request')
  if (id === undefined) return null
  const info = { name: 'SiteHowl', version: '0.2.0' }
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
