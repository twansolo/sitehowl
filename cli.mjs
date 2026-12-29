#!/usr/bin/env node
import { check } from './check.mjs'
import { diagnose } from './diagnose.mjs'
import { healthReport } from './health.mjs'
const health=process.argv[2]==='--health'
const structured=process.argv[2]==='--diagnostic'
const input=process.argv[structured||health?3:2]
if (!input) {
  console.error('Usage: sitehowl [--diagnostic|--health] example.com')
  process.exitCode = 2
} else if (health) {
  try {
    const report = await healthReport(input)
    console.log(JSON.stringify(report))
    if (!report.http.successful || report.score === null) process.exitCode = 1
  } catch (error) {
    const invalid = error.message === 'invalid'
    console.error(invalid ? 'Expected a public homepage domain or origin' : 'Health check failed')
    process.exitCode = invalid ? 2 : 1
  }
} else if (structured) {
  const result=await diagnose(input)
  console.log(JSON.stringify(result))
  if (!result.successful) process.exitCode=1
} else {
  try {
    const result = await check(process.argv[2])
    console.log(JSON.stringify(result))
    if (result.status < 200 || result.status >= 300) process.exitCode = 1
  } catch (error) {
    console.error('Check failed:', error.code || error.message)
    process.exitCode = 1
  }
}
