import { certificate, day, classify } from './store.mjs'

const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const stamp = ms => new Date(ms).toISOString().replace('T',' ').slice(0,19)+' UTC'

export function pulseState(sites,now,options,healthy) {
  if (options.paused || options.demo) return 'idle'
  if (!healthy) return 'unknown'
  const fresh = sites.map(s=>s.last).filter(r=>r && r.at<=now && now-r.at<30000)
  if (!fresh.length) return 'idle'
  if (fresh.some(r=>r.status>=500)) return 'degraded'
  if (fresh.some(r=>!r.status)) return 'interrupted'
  return fresh.length===sites.length && fresh.every(r=>classify(r.status)==='ok') ? 'steady' : 'unknown'
}

function ridge(state) {
  const line = "M0 62L86 77L200 74L325 130L435 111L469 121L542 123L577 156L662 150L676 135L685 153L703 87L718 160L731 129L739 125L783 122L811 156L854 159L895 180L1020 140L1067 90L1100 88L1130 29L1210 25L1224 56L1263 62L1300 110L1440 60"
  const trees = Array.from({length:130}, (_,i) => {
    const x = i*12-45, y = 231-40*Math.cos(x/123)-16*Math.sin(x/42)
    return `<use href="#pine" transform="translate(${x} ${y}) scale(${0.4+(i*31%13)/16})"/>`
  }).join('')
  return `<svg class="ridge ${state}" aria-hidden="true" viewBox="0 0 1440 260" preserveAspectRatio="xMidYMax slice">
    <defs><path id="pine" d="M0 -62L-9 -37L-5 -39L-14 -22L-8 -25L-18 -4L-18 -7V150H18V-7L18 -4L8 -25L14 -22L5 -39L9 -37Z"/></defs>
    <circle cx="927" cy="114" r="87" fill="#fa6926"/>
    <path fill="#e8ab76" d="M0 66L300 90L378 115L510 113L546 80L620 80L653 111L708 111L740 98L780 98L850 135L897 136L929 113L961 113L988 90L1010 89L1061 133L1440 23V260H0Z"/>
    <path fill="#b85b39" d="${line}V260H0Z"/>
    <path fill="#e8ab76" d="M1130 29L1160 28L1150 44L1144 44L1137 67L1101 89L1118 55ZM739 125L775 123L743 135L725 153L690 145Z"/>
    <path fill="#763e37" d="M0 91L180 109L285 87L317 91L338 135L403 142L482 175L590 184L676 160L739 125L713 166L784 201L867 219L991 184L1104 141L1130 29L1152 34L1146 89L1194 120L1220 114L1263 62L1300 100L1380 49L1440 35V260H0Z"/>
    <g fill="none" stroke-linejoin="round" stroke-linecap="round">
      <path class="ridgeLine" pathLength="1000" d="${line}"/>
      <path class="ridgeSweep" pathLength="1000" d="${line}"/>
    </g>
    <path fill="#0a233b" d="M0 138L210 202L312 191L389 214L507 225L639 189L813 179L934 202L1092 189L1320 152L1440 140V260H0Z"/>
    <g fill="#0a233b">${trees}</g>
    <path d="M766 62q10 -1 15 7q7 -10 18 -11M807 41q8 1 11 6q5 -8 12 -8" stroke="#0a233b" stroke-width="3" fill="none"/>
  </svg>`
}

function finding(row) {
  if (!row) return 'Awaiting first check'
  if (!row.status) return 'Inconclusive · '+(row.stage || 'connection').replaceAll('_',' ')
  const label = row.status === 429 ? 'Throttled' : classify(row.status)==='unknown' ? 'Restricted' :
    row.status >= 200 && row.status < 300 ? 'Responding' : row.status < 400 ? 'Redirect' : 'HTTP error'
  return label+' · HTTP '+row.status
}

