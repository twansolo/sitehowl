import { check, target, follow } from './check.mjs'
import { diagnostic } from '../plugins/sitehowl/diagnostic.mjs'
export { diagnosticSchema, currentVerdict } from '../plugins/sitehowl/diagnostic.mjs'

export async function diagnose(input, request) {
  let origin=null
  try {
    origin=target(input).origin
    const data=await check(input,request)
    return diagnostic({origin,local:true,data})
  } catch(e) {
    return diagnosticFailure(origin,e)
  }
}

export function diagnosticFailure(origin,e) {
  const code=e?.code || ''
  const stage=!origin?'invalid_input':
    ['blocked','invalid'].includes(e.message)?'rejected':
    e.message==='redirect'?'redirect':
    e.message==='timeout'||['ETIMEDOUT','ABORT_ERR'].includes(code)?'timeout':
    /CERT|SSL|TLS/.test(code)?'tls':
    ['ENOTFOUND','ENODATA','EAI_AGAIN','ESERVFAIL'].includes(code)?'dns':'connection'
  return diagnostic({origin,local:true,stage})
}

// Keep the existing diagnostic schema intact inside a separate report.
export async function redirects(input, request) {
  const origin = target(input).origin
  const trace = {version:1, hops:[], stop:null}
  try {
    const data = await follow(input, request, trace)
    trace.http = diagnostic({origin, local:true, data})
  } catch (error) {
    trace.http = diagnosticFailure(origin, error)
    trace.stop ??= trace.http.failureStage
  }
  return trace
}
