// Portable across Node, MCP stdio and the hosted Worker. No network access.
const outcomes = ['responding','restricted','throttled','http_error','redirect','inconclusive']
const failures = {
  invalid_input: 'Use a permitted public address.',
  rejected: 'Address or redirect rejected.',
  dns: 'DNS lookup failed.',
  tls: 'Secure connection failed.',
  timeout: 'The check timed out.',
  connection: 'Connection failed.',
  redirect: 'Redirect loop or limit reached.',
  agent_access: 'SiteHowl requires an approved agent key.',
  agent_limit: 'SiteHowl rate limit reached.',
  service: 'SiteHowl unavailable.',
  malformed: 'Invalid probe response.',
  stale: 'Observation expired or time invalid.',
}
const nullable = (type, constraints={}) => ({type:[type,'null'],...constraints})
const properties = {
  schemaVersion:{type:'string',enum:['1.0.0']},
  origin:nullable('string',{pattern:'^https?://[a-z0-9.-]+$'}),
  source:{type:'string',enum:['SiteHowl single observation','SiteHowl local checker']},
  scope:{type:'string',enum:['single_probe']},
  probeRegion:{type:'null'},
  checkedAt:{type:'string',format:'date-time'},
  timestampBasis:{type:'string',enum:['local_completion','adapter_receipt','api_response_date']},
  observedAt:nullable('string',{format:'date-time'}),
  expiresAt:nullable('string',{format:'date-time'}),
  freshness:{type:'string',enum:['fresh','unknown','stale']},
  verdict:{type:'string',enum:outcomes},
  finalHost:nullable('string',{pattern:'^[a-z0-9.-]+$'}),
  httpStatus:nullable('integer',{minimum:100,maximum:599}),
  successful:nullable('boolean'),
  redirects:nullable('integer',{minimum:0,maximum:5}),
  finalHttps:nullable('boolean'),
  timeToHeadersMs:nullable('integer',{minimum:0}),
  failureStage:nullable('string',{enum:[null,...Object.keys(failures)]}),
  retryAfterSeconds:nullable('integer',{minimum:0}),
  nextAction:{type:'string',enum:['none','verify_independently','respect_access','wait','check_configuration']},
  result:{type:'string',enum:['observed','inconclusive']},
  reason:nullable('string'),
}
export const diagnosticSchema = {
  type:'object', properties, required:Object.keys(properties), additionalProperties:false,
}

export function diagnostic({origin=null,local=false,data,stage=null,retry=null,responseDate=null,now=Date.now()}) {
  const checkedAt = new Date(now).toISOString()
  const stamp=Date.parse(responseDate)
  const observedAt = local && data ? checkedAt :
    data && Number.isFinite(stamp) ? new Date(stamp).toISOString() : null
  const time=Date.parse(observedAt)
  const stale=observedAt && (time>now || now-time>=30000)
  if(stale) stage='stale'
  const base = {
    schemaVersion:'1.0.0',origin,scope:'single_probe',probeRegion:null,checkedAt,
    source:local?'SiteHowl local checker':'SiteHowl single observation',
    timestampBasis:local?'local_completion':observedAt?'api_response_date':'adapter_receipt', observedAt,
    expiresAt:observedAt?new Date(time+30000).toISOString():null,
    freshness:stale?'stale':observedAt?'fresh':'unknown',
  }
  if (stage) return {
    ...base, verdict:'inconclusive',result:'inconclusive',failureStage:stage,
    reason:failures[stage],retryAfterSeconds:retry,
    nextAction:retry!==null?'wait':['invalid_input','rejected','agent_access'].includes(stage)
      ?'check_configuration':'verify_independently',
    httpStatus:null,successful:null,finalHost:null,finalHttps:null,redirects:null,timeToHeadersMs:null,
  }
  const {status,host,https,redirects,ms}=data
  const successful=status>=200 && status<300
  const verdict=successful?'responding':[401,403,451].includes(status)?'restricted':
    status===429?'throttled':status>=300 && status<400?'redirect':
    status>=400?'http_error':'inconclusive'
  if(verdict==='inconclusive') return diagnostic({origin,local,stage:'malformed',now})
  return {
    ...base, verdict, result:'observed', failureStage:null,reason:null,retryAfterSeconds:null,
    nextAction:successful?'none':verdict==='restricted'?'respect_access':
      verdict==='throttled'?'wait':'verify_independently',
    finalHost:host,httpStatus:status,successful,redirects,finalHttps:https,timeToHeadersMs:ms,
  }
}

// Conservatively summarize stored evidence. Unknown source age cannot prove current health.
export function currentVerdict(records, now=Date.now()) {
  const first=records[0]
  if(!first?.origin || records.some(r=>r.origin!==first.origin || r.schemaVersion!=='1.0.0' ||
    r.freshness!=='fresh' || r.result!=='observed' || !(Date.parse(r.observedAt)<=now &&
    now<Date.parse(r.expiresAt)) || r.verdict!==first.verdict || r.httpStatus!==first.httpStatus))
    return 'inconclusive'
  return first.verdict
}
