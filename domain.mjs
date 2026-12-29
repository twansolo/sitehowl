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
