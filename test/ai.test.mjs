import test from 'node:test'
import assert from 'node:assert/strict'
import {rootRules,inspect,scan} from '../src/ai.mjs'
const rule=s=>rootRules('User-agent: *\n'+s)
test('exact group takes precedence and repeated groups merge',()=>{
 const r=rule('Disallow: /\nUser-agent: GPTBot\nDisallow: /private\nUser-agent: gptbot\nAllow: /')
 assert.equal(r.GPTBot,'allow')
 assert.equal(r['OAI-SearchBot'],'disallow')
})
test('only homepage permissions',()=>{
 assert.equal(rule('Disallow: /api/\nDisallow: /mcp$').GPTBot,'no_matching_rule')
 assert.equal(rule('Disallow: /\nAllow: /$ # root').GPTBot,'allow')
 assert.equal(rule('Disallow: /*\nAllow: /*').GPTBot,'allow')
 assert.equal(rule('Disallow:').GPTBot,'no_matching_rule')
})
test('bad response stays unknown',()=>{
 for(const status of [301,403,429,500])assert.equal(inspect('llms.txt',{status}).state,'unknown')
 assert.equal(inspect('robots.txt',{status:200,type:'text/plain',body:'<html>'}).state,'unknown')
 assert.equal(inspect('robots.txt',{status:200,type:'text/plain',body:' '.repeat(65537)}).state,'unknown')
})
test('optional files and HTML fallbacks',()=>{
 assert.equal(inspect('llms.txt',{status:404}).state,'absent')
 assert.equal(inspect('llms.txt',{status:200,type:'text/html',body:'# site'}).state,'unrecognized')
 assert.equal(inspect('llms.txt',{status:200,type:'text/markdown',body:'# site'}).state,'heading_found')
})
test('metadata is summarized without following or returning links',()=>{
 const json=data=>({status:200,type:'application/json',body:JSON.stringify(data)})
 assert.deepEqual(inspect('openapi.json',json({openapi:'3.1.0',paths:{'/mcp':{post:{}}}})),{status:200,state:'openapi_declared',mcpPost:true})
 assert.deepEqual(inspect('.well-known/agent-card.json',json({name:'secret',skills:[{}],url:'https://example.org'})),{status:200,state:'card_shape_found'})
})
test('reject invalid targets before requests',async()=>{
 for(const input of ['localhost','127.0.0.1','example.org/path','user@example.org','x.org:80'])await assert.rejects(scan(input,assert.fail),/invalid/)
})
test('four fixed requests and isolated network failure',async()=>{
 const seen=[]
 const r=await scan('www.sitehowl.com',async url=>{
   seen.push(url.href)
   if(url.pathname==='/robots.txt')throw Error()
   return {status:404}
 })
 assert.equal(new Set(seen).size,4)
 assert.ok(seen.every(x=>x.startsWith('https://www.sitehowl.com/')))
 assert.equal(r.files['robots.txt'].state,'unknown')
 assert.equal(r.files['llms.txt'].state,'absent')
})
import {run} from '../src/commands.mjs'
import {rpc} from '../plugins/sitehowl/howl.mjs'
test('CLI and MCP return the same bounded evidence and reject stale reports',async()=>{
 const domain='www.example.com'
 const data=await scan(domain,async url=>url.pathname==='/robots.txt'?{status:200,type:'text/plain',body:'User-agent: *\nAllow: /'}:{status:404})
 const cli=await run(['ai',domain,'--json'],{probe:{ai:async()=>data}})
 assert.equal(cli.code,0)
 assert.deepEqual(JSON.parse(cli.output),data)
 const call=(args,send)=>rpc({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'check_ai_readiness',arguments:args}},send).then(r=>r.result)
 const ok=await call({domain},async(_,opts)=>{
  assert.equal(opts.headers['x-sitehowl-ai'],'1')
  assert.equal(opts.body,domain)
  return Response.json({...data,body:'secret'})
 })
 assert.deepEqual(ok.structuredContent,data)
 assert.deepEqual(JSON.parse(ok.content[0].text),data)
 for(const value of ['example.org/x','https://example.org','localhost','example.internal']){
  assert.equal((await call({domain:value},assert.fail)).isError,true)
  assert.equal((await run(['ai',value])).code,2)
 }
 for(const bad of [{origin:'https://other.example.org'},{files:{}},{checkedAt:'2020-01-01T00:00:00.000Z'}])
  assert.equal((await call({domain},async()=>Response.json({...data,...bad}))).isError,true)
})
test('unknown and denied access never imply a crawl decision',async()=>{
 for(const status of [403,429,503,null]){
  const r=await scan('example.com',async()=>{if(!status)throw Error();return {status}})
  assert.equal(r.verdict,'inconclusive')
  assert.equal((await run(['ai','example.com','--no-color'],{probe:{ai:()=>r}})).code,1)
 }
})
