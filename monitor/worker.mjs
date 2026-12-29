import { diagnose } from '../src/diagnose.mjs'
import { inspectDomain } from '../src/domain.mjs'
import { certificate, hour } from './store.mjs'

export async function notify(url, message) {
  const response = await fetch(url, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(5000),
    headers:{'content-type':'application/json'}, body:JSON.stringify(message)
  })
  await response.body?.cancel()
  if (!response.ok) throw Error('Notification rejected')
}

export async function sweep(db, options, {
  clock=Date.now, http=diagnose, tls=inspectDomain, send=notify, log=console.log
}={}) {
  if (options.demo || options.paused) return
  for (const host of options.hosts) {
    const last = db.latest(host)
    if (!last || clock()-last.at >= options.interval) {
      const result = await http(host)
      db.sample(host, Date.parse(result.checkedAt), result.httpStatus, result.timeToHeadersMs, result.failureStage)
    }
    const old = db.cert(host)
    if (old && clock()-old.at < 6*hour) continue
    const result = await tls(host,'TLS')
    db.saveCert(host,clock(),result.outcome,result.validTo ? Date.parse(result.validTo) : null)
    const row = db.cert(host)
    const alert = certificate(row,clock())
    if (alert.key === row.notified) continue
    const event = {
      version:1, host, event:alert.key ? 'certificate_alert' : 'certificate_recovered',
      finding:alert.label, checkedAt:new Date(row.at).toISOString(),
      expiresAt:row.expires ? new Date(row.expires).toISOString() : null
    }
    log(event.event)
    if (options.webhook) {
      try { await send(options.webhook,event) }
      catch { log('certificate_delivery_failed'); continue }
    }
    db.notified(host,alert.key)
  }
}
