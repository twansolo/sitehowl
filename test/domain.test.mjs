import test from 'node:test'
import assert from 'node:assert/strict'
import {domainName,inspectDomain} from '../src/domain.mjs'

const name='example.com'
const resolver=rows=>({resolve:async(host,type)=>{
  assert.equal(host,'example.com.')
  if(rows instanceof Error)throw rows
  return rows
},cancel(){}})
const error=code=>Object.assign(Error('private failure'),{code})
test('limits each request to a web hostname and one supported record type',async()=>{
  assert.equal(domainName('https://EXAMPLE.com/a?q=private'),name)
  for(const s of ['127.0.0.1','localhost','x.local','ftp://example.com','x.internal','a'.repeat(64)+'.com','https://user@example.com','example.com:442'])assert.throws(()=>domainName(s))
  await assert.rejects(inspectDomain(name,'ANY',{resolver:resolver([])}),/invalid/)
})
test('answers are bounded, scoped and do not disclose nonpublic addresses or submitted paths',async()=>{
  for(const [kind,rows,expected] of [
    ['A',['127.0.0.1','10.0.0.2','1.1.1.1'],['1.1.1.1']],
    ['AAAA',['::1','2606:4700:4700::1111'],['2606:4700:4700::1111']],
    ['TXT',[['part',' two'],['x'.repeat(1025)]],['part two']],
    ['MX',[{exchange:'mail.example.com',priority:10}],['10 mail.example.com']],
    ['CNAME',['site.example.com'],['site.example.com']],['NS',['ns.example.com'],['ns.example.com']]
  ]){
    const result=await inspectDomain(name+'/private',kind,{resolver:resolver(rows)})
    assert.deepEqual(result.records,expected)
    assert.equal(result.omitted,rows.length-expected.length)
    assert.equal(result.scope,'single_location')
    assert.equal(result.host,name)
  }
  assert.equal((await inspectDomain(name,'TXT',{resolver:resolver(Array(26).fill(['x']))})).records.length,24)
})
test('TLS pins a public IPv4 address and reports whole days with UTC timestamps',async()=>{
  let calls=0
  const tls=async(host,address)=>{
    calls++
    assert.equal(host,name)
    assert.equal(address,'1.1.1.1')
    return {validTo:'2027-01-10T00:00:00.000Z',chain:[name,'Issuer']}
  }
  const r=await inspectDomain(name,'TLS',{resolver:resolver(['127.0.0.1','1.1.1.1']),tls,clock:()=>Date.UTC(2027,0,1,12)})
  assert.equal(r.daysRemaining,8)
  assert.equal(r.outcome,'verified')
  const denied=await inspectDomain(name,'TLS',{resolver:resolver(['169.254.169.254','192.168.1.1']),tls})
  assert.equal(denied.outcome,'no_public_ipv4')
  assert.equal(calls,1)
})
test('DNS gaps, trust failures and connection errors stay distinct',async()=>{
  for(const [code,outcome] of Object.entries({ENODATA:'no_data',ENOTFOUND:'not_found',ETIMEOUT:'timeout',ESERVFAIL:'inconclusive'})){
    const r=await inspectDomain(name,'A',{resolver:resolver(error(code))})
    assert.equal(r.outcome,outcome)
    assert.equal(r.stage,'dns')
  }
  for(const [code,outcome] of Object.entries({CERT_HAS_EXPIRED:'expired',CERT_NOT_YET_VALID:'not_yet_valid',ERR_TLS_CERT_ALTNAME_INVALID:'hostname_mismatch',UNABLE_TO_VERIFY_LEAF_SIGNATURE:'untrusted',ECONNRESET:'inconclusive',ETIMEDOUT:'timeout'})){
    const r=await inspectDomain(name,'TLS',{resolver:resolver(['1.1.1.1']),tls:async()=>{throw error(code)}})
    assert.equal(r.outcome,outcome)
    assert.equal(r.stage,'tls')
    assert.ok(!JSON.stringify(r).includes('private'))
    assert.equal(r.daysRemaining,undefined)
  }
})

