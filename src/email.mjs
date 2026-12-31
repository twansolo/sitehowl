import {publicAnswer} from './domain.mjs'
import {emailInput,emailSummary} from '../plugins/sitehowl/email-report.mjs'

const normalize=s=>s.toLowerCase().replace(/\.$/,'')
function txt(data){
 // Join the character strings of one TXT RR only. Keep distinct records separate.
 if(!data.startsWith('"'))return data
 const chunks=data.match(/"(?:[^"\\]|\\.)*"/g)
 if(!chunks||chunks.join(' ')!==data)throw Error('unexpected TXT encoding')
 return chunks.map(s=>s.slice(1,-1)).join('')
}

async function lookup(name,kind,query,signal){
 try{
  const answer=await query(name,kind,signal)
  const type=kind==='MX'?15:16
  const question=answer.Question[0]
  if(answer.TC!==false||question.type!==type||normalize(question.name)!==name)throw Error()
  if(answer.Status===3)return {values:[]}
  if(answer.Status!==0)throw Error()
  const rows=answer.Answer??[]
  if(!Array.isArray(rows)||rows.length>256)throw Error()
  // Follow aliases only within this response, never issue additional queries.
  const seen=new Set()
  let owner=name
  while(true){
   if(seen.has(owner)||seen.size>12)throw Error()
   seen.add(owner)
   const same=rows.filter(r=>normalize(r.name)===owner)
   const alias=same.filter(r=>r.type===5)
   if(!alias.length){
    const values=same.filter(r=>r.type===type).map(r=>{
     if(typeof r.data!=='string')throw Error()
     return kind==='TXT'?txt(r.data):r.data
    })
    return {values}
   }
   if(alias.length!==1)throw Error()
   owner=normalize(alias[0].data)
  }
 }catch{return {error:signal.aborted?'timeout':'unavailable'}}
}
function mxState({error,values}){
 if(error)return {mx:error,mxCount:null}
 if(!values.length)return {mx:'missing',mxCount:0}
 if(values.length===1&&/^0\s+\.$/.test(values[0]))return {mx:'null_mx',mxCount:0}
 if(values.some(v=>!/^\d{1,5}\s+[a-z0-9][a-z0-9.-]*\.?$/i.test(v)||parseInt(v,10)>65535))return {mx:'malformed',mxCount:null}
 return {mx:'published',mxCount:values.length}
}
function spfState({error,values}){
 const rows=values?.filter(v=>/^v=spf1(?: |$)/i.test(v))||[]
 const spf=error||(rows.length===0?'missing':rows.length>1?'multiple':'published')
 const all=rows.length===1&&rows[0].split(/ +/).find(s=>/^[+?~-]?all$/i.test(s))
 return {spf,spfAll:spf!=='published'?'unknown':all?all.toLowerCase()==='all'?'+all':all.toLowerCase():'not_seen'}
}
function tags({error,values},kind){
 if(error)return error
 const dmarc=kind==='dmarc'
 const rows=values.filter(v=>dmarc?/^v\s*=\s*DMARC1\s*(?:;|$)/i.test(v):
   /^\s*v\s*=\s*DKIM1\s*(?:;|$)/i.test(v)||(!/^\s*v\s*=/i.test(v)&&/(?:^|;)\s*p\s*=/i.test(v)))
 if(rows.length!==1)return rows.length?'multiple':'missing'
 const policy=rows[0].split(';').filter(t=>/^\s*p\s*=/i.test(t))
 if(policy.length!==1)return 'malformed'
 const value=policy[0].split(/=(.*)/s)[1].trim()
 if(dmarc)return /^(none|quarantine|reject)$/i.test(value)?value.toLowerCase():'malformed'
 if(!value)return 'revoked'
 return /^[a-zA-Z0-9+/\s]+={0,2}$/.test(value)?'key_present':'malformed'
}
export async function email(domain,selector,{query=publicAnswer,signal}={}){
 const input=emailInput(domain,selector),host=input.domain
 const start=performance.now()
 const timeout=AbortSignal.timeout(5000)
 const stop=signal?AbortSignal.any([timeout,signal]):timeout
 const ask=(name,kind='TXT')=>lookup(name,kind,query,stop)
 const [mx,spf,dmarc,dkim]=await Promise.all([
  ask(host,'MX'),ask(host),ask('_dmarc.'+host),
  input.selector?ask(input.selector+'._domainkey.'+host):null
 ])
 return emailSummary({...input,...mxState(mx),...spfState(spf),dmarc:tags(dmarc,'dmarc'),
  dkim:dkim?tags(dkim,'dkim'):'not_checked',elapsedMs:Math.round(performance.now()-start),checkedAt:new Date().toISOString()})
}
