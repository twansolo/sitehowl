import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compareRegions} from '../src/regions.mjs'
const origin='https://example.com',now=100000
const rows=(...states)=>states.map((status,i)=>({origin,region:'region'+i,network:'one',at:now,
 ...(typeof status==='number'?{status,ms:120}:{stage:status}),controlPassed:true}))
const verdict=(r,t=now)=>compareRegions(origin,r,t).verdict
test('regional evidence is scoped and one network cannot confirm a widespread outage',()=>{
 assert.equal(verdict(rows(200,204,200)),'responding')
 const r=rows(503,'tls','timeout')
 assert.equal(verdict(r),'multi_region_failure')
 r[2].network='two'
 assert.equal(verdict(r),'widespread_outage')
 r[1].controlPassed=false
 assert.equal(verdict(r),'inconclusive')
})
test('distinguish mixed results from denied access, probe faults and stale evidence',()=>{
 for(const failure of [503,'timeout','connection','dns','tls']){
  const r=rows(200,failure,200)
  assert.equal(verdict(r),'regional_difference')
  assert.equal(verdict(r,now+15000),'inconclusive')
  assert.equal(compareRegions(origin,r,now).agreeing,2)
 }
 for(const missing of [429,403,404,'probe','redirect','rejected'])
  assert.equal(verdict(rows(200,200,missing)),'inconclusive')
 assert.equal(verdict(rows(503,503)),'inconclusive')
 assert.equal(verdict(rows(200,200,200),now-1),'inconclusive')
})
test('reject duplicate locations and mixed origins',()=>{
 const r=rows(200,200,200)
 assert.throws(()=>verdict([r[0],r[0],r[2]]))
 r[2].origin='https://another.example'
 assert.throws(()=>verdict(r))
})
