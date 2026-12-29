import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { report } from './report.mjs'

test('redirects preserve timing and omit paths, query strings and headers', async () => {
  let count = 0
  const result = await report('https://example.com/private', 'true', async () =>
    count++ ? { status: 204 } : { status: 301, location: 'https://www.example.com/private?secret' })
  assert.equal(count, 2)
  assert.equal(result.failed, false)
  assert.equal(result.outputs.status, 204)
  assert.equal(JSON.parse(result.outputs.diagnostic).redirects, 1)
  assert.match(result.summary, /Time to headers/)
  assert.doesNotMatch(JSON.stringify(result), /private|secret/)
})

test('response failures are distinct from network failures in both modes', async () => {
  for (const [status, verdict] of [[403,'restricted'],[429,'throttled'],[503,'http_error'],[null,'inconclusive']]) {
    for (const fail of ['true','false']) {
      let calls = 0
      const result = await report('example.com', fail, async () => {
        calls++
        if (!status) throw Object.assign(Error('private'), {code:'ETIMEDOUT'})
        return {status}
      })
      assert.equal(calls, 1)
      assert.equal(result.failed, fail === 'true')
      assert.equal(result.outputs.verdict, verdict)
      assert.equal(result.outputs.status, status ?? '')
      assert.doesNotMatch(result.summary, /private|global outage/)
      if (!status) assert.equal(result.outputs['time-to-headers-ms'], '')
    }
  }
})

test('rejects malformed settings before probing even in observation mode', async () => {
  let calls = 0
  const probe = async () => { calls++ }
  for (const bad of ['', 'localhost', 'https://user@example.com','example.com?key','example.com#test','example.com\nextra','127.0.0.1']) {
    await assert.rejects(report(bad, 'false', probe))
  }
  await assert.rejects(report('example.com','maybe',probe))
  assert.equal(calls, 0)
})

test('standalone action writes runner outputs and a summary without installing dependencies', () => {
  const cwd = mkdtempSync(join(tmpdir(),'sitehowl-runner-'))
  try {
    const fixture = `import dns from 'node:dns/promises'
      import { syncBuiltinESMExports } from 'node:module'
      dns.resolve4 = async () => { throw Object.assign(Error(), {code:'ENOTFOUND'}) }
      syncBuiltinESMExports()`
    const run = (input, fail) => spawnSync(process.execPath, [
      '--import', 'data:text/javascript,' + encodeURIComponent(fixture), 'action/dist/index.cjs'
    ], {
      env: { ...process.env, INPUT_URL: input, 'INPUT_FAIL-ON-ERROR':fail,
        GITHUB_OUTPUT:join(cwd,'output'), GITHUB_STEP_SUMMARY:join(cwd,'summary') },
      encoding:'utf8'
    })
    // Simulate an unavailable resolver without contacting any network.
    const result = run('https://example.invalid/private','false')
    assert.equal(result.status, 0)
    assert.match(readFileSync(join(cwd,'output'),'utf8'), /^verdict=inconclusive\nstatus=\ntime-to-headers-ms=\ndiagnostic=\{/)
    assert.match(readFileSync(join(cwd,'summary'),'utf8'), /Inconclusive/)
    assert.doesNotMatch(result.stdout, /private/)
    assert.equal(run('example.com?secret','false').status, 1)
  } finally {
    rmSync(cwd, {recursive:true,force:true})
  }
})
