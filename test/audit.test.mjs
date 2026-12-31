import test from 'node:test'
import assert from 'node:assert/strict'
import {audit} from '../src/audit.mjs'
import {run} from '../src/commands.mjs'
import {rpc} from '../plugins/sitehowl/howl.mjs'
import {auditDomain,verifiedAudit,sectionStates} from '../plugins/sitehowl/audit-report.mjs'
import {seoSummary} from '../plugins/sitehowl/seo-report.mjs'
import {emailSummary} from '../plugins/sitehowl/email-report.mjs'
import {aiSummary} from '../plugins/sitehowl/ai-report.mjs'

const host='example.com',origin='https://'+host,stamp=()=>new Date().toISOString()
const health=async()=>({checkedAt:stamp(),http:{httpStatus:200,finalHost:host,finalHttps:true,timeToHeadersMs:20,redirects:0,failureStage:null},
 tls:{outcome:'verified',daysRemaining:80,issuer:'private fixture'},dns:[{outcome:'answer',records:[{value:'192.0.2.1'}]},{outcome:'no_data',records:[]}],fields:Array(5).fill(true)})
const search=async()=>seoSummary({origin,finalOrigin:origin,status:200,redirects:0,failureStage:null,titleChars:10,descriptionChars:30,canonical:'self',indexing:'not_seen',robotsStatus:200,robotsStage:null,robots:'read',sitemapDeclared:true,sitemapStatus:200,sitemapStage:null,sitemap:'urlset',elapsedMs:5,checkedAt:stamp()})
const mail=async()=>emailSummary({domain:host,selector:null,mx:'published',mxCount:1,spf:'published',spfAll:'-all',dmarc:'reject',dkim:'not_checked',elapsedMs:3,checkedAt:stamp()})
const readiness=async()=>aiSummary({origin,checkedAt:stamp(),elapsedMs:2,files:{'robots.txt':{status:200,state:'observed',rules:{'OAI-SearchBot':'allow',GPTBot:'allow',ClaudeBot:'allow'}},'llms.txt':{status:404,state:'absent'},'openapi.json':{status:404,state:'absent'},'.well-known/agent-card.json':{status:404,state:'absent'}}})
const probes={health,search,mail,readiness}
test('audit composes four checks, bounds scope, strips raw DNS and issuer, and matches CLI and MCP',async()=>{
 const report=await audit(host,probes)
 assert.equal(report.verdict,'observed')
 assert.deepEqual(sectionStates(report.sections),{health:'observed',seo:'observed',email:'observed',ai:'observed'})
 assert.equal(report.sections.health.aCount,1)
 assert(!JSON.stringify(report).includes('192.0.2.1'))
 assert(!JSON.stringify(report).includes('private fixture'))
 const cli=await run(['audit',host,'--json'],{probe:{audit:async()=>report}})
 assert.equal(cli.code,0);assert.deepEqual(JSON.parse(cli.output),report)
 const req={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'audit_website',arguments:{domain:host}}}
 const response=await rpc(req,async(_,opts)=>{assert.equal(opts.headers['x-sitehowl-audit'],'1');assert.equal(opts.body,host);return Response.json(report)})
 assert.deepEqual(response.result.structuredContent,report)
 assert.equal(response.result.isError,false)
 assert.equal(verifiedAudit({...report,domain:'other.com'},host),null)
 assert.equal(verifiedAudit({...report,expiresAt:stamp()},host),null)
})
test('partial, negative, malformed and rejected inputs retain uncertainty',async()=>{
 const failed=await audit(host,{...probes,search:async()=>{throw Error('private content')}})
 assert.equal(failed.verdict,'partial');assert.equal(failed.sections.seo,null);assert(failed.sections.health)
 assert.equal((await run(['audit',host,'--json'],{probe:{audit:async()=>failed}})).code,1)
 const bad=await audit(host,{...probes,mail:async()=>({secret:'private'})})
 assert.equal(bad.sections.email,null);assert(bad.sections.ai)
 const denied=await audit(host,{...probes,health:async()=>({...await health(),http:{httpStatus:403,finalHost:host,finalHttps:true,timeToHeadersMs:5,redirects:0,failureStage:null}})})
 assert.equal(denied.verdict,'review')
 for(const value of ['localhost','https://example.com','example.com/path','foo.internal','user@example.com','127.0.0.1'])assert.throws(()=>auditDomain(value),/invalid/)
 const absent=await audit(host,Object.fromEntries(Object.keys(probes).map(k=>[k,async()=>{throw Error()}])))
 assert.equal(absent.result,'inconclusive')
 const stale={...failed,startedAt:new Date(Date.now()-60000).toISOString()}
 assert.equal(verifiedAudit(stale,host),null)
})
