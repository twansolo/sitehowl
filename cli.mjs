#!/usr/bin/env node
import { run } from './src/commands.mjs'

const { code, output, stderr } = await run(process.argv.slice(2))
if (stderr) {
  console.error(output)
} else {
  console.log(output)
}
process.exitCode = code
