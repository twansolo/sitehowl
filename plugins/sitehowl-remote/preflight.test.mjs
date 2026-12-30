import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const runner = fileURLToPath(new URL('../../scripts/verify-plugins.mjs', import.meta.url))
test('preflight distinguishes missing, failed and alternate executables', {skip: process.platform === 'win32'}, t => {
  const cwd = mkdtempSync(join(tmpdir(), 'sitehowl-cli-'))
  t.after(() => rmSync(cwd, {recursive:true, force:true}))
  const run = (...args) => spawnSync(process.execPath,[runner,...args], {
    cwd, env:{PATH:cwd}, encoding:'utf8'
  })
  const stub = (name, command) => writeFileSync(join(cwd,name),
    '#!/bin/sh\n[ "$1" = "--version" ] || exit 9\n' + command + '\n', {mode:0o700})
  const absent = run('--run')
  assert.equal(absent.status, 2)
  assert.match(absent.stderr, /brew install --cask antigravity-cli/)
  assert.doesNotMatch(absent.stdout, /responding/)
  assert.deepEqual(readdirSync(cwd), [])
  stub('agent','echo 1.0.0')
  assert.match(run('--plan','cursor').stdout, /1.0.0 \(agent\)/)
  stub('cursor-agent','echo 2.0.0')
  assert.match(run('--plan','cursor').stdout, /2.0.0 \(cursor-agent\)/)
  stub('claude','exit 7')
  assert.match(run('--plan').stderr, /--version failed: 7/)
  stub('claude','echo 2.0.0')
  stub('agy','echo 1.0.0')
  assert.match(run('--plan','gemini').stderr, /agy plugin install/)
  writeFileSync(join(cwd,'agy'), `#!/bin/sh
case "$1" in
  --version) echo 1.6.5 ;;
  plugin) echo '[{"name":"sitehowl","enabled":true,"mcpServers":["sitehowl"],"skills":["availability"]}]' ;;
  *) exit 1 ;;
esac`)
  assert.match(run('--run','antigravity').stderr, /agy login/)
  assert.equal(run('--plan').status, 0)
})
