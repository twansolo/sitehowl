import http from 'node:http'
import https from 'node:https'
import { resolve4 } from 'node:dns/promises'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'

export function target(input, base) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048) throw Error('invalid')
  input = input.trim()
  let url
  try {
    url = new URL(base || input.includes('://') ? input : 'https://' + input, base)
  } catch { throw Error('invalid') }
  if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password ||
      isIP(url.hostname) || !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(url.hostname))
    throw Error('invalid')
  return url
}

export function publicIPv4(address) {
  return isIP(address) === 4 && ipaddr.parse(address).range() === 'unicast' && !address.startsWith('168.63.129.')
}

export async function pinnedGet(url, signal, consume) {
  url = target(url.href)
  const addresses = await resolve4(url.hostname)
  const address = addresses.find(publicIPv4)
  if (!address) throw Error('blocked')
  signal.throwIfAborted()
  // Pin the vetted address while retaining the original Host and TLS name.
  const client = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = client.get(url, {
      signal, agent: false, family: 4,
      lookup: (_, opts, done) => done(null, address, 4),
      headers: { 'User-Agent': 'SiteHowl/0.1 (website availability check)' }
    }, res => {
      Promise.resolve().then(()=>consume(res)).then(resolve,reject).finally(()=>res.destroy())
    })
    req.once('error', reject)
  })
}

function probe(url,signal) {
  return pinnedGet(url,signal,res=>({
    status:res.statusCode, location:res.headers.location,
    fields:['strict-transport-security','content-security-policy','x-content-type-options','referrer-policy','permissions-policy'].map(k=>Boolean(res.headers[k]))
  }))
}

export async function check(input, request = probe) {
  return follow(input, request)
}

export async function follow(input, request = probe, trace) {
  let url = target(input)
  const start = performance.now()
  const signal = AbortSignal.timeout(9000)
  const timeout = new Promise((_, reject) =>
    signal.addEventListener('abort', () => reject(Error('timeout')), {once:true}))
  const seen = new Set()
  for (let redirects = 0; redirects <= 5; redirects++) {
    url.hash = ''
    if (seen.has(url.href)) {
      if (trace) trace.stop = 'loop'
      throw Error('redirect')
    }
    seen.add(url.href)
    const started = performance.now()
    const hop = {origin:url.origin, status:null, timeToHeadersMs:null}
    trace?.hops.push(hop)
    const {status, location} = await Promise.race([request(url, signal), timeout])
    hop.status = status
    hop.timeToHeadersMs = Math.round(performance.now() - started)
    const redirect = [301,302,303,307,308].includes(status)
    if (trace && !location && redirect) trace.stop = 'missing_location'
    if (!location || !redirect)
      return {host:url.hostname, status, redirects, https:url.protocol === 'https:', ms:Math.round(performance.now()-start)}
    try {
      url = target(location, url)
    } catch (error) {
      if (trace) trace.stop = 'invalid_location'
      throw error
    }
  }
  if (trace) trace.stop = 'limit'
  throw Error('redirect')
}

// Observe the existing pinned request without exposing header values or redirect paths.
export async function homepage(input,request=probe){
  const chain=[]
  let fields
  const final=await check(target(input).origin,async(url,signal)=>{
    const row=await request(url,signal)
    chain.push({host:url.hostname,https:url.protocol==='https:',status:row.status})
    fields=row.fields
    return row
  })
  return {...final,chain,fields}
}
