// One DNS answer set or one authenticated TLS handshake. No HTTP requests.
import {Resolver} from 'node:dns/promises'
import {connect} from 'node:tls'
import ipaddr from 'ipaddr.js'
import {target,publicIPv4} from './check.mjs'

export const recordTypes=Object.freeze(['A','AAAA','CNAME','MX','NS','TXT'])
export function domainName(input){
  const host=target(input).hostname
  if(host.length>253||host.split('.').some(s=>s.length>63||s.startsWith('-')||s.endsWith('-'))||
    /\.(localhost|local|internal|invalid|test|example|onion|arpa|lan|home|corp|alt)$/.test(host))throw Error('invalid')
  return host
}
function clean(value){
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ')
}
function format(type,rows){
  let omitted=0
  const records=[]
  for(const row of rows){
    const value=type==='MX'?row.priority+' '+(row.exchange||'.'):type==='TXT'?row.join(''):row
    if(records.length>=24||String(value).length>1024||
      type==='A'&&!publicIPv4(row)||type==='AAAA'&&ipaddr.parse(row).range()!=='unicast'){
      omitted++
      continue
    }
    records.push(clean(value))
  }
  return {records,omitted}
}
function handshake(host,address,signal){
  return new Promise((resolve,reject)=>{
    const socket=connect({host:address,port:443,family:4,servername:host,rejectUnauthorized:true,signal})
    socket.once('error',reject)
    socket.once('secureConnect',()=>{
      try{
        if(!socket.authorized)throw Error('unverified')
        const leaf=socket.getPeerCertificate(true)
        const chain=[]
        let cert=leaf
        while(cert&&chain.length<10&&!chain.includes(cert)){
          chain.push(cert)
          cert=cert.issuerCertificate
        }
        const name=dn=>clean(dn?.CN||dn?.O||'Unnamed').slice(0,180)
        resolve({protocol:socket.getProtocol(),issuer:name(leaf.issuer),
          validFrom:new Date(leaf.valid_from).toISOString(),validTo:new Date(leaf.valid_to).toISOString(),
          chain:chain.map(c=>name(c.subject))})
      }catch(error){reject(error)}
      finally{socket.destroy()}
    })
  })
}
function failure(code){
  if(['ETIMEOUT','ETIMEDOUT','ABORT_ERR','ECANCELLED'].includes(code))return 'timeout'
  if(code==='CERT_HAS_EXPIRED')return 'expired'
  if(code==='CERT_NOT_YET_VALID')return 'not_yet_valid'
  if(code==='ERR_TLS_CERT_ALTNAME_INVALID')return 'hostname_mismatch'
  if(['UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','CERT_UNTRUSTED','UNABLE_TO_GET_ISSUER_CERT'].includes(code))return 'untrusted'
  return 'inconclusive'
}
export async function inspectDomain(input,kind,{resolver=new Resolver({timeout:2500,tries:1}),tls=handshake,region='unknown',signal,clock=Date.now}={}){
  const host=domainName(input)
  if(kind!=='TLS'&&!recordTypes.includes(kind))throw Error('invalid')
  const start=performance.now()
  const stop=AbortSignal.timeout(8000)
  const abort=signal?AbortSignal.any([signal,stop]):stop
  const cancel=()=>resolver.cancel()
  abort.addEventListener('abort',cancel,{once:true})
  const output=(outcome,details={})=>({version:1,host,kind,region,scope:'single_location',
    observedAt:new Date(clock()).toISOString(),elapsedMs:Math.round(performance.now()-start),outcome,...details})
  let stage='dns'
  try{
    abort.throwIfAborted()
    const rows=await resolver.resolve(host+'.',kind==='TLS'?'A':kind)
    abort.throwIfAborted()
    if(!rows.length)return output('no_data',{stage})
    if(kind!=='TLS')return output('answer',format(kind,rows))
    const address=rows.find(publicIPv4)
    if(!address)return output('no_public_ipv4',{stage})
    stage='tls'
    const result=await tls(host,address,abort)
    abort.throwIfAborted()
    return output('verified',{...result,daysRemaining:Math.max(0,Math.floor((Date.parse(result.validTo)-clock())/86400000))})
  }catch(error){
    if(abort.aborted)return output('timeout',{stage})
    if(stage==='dns'&&['ENOTFOUND','ENODATA'].includes(error.code))return output(error.code==='ENODATA'?'no_data':'not_found',{stage})
    return output(failure(error.code),{stage})
  }finally{
    abort.removeEventListener('abort',cancel)
  }
}

