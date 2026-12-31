// Portable, bounded audit envelope shared by the CLI, website and MCP adapter.
import {aiDomain,aiSchema,verifiedAi} from './ai-report.mjs'
import {emailInput,emailSchema,verifiedEmail} from './email-report.mjs'
import {seoSchema,verifiedSeo} from './seo-report.mjs'

export function auditDomain(input){
 return emailInput(aiDomain(input)).domain
}
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const choice=(...values)=>({enum:values})
const integer=(min,max)=>({type:'integer',minimum:min,maximum:max})
const nullable=s=>({oneOf:[s,{type:'null'}]})
const time={type:'string',format:'date-time'}
export const auditInputSchema=object({domain:{type:'string',maxLength:246,description:'One authorized canonical public hostname. HTTPS homepage; mail DNS on the exact hostname.'}})
const status=nullable(integer(100,599))
const tlsStates=['verified','expired','not_yet_valid','untrusted','hostname_mismatch','no_public_ipv4','no_data','not_found','timeout','inconclusive']
const dnsStates=['answer','no_data','not_found','timeout','inconclusive']
const stages=['dns','tls','timeout','connection','redirect','rejected','malformed']
const httpsHost={type:'string',pattern:'^https?://[a-z0-9.-]+$'}
const healthSchema=object({
 checkedAt:time,status,finalOrigin:nullable(httpsHost),toHeadersMs:nullable(integer(0,12000)),redirects:nullable(integer(0,5)),
 failureStage:choice(null,...stages),tls:choice(...tlsStates),daysRemaining:nullable(integer(0,100000)),
 a:choice(...dnsStates),aaaa:choice(...dnsStates),aCount:integer(0,24),aaaaCount:integer(0,24),
 headerPresence:nullable({type:'array',items:{type:'boolean'},minItems:5,maxItems:5})
})
export const auditSchema=object({
 version:choice(1),domain:auditInputSchema.properties.domain,scope:choice('single_location_audit'),
 startedAt:time,checkedAt:time,expiresAt:time,elapsedMs:integer(0,12000),
 verdict:choice('observed','review','partial','inconclusive'),result:choice('observed','inconclusive'),
 nextAction:choice('none','review','retry'),sections:object({
 health:nullable(healthSchema),seo:nullable(seoSchema),email:nullable(emailSchema),ai:nullable(aiSchema)
 })
})
const exactTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v
const bounded=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max
function hostOrigin(v){
 if(typeof v!=='string'||!/^https?:\/\/[a-z0-9.-]+$/.test(v))return false
 try{aiDomain(new URL(v).hostname);return true}catch{return false}
}
function cleanHealth(r){
 if(!r||!exactTime(r.checkedAt)||!tlsStates.includes(r.tls)||!dnsStates.includes(r.a)||!dnsStates.includes(r.aaaa)||
 !bounded(r.aCount,0,24)||!bounded(r.aaaaCount,0,24)||
 (r.a!=='answer'&&r.aCount!==0)||(r.aaaa!=='answer'&&r.aaaaCount!==0)||
 (r.tls==='verified'?!bounded(r.daysRemaining,0,100000):r.daysRemaining!==null)||
 (r.headerPresence!==null&&(!Array.isArray(r.headerPresence)||r.headerPresence.length!==5||r.headerPresence.some(v=>typeof v!=='boolean'))))return null
 if(r.status===null){
  if(!stages.includes(r.failureStage)||[r.finalOrigin,r.toHeadersMs,r.redirects,r.headerPresence].some(v=>v!==null))return null
 }else if(!bounded(r.status,100,599)||!hostOrigin(r.finalOrigin)||!bounded(r.toHeadersMs,0,12000)||!bounded(r.redirects,0,5)||r.failureStage!==null)return null
 return Object.fromEntries(Object.keys(healthSchema.properties).map(k=>[k,r[k]]))
}
export function healthEvidence(r){
 const h=r.http,dns=r.dns
 return cleanHealth({checkedAt:r.checkedAt,status:h.httpStatus,
 finalOrigin:h.finalHost?(h.finalHttps?'https://':'http://')+h.finalHost:null,
 toHeadersMs:h.timeToHeadersMs,redirects:h.redirects,failureStage:h.failureStage,
 tls:r.tls.outcome,daysRemaining:r.tls.outcome==='verified'?r.tls.daysRemaining:null,
 a:dns[0].outcome,aaaa:dns[1].outcome,aCount:dns[0].records.length,aaaaCount:dns[1].records.length,
 headerPresence:r.fields??null})
}
export function sectionStates(sections){
 const h=sections.health
 const unknownDns=s=>['timeout','inconclusive'].includes(s)
 return {
 health:!h||h.status===null&&unknownDns(h.a)&&unknownDns(h.aaaa)&&['timeout','inconclusive'].includes(h.tls)?'inconclusive':h.status===null||h.headerPresence===null||unknownDns(h.a)||unknownDns(h.aaaa)||
 ['timeout','inconclusive','no_data','not_found','no_public_ipv4'].includes(h.tls)?'partial':
 h.status<200||h.status>=300||!h.finalOrigin.startsWith('https://')||h.tls!=='verified'||
 h.daysRemaining<14||!h.aCount&&!h.aaaaCount||h.headerPresence.some(v=>!v)?'review':'observed',
 ...Object.fromEntries(['seo','email','ai'].map(k=>[k,sections[k]?.result==='inconclusive'?'inconclusive':sections[k]?.verdict??'inconclusive']))
 }
}
export function auditSummary({domain,startedAt,checkedAt,elapsedMs,sections}){
 const states=Object.values(sectionStates(sections))
 const verdict=states.every(v=>v==='inconclusive')?'inconclusive':
 states.some(v=>v==='partial'||v==='inconclusive')?'partial':states.includes('review')?'review':'observed'
 return {version:1,domain,scope:'single_location_audit',startedAt,checkedAt,
 expiresAt:new Date(Date.parse(startedAt)+30000).toISOString(),elapsedMs,
 verdict,result:verdict==='inconclusive'?'inconclusive':'observed',
 nextAction:verdict==='inconclusive'||verdict==='partial'?'retry':verdict==='review'?'review':'none',sections}
}
// Reject stale, inconsistent or wrong-target envelopes; reconstruct only typed evidence.
export function verifiedAudit(row,domain,{partial=false}={}){
 try{
  domain=auditDomain(domain)
  if(row.version!==1||row.domain!==domain||row.scope!=='single_location_audit'||!exactTime(row.startedAt)||!exactTime(row.checkedAt)||
    !bounded(row.elapsedMs,0,12000)||Date.parse(row.checkedAt)<Date.parse(row.startedAt)||Date.parse(row.checkedAt)-Date.parse(row.startedAt)>12000||
    Date.parse(row.checkedAt)>Date.now()+5000||Date.now()>=Date.parse(row.startedAt)+30000)return null
  const input=row.sections,origin='https://'+domain
  const validators={health:cleanHealth,seo:r=>verifiedSeo(r,origin),email:r=>verifiedEmail(r,{domain,selector:null}),ai:r=>verifiedAi(r,origin)}
  const sections={}
  for(const [k,fn] of Object.entries(validators)){
   const data=input[k]
   if(data===null){sections[k]=null;continue}
   const clean=fn(data)
   if(!clean||Date.parse(clean.checkedAt)<Date.parse(row.startedAt)||Date.parse(clean.checkedAt)>Date.parse(row.checkedAt)){
    if(!partial)return null
    sections[k]=null
    continue
   }
   sections[k]=clean
  }
  const safe=auditSummary({...row,sections})
  return (partial||['expiresAt','verdict','result','nextAction'].every(k=>row[k]===safe[k]))?safe:null
 }catch{return null}
}
