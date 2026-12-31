import { audit } from './audit.mjs'
import { sectionStates } from '../plugins/sitehowl/audit-report.mjs'
import { readFileSync } from 'node:fs'
import { scan as ai } from './ai.mjs'
import { aiAdvice } from '../plugins/sitehowl/ai-report.mjs'
import { email } from './email.mjs'
import { emailAdvice } from '../plugins/sitehowl/email-report.mjs'
import { seo } from './seo.mjs'
import { advice } from '../plugins/sitehowl/seo-report.mjs'
import { check } from './check.mjs'
import { diagnose, redirects } from './diagnose.mjs'
import { healthReport } from './health.mjs'
import { dnsSnapshot, inspectDomain, recordTypes } from './domain.mjs'

const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version
const usage = `SiteHowl · Website diagnostics
Usage: sitehowl [command] example.com [--json] [--no-color]

  audit DOMAIN  Unified website audit (HTTPS homepage, exact-host mail DNS)
  check    HTTP response and time to headers (default)
  ai DOMAIN  HTTPS homepage crawler rules and discovery files
  email DOMAIN [SELECTOR]  MX, SPF, DMARC and optional DKIM
  seo URL  Page metadata, indexing signals, robots.txt and sitemap.xml
  redirects URL  Trace each response and time to headers
  health   Homepage, TLS, DNS and header presence
  dns      One record type, e.g. sitehowl dns example.com MX
           Types: ${recordTypes.join(', ')} (default A)
  ssl      Certificate on port 443
  --health, --diagnostic   Original JSON modes
  --version, --help

One location per check. Email, DNS and health use Google Public DNS.
Exit 0 for success, 1 for a negative or incomplete result, 2 for usage.`

const probes = { audit, ai, email, seo, check: diagnose, redirects, health: healthReport, dns: dnsSnapshot,
  ssl: host => inspectDomain(host, 'TLS'), legacy: check }

function summarize(command, result, color) {
  const http = result.http ?? result
  const label = result.domain ?? result.origin ?? result.host ?? http.origin
  const title = ' SiteHowl '
  const lines = [
    (color ? '\x1b[48;2;250;105;38;38;2;16;31;48;1m' + title + '\x1b[0m' : title) +
      ' / ' + command.toUpperCase() + ' / single location',
    label
  ]
  if (command === 'audit') {
    lines.push(result.verdict+' · '+result.elapsedMs+' ms total')
    for(const [name,state] of Object.entries(sectionStates(result.sections)))lines.push(name+' · '+state)
    const h=result.sections.health
    if(h)lines.push('HTTP '+(h.status??'unknown')+' · '+(h.toHeadersMs??'unknown')+' ms to headers · TLS '+h.tls+' · A '+h.a+' · AAAA '+h.aaaa)
    lines.push('One location. Mail DNS is exact hostname; no DKIM selector. No overall grade, browser rendering, indexing or delivery verification.')
    lines.push('Evidence expires '+result.expiresAt)
  } else if (command === 'ai') {
    lines.push(result.elapsedMs+' ms · '+result.verdict)
    for(const [path,row] of Object.entries(result.files)){
      lines.push('/'+path+' · '+(row.status??'no response')+' · '+row.state)
      for(const [bot,rule] of Object.entries(row.rules||{}))lines.push('  '+bot+' / '+rule)
      if(row.mcpPost)lines.push('  POST /mcp declared')
    }
    lines.push(aiAdvice[result.nextAction],'Homepage rules only. Access and indexing remain unverified.')
  } else if (command === 'email') {
    const r=result
    lines.push('Google Public DNS · '+r.queries+' queries · '+r.elapsedMs+' ms · '+r.verdict,
      'MX '+r.mx+(r.mxCount===null?'':' · '+r.mxCount+' mail exchangers'),
      'SPF '+r.spf+' · '+r.spfAll,'DMARC '+r.dmarc+' · exact domain',
      r.selector?'DKIM '+r.selector+' · '+r.dkim:'DKIM not checked · selector not supplied',
      emailAdvice[r.nextAction],'DNS only. Delivery and message authentication remain unverified.')
  } else if (command === 'seo') {
    const r=result
    const code=(n,stage)=>n===null?stage:'HTTP '+n
    lines.push((r.finalOrigin??'No final origin')+' · '+code(r.status,r.failureStage)+' · '+r.verdict,
      'Title characters '+(r.titleChars??'unknown')+' · Description characters '+(r.descriptionChars??'unknown'),
      'Canonical '+r.canonical+' · Noindex '+r.indexing,
      'robots.txt '+code(r.robotsStatus,r.robotsStage)+' · '+r.robots+' · Sitemap declared '+(r.sitemapDeclared??'unknown'),
      'sitemap.xml '+code(r.sitemapStatus,r.sitemapStage)+' · '+r.sitemap,
      r.elapsedMs+' ms total · Search indexing unverified',advice[r.nextAction])
  } else if (command === 'dns') {
    lines.push(result.kind + ' · ' + result.outcome + ' · ' + result.records.length + ' shown',
      'Google Public DNS · ' + result.elapsedMs + ' ms')
    for (const row of result.records) lines.push(row.owner + '  ' + row.value + '  TTL ' + row.ttl + ' s')
    if (result.omitted) lines.push(result.omitted + ' omitted')
    if (!result.records.length) lines.push('Check the record type and exact hostname.')
  } else if (command === 'ssl') {
    lines.push('TLS · ' + result.outcome + ' · ' + result.elapsedMs + ' ms')
    if (result.outcome === 'verified') {
      lines.push(result.daysRemaining + ' full days left · ' + result.protocol,
        'Expires ' + result.validTo, 'Issuer ' + result.issuer)
      if (result.daysRemaining < 14) lines.push('Check renewal now.')
    } else lines.push('Check the ' + result.stage + ' configuration and retry.')
  } else {
    if (command === 'redirects') {
      for (const [i, hop] of result.hops.entries()) {
        const observation = hop.status === null ? 'No headers' :
          'HTTP ' + hop.status + ' · ' + hop.timeToHeadersMs + ' ms to headers'
        lines.push((i + 1) + '. ' + hop.origin + ' · ' + observation)
      }
      if (result.stop) lines.push('Stopped · ' + result.stop.replaceAll('_', ' '))
    }
    if (command === 'health') lines.push(result.score === null ? 'Incomplete report' : 'Health ' + result.score + '/100')
    if (http.httpStatus !== null) {
      lines.push('HTTP ' + http.httpStatus + ' · ' + http.verdict + ' · ' + http.finalHost,
        http.timeToHeadersMs + ' ms to headers · ' + http.redirects + ' redirects · ' +
        (http.finalHttps ? 'HTTPS' : 'HTTP'))
    } else lines.push('Inconclusive · ' + http.reason)
    if (!http.successful) lines.push({
      wait: 'Wait before retrying.', respect_access: 'Access restricted. Check permissions.',
      check_configuration: 'Check the URL and configuration.'
    }[http.nextAction] ?? 'Verify from another network.')
    if (command === 'health') {
      lines.push('TLS · ' + result.tls.outcome, ...result.dns.map(r => r.kind + ' · ' + r.outcome))
      for (const [name, max, value] of result.parts) lines.push(name + '  ' + (value ?? '—') + '/' + max)
    }
  }
  lines.push('Checked ' + (result.checkedAt ?? result.observedAt ?? http.checkedAt))
  return lines.join('\n')
}

