import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { healthReport } from '../src/health.mjs'

const fixtures = {
  request: async () => ({ status: 200, fields: Array(5).fill(true) }),
  inspect: async (host, kind) => ({ host, kind, outcome: 'verified', daysRemaining: 30 }),
  snapshot: async (host, kind) => ({ host, kind, outcome: kind === 'A' ? 'answer' : 'no_data',
    records: kind === 'A' ? [{ value: '1.1.1.1' }] : [] })
}

test('one homepage request per hop, original host for DNS and TLS, no redirect secrets', async () => {
  let calls = 0
  const report = await healthReport('EXAMPLE.com', { ...fixtures, request: async () =>
    ++calls === 1 ? { status: 301, location: 'https://www.example.com/private?secret' } : fixtures.request() })
  assert.equal(calls, 2)
  assert.equal(report.score, 100)
  assert.equal(report.http.finalHost, 'www.example.com')
  assert.equal(report.tls.host, 'example.com')
  assert.deepEqual(report.dns.map(r => [r.host,r.kind]), [['example.com','A'],['example.com','AAAA']])
  assert.equal(report.chain.length, 2)
  assert.doesNotMatch(JSON.stringify(report), /private|secret/)
})

test('denials and throttling abstain, server errors remain observations', async () => {
  for (const status of [401,403,429,503]) {
    const report = await healthReport('example.com', { ...fixtures,
      request: async () => ({ ...await fixtures.request(), status }) })
    assert.equal(report.http.httpStatus, status)
    assert.equal(report.score, status === 503 ? 65 : null)
  }
})

test('transport failures preserve independent evidence and sanitize errors', async () => {
  for (const [code,stage] of [['ENOTFOUND','dns'],['CERT_HAS_EXPIRED','tls'],['ETIMEDOUT','timeout']]) {
    const report = await healthReport('example.com', { ...fixtures,
      request: async () => { throw Object.assign(Error('secret'), { code }) } })
    assert.equal(report.http.failureStage, stage)
    assert.equal(report.http.httpStatus, null)
    assert.equal(report.score, null)
    assert.equal(report.tls.outcome, 'verified')
    assert.doesNotMatch(JSON.stringify(report), /secret/)
  }
})

test('missing evidence prevents scoring a responding homepage', async () => {
  const report = await healthReport('example.com', { ...fixtures,
    snapshot: async (_, kind) => ({ kind, outcome: 'timeout', records: [] }) })
  assert.equal(report.http.successful, true)
  assert.equal(report.score, null)
})

test('health CLI rejects missing or non-homepage input without echoing it', () => {
  for (const input of [[], ['127.0.0.1'], ['example.com/secret'], ['example.com?secret'], ['https://secret@example.com']]) {
    const result = spawnSync(process.execPath, ['cli.mjs','--health', ...input], { encoding: 'utf8' })
    assert.equal(result.status, 2)
    assert.equal(result.stdout, '')
    assert.doesNotMatch(result.stderr, /secret/)
  }
})
