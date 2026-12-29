import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config, openStore, seed, day } from './store.mjs'
import { sweep } from './worker.mjs'
import { loadBrand } from './brand.mjs'
import { render } from './view.mjs'

const options = config(process.env)
const db = openStore(options.demo ? ':memory:' : join(process.env.DATA_DIR || '.', 'history.sqlite'))
const start = Date.now()
if (options.demo) seed(db,start)
else {
  db.clean(options.hosts,start)
  if (process.env.WEBHOOK_FILE) {
    const secret = readFileSync(process.env.WEBHOOK_FILE,'utf8').trim()
    if (!secret.startsWith('https://') || !URL.canParse(secret)) throw Error('Expected an HTTPS webhook')
    options.webhook = secret
  }
}
const brand = loadBrand()
const assets = new Map([
  ...brand,
  ['/pulse.svg',['image/svg+xml','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#fa6926"/><path d="M3 17h7l4-10 4 18 4-10 2 2h5" stroke="#0a233b" stroke-width="3" fill="none"/></svg>']],
  ['/style.css',['text/css',readFileSync(new URL('./style.css',import.meta.url))]],
  ['/display.woff2',['font/woff2',readFileSync(new URL('./node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2',import.meta.url))]]
])
let healthy = true
let lastClean = start
async function loop() {
  try {
    await sweep(db,options)
    if (Date.now()-lastClean >= 3600000) {
      db.clean(options.hosts,Date.now())
      lastClean=Date.now()
    }
    healthy=true
  } catch {
    healthy=false
    console.error('monitor_cycle_failed')
  }
  setTimeout(loop,healthy ? 5000 : 60000)
}
if (!options.demo) loop()
const server = createServer((req,res) => {
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  const reply = (code,type,body) => { res.writeHead(code,{'Content-Type':type}); res.end(body) }
  if (req.method !== 'GET') return reply(405,'text/plain','Read only')
  if (assets.has(req.url)) return reply(200,...assets.get(req.url))
  if (req.url === '/healthz') return reply(healthy ? 200 : 503,'text/plain',healthy ? 'ready' : 'worker error')
  const match = /^\/(?:\?days=(1|7|30))?$/.exec(req.url)
  if (!match) return reply(404,'text/plain','Not found')
  try {
    const now = options.demo ? start : Date.now()
    const span = Number(match[1] || 1)*day
    const sites = options.hosts.map(host => ({
      host, summary:db.summary(host,now,span), last:db.latest(host), tls:db.cert(host), rows:db.history(host,now-span,now)
    }))
    reply(200,'text/html; charset=utf-8',render({ sites, now, span, options, healthy, branded:brand.length>0 }))
  } catch { reply(503,'text/plain','History unavailable. Check the monitor storage.') }
})
server.listen(4747,process.env.BIND || '127.0.0.1')