import {dnsSnapshot,dnsAgreement} from '../src/domain.mjs'
test('DNS snapshots bind the question and keep TTLs, owners, and bounded public data',async()=>{
 const packet={TC:false,Status:0,Question:[{name:'example.com.',type:1}],Answer:[
  {type:5,name,value:'alias'},{type:1,name,data:'127.0.0.1',TTL:44},
  {type:1,name:'alias.example.com.',data:'1.1.1.1',TTL:0}]}
 const read=overrides=>dnsSnapshot(name,'A',{query:async()=>({...packet,...overrides})})
 const sample=await read({})
 assert.deepEqual(sample.records,[{owner:'alias.example.com',value:'1.1.1.1',ttl:0}])
 assert.equal(sample.omitted,1)
 for(const [change,expected] of [[{Status:3},'not_found'],[{Answer:[]},'no_data'],[{TC:true},'inconclusive'],[{Status:2},'inconclusive'],[{Question:[]},'inconclusive']])
  assert.equal((await read(change)).outcome,expected)
 await assert.rejects(dnsSnapshot(name,'ANY'))
 for(const [kind,type] of [['AAAA',28],['TXT',16],['MX',15],['CNAME',5],['NS',2]]){
  const query=async()=>({...packet,Question:[{name,type}],Answer:[{name,type,TTL:300,data:kind==='AAAA'?'2606:4700:4700::1111':'value'}]})
  assert.equal((await dnsSnapshot(name,kind,{query})).records[0].ttl,300)
 }
})
test('regional comparisons separate missing, partial and differing data from matching answers',()=>{
 const samples=['a','b','c'].map((region,ttl)=>({region,host:name,kind:'A',outcome:'answer',
  records:['1.1.1.1','8.8.8.8'].map(value=>({owner:name,value,ttl}))}))
 samples[1].records.reverse()
 assert.equal(dnsAgreement(samples),'match')
 samples[0].records.pop()
 assert.equal(dnsAgreement(samples),'different')
 assert.equal(dnsAgreement(samples.slice(1)),'incomplete')
 samples[0].outcome='timeout'
 assert.equal(dnsAgreement(samples),'incomplete')
 assert.equal(dnsAgreement(samples.map(s=>({...s,outcome:'no_data',records:[]}))),'absent')
})

import {healthPoints} from '../src/domain.mjs'
import {homepage} from '../src/check.mjs'
test('homepage strips submitted paths, redirect details and raw headers from evidence',async()=>{
 const fields=[true,true,true,false,true]
 const result=await homepage('https://example.com/private?secret',async url=>{
  if(url.hostname==='example.com'){
   assert.equal(url.pathname,'/')
   assert.equal(url.search,'')
   return {status:301,location:'https://www.example.com/private?secret'}
  }
  return {status:200,fields,cookie:'secret'}
 })
 assert.equal(result.chain.length,2)
 assert.deepEqual(result.fields,fields)
 assert.doesNotMatch(JSON.stringify(result),/secret|private/)
})
test('health score ignores optional tests and abstains on incomplete evidence or access limits',()=>{
 const tls={outcome:'verified',daysRemaining:30},dns=[{kind:'A',records:[{}]}]
 const http={status:200,redirects:0,https:true,fields:Array(5).fill(true)}
 assert.equal(healthPoints(http,tls,dns).score,100)
 assert.equal(healthPoints({...http,status:503},tls,dns).score,65)
 assert.equal(healthPoints(http,{...tls,daysRemaining:2},dns).score,90)
 assert.equal(healthPoints({...http,redirects:2},tls,dns).score,93)
 for(const row of [null,{...http,status:403},{...http,status:429}])assert.equal(healthPoints(row,tls,dns).score,null)
 assert.equal(healthPoints(http,tls,[]).score,null)
 assert.equal(healthPoints(http,{outcome:'timeout'},dns).score,null)
})
