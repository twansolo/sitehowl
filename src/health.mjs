import { homepage, target } from './check.mjs'
import { dnsSnapshot, domainName, healthPoints, inspectDomain } from './domain.mjs'
import { diagnosticFailure } from './diagnose.mjs'
import { diagnostic } from '../plugins/sitehowl/diagnostic.mjs'

async function observe(origin, request) {
  try {
    const data = await homepage(origin, request)
    return { data, http: diagnostic({ origin, local: true, data }) }
  } catch (error) {
    return { data: null, http: diagnosticFailure(origin, error) }
  }
}

export async function healthReport(input, { request, inspect = inspectDomain, snapshot = dnsSnapshot } = {}) {
  const { origin } = target(input)
  const host = domainName(input)
  if (!/^(?:https?:\/\/)?[a-z0-9.-]+(?::\d+)?\/?$/i.test(input.trim())) throw Error('invalid')

  const [{ data, http }, tls, ...dns] = await Promise.all([
    observe(origin, request),
    inspect(host, 'TLS'),
    snapshot(host, 'A'),
    snapshot(host, 'AAAA')
  ])
  const { score, parts } = healthPoints(data, tls, dns)
  return {
    version: 1, origin, scope: 'single_location', checkedAt: new Date().toISOString(),
    score, parts, http, chain: data?.chain ?? [], fields: data?.fields ?? null, tls, dns
  }
}
