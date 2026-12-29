import { diagnose } from '../src/diagnose.mjs'
import { target } from '../src/check.mjs'

export async function report(input, fail = 'true', request) {
  if (!['true', 'false'].includes(fail)) throw Error('Expected true or false')
  if (!input || /[?#@\\\s\x00-\x1f\x7f]/.test(input)) throw Error('Invalid URL')
  target(input)
  const data = await diagnose(input, request)
  const { origin, httpStatus, timeToHeadersMs, verdict, successful, checkedAt } = data
  const finding = httpStatus === null ? 'Inconclusive' : 'HTTP ' + httpStatus
  const guidance = {
    none: 'The final response was successful from this runner.',
    wait: 'Wait before checking again.',
    respect_access: 'The server restricted access. Check permissions.',
    verify_independently: 'Verify from another network before drawing a wider conclusion.',
    check_configuration: 'Check the URL and redirect configuration.'
  }
  const summary = [
    '## SiteHowl · ' + finding,
    '',
    '`' + origin + '` · One runner · ' + checkedAt,
    '',
    data.reason ?? 'Final host `' + data.finalHost + '`',
    '',
    ...(httpStatus === null ? [] : [
      '| Time to headers | Redirects | Final protocol |',
      '| --- | --- | --- |',
      '| ' + timeToHeadersMs + ' ms | ' + data.redirects + ' | ' + (data.finalHttps ? 'HTTPS' : 'HTTP') + ' |',
      ''
    ]),
    guidance[data.nextAction], ''
  ].join('\n')
  return {
    outputs: {
      verdict, status: httpStatus ?? '', 'time-to-headers-ms': timeToHeadersMs ?? '',
      diagnostic: JSON.stringify(data)
    },
    summary, failed: fail === 'true' && successful !== true
  }
}
