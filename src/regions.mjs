// Pure decision logic. A network is an operator-verified failure domain, not a region.
const labels=['responding','regional_difference','multi_region_failure','widespread_outage','inconclusive']
const stages=['dns','tls','timeout','connection','probe','rejected','redirect']
const object=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)})
const number={type:'integer',minimum:0}
const label={type:'string',pattern:'^[a-z0-9_-]{1,40}$'}
export const regionalSchema=object({
 schemaVersion:{const:'1.0.0'},scope:{const:'regional_comparison'},
 origin:{type:'string',pattern:'^https?://[a-z0-9.-]+$'},verdict:{enum:labels},
 attempted:number,usable:number,responding:number,failed:number,agreeing:number,
 networks:number,expiresAt:{type:['string','null'],format:'date-time'},
 observations:{type:'array',items:object({
  region:label,network:label,observedAt:{type:'string',format:'date-time'},
  httpStatus:{type:['integer','null'],minimum:100,maximum:599},
  timeToHeadersMs:{type:['integer','null'],minimum:0},
  failureStage:{enum:[null,...stages]},controlPassed:{type:['boolean','null']},
  outcome:{enum:['responding','failed','inconclusive']}
 })}
})

export function compareRegions(origin,samples,now=Date.now()){
 const url=new URL(origin)
 if(url.origin!==origin||!['http:','https:'].includes(url.protocol)||url.port)
  throw Error('Expected a normalized HTTP origin')
 const regions=new Set(),networks=new Set()
 let responding=0,failed=0,expires=Infinity
 const observations=samples.map(r=>{
  if(r.origin!==origin||![r.region,r.network].every(v=>typeof v==='string'&&/^[a-z0-9_-]{1,40}$/.test(v))||
    regions.has(r.region)||!Number.isSafeInteger(r.at)||r.at<0||r.at>8640000000000000)
   throw Error('Invalid or duplicate sample')
  regions.add(r.region)
  const http=Number.isInteger(r.status)&&r.status>=100&&r.status<=599
  const valid=http&&Number.isSafeInteger(r.ms)&&r.ms>=0&&r.stage==null
  const stage=valid?null:!http&&r.status==null&&stages.includes(r.stage)?r.stage:'probe'
  const ok=valid&&r.status>=200&&r.status<300
  const bad=(valid&&r.status>=500)||['dns','tls','connection','timeout'].includes(stage)
  const expiry=r.at+(ok?30000:15000)
  let outcome='inconclusive'
  if(r.at<=now&&now<expiry){
   if(ok){responding++;outcome='responding'}
   else if(bad&&r.controlPassed===true){failed++;outcome='failed'}
  }
  if(outcome!=='inconclusive'){networks.add(r.network);expires=Math.min(expires,expiry)}
  return {region:r.region,network:r.network,observedAt:new Date(r.at).toISOString(),
   httpStatus:valid?r.status:null,timeToHeadersMs:valid?r.ms:null,failureStage:stage,
   controlPassed:typeof r.controlPassed==='boolean'?r.controlPassed:null,outcome}
 })
 const usable=responding+failed,attempted=samples.length
 let verdict='inconclusive'
 if(responding&&failed)verdict='regional_difference'
 else if(usable===attempted&&usable>=3){
  if(responding===attempted)verdict='responding'
  if(failed===attempted)verdict=networks.size>=2?'widespread_outage':'multi_region_failure'
 }
 return {schemaVersion:'1.0.0',scope:'regional_comparison',origin,verdict,attempted,usable,
  responding,failed,agreeing:Math.max(responding,failed),networks:networks.size,
  expiresAt:Number.isFinite(expires)?new Date(expires).toISOString():null,observations}
}
