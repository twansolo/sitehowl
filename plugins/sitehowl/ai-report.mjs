export const bots=['OAI-SearchBot','GPTBot','ClaudeBot']
export const files=['robots.txt','llms.txt','openapi.json','.well-known/agent-card.json']
export function aiDomain(value){
  if(typeof value!=='string'||value.length>253||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value)||
    /\.(localhost|local|internal|invalid|test|example|onion|arpa|lan|home|corp|alt)$/i.test(value))throw Error('invalid')
  return value.toLowerCase()
}
export const aiAdvice={
 retry:'Retry incomplete lookups later. Check the exact HTTPS host and any redirect.',
 policy:'Compare the homepage rules with your intended crawler policy.',
 review:'Check the file format and content type at the reported path.',
 none:'Compare the findings with your intended crawler and discovery settings.'
}
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const choice=(...values)=>({type:'string',enum:values})
const states=['observed','heading_found','openapi_declared','card_shape_found']
const rules=['allow','disallow','no_matching_rule']
const map=(keys,fn)=>Object.fromEntries(keys.map((key,i)=>[key,fn(key,i)]))
export const aiInputSchema=object({domain:{type:'string',maxLength:253,description:'One authorized public hostname, no URL or path.'}})
const status={type:['integer','null'],minimum:100,maximum:599}
export const aiSchema=object({
 version:{type:'integer',enum:[1]},origin:{type:'string'},scope:choice('https_root_single_probe'),
 checkedAt:{type:'string',format:'date-time'},expiresAt:{type:'string',format:'date-time'},
 elapsedMs:{type:'integer',minimum:0},result:choice('observed','inconclusive'),
 verdict:choice('observed','partial','inconclusive','review'),nextAction:choice(...Object.keys(aiAdvice)),
 files:object(map(files,(key,i)=>({oneOf:[
   object({status,state:choice('absent','unknown','unrecognized')}),
   object({status:{type:'integer',enum:[200]},state:choice(states[i]),
    ...(i===0?{rules:object(map(bots,()=>choice(...rules)))}:i===2?{mcpPost:{type:'boolean'}}:{})})
 ]})))
})
export function aiSummary({origin,checkedAt,elapsedMs,files:rows}){
 const list=Object.values(rows)
 const unknown=list.filter(r=>r.state==='unknown').length
 const denied=Object.values(rows['robots.txt'].rules||{}).includes('disallow')
 const nextAction=unknown?'retry':denied?'policy':list.some(r=>r.state==='unrecognized')?'review':'none'
 const verdict=unknown===4?'inconclusive':unknown?'partial':nextAction==='none'?'observed':'review'
 return {version:1,origin,scope:'https_root_single_probe',checkedAt,
  expiresAt:new Date(Date.parse(checkedAt)+30000).toISOString(),elapsedMs,files:rows,
  result:unknown===4?'inconclusive':'observed',verdict,nextAction}
}
// Rebuild only bounded, typed evidence. Never forward arbitrary response text.
export function verifiedAi(row,origin){
 try{
  const age=Date.now()-Date.parse(row.checkedAt)
  if(row.version!==1||row.origin!==origin||row.scope!=='https_root_single_probe'||
    !Number.isSafeInteger(row.elapsedMs)||row.elapsedMs<0||!Number.isFinite(age)||age< -5000||age>=30000||
    new Date(row.checkedAt).toISOString()!==row.checkedAt)return null
  const clean=map(files,(key,i)=>{
   const r=row.files[key],{status,state}=r
   if(status!==null&&(!Number.isInteger(status)||status<100||status>599))throw Error()
   if(status===404||status===410){if(state!=='absent')throw Error()}
   else if(state!=='unknown'){
    if(status!==200||![states[i],'unrecognized'].includes(state))throw Error()
    if(i===0&&state===states[i])return {status,state,rules:map(bots,b=>{
      if(!rules.includes(r.rules[b]))throw Error()
      return r.rules[b]
    })}
    if(i===2&&state===states[i]){
     if(typeof r.mcpPost!=='boolean')throw Error()
     return {status,state,mcpPost:r.mcpPost}
    }
   }
   return {status,state}
  })
  const safe=aiSummary({...row,files:clean})
  return ['expiresAt','verdict','result','nextAction'].every(k=>row[k]===safe[k])?safe:null
 }catch{return null}
}
