// Shared data contract. No network calls or user-authored text.
const choices=(...values)=>({enum:values,type:values.includes(null)?['string','null']:'string'})
const number=(maximum=1000000,minimum=0)=>({type:['integer','null'],minimum,maximum})
const origin={type:['string','null'],pattern:'^https?://[a-z0-9.-]+$'}
const status=number(599,100)
const stage=choices(null,'dns','tls','timeout','connection','redirect','rejected','skipped')
const fields={
  origin,finalOrigin:origin,status,redirects:number(5),failureStage:stage,
  titleChars:number(),descriptionChars:number(),canonical:choices('unknown','self','other_page','other_origin','missing','multiple','invalid'),
  indexing:choices('unknown','noindex_header','noindex_meta','not_seen'),
  robotsStatus:status,robotsStage:stage,robots:choices('unknown','root_disallow','read'),
  sitemapDeclared:{type:['boolean','null']},sitemapStatus:status,sitemapStage:stage,
  sitemap:choices('unknown','urlset','sitemapindex','unrecognized'),elapsedMs:number(),
  checkedAt:{type:'string',format:'date-time'}
}

export function seoSummary(data){
  const partial=data.titleChars===null||data.robots==='unknown'||data.sitemap==='unknown'
  const nextAction=data.status===429?'wait':!data.status||data.status<200||data.status>=300?'check_access':
    data.indexing.startsWith('noindex')?'review_noindex':data.robots==='root_disallow'?'review_robots':
    data.titleChars===null?'check_html':!data.titleChars?'add_title':!data.descriptionChars?'add_description':
    data.canonical!=='self'?'review_canonical':data.robots==='unknown'?'check_robots':
    !['urlset','sitemapindex'].includes(data.sitemap)?'check_sitemap':'none'
  return {...data,version:1,scope:'single_probe',nextAction,verdict:partial?'partial':nextAction==='none'?'observed':'review',
    result:data.status===null?'inconclusive':'observed',expiresAt:new Date(Date.parse(data.checkedAt)+30000).toISOString()}
}

const properties={...fields,version:{type:'integer',enum:[1]},scope:choices('single_probe'),
  nextAction:{type:'string'},verdict:choices('partial','review','observed'),result:choices('observed','inconclusive'),
  expiresAt:{type:'string',format:'date-time'}}
export const seoSchema={type:'object',properties,required:Object.keys(properties),additionalProperties:false}

// Reconstruct the report from typed measurements. Discard any extra upstream strings.
export function verifiedSeo(row,expected){
  if(row?.version!==1||row.origin!==expected||typeof row.checkedAt!=='string')return null
  const age=Date.now()-Date.parse(row.checkedAt)
  if(!Number.isFinite(age)||age< -5000||age>=30000||new Date(row.checkedAt).toISOString()!==row.checkedAt)return null
  const clean={}
  for(const [key,rule] of Object.entries(fields)){
    const v=row[key]
    if(rule.enum){if(!rule.enum.includes(v))return null}
    else if(v!==null&&rule.minimum!==undefined){
      if(!Number.isSafeInteger(v)||v<rule.minimum||v>rule.maximum)return null
    }else if(v!==null&&rule.pattern){
      if(typeof v!=='string'||v.length>265||!new RegExp(rule.pattern).test(v))return null
    }else if(rule===fields.sitemapDeclared&&v!==null&&typeof v!=='boolean')return null
    clean[key]=v
  }
  if((clean.status===null)!==(clean.failureStage!==null)||clean.elapsedMs===null)return null
  return seoSummary(clean)
}

export const advice={
  wait:'The page limited this request. Wait before retrying.',
  check_access:'Confirm the page is reachable from another network.',
  review_noindex:'Check whether the observed noindex directive is intentional.',
  review_robots:'Review the wildcard Disallow / rule and any exceptions.',
  check_html:'Check the page type and the initial HTML head.',
  add_title:'Add a descriptive title to the HTML head.',
  add_description:'Add a page description to the HTML head.',
  review_canonical:'Compare the canonical link with the intended public URL.',
  check_robots:'Check the robots.txt response on the final host.',
  check_sitemap:'Check the sitemap location and its XML root.',
  none:'Use a search engine’s URL inspection tool to confirm indexing.'
}
