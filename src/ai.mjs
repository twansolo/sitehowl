import {pinnedGet,target} from './check.mjs'
import {aiDomain,aiSummary,bots,files} from '../plugins/sitehowl/ai-report.mjs'
const cap=65536

// Match only the exact root path. Never extrapolate to a whole site.
export function rootRules(text){
  const groups=[]
  let group
  for(const raw of text.split(/\r\n?|\n/)){
    const line=raw.split('#')[0].trim()
    if(!line) continue
    const match=/^([a-z-]+)\s*:\s*(.*)$/i.exec(line)
    if(!match) return null
    const key=match[1].toLowerCase(),value=match[2].trim()
    if(key==='user-agent'){
      if(!/^([a-z_-]+|\*)$/i.test(value))return null
      if(!group||group.rules.length){
        group={agents:[],rules:[]}
        groups.push(group)
      }
      group.agents.push(value.toLowerCase())
    }else if(key==='allow'||key==='disallow'){
      if(!group)return null
      if(value&&!value.startsWith('/')&&!value.startsWith('*'))return null
      group.rules.push({value,key})
    }
  }
  return Object.fromEntries(bots.map(bot=>{
    const specific=groups.filter(g=>g.agents.includes(bot.toLowerCase()))
    const selected=specific.length?specific:groups.filter(g=>g.agents.includes('*'))
    const matches=selected.flatMap(g=>g.rules).filter(r=>r.value&&/^(?:\**\/\**|\*+)\$?$/.test(r.value)&&r.value!=='$')
    matches.sort((a,b)=>b.value.length-a.value.length||a.key.localeCompare(b.key))
    return [bot,matches[0]?.key??'no_matching_rule']
  }))
}

export function inspect(file,{status,body='',type=''}) {
  if(status===404||status===410)return {status,state:'absent'}
  if(status!==200||Buffer.byteLength(body)>cap||body.includes('\uFFFD'))return {status,state:'unknown'}
  const mime=type.split(';')[0].trim().toLowerCase()
  if(file==='robots.txt'){
    const rules=mime==='text/plain'?rootRules(body):null
    return rules?{status,state:'observed',rules}:{status,state:'unknown'}
  }
  if(file==='llms.txt'){
    const ok=['text/plain','text/markdown'].includes(mime)&&/^#\s+\S/.test(body.trimStart())
    return {status,state:ok?'heading_found':'unrecognized'}
  }
  try{
    if(!/^application\/(?:[\w.-]+\+)?json$/.test(mime))throw Error()
    const obj=JSON.parse(body)
    if(file==='openapi.json'&&/^3\./.test(obj.openapi)&&obj.paths&&typeof obj.paths==='object'&&!Array.isArray(obj.paths))
      return {status,state:'openapi_declared',mcpPost:!!obj.paths['/mcp']?.post&&typeof obj.paths['/mcp'].post==='object'&&!Array.isArray(obj.paths['/mcp'].post)}
    if(file==='.well-known/agent-card.json'&&typeof obj.name==='string'&&obj.name.trim()&&Array.isArray(obj.skills)&&obj.skills.length>0)
      return {status,state:'card_shape_found'}
  }catch{}
  return {status,state:'unrecognized'}
}

async function read(url,signal){
  return pinnedGet(url,signal,async res=>{
    const status=res.statusCode,type=res.headers['content-type']||''
    if(status!==200)return {status}
    if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')return {status}
    const chunks=[]
    let size=0
    for await(const chunk of res){
      size+=chunk.length
      if(size>cap)return {status}
      chunks.push(chunk)
    }
    return {status,type,body:Buffer.concat(chunks).toString('utf8')}
  })
}

export async function scan(domain,request=read){
  const start=performance.now()
  const origin=target(aiDomain(domain)).origin
  const signal=AbortSignal.timeout(7000)
  const results=await Promise.all(files.map(async file=>{
    try{
      const row=await Promise.race([
        request(new URL('/'+file,origin),signal),
        new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
      ])
      return [file,inspect(file,row)]
    }catch{return [file,{status:null,state:'unknown'}]}
  }))
  return aiSummary({origin,checkedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-start),files:Object.fromEntries(results)})
}