function card({ host, last, tls, rows, summary }, now, span, options) {
  const { bins, ok, error, unknown, rate } = summary
  const cert = certificate(tls,now)
  const overdue = last && (last.at > now || now-last.at > options.interval*2)
  const kind = classify(last?.status)
  const issue = last && !overdue && kind !== 'ok'
  const buckets = bins.map((b,i) => {
    const label = stamp(now-span+i*span/bins.length)+' · '+b.ok+' successful, '+b.error+' errors, '+b.unknown+' unknown'
    return `<i title="${label}" class="${b.error?'error':b.unknown?'unknown':b.ok?'ok':'empty'}"></i>`
  }).join('')
  const recovery = last?.status === 429 ? 'Wait before testing again.' :
    [401,403,451].includes(last?.status) ? 'Check access permissions for this location.' :
    'Verify from another network before drawing a wider conclusion.'
  return `<article>
    <section class="observation">
      <span aria-hidden="true" class="seal">${kind==='ok' && !overdue && !cert.key ? '✓' : 'i'}</span>
      <small>${options.demo?'Sample site':'Single location'}</small><h3>${escape(host)}</h3>
      <strong class="finding">${overdue?'Check overdue':escape(finding(last))}</strong>
    <div class="measures"><div>Sampled uptime<b>${rate}</b></div>
    <div>Time to headers<b>${last?.ms == null?'—':last.ms+' ms'}</b></div>
    <div>Certificate<b class="${cert.key?'rust':''}">${escape(cert.label)}</b></div></div>
    </section><div class="history">
    <div class="bars" aria-hidden="true">${buckets}</div>
    <div class="counts">${ok} successful · ${error} errors · ${unknown} unknown</div>
    ${last?`<p>Last check · ${stamp(last.at)}${last.status && now-last.at>=30000?' · Historical observation':''}</p>`:''}
    ${tls?`<p>TLS checked · ${stamp(tls.at)}${tls.expires?' · Expires '+stamp(tls.expires):''}</p>`:''}
    ${issue?`<p>${recovery}</p>`:''}
    ${issue || cert.key ? '<aside><span>Coming soon</span> <a href="https://www.sitehowl.com/plugin" rel="noreferrer">Troubleshoot with ChatGPT</a></aside>':''}
    <details><summary>Recent checks (${Math.min(rows.length,20)})</summary>
      ${rows.slice(-20).reverse().map(r=>`<div class="row"><time>${stamp(r.at)}</time> <strong>${escape(finding(r))}</strong> ${r.ms==null?'—':r.ms+' ms'}</div>`).join('') || '<p>No samples in this period.</p>'}
    </details></div></article>`
}

export function render({sites,now,span,options,healthy,branded=false}) {
  const warnings = sites.filter(s=>certificate(s.tls,now).key)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#0a233b">
    ${branded ? '<link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple-icon.png">' : '<link rel="icon" href="/pulse.svg" type="image/svg+xml">'}
    <title>SiteHowl · Monitoring dashboard</title><link rel="stylesheet" href="/style.css"></head>
    <body><header><div class="wrap mast">
      <small class="edition">Self-hosted</small>
      <a href="/" class="brand">${branded ? '<img src="/header.webp" width="200" height="50" alt="SiteHowl">' : 'SiteHowl'}</a>
      <a class="refresh" href="?days=${span/day}" aria-label="Refresh history"><span aria-hidden="true">↻</span> <b>Refresh history</b></a>
    </div></header>
    <main><section class="hero"><div class="wrap"><small>${options.demo?'Sample data · No probes':options.paused?'Paused · History only':'One location · Every '+options.interval/1000+' seconds'}</small>
    <h1>Site <em>watch</em></h1><p>${sites.length} ${sites.length===1?'site':'sites'} · ${warnings.length} certificate ${warnings.length===1?'alert':'alerts'}</p></div>${ridge(pulseState(sites,now,options,healthy))}</section>
    <div class="band"><div class="wrap top"><h2>Uptime history</h2><nav aria-label="History range">
    ${[1,7,30].map(d=>`<a href="?days=${d}" ${span===d*day?'aria-current="page"':''}>${d===1?'24 hours':d+' days'}</a>`).join('')}</nav></div></div>
    <div class="wrap">
    ${healthy?'':'<div class="alert" role="alert"><strong>SiteHowl couldn’t finish a monitoring cycle.</strong> Site availability is unknown. Check the volume and worker logs.</div>'}
    ${warnings.map(s=>`<div class="alert"><strong>${escape(s.host)} · ${escape(certificate(s.tls,now).label)}</strong> ${s.tls.outcome==='verified'?'Check certificate renewal.':'Verify the certificate and DNS from this network.'}</div>`).join('')}
    <p class="legend">Oldest to newest · ${span===day?'Hourly':'Daily'} intervals · <i class="ok"></i> 2xx <i class="error"></i> Error <i class="unknown"></i> Unknown <i class="empty"></i> No checks</p>
    ${sites.map(s=>card(s,now,span,options)).join('')}
    <p>Sampled uptime counts 2xx responses among conclusive checks. Restricted, throttled and missing responses are excluded. A mixed interval shows errors first, then unknowns. Header timing includes DNS and redirects.</p>
    <p>History as of ${stamp(now)}. Refresh to see new observations. One location cannot confirm a global outage.</p>
    <footer><img src="${branded?'/favicon.ico':'/pulse.svg'}" alt="" width="32" height="32"> SiteHowl · <a rel="noreferrer" href="https://github.com/twansolo/sitehowl">Source and setup</a></footer>
    </div></main></body></html>`
}
