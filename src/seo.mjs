import { Parser } from 'htmlparser2'
import { pinnedGet, target } from './check.mjs'
import { diagnosticFailure } from './diagnose.mjs'
import { seoSummary } from '../plugins/sitehowl/seo-report.mjs'

const redirect = new Set([301,302,303,307,308])
const ok = status => status >= 200 && status < 300
const limits = {page:131072,robots:65536,sitemap:65536}

async function read(url,signal,kind) {
  return pinnedGet(url,signal,async res=>{
    const status=res.statusCode
    const row={status,location:res.headers.location,type:res.headers['content-type']||'',
      header:res.headers['x-robots-tag']||'',body:'',truncated:false}
    if(!ok(status))return row
    if(res.headers['content-encoding'] && res.headers['content-encoding']!=='identity')return {...row,unreadable:true}
    let left=limits[kind]
    const chunks=[]
    try {
      for await(const chunk of res){
        chunks.push(chunk.subarray(0,left))
        left-=chunk.length
        if(left<0){row.truncated=true;break}
      }
      row.body=Buffer.concat(chunks).toString('utf8')
    }catch{row.unreadable=true}
    return row
  })
}

async function resource(url,kind,signal,request) {
  const seen=new Set()
  for(let i=0;i<=5;i++){
    signal.throwIfAborted()
    url.hash=''
    if(seen.has(url.href))throw Error('redirect')
    seen.add(url.href)
    const row=await request(url,signal,kind)
    if(!redirect.has(row.status)||!row.location)return {...row,url,redirects:i}
    url=target(row.location,url)
  }
  throw Error('redirect')
}

const hasNoindex = text => /(?:^|[,\s])(?:noindex|none)(?:$|[,\s])/i.test(text)
function metadata(page) {
  const {body,url,header=''}=page
  const out={titleChars:null,descriptionChars:null,canonical:'unknown',indexing:'unknown'}
  if(!ok(page.status))return out
  if(hasNoindex(header))out.indexing='noindex_header'
  if(page.unreadable||!/^text\/html(?:\s*;|$)/i.test(page.type))return out
  let title='',description='',base,done=false,inTitle=false,ignored=0,noindex=false
  const links=[]
  new Parser({
    onopentag(name,a){
      if(name==='template'||name==='noscript')ignored++
      if(ignored||done)return
      if(name==='body'){done=true;return}
      if(name==='title')inTitle=true
      if(name==='base'&&a.href&&base===undefined)base=a.href
      if(name==='link'&&a.rel?.toLowerCase().split(/\s+/).includes('canonical'))links.push(a.href?.trim())
      if(name==='meta'){
        const key=a.name?.trim().toLowerCase()
        if(key==='description'&&!description)description=a.content?.trim()||''
        if(key==='robots'&&hasNoindex(a.content||''))noindex=true
      }
    },
    ontext(t){if(inTitle&&!ignored&&!done)title+=t},
    onclosetag(name,implied){
      if(name==='template'||name==='noscript')ignored--
      if(!ignored&&name==='head'&&!implied)done=true
      if(name==='title')inTitle=false
    }
  }).end(body)
  if(noindex&&out.indexing==='unknown')out.indexing='noindex_meta'
  if((page.truncated&&!done)||!body.trim())return out
  out.titleChars=Array.from(title.trim()).length
  out.descriptionChars=Array.from(description).length
  if(out.indexing==='unknown')out.indexing='not_seen'
  out.canonical=links.length>1?'multiple':links.length===0?'missing':'invalid'
  if(links.length===1&&links[0]){
    try{
      const link=target(links[0],base?new URL(base,url):url)
      link.hash=''
      out.canonical=link.href===url.href?'self':link.origin===url.origin?'other_page':'other_origin'
    }catch{/* No raw URLs in the report. */}
  }
  return out
}

function robots(row){
  if(!ok(row.status)||row.unreadable||/^\s*</.test(row.body))return {robots:'unknown',sitemapDeclared:null}
  let wildcard=false,rules=false,root=false,declared=false
  for(const line of row.body.split(/[\r\n]/)){
    const clean=line.split('#',1)[0].trim()
    const colon=clean.indexOf(':')
    if(colon<0)continue
    const key=clean.slice(0,colon).trim().toLowerCase(), value=clean.slice(colon+1).trim()
    if(key==='sitemap'&&/^https?:\/\//i.test(value))declared=true
    if(key==='user-agent'){
      if(rules)wildcard=false
      rules=false
      wildcard ||= value==='*'
    }
    if(key==='allow'||key==='disallow'){
      rules=true
      if(wildcard&&key==='disallow'&&value==='/')root=true
    }
  }
  return {robots:root?'root_disallow':row.truncated?'unknown':'read',
    sitemapDeclared:declared?true:row.truncated?null:false}
}

function sitemap(row){
  if(!ok(row.status)||row.unreadable)return 'unknown'
  let root
  new Parser({onopentag(name){root??=name.split(':').at(-1)}},{xmlMode:true}).end(row.body)
  return ['urlset','sitemapindex'].includes(root)?root:row.truncated&&!root?'unknown':'unrecognized'
}

export async function seo(input,request=read){
  const start=performance.now(),url=target(input)
  const signal=AbortSignal.timeout(10000)
  const deadline=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}))
  const get=async (u,kind)=>{
    try{return await Promise.race([resource(u,kind,signal,request),deadline])}
    catch(e){return {status:null,stage:diagnosticFailure(url.origin,e).failureStage}}
  }
  const page=await get(url,'page')
  const skipped={status:null,stage:'skipped'}
  // Avoid extra traffic after denial, throttling or a failed page.
  const [txt,xml]=ok(page.status)?await Promise.all([
    get(new URL('/robots.txt',page.url),'robots'),get(new URL('/sitemap.xml',page.url),'sitemap')
  ]):[skipped,skipped]
  return seoSummary({origin:url.origin,finalOrigin:page.url?.origin??null,redirects:page.redirects??null,
    status:page.status,failureStage:page.stage??null,...metadata(page),
    robotsStatus:txt.status,robotsStage:txt.stage??null,...robots(txt),
    sitemapStatus:xml.status,sitemapStage:xml.stage??null,sitemap:sitemap(xml),
    elapsedMs:Math.round(performance.now()-start),checkedAt:new Date().toISOString()})
}
