import { DatabaseSync } from 'node:sqlite'
import { domainName } from '../src/domain.mjs'

export const day = 86400000
export const hour = day / 24
export const demoHosts = ['summit.example.com','river.example.com','lookout.example.com']

export function config(env) {
  const demo = env.DEMO === 'true'
  const paused = env.PAUSED === 'true'
  for (const flag of [env.DEMO, env.PAUSED]) {
    if (flag && !['true','false'].includes(flag)) throw Error('Use true or false for flags')
  }
  const hosts = demo ? demoHosts : [...new Set((env.SITES || '').split(',').map(item => {
    const host = item.trim().toLowerCase()
    if (!/^[a-z0-9.-]+$/.test(host)) throw Error('Set SITES to comma-separated public hostnames')
    return domainName(host)
  }))]
  const seconds = Number(env.INTERVAL_SECONDS || 300)
  if (hosts.length > 20 || !Number.isInteger(seconds) || seconds < 60 || seconds > 3600)
    throw Error('Use at most 20 sites and an interval of 60 to 3600 seconds')
  return { hosts, demo, paused, interval: seconds * 1000 }
}

export function openStore(path) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS samples (
      host TEXT, at INTEGER, status INTEGER, ms INTEGER, stage TEXT, PRIMARY KEY(host,at)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS certs (
      host TEXT PRIMARY KEY, at INTEGER, outcome TEXT, expires INTEGER, notified TEXT
    );
  `)
  const insert = db.prepare('INSERT OR REPLACE INTO samples VALUES(?,?,?,?,?)')
  const latest = db.prepare('SELECT * FROM samples WHERE host=? ORDER BY at DESC LIMIT 1')
  const cert = db.prepare('SELECT * FROM certs WHERE host=?')
  const history = db.prepare('SELECT * FROM samples WHERE host=? AND at BETWEEN ? AND ? ORDER BY at DESC LIMIT 20')
  // Aggregate inside SQLite so long windows never load every observation into the server.
  const grouped = db.prepare(`SELECT min(at) AS at, status, count(*) AS total FROM samples
    WHERE host=? AND at BETWEEN ? AND ?
    GROUP BY CAST((at-?) / ? AS INTEGER),status`)
  const saveCert = db.prepare(`INSERT INTO certs(host,at,outcome,expires) VALUES(?,?,?,?)
    ON CONFLICT(host) DO UPDATE SET at=excluded.at,outcome=excluded.outcome,expires=excluded.expires`)
  return {
    close: () => db.close(),
    sample: (host, at, status, ms, stage) => insert.run(host, at, status, ms, stage),
    latest: host => latest.get(host),
    cert: host => cert.get(host),
    saveCert: (host, at, outcome, expires) => saveCert.run(host, at, outcome, expires),
    notified: (host, key) => db.prepare('UPDATE certs SET notified=? WHERE host=?').run(key,host),
    history: (host, from, until) => history.all(host,from,until).reverse(),
    summary: (host,now,span) => stats(grouped.all(host,now-span,now,now-span,span===day ? hour : day),now,span),
    clean(hosts, now) {
      const set = hosts.map(() => '?').join(',')
      db.prepare('DELETE FROM samples WHERE at < ? OR host NOT IN (' + set + ')').run(now-30*day,...hosts)
      db.prepare('DELETE FROM certs WHERE host NOT IN (' + set + ')').run(...hosts)
    }
  }
}

export function classify(status) {
  if (!status || [401,403,429,451].includes(status)) return 'unknown'
  return status >= 200 && status < 300 ? 'ok' : 'error'
}

export function stats(rows, now, span) {
  const bins = Array.from({ length: span === day ? 24 : span/day }, () => ({ ok:0, error:0, unknown:0 }))
  const start = now-span
  let ok=0, error=0, unknown=0
  for (const {at,status,total=1} of rows) {
    if (at < start || at > now) continue
    const kind = classify(status)
    bins[Math.min(bins.length-1, Math.floor((at-start)*bins.length/span))][kind]+=total
    if (kind === 'ok') ok+=total
    else if (kind === 'error') error+=total
    else unknown+=total
  }
  return { bins, ok, error, unknown, rate: ok+error ? (100*ok/(ok+error)).toFixed(2)+'%' : '—' }
}

export function certificate(row, now) {
  if (!row) return { label:'Awaiting TLS check' }
  if (row.at > now || now-row.at > 7*hour) return { label:'TLS check overdue', key:'overdue' }
  if (row.outcome !== 'verified') {
    const label = row.outcome === 'expired' ? 'Certificate expired' : 'TLS unverified · '+row.outcome.replaceAll('_',' ')
    return { label, key:row.outcome }
  }
  const days = Math.floor((row.expires-now)/day)
  const level = [0,1,7,14,30].find(n => days <= n)
  const label = days < 0 ? 'Last certificate past expiry' : days + ' full days left'
  return { label, key:level === undefined ? null : row.expires+'-'+level, days }
}

export function seed(db, now) {
  for (const [i,host] of demoHosts.entries()) {
    db.saveCert(host,now,'verified',now+[83,6,54][i]*day)
    for (let n=719; n>=0; n--) {
      const status = i===2 && n%35===0 ? 503 : i===1 && n%47===2 ? null : 200
      db.sample(host,now-n*hour-1000,status,status ? 80+i*47+n%61 : null,status ? null : 'timeout')
    }
  }
}
