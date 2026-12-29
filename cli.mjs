#!/usr/bin/env node
import { check } from './check.mjs'
if (!process.argv[2]) {
  console.error('Usage: sitehowl example.com')
  process.exitCode = 2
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
