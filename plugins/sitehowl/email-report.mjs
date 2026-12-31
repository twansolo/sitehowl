// Shared by the CLI, hosted service and standalone MCP adapter.
const labels = value => value.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s))
export function emailInput(domain,selector){
 if(typeof domain!=='string'||domain.length>246||!labels(domain)||!/[.][a-z]{2,63}$/i.test(domain)||
   /\.(localhost|local|internal|invalid|test|example|onion|arpa|lan|home|corp|alt)$/i.test(domain))throw Error('invalid')
 if(selector!==undefined&&(typeof selector!=='string'||selector.length+domain.length+12>253||!labels(selector)))throw Error('invalid')
 return {domain:domain.toLowerCase(),selector:selector?.toLowerCase()??null}
}
export const emailInputSchema={type:'object',additionalProperties:false,required:['domain'],properties:{
 domain:{type:'string',maxLength:246,description:'One authorized public mail domain, without an address, URL or path.'},
 selector:{type:'string',maxLength:241,description:'Optional known DKIM selector from the s= field. Never guess or enumerate.'}
}}
const enumeration=(...values)=>({type:'string',enum:values})
const record=(...values)=>enumeration(...values,'missing','unavailable','timeout','malformed')
const properties={
 version:{type:'integer',enum:[1]},domain:emailInputSchema.properties.domain,
 selector:{type:['string','null']},scope:enumeration('exact_domain'),resolver:enumeration('Google Public DNS'),
 checkedAt:{type:'string',format:'date-time'},expiresAt:{type:'string',format:'date-time'},
 elapsedMs:{type:'integer',minimum:0},queries:{type:'integer',enum:[3,4]},
 mx:record('published','null_mx'),mxCount:{type:['integer','null'],minimum:0,maximum:256},
 spf:record('published','multiple'),spfAll:enumeration('-all','~all','?all','+all','not_seen','unknown'),
 dmarc:record('none','quarantine','reject','multiple'),
 dkim:record('key_present','revoked','multiple','not_checked'),
 verdict:enumeration('observed','partial','review','inconclusive'),
 result:enumeration('observed','inconclusive'),nextAction:{type:'string'}
}
export const emailSchema={type:'object',properties,required:Object.keys(properties),additionalProperties:false}
export const emailAdvice={
 retry:'Repeat the incomplete lookup later. A resolver failure leaves the record unknown.',
 mx:'Review the MX settings with the receiving provider. A null MX explicitly declines inbound mail.',
 spf:'Check the domain’s SPF record with the sending provider.',
 dmarc:'Review the exact domain’s DMARC record and any policy inherited from its parent.',
 dkim:'Confirm the selector and published record with the signing provider.',
 none:'Check a delivered message’s authentication results to verify actual mail.'
}
export function emailSummary({domain,selector,mx,mxCount,spf,spfAll,dmarc,dkim,elapsedMs,checkedAt}){
 const records=[mx,spf,dmarc,...(selector?[dkim]:[])]
 const unknown=records.filter(v=>['timeout','unavailable'].includes(v)).length
 const nextAction=unknown?'retry':mx!=='published'?'mx':spf!=='published'||spfAll==='+all'?'spf':
   !['none','reject','quarantine'].includes(dmarc)?'dmarc':selector&&dkim!=='key_present'?'dkim':'none'
 const verdict=unknown===records.length?'inconclusive':unknown?'partial':nextAction==='none'?'observed':'review'
 return {version:1,domain,selector,scope:'exact_domain',resolver:'Google Public DNS',queries:records.length,
   mx,mxCount,spf,spfAll,dmarc,dkim,elapsedMs,checkedAt,expiresAt:new Date(Date.parse(checkedAt)+30000).toISOString(),
   verdict,result:verdict==='inconclusive'?'inconclusive':'observed',nextAction}
}
export function verifiedEmail(row,input){
 if(row?.version!==1||row.domain!==input.domain||row.selector!==input.selector||
   (row.dkim==='not_checked')!==(input.selector===null))return null
 for(const k of ['mx','spf','spfAll','dmarc','dkim'])if(!properties[k].enum.includes(row[k]))return null
 const age=Date.now()-Date.parse(row.checkedAt)
 if(!Number.isFinite(age)||age< -5000||age>=30000||new Date(row.checkedAt).toISOString()!==row.checkedAt||
   !Number.isSafeInteger(row.elapsedMs)||row.elapsedMs<0||
   (row.mxCount!==null&&(!Number.isInteger(row.mxCount)||row.mxCount<0||row.mxCount>256)))return null
 return emailSummary(row)
}
