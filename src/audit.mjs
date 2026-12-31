import {healthReport} from './health.mjs'
import {seo} from './seo.mjs'
import {email} from './email.mjs'
import {scan} from './ai.mjs'
import {auditDomain,auditSummary,healthEvidence,verifiedAudit} from '../plugins/sitehowl/audit-report.mjs'

// Four existing bounded checks; no browser, retry, cache or discovered endpoint.
export async function audit(input,{health=healthReport,search=seo,mail=email,readiness=scan}={}){
 const domain=auditDomain(input),origin='https://'+domain,startedAt=new Date().toISOString(),start=performance.now()
 const tasks={health:async()=>healthEvidence(await health(origin)),seo:()=>search(origin),email:()=>mail(domain),ai:()=>readiness(domain)}
 const rows=await Promise.all(Object.entries(tasks).map(async([key,fn])=>{
  let timer
  try{return [key,await Promise.race([Promise.resolve().then(fn),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),11000)})])]}
  catch{return [key,null]}finally{clearTimeout(timer)}
 }))
 const checkedAt=new Date().toISOString(),elapsedMs=Math.round(performance.now()-start)
 const row=auditSummary({domain,startedAt,checkedAt,elapsedMs,sections:Object.fromEntries(rows)})
 // A validator failure is inconclusive rather than returning unsanitized evidence.
 return verifiedAudit(row,domain,{partial:true})??auditSummary({domain,startedAt,checkedAt,elapsedMs,sections:{health:null,seo:null,email:null,ai:null}})
}
