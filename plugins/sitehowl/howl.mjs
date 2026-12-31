import {auditInputSchema,auditSchema,auditDomain,verifiedAudit} from './audit-report.mjs'
import {aiInputSchema,aiSchema,aiDomain,verifiedAi} from './ai-report.mjs'
import { emailSchema, emailInput, emailInputSchema, verifiedEmail } from './email-report.mjs'
import { seoSchema, verifiedSeo } from './seo-report.mjs'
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
const traceTool = {
  ...tool, name:'check_redirects',
  description:'Trace one authorized public homepage through up to five HTTP redirects. Each hop shows origin, status and milliseconds to headers. Paths are omitted. Report partial evidence and stop reason. One location only.',
  outputSchema:{
    ...diagnosticSchema,
    required:[...diagnosticSchema.required,'version','hops','stop'],
    properties:{...diagnosticSchema.properties,version:{type:'integer',enum:[1]},
      stop:{type:['string','null']},
      hops:{type:'array',maxItems:6,items:{type:'object',additionalProperties:false,
        required:['origin','status','timeToHeadersMs'],properties:{
          origin:{type:'string'},status:diagnosticSchema.properties.httpStatus,
          timeToHeadersMs:diagnosticSchema.properties.timeToHeadersMs
        }}}
    }
  }
}

// Rebuild the observation from allowlisted fields, including for partial responses.
function traceResult(row, origin, fail) {
  const {http,stop,hops,version}=row
  const bad=()=>fail('malformed')
  if(version!==1 || !Array.isArray(hops) || !hops.length || hops.length>6 ||
    hops[0].origin!==origin || http.origin!==origin ||
    ![null,'loop','limit','missing_location','invalid_location','dns','connection','timeout','tls','rejected'].includes(stop)) return bad()
  const clean=[]
  for(const {origin:name,status,timeToHeadersMs:ms} of hops){
    if(typeof name!=='string'||!/^https?:\/\/[a-z0-9.-]+$/.test(name)||!hostPattern.test(new URL(name).hostname))return bad()
    if(!(status===null&&ms===null)&&!(Number.isInteger(status)&&status>=100&&status<=599&&Number.isSafeInteger(ms)&&ms>=0))return bad()
    clean.push({origin:name,status,timeToHeadersMs:ms})
  }
  const last=clean.at(-1)
  const redirects=[301,302,303,307,308]
  if(clean.slice(0,-1).some(h=>!redirects.includes(h.status)))return bad()
  const stage=stop==='loop'||stop==='limit'?'redirect':stop==='invalid_location'?'rejected':
    stop==='missing_location'?null:stop
  if(stage!==http.failureStage)return bad()
  const responseDate=http.checkedAt
  if(!Number.isFinite(Date.parse(responseDate)))return bad()
  let data
  if(!stage){
    if(last.status===null || http.httpStatus!==last.status || !Number.isSafeInteger(http.timeToHeadersMs) ||
      http.timeToHeadersMs<0 || redirects.includes(last.status)!==(stop==='missing_location'))return bad()
    data={host:new URL(last.origin).hostname,https:last.origin.startsWith('https:'),status:last.status,
      redirects:clean.length-1,ms:http.timeToHeadersMs}
  }else if(['loop','limit','invalid_location'].includes(stop)?!redirects.includes(last.status):last.status!==null)return bad()
  const value=diagnostic({origin,stage,data,responseDate})
  return format({...value,version,hops:clean,stop},value.result==='inconclusive')
}
const seoTool={
  ...tool,name:'check_seo',
  description:'Check one authorized public homepage, robots.txt and sitemap.xml. Report metadata lengths, canonical relationship and observed noindex signals. No crawling or search index verification. Missing or partial evidence is inconclusive.',
  outputSchema:{type:'object',oneOf:[seoSchema,diagnosticSchema]}
}
const aiTool={
  ...tool,name:'check_ai_readiness',inputSchema:aiInputSchema,
  description:'Read four fixed HTTPS paths on one authorized public hostname. Report homepage robots rules and optional discovery hints. Never infer indexing, model use or actual crawler access.',
  outputSchema:{type:'object',oneOf:[aiSchema,diagnosticSchema]}
}
const emailTool={
  ...tool,name:'check_email_health',inputSchema:emailInputSchema,
  description:'Inspect public DNS for one authorized mail domain. MX, SPF and exact-domain DMARC, plus DKIM only with a supplied selector. Uses Google Public DNS. No messages sent. Never infer delivery or authentication from publication.',
  outputSchema:{type:'object',oneOf:[emailSchema,diagnosticSchema]}
}
const auditTool={...tool,name:'audit_website',inputSchema:auditInputSchema,
 description:'Audit one authorized public HTTPS homepage and exact-host mail DNS from one location. Includes HTTP, redirects count, DNS addresses, TLS, security header presence, SEO, mail and AI discovery. No browser, global availability, delivery or indexing conclusions. No overall grade.',
 outputSchema:{type:'object',oneOf:[auditSchema,diagnosticSchema]}}
async function check(args, send, mode) {
  const trace=mode===traceTool.name,seo=mode===seoTool.name,mail=mode===emailTool.name,ai=mode===aiTool.name
  const audit=mode===auditTool.name
  let input
  let origin=null
  const fail = (stage,retry=null) => format({...diagnostic({origin,stage,retry}),
    ...(trace?{version:1,hops:[],stop:stage}:{})},true)
  if(mail){
    try{
      if(Object.keys(args).some(k=>!['domain','selector'].includes(k)))return fail('invalid_input')
      input=emailInput(args.domain,args.selector)
    }catch{return fail('invalid_input')}
  }
  if(ai||audit){try{(audit?auditDomain:aiDomain)(args?.domain)}catch{return fail('invalid_input')}}
  const raw = args?.domain
  if (
    typeof raw !== 'string' ||
    raw.length > 265 ||
    (!mail&&Object.keys(args).length !== 1) ||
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
      headers: { 'content-type': 'text/plain', ...(audit?{'x-sitehowl-audit':'1'}:{}), ...(ai?{'x-sitehowl-ai':'1'}:{}), ...(mail?{'x-sitehowl-email':'1'}:{}), ...(seo?{'x-sitehowl-seo':'1'}:{}), ...(trace?{'x-sitehowl-redirects':'1'}:{}) },
      body: ai||audit?host:mail?JSON.stringify(args):origin,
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
    if(audit){
      const value=verifiedAudit(await response.json(),host)
      return value?format(value,value.result==='inconclusive'):fail('malformed')
    }
    if(ai){
      const value=verifiedAi(await response.json(),origin)
      return value?format(value,value.result==='inconclusive'):fail('malformed')
    }
    if(mail){
      const value=verifiedEmail(await response.json(),input)
      return value?format(value,value.result==='inconclusive'):fail('malformed')
    }
    if(seo){
      const value=verifiedSeo(await response.json(),origin)
      return value?format(value,value.result==='inconclusive'):fail('malformed')
    }
    if(trace)return traceResult(await response.json(),origin,fail)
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
  const info = { name: 'SiteHowl', version: '0.6.0' }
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
      result = { tools: [tool,traceTool,seoTool,emailTool,aiTool,auditTool] }
      break
    case 'tools/call':
      if (![tool.name,traceTool.name,seoTool.name,emailTool.name,aiTool.name,auditTool.name].includes(params?.name)) return error(-32602, 'Unknown tool')
      result = await check(params.arguments, send, params.name)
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
