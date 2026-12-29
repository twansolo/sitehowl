import test from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../src/commands.mjs'
import { diagnose } from '../src/diagnose.mjs'
import { healthReport } from '../src/health.mjs'

const at = '2026-12-29T12:00:00.000Z'
const request = async () => ({ status: 200, fields: Array(5).fill(true) })
const probe = {
  check: input => diagnose(input, request),
  legacy: async () => ({ status: 200, ms: 1 }),
  dns: async (host,kind) => ({ host, kind, outcome: 'answer', elapsedMs: 4, observedAt: at,
    records: [{ owner: host, value: 'mail.example.com', ttl: 0 }] }),
  ssl: async host => ({ host, outcome: 'verified', observedAt: at, elapsedMs: 15,
    issuer: 'Fixture', validTo: at, daysRemaining: 9, protocol: 'TLSv1.3' })
}
const cli = (args, options = {}) => run(args, { probe, tty: true, env: {}, ...options })

test('interactive output is labeled and supports NO_COLOR, flags and pipes', async () => {
  const args = ['example.com']
  const result = await cli(args)
  assert.equal(result.code, 0)
  assert.match(result.output, /\x1b\[48;2;250;105;38/)
  assert.match(result.output, /HTTP 200.*\n\d+ ms to headers/)
  for (const options of [{env:{NO_COLOR:'1'}},{env:{TERM:'dumb'}},{tty:false}]) {
    assert.doesNotMatch((await cli(['check',...args],options)).output, /\x1b/)
  }
  assert.doesNotMatch((await cli([...args,'--no-color'])).output, /\x1b/)
  assert.deepEqual(JSON.parse((await cli(args,{tty:false})).output), { status: 200, ms: 1 })
})

test('diagnostics stay machine-readable and omit URL secrets', async () => {
  for (const args of [['--diagnostic'],['check','--json'],['--json']]) {
    const result = await cli([...args,'https://example.com/private?token'])
    assert.equal(JSON.parse(result.output).httpStatus, 200)
    assert.doesNotMatch(result.output, /private|token|\x1b/)
  }
})

test('usage mistakes fail before making probes', async () => {
  for (const args of [[],['dns'],['dns','example.com','ANY'],['ssl','example.com/path'],
    ['health','example.com','extra'],['--other'],['--json']]) {
    const result = await cli(args, {probe:{}})
    assert.equal(result.code, 2)
    assert.equal(result.stderr, true)
  }
})

test('DNS types, zero TTL and incomplete evidence', async () => {
  const args = ['dns','example.com','mx']
  const result = await cli(args)
  assert.match(result.output, /MX · answer/)
  assert.match(result.output, /TTL 0 s/)
  assert.equal(JSON.parse((await cli([...args,'--json'])).output).kind,'MX')
  for (const outcome of ['inconclusive','no_data','answer','timeout']) {
    const dns = async () => ({ ...await probe.dns('example.com','MX'), outcome, records: [] })
    assert.equal((await cli(args,{probe:{dns}})).code,1)
  }
})

test('SSL reports renewal and never treats a failed handshake as verified', async () => {
  const args = ['ssl','example.com']
  assert.match((await cli(args)).output,/9 full days left.*TLSv1.3[\s\S]+Check renewal/)
  const ssl = async host => ({host, outcome:'expired', stage:'tls', observedAt:at, elapsedMs:4})
  const result = await cli(args,{probe:{ssl}})
  assert.equal(result.code,1)
  assert.match(result.output,/expired/)
})

test('health command and JSON alias agree on a complete or partial report', async () => {
  for (const status of [200,403,429,503]) {
    const health = input => healthReport(input, { request: async () => ({ ...await request(), status }),
      inspect: probe.ssl, snapshot: probe.dns })
    const options = {probe:{health}}
    const result = await cli(['health','example.com'],options)
    assert.equal(result.code,status === 200 ? 0 : 1)
    assert.match(result.output,new RegExp('HTTP ' + status))
    for (const args of [['--health'],['health','--json']]) {
      const json = await cli([...args,'example.com'],options)
      assert.equal(json.code,result.code)
      assert.equal(JSON.parse(json.output).http.httpStatus,status)
    }
  }
})
