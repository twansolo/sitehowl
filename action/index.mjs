import { appendFileSync } from 'node:fs'
import { report } from './report.mjs'

async function main() {
  const env = process.env
  const result = await report(env.INPUT_URL, env['INPUT_FAIL-ON-ERROR'])
  const rows = Object.entries(result.outputs).map(([key, value]) => key + '=' + value + '\n')
  appendFileSync(env.GITHUB_OUTPUT, rows.join(''))
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, result.summary)
  console.log('SiteHowl · single runner · ' + result.outputs.verdict)
  if (result.failed) process.exitCode = 1
}
main().catch(() => {
  console.error('SiteHowl could not run. Check the public URL, fail-on-error value and runner output files.')
  process.exitCode = 1
})
