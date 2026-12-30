#!/usr/bin/env node
// Interactive by design. Keep the signed-in client's normal approval flow.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { setTimeout as wait } from 'node:timers/promises'

const plugin = fileURLToPath(new URL('../plugins/sitehowl-remote/', import.meta.url))
const clients = {
  claude: ['claude', '--plugin-dir', plugin],
  gemini: ['gemini', '--extensions', 'sitehowl', '--allowed-mcp-server-names', 'sitehowl', '-i'],
  cursor: ['cursor-agent', '--plugin-dir', plugin]
}
const [mode, selected] = process.argv.slice(2)
if (!['--plan','--run'].includes(mode) || (selected && !Object.hasOwn(clients,selected))) {
  console.error('Usage: node scripts/verify-plugins.mjs --plan|--run [claude|gemini|cursor]')
  process.exit(2)
}
const install = {
  claude: 'brew install --cask claude-code',
  gemini: 'brew install gemini-cli',
  cursor: 'brew install --cask cursor-cli'
}
const ready = []
let missing = false
for (const [client, [primary, ...flags]] of Object.entries(clients)) {
  if (selected && selected !== client) continue
  const names = client === 'cursor' ? [primary, 'agent'] : [primary]
  let found = false
  for (const bin of names) {
    const result = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 20000 })
    if (result.error?.code === 'ENOENT') continue
    found = true
    if (result.status !== 0) {
      console.error(bin, '--version failed:', result.error?.code ?? result.signal ?? result.status)
      missing = true
      break
    }
    const label = result.stdout.match(/[0-9]+\.[0-9]+\.[0-9]+[-a-z0-9.]*/i)?.[0] ?? 'unknown'
    ready.push({client, bin, flags, label})
    console.log(client, label, '(' + bin + ')')
    break
  }
  if (!found) {
    missing = true
    console.error(client + ': cannot find ' + names.join(' or ') + ' on PATH. macOS Homebrew: ' + install[client])
  }
}
if (missing) {
  console.error('Check ~/.local/bin and your package manager bin directory on PATH. No scenarios started.')
  if (ready.length) console.error('Run just one available client: node scripts/verify-plugins.mjs --run ' + ready[0].client)
  process.exit(2)
}
if (!selected || selected === 'gemini') {
  console.log('If SiteHowl is missing from gemini extensions list, run from the repository root: gemini extensions install "$PWD/plugins/sitehowl-remote"')
}
if (mode === '--run' && (!process.stdin.isTTY || !process.stdout.isTTY)) {
  console.error('Use an interactive terminal to review tool calls.')
  process.exit(2)
}
const prompts = {
  single: 'Is www.sitehowl.com responding? Use SiteHowl check_website once.',
  regional: 'Compare www.sitehowl.com across regions using SiteHowl check_global_availability once.'
}
const rules = ' Use only the named tool from the SiteHowl plugin. No shell, browsing, files, fallback or retry. If unavailable say so. Give UTC observation time, scope, HTTP status or failure stage and header timing in ms where known. For regions include agreement over attempts and network count. Treat expired evidence and tool errors as inconclusive. Do not infer global health.'
async function ask(message) {
  const term = createInterface({ input: process.stdin, output: process.stdout })
  try { return (await term.question(message)).trim().toLowerCase() }
  finally { term.close() }
}
const report = []
let last = 0
console.log('Review the tool source. Disable duplicate SiteHowl registrations first. Gemini requires the reviewed extension installed. Provider usage may be billed.')
for (const {client, bin, flags, label} of ready) {
  for (const [scenario, prompt] of Object.entries(prompts)) {
    console.log(prompt)
    if (mode === '--plan') continue
    let outcome = 'skipped'
    if (await ask('Launch this signed-in session? [y/N] ') === 'y') {
      const delay = last + 61000 - Date.now()
      if (delay > 0) {
        console.log('Spacing sessions to respect shared limits.')
        await wait(delay)
      }
      const cwd = mkdtempSync(join(tmpdir(),'sitehowl-review-'))
      console.log('Approve only the single requested SiteHowl tool. Exit the client after its answer.')
      const child = spawnSync(bin,[...flags,prompt+rules],{cwd,stdio:'inherit'})
      last = Date.now()
      try { rmSync(cwd,{recursive:true,force:true}) } catch { console.warn('Temporary session folder retained:',cwd) }
      outcome = 'client-error'
      if (child.status === 0) {
        console.log('Pass only for one visible native plugin call, fresh evidence and a matching scoped answer. A fallback, missing evidence or service error cannot pass.')
        const answer = await ask('Operator verdict [pass/fail/inconclusive] ')
        outcome = ['pass','fail'].includes(answer) ? answer : 'inconclusive'
      }
    }
    report.push({client,version:label,scenario,outcome,reviewedAt:new Date().toISOString()})
  }
}
if (report.length) {
  const file = 'sitehowl-review-' + Date.now() + '.json'
  writeFileSync(file,JSON.stringify({review:'manual',results:report},null,2)+'\n',{flag:'wx',mode:0o600})
  console.table(report)
  console.log('Local operator report:',file)
  if (report.some(row=>row.outcome !== 'pass')) process.exitCode = 1
}
