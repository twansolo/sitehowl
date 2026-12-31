import test from 'node:test'
import assert from 'node:assert/strict'
import { redirects } from '../src/diagnose.mjs'
import { run } from '../src/commands.mjs'

const url = 'http://example.com/private?secret=1'
const first = {status:301, location:'https://www.example.com/private?secret=2'}
const sequence = (...rows) => async () => {
  const row = rows.shift()
  if (row instanceof Error) throw row
  return row
}

test('one pass, ordered origins and timings, legacy diagnostic inside report', async () => {
  const result = await redirects(url, sequence(first, {status:200}))
  assert.equal(result.stop, null)
  assert.equal(result.http.redirects, 1)
  assert.equal(result.http.finalHttps, true)
  assert.equal(result.http.successful, true)
  assert.deepEqual(result.hops.map(h => h.origin), ['http://example.com','https://www.example.com'])
  assert.ok(result.hops.every(h => Number.isInteger(h.timeToHeadersMs) && h.timeToHeadersMs >= 0))
  assert.doesNotMatch(JSON.stringify(result), /private|secret/)
})

test('loop, limit, absent and rejected destinations are distinct', async () => {
  const loop = await redirects(url, async () => ({status:302, location:'#again'}))
  assert.equal(loop.stop, 'loop')
  assert.equal(loop.hops.length, 1)
  let count = 0
  const long = await redirects(url, async () => ({status:307, location:'/' + ++count}))
  assert.equal(long.stop, 'limit')
  assert.equal(count, 6)
  assert.equal(long.http.successful, null)
  const missing = await redirects(url, sequence({status:308}))
  assert.equal(missing.stop, 'missing_location')
  assert.equal(missing.http.httpStatus, 308)
  const invalid = await redirects(url, sequence({status:303, location:'file:///private'}))
  assert.equal(invalid.stop, 'invalid_location')
  assert.equal(invalid.http.failureStage, 'rejected')
  assert.equal(invalid.hops.length, 1)
})

for (const [code, stage] of [['ENOTFOUND','dns'],['ETIMEDOUT','timeout'],['ERR_TLS_CERT_ALTNAME_INVALID','tls'],['ECONNRESET','connection']]) {
  test('partial evidence after ' + stage, async () => {
    const result = await redirects(url, sequence(first, Object.assign(Error('secret'), {code})))
    assert.equal(result.stop, stage)
    assert.equal(result.http.verdict, 'inconclusive')
    assert.deepEqual(result.hops.map(h => h.status), [301,null])
    assert.equal(result.hops[1].timeToHeadersMs, null)
    assert.doesNotMatch(JSON.stringify(result), /secret/)
  })
}

test('CLI text, JSON and exit status', async () => {
  for (const status of [200,403,429,503]) {
    const probe = {redirects: input => redirects(input, sequence(first, {status}))}
    const args = ['redirects', url, '--no-color']
    const text = await run(args, {probe, tty:true})
    assert.equal(text.code, status === 200 ? 0 : 1)
    assert.match(text.output, /HTTP 301/)
    assert.doesNotMatch(text.output, /private|secret|undefined|\x1b/)
    const json = await run([...args,'--json'], {probe})
    assert.equal(JSON.parse(json.output).http.httpStatus, status)
    assert.equal(json.code, text.code)
  }
  assert.equal((await run(['redirects','invalid'])).code, 2)
})

import { rpc } from '../plugins/sitehowl/howl.mjs'
const call = (domain,send) => rpc({jsonrpc:'2.0',id:1,method:'tools/call',
  params:{name:'check_redirects',arguments:{domain}}},send).then(r=>r.result)
test('MCP preserves observed and partial hops, rejects paths and strips arbitrary data', async () => {
  assert.equal((await call(url,assert.fail)).structuredContent.failureStage,'invalid_input')
  for(const end of [{status:200},{status:429},Error('timeout')]){
    const result=await call('http://example.com',async (_,options)=>{
      assert.equal(options.headers['x-sitehowl-redirects'],'1')
      const row=await redirects(options.body,sequence(first,end))
      row.hops[1].extra='secret'
      return Response.json(row)
    })
    assert.doesNotMatch(JSON.stringify(result),/secret|private/)
    assert.deepEqual(result.structuredContent,JSON.parse(result.content[0].text))
    assert.equal(result.structuredContent.httpStatus,end.status??null)
    assert.equal(result.structuredContent.hops.length,2)
  }
  const denied=await call('example.com',async()=>new Response(null,{status:429}))
  assert.equal(denied.structuredContent.failureStage,'agent_limit')
  assert.deepEqual(denied.structuredContent.hops,[])
})
