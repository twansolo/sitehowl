import test from 'node:test'
import assert from 'node:assert/strict'
import {email} from '../src/email.mjs'
import {run} from '../src/commands.mjs'
import {rpc} from '../plugins/sitehowl/howl.mjs'

const host='example.com'
const records={mx:['10 mail.example.com.'],spf:['unrelated','"v=spf1 " "-all"'],dmarc:['v=DMARC1; p=reject; rua=mailto:private@example.com'],dkim:['v=DKIM1; p=YWJjZA==']}
const query=(changes={},names=[])=>async(name,type)=>{
 names.push(name)
 const code=type==='MX'?15:16
 const key=type==='MX'?'mx':name.startsWith('_dmarc.')?'dmarc':name===host?'spf':'dkim'
 const rows={...records,...changes}[key]
 if(rows instanceof Error)throw rows
 return {Status:0,TC:false,Question:[{name:name+'.',type:code}],Answer:rows.map(data=>({type:code,name,data}))}
}
const scan=(changes={},selector)=>email(host,selector,{query:query(changes)})
test('omitting selector makes exactly three queries and never leaks record data',async()=>{
 const calls=[]
 const r=await email(host,undefined,{query:query({},calls)})
 assert.deepEqual(calls,[host,host,'_dmarc.'+host])
 assert.equal(r.dkim,'not_checked')
 assert.equal(r.spfAll,'-all')
 assert.equal(r.dmarc,'reject')
 assert.equal(r.verdict,'observed')
 assert.doesNotMatch(JSON.stringify(r),/private|YWJj|mail\.example/)
})
test('selector resolves only the requested owner and preserves DKIM states',async()=>{
 const names=[]
 const r=await email(host,'Key.One',{query:query({},names)})
 assert.equal(names.at(-1),'key.one._domainkey.example.com')
 assert.equal(r.queries,4)
 assert.equal(r.dkim,'key_present')
 assert.equal((await scan({dkim:['v=DKIM1; p=']},'key')).dkim,'revoked')
 assert.equal((await scan({dkim:[]},'key')).dkim,'missing')
 assert.equal((await scan({dkim:['p=AAAA','p=BBBB']},'key')).dkim,'multiple')
})
test('aliases are limited to DNS answers and unrelated TXT records are ignored',async()=>{
 const r=await email(host,'key',{query:async(name,type)=>{
  if(!name.includes('_domainkey'))return query()(name,type)
  return {Status:0,TC:false,Question:[{name,type:16}],Answer:[{name,type:5,data:'provider.example.com.'},
   {name:'provider.example.com.',type:16,data:'p=AAAA'},{name:'other.example.com.',type:16,data:'p='}]}
 }})
 assert.equal(r.dkim,'key_present')
})
test('null MX, multiple records and policy values remain distinct',async()=>{
 assert.equal((await scan({mx:['0 .']})).mx,'null_mx')
 assert.equal((await scan({mx:[]})).mx,'missing')
 assert.equal((await scan({mx:['0 .','10 mail.example.com.']})).mx,'malformed')
 assert.equal((await scan({spf:['v=spf1 ~all','v=spf1 -all']})).spf,'multiple')
 assert.equal((await scan({spf:['v=spf1 all']})).nextAction,'spf')
 assert.equal((await scan({dmarc:['v=DMARC1; p=none;']})).dmarc,'none')
 assert.equal((await scan({dmarc:['v=DMARC1; p=bad;']})).dmarc,'malformed')
 assert.equal((await scan({dmarc:['v=DMARC1; p=none','v=DMARC1; p=reject']})).dmarc,'multiple')
})
test('failures are never reported as absence',async()=>{
 assert.equal((await scan({mx:Error()})).verdict,'partial')
 for(const row of [{Status:2},{TC:true},{Question:[]}]){
  const r=await email(host,undefined,{query:async(...args)=>({...await query()(...args),...row})})
  assert.equal(r.verdict,'inconclusive')
  assert.equal(r.spf,'unavailable')
 }
 const r=await email(host,undefined,{signal:AbortSignal.abort(),query:async()=>{throw Error()}})
 assert.equal(r.dmarc,'timeout')
})
test('rejects addresses, private names, paths and selector injection before DNS',async()=>{
 for(const value of ['user@example.com','https://example.com','example.com/','localhost','a.local','127.0.0.1','a..example.com'])
  await assert.rejects(email(value,undefined,{query:assert.fail}),/invalid/)
 for(const selector of ['a..b','@x','_domainkey','x\ny','*','a'.repeat(64),null])
  await assert.rejects(email(host,selector,{query:assert.fail}),/invalid/)
})
test('CLI and MCP use identical sanitized evidence',async()=>{
 const data=await scan({},'known')
 const cli=await run(['email',host,'known','--json'],{probe:{email:async(h,s)=>{assert.equal(s,'known');return data}}})
 assert.equal(cli.code,0)
 assert.deepEqual(JSON.parse(cli.output),data)
 assert.equal((await run(['email',host],{probe:{email:()=>scan({mx:[]})}})).code,1)
 assert.equal((await run(['email','person@example.com'])).code,2)
 const call=(args,send)=>rpc({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'check_email_health',arguments:args}},send).then(r=>r.result)
 const args={domain:host,selector:'known'}
 const result=await call(args,async(_,opts)=>{
  assert.deepEqual(JSON.parse(opts.body),args)
  assert.equal(opts.headers['x-sitehowl-email'],'1')
  return Response.json({...data,private:'data'})
 })
 assert.deepEqual(result.structuredContent,data)
 assert.deepEqual(JSON.parse(result.content[0].text),data)
 for(const a of [{domain:'a@example.com'},{domain:host,selector:'*'},{...args,extra:'value'}])
  assert.equal((await call(a,assert.fail)).isError,true)
 for(const bad of [{selector:'other'},{dkim:'arbitrary'},{checkedAt:'2020-01-01T00:00:00.000Z'}])
  assert.equal((await call(args,async()=>Response.json({...data,...bad}))).isError,true)
})
