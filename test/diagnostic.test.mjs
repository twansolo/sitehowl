import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { diagnosticSchema, diagnose, currentVerdict } from 'sitehowl/diagnostic'
import { rpc } from '../plugins/sitehowl/howl.mjs'
import { diagnostic } from '../plugins/sitehowl/diagnostic.mjs'

const domain='example.com'
const invoke=async send=>(await rpc({jsonrpc:'2.0',id:1,method:'tools/call',
  params:{name:'check_website',arguments:{domain}}},send)).result
function shape(value){
  assert.deepEqual(Object.keys(value).sort(),[...diagnosticSchema.required].sort())
  for(const [key,field] of Object.entries(diagnosticSchema.properties)){
    const v=value[key]
    assert([field.type].flat().includes(v===null?'null':Number.isInteger(v)?'integer':typeof v),key)
    if(field.enum) assert(field.enum.includes(v),key)
    if(field.pattern && v!==null) assert.match(v,new RegExp(field.pattern))
    if(field.format && v!==null) assert(Number.isFinite(Date.parse(v)))
    if(field.minimum!==undefined && v!==null) assert(v>=field.minimum)
    if(field.maximum!==undefined && v!==null) assert(v<=field.maximum)
  }
}
test('MCP output schema matches the portable JSON file',async()=>{
  const {result}=await rpc({jsonrpc:'2.0',id:1,method:'tools/list'})
  assert.deepEqual(result.tools[0].outputSchema,JSON.parse(readFileSync('schemas/diagnostic.schema.json')))
})
for(const [status,verdict] of [[200,'responding'],[301,'redirect'],[403,'restricted'],
  [429,'throttled'],[503,'http_error']]) test('HTTP '+status+' across both clients',async()=>{
  const local=await diagnose(domain+'/private?token=secret',async()=>({status}))
  const r=await invoke(()=>Response.json({host:domain,ms:5,https:true,redirects:0,status},
    {headers:{Date:new Date().toUTCString()}}))
  assert.equal(r.isError,false)
  assert.deepEqual(JSON.parse(r.content[0].text),r.structuredContent)
  for(const v of [local,r.structuredContent]){
    shape(v)
    assert.equal(v.origin,'https://example.com')
    assert.equal(v.verdict,verdict)
    assert.equal(v.httpStatus,status)
    assert.equal(v.probeRegion,null)
    assert.equal(v.successful,status===200)
  }
})
for(const [code,stage] of [['ENOTFOUND','dns'],['ERR_TLS_CERT_ALTNAME_INVALID','tls'],
  ['ETIMEDOUT','timeout'],['ECONNRESET','connection']]) test(stage,async()=>{
  const v=await diagnose(domain,async()=>{throw Object.assign(Error('secret'),{code})})
  shape(v)
  assert.equal(v.failureStage,stage)
  assert.equal(v.verdict,'inconclusive')
  assert(!JSON.stringify(v).includes('secret'))
})
test('adapter failures never become target status codes',async()=>{
  for(const [status,stage] of [[401,'agent_access'],[403,'agent_access'],[429,'agent_limit'],[503,'service'],[200,'malformed']]){
    const r=await invoke(()=>Response.json({},{status,headers:{'retry-after':'87'}}))
    const v=r.structuredContent
    shape(v)
    assert(r.isError)
    assert.equal(v.failureStage,stage)
    assert.equal(v.httpStatus,null)
    if(status===429) assert.equal(v.retryAfterSeconds,87)
  }
})
test('expire old observations and abstain on missing or conflicting evidence',()=>{
  const now=1700000000000
  const sample=status=>diagnostic({origin:'https://example.com',local:true,now,
    data:{host:domain,https:true,ms:1,status,redirects:0}})
  assert.equal(currentVerdict([sample(200)],now),'responding')
  for(const group of [[],[sample(200),sample(503)],[{...sample(200),freshness:'unknown'}]])
    assert.equal(currentVerdict(group,now),'inconclusive')
  assert.equal(currentVerdict([sample(200)],now+30000),'inconclusive')
  const stale=diagnostic({now,responseDate:new Date(now-31000).toUTCString(),data:{status:200}})
  shape(stale)
  assert.equal(stale.failureStage,'stale')
})
test('CLI input error is sanitized and missing input exits 2',()=>{
  const run=(...args)=>spawnSync(process.execPath,['cli.mjs','--diagnostic',...args],{encoding:'utf8'})
  assert.equal(run().status,2)
  const r=run('https://user:secret@example.com')
  assert.equal(r.status,1)
  assert(!r.stdout.includes('secret'))
  shape(JSON.parse(r.stdout))
})