export async function run(args, { tty = process.stdout.isTTY, env = process.env, probe = probes } = {}) {
  const fail = output => ({ code: 2, output, stderr: true })
  if (args.length === 1 && ['-h','--help'].includes(args[0])) return { code: 0, output: usage }
  if (args.length === 1 && ['-v','--version'].includes(args[0])) return { code: 0, output: version }
  const words = args.filter(a => !['--json','--no-color'].includes(a))
  const original = ['--health','--diagnostic'].includes(words[0])
  const named = ['audit','ai','email','seo','redirects','health','check','ssl','dns'].includes(words[0])
  const mode = original || named ? words.shift() : 'check'
  const command = mode === '--health' ? 'health' : mode === '--diagnostic' ? 'check' : mode
  const [input, type = 'A'] = words
  if (!input || input.startsWith('-') || words.length > (['dns','email'].includes(command) ? 2 : 1) ||
      (command!=='email'&&!recordTypes.includes(type.toUpperCase()))) return fail(usage)
  const json = args.includes('--json') || original
  const legacy = !named && !json && !tty
  if (['dns','ssl'].includes(command) && !/^[a-z0-9.-]+$/i.test(input)) return fail('Expected a public hostname.')
  try {
    if (legacy) {
      const data = await probe.legacy(input)
      return { code: data.status >= 200 && data.status < 300 ? 0 : 1, output: JSON.stringify(data) }
    }
    const data = command === 'email' ? await probe.email(input,words[1]) :
      command === 'dns' ? await probe.dns(input, type.toUpperCase()) : await probe[command](input)
    const ok = ['audit','seo','email','ai'].includes(command) ? data.verdict==='observed' :
      command === 'redirects' ? data.http.successful :
      command === 'health' ? data.http.successful && data.score !== null :
      command === 'ssl' ? data.outcome === 'verified' :
      command === 'dns' ? data.outcome === 'answer' && data.records.length > 0 : data.successful
    const color = tty && env.NO_COLOR === undefined && env.TERM !== 'dumb' && !args.includes('--no-color')
    const code = !original && data.failureStage === 'invalid_input' ? 2 : ok ? 0 : 1
    return { code, output: json ? JSON.stringify(data) : summarize(command, data, color) }
  } catch (error) {
    if (!legacy && error.message === 'invalid') return fail(command==='ai'?'Expected a bare public hostname.':command==='email'?'Expected a public domain and optional DKIM selector.':'Expected a public domain or homepage origin.')
    return { code: 1, stderr: true, output: legacy ? 'Check failed: ' + (error.code || error.message) : 'Check failed.' }
  }
}