// Cache lifetimes for every supported type, including zero. No target URL fetch.
const codes={A:1,AAAA:28,CNAME:5,MX:15,NS:2,TXT:16}
const normalize=name=>name.toLowerCase().replace(/\.$/,'')
export async function publicAnswer(host,kind,signal){
  const {get}=await import('node:https')
  return new Promise((resolve,reject)=>{
    const url='https://dns.google/resolve?name='+encodeURIComponent(host)+'&type='+kind+'&edns_client_subnet=0.0.0.0/0'
    get(url,{signal},async res=>{
      try{
        if(res.statusCode!==200)throw Error()
        const parts=[]
        let size=0
        for await(const chunk of res){
          size+=chunk.length
          if(size>65536)throw Error()
          parts.push(chunk)
        }
        resolve(JSON.parse(Buffer.concat(parts).toString()))
      }catch(e){res.destroy();reject(e)}
    }).on('error',reject)
  })
}

export async function dnsSnapshot(input,kind,{query=publicAnswer,signal,region='unknown'}={}){
  const host=domainName(input)
  if(!recordTypes.includes(kind))throw Error('invalid')
  const start=performance.now()
  const timeout=AbortSignal.timeout(5000)
  const stop=signal?AbortSignal.any([signal,timeout]):timeout
  const result=(outcome,records=[],omitted=0)=>({version:1,host,kind,region,outcome,records,omitted,
    observedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-start)})
  try{
    stop.throwIfAborted()
    const answer=await query(host,kind,stop)
    stop.throwIfAborted()
    const question=answer.Question[0]
    if(answer.TC!==false||question.type!==codes[kind]||normalize(question.name)!==host)throw Error()
    if(answer.Status===3)return result('not_found')
    if(answer.Status!==0)throw Error()
    const rows=(answer.Answer??[]).filter(r=>r.type===codes[kind])
    if(!rows.length)return result('no_data')
    const records=[]
    let omitted=0
    for(const {data,TTL,name} of rows){
      if(!Number.isSafeInteger(TTL)||TTL<0||typeof data!=='string'||name.length>254)throw Error()
      if(records.length>=24||data.length>1024||kind==='A'&&!publicIPv4(data)||
        kind==='AAAA'&&(!data.includes(':')||ipaddr.parse(data).range()!=='unicast')){
        omitted++
        continue
      }
      records.push({owner:clean(normalize(name)),value:clean(data),ttl:TTL})
    }
    return result('answer',records,omitted)
  }catch{return result(stop.aborted?'timeout':'inconclusive')}
}

// Compare equivalent observations only. TTL differences and answer order are immaterial.
export function dnsAgreement(samples){
  if(samples.length!==3||new Set(samples.map(s=>s.region)).size!==3||
    samples.some(s=>s.host!==samples[0].host||s.kind!==samples[0].kind||s.omitted||
      !['answer','no_data','not_found'].includes(s.outcome)||
      s.outcome==='answer'&&!s.records?.length))return 'incomplete'
  const keys=samples.map(s=>JSON.stringify([s.outcome,s.records.map(r=>
    JSON.stringify([r.owner,s.kind==='TXT'?r.value:r.value.toLowerCase()])).sort()]))
  if(new Set(keys).size!==1)return 'different'
  return samples[0].outcome==='answer'?'match':'absent'
}

export function healthPoints(http,tls,dns){
  const hasAddress=dns.some(s=>['A','AAAA'].includes(s.kind)&&s.records.length)
  const knownAddress=hasAddress||dns.filter(s=>['A','AAAA'].includes(s.kind)&&['no_data','not_found'].includes(s.outcome)).length===2
  const verified=tls.outcome==='verified'
  const rejected=['expired','not_yet_valid','untrusted','hostname_mismatch'].includes(tls.outcome)
  const parts=[
    ['Homepage',35,http&&![401,403,429].includes(http.status)?(http.status>=200&&http.status<300?35:0):null],
    ['Certificate',25,verified?(tls.daysRemaining>=14?25:15):rejected?0:null],
    ['DNS address',15,knownAddress?(hasAddress?15:0):null],
    ['HTTPS route',15,http?(http.https?(http.redirects<=1?15:8):0):null],
    ['Header presence',10,http?.fields?.length===5?http.fields.filter(Boolean).length*2:null]
  ]
  return {parts,score:parts.some(p=>p[2]===null)?null:parts.reduce((n,p)=>n+p[2],0)}
}
