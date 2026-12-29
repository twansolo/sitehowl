import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { config, openStore, certificate, stats, seed, day, hour } from './store.mjs'
import { sweep, notify } from './worker.mjs'
import { render } from './view.mjs'

const host = 'example.com'
const options = config({SITES:host})
const start = Date.parse('2026-12-01T00:00:00Z')
const fixture = (now,status=200) => ({
  clock:()=>now,
  http:async()=>({checkedAt:new Date(now).toISOString(),httpStatus:status,timeToHeadersMs:10,failureStage:null}),
  tls:async()=>({outcome:'verified',validTo:new Date(start+10*day).toISOString()}),
  log:()=>{}
})

test('only public hostname configuration, bounded cadence and explicit demo',()=>{
  assert.deepEqual(config({SITES:'EXAMPLE.COM, example.com'}).hosts,[host])
  for (const SITES of ['', 'https://example.com/a','example.com?secret','user@example.com','127.0.0.1','host.local','localhost']) {
    assert.throws(()=>config({SITES}))
  }
  assert.throws(()=>config({SITES:host,INTERVAL_SECONDS:'1'}))
  assert.throws(()=>config({SITES:host,PAUSED:'yes'}))
})

test('neither offline demos nor paused instances probe',async()=>{
  const db=openStore(':memory:')
  for (const flags of [{DEMO:'true'},{PAUSED:'true'}]) {
    await sweep(db,config({SITES:host,...flags}),{http:assert.fail,tls:assert.fail})
  }
  assert.equal(db.latest(host),undefined)
  db.close()
})

test('uptime excludes unknowns, gaps, future and old samples',()=>{
  const rows=[200,204,503,401,403,429,451,null].map((status,i)=>({status,at:start-i}))
  rows.push({status:200,at:start+1},{status:200,at:start-day-1})
  const s=stats(rows,start,day)
  assert.equal(s.rate,'66.67%')
  assert.equal(s.unknown,5)
  assert.equal(s.bins.length,24)
  assert.equal(stats([],start,30*day).rate,'—')
})

test('SQLite survives restart, preserves cadence and purges old or removed domains',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'sitehowl-'))
  const path=join(dir,'db')
  const first=openStore(path)
  await sweep(first,options,fixture(start))
  first.close()
  const second=openStore(path)
  await sweep(second,options,{clock:()=>start+1000,http:assert.fail,tls:assert.fail})
  assert.equal(second.latest(host).status,200)
  assert.equal(second.cert(host).outcome,'verified')
  second.clean([host],start+31*day)
  assert.equal(second.latest(host),undefined)
  second.clean(['other.com'],start+31*day)
  assert.equal(second.cert(host),undefined)
  second.close()
  rmSync(dir,{recursive:true})
})

test('alert levels, expiry, stale evidence and recovery',async()=>{
  for (const n of [30,14,7,1,0]) {
    assert.ok(certificate({at:start,outcome:'verified',expires:start+n*day},start).key.endsWith('-'+n))
  }
  assert.equal(certificate({at:start,outcome:'expired'},start).key,'expired')
  assert.equal(certificate({at:start,outcome:'verified'},start+8*hour).key,'overdue')
  const db=openStore(':memory:')
  const events=[]
  for (const h of [0,6,12,18]) {
    const deps=fixture(start+h*hour)
    if (h>=12) deps.tls=async()=>({outcome:'verified',validTo:new Date(start+90*day).toISOString()})
    await sweep(db,{...options,webhook:'fixture'},{
      ...deps,send:async(_,event)=>events.push(event.event)
    })
  }
  assert.deepEqual(events,['certificate_alert','certificate_recovered'])
  db.close()
})

test('delivery failures do not reveal URLs or suppress the next scheduled warning',async()=>{
  const db=openStore(':memory:')
  const logs=[]
  await sweep(db,{...options,webhook:'secret'},{...fixture(start),log:m=>logs.push(m),
    send:async()=>{throw Error('secret')}})
  assert.deepEqual(logs,['certificate_alert','certificate_delivery_failed'])
  assert.equal(db.cert(host).notified,null)
  db.close()
})

test('demo is labeled and does not load third-party resources',()=>{
  const db=openStore(':memory:')
  seed(db,start)
  const opts=config({DEMO:'true'})
  const sites=opts.hosts.map(host=>({host,summary:db.summary(host,start,day),last:db.latest(host),tls:db.cert(host),rows:db.history(host,start-day,start)}))
  assert.equal(sites[0].summary.ok,24)
  assert.equal(sites[0].rows.length,20)
  assert.equal(db.summary(opts.hosts[0],start,30*day).ok,720)
  const page=render({sites,now:start,span:day,options:opts,healthy:true})
  assert.match(page,/Sample data/)
  assert.match(page,/6 full days left/)
  assert.match(page,/HTTP 503/)
  assert.equal(page.match(/<svg/g).length,1)
  assert.equal(page.match(/Coming soon/g).length,2)
  assert.doesNotMatch(page,/src="https|<script/)
  db.close()
})

test('webhook posts only the event and rejects non-success responses without following redirects', async t=>{
  const endpoint='https://example.com/secret'
  const event={version:1,host,event:'certificate_alert',finding:'7 full days left'}
  const receiver=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:302}))
  await assert.rejects(notify(endpoint,event),/rejected/)
  assert.equal(receiver.mock.callCount(),1)
  const [dest,init]=receiver.mock.calls[0].arguments
  assert.equal(dest,endpoint)
  assert.equal(init.redirect,'error')
  assert.equal(init.method,'POST')
  assert.deepEqual(JSON.parse(init.body),event)
  receiver.mock.mockImplementation(async()=>new Response(null,{status:204}))
  await notify(endpoint,event)
})

test('Howl Pulse distinguishes fresh responses from expired or paused evidence', async()=>{
  const {pulseState}=await import('./view.mjs')
  const state=(status,age=0,flags={},healthy=true)=>pulseState([{last:{status,at:start-age}}],start,flags,healthy)
  assert.equal(state(200),'steady')
  assert.equal(state(503),'degraded')
  assert.equal(state(null),'interrupted')
  for (const status of [401,403,429,404]) assert.equal(state(status),'unknown')
  assert.equal(state(200,30000),'idle')
  assert.equal(state(200,-1),'idle')
  assert.equal(state(503,0,{demo:true}),'idle')
  assert.equal(state(200,0,{paused:true}),'idle')
  assert.equal(state(200,0,{},false),'unknown')
  assert.equal(pulseState([],start,{},true),'idle')
})

test('local marks, icon fallback and a single decorative ridge',()=>{
  for (const branded of [false,true]) {
    const html=render({sites:[],now:start,span:day,options,healthy:true,branded})
    assert.ok(html.includes(branded?'href="/favicon.ico"':'href="/pulse.svg"'))
    assert.equal(html.includes('src="/header.webp"'),branded)
    assert.equal(html.includes('rel="apple-touch-icon"'),branded)
    assert.equal(html.match(/class="ridgeSweep"/g).length,1)
    assert.doesNotMatch(html,/src="https|<script/)
  }
})
