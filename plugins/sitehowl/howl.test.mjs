import { rpc } from './howl.mjs'
import assert from 'node:assert/strict'
const run = (domain, send) =>
  rpc(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'check_website', arguments: { domain } },
    },
    send,
  )
let sent = 0
for (const bad of [
  'localhost',
  '127.0.0.1',
  'https://abc.local',
  'abc.net?secret',
  'x.com/act',
  'user@host.com',
  'abc.net:9000',
  'http://[::1]',
])
  assert((await run(bad, () => sent++)).result.isError)
assert.equal(sent, 0)
for (const status of [200, 403, 503]) {
  let request
  const r = await run('Commit.press', (url, o) => {
    request = [url, o.body, o.headers['content-type']]
    return Response.json({
      host: 'www.commit.press',
      status,
      https: true,
      ms: 230,
      redirects: 1,
    })
  })
  assert.deepEqual(request, [
    'https://www.sitehowl.com/api/check',
    'https://commit.press',
    'text/plain',
  ])
  const result = JSON.parse(r.result.content[0].text)
  assert.equal(result.successful, status === 200)
  assert.equal(result.timeToHeadersMs, 230)
}
for (const status of [200, 400, 422, 429, 500])
  assert(
    (await run('commit.press', () => Response.json({}, { status }))).result
      .isError,
  )
for (const method of ['server/discover', 'tools/list'])
  assert((await rpc({ jsonrpc: '2.0', id: 1, method })).result)
import { limitedFetch } from './howl.mjs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
let clock = 0
const limited = limitedFetch(
  () => new Response(null, { status: 200 }),
  () => clock,
)
for (let i = 0; i < 6; i++) assert.equal(limited().status, 200)
assert.equal(limited().status, 429)
clock = 60000
assert.equal(limited().status, 200)
for (const error of [
  'No IPv4 address found.',
  'The secure connection failed.',
  'We hit a redirect loop.',
]) {
  const result = await run('example.com', () =>
    Response.json({ error }, { status: 422 }),
  )
  assert.equal(JSON.parse(result.result.content[0].text).result, 'inconclusive')
}
assert(
  (
    await run('example.com', () => {
      throw Error('timeout')
    })
  ).result.isError,
)
const input =
  [
    '{',
    ...[
      'initialize',
      'notifications/initialized',
      'tools/list',
      'tools/call',
    ].map((method, i) =>
      JSON.stringify({
        jsonrpc: '2.0',
        method,
        id: i === 1 ? undefined : i,
        params: { name: 'check_website', arguments: { domain: 'localhost' } },
      }),
    ),
  ].join('\n') + '\n'
const child = spawnSync(
  process.execPath,
  [fileURLToPath(new URL('server.mjs', import.meta.url))],
  { input, encoding: 'utf8', timeout: 5000 },
)
assert.equal(child.status, 0)
const replies = child.stdout
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
assert.equal(replies.length, 4)
assert.equal(replies[0].error.code, -32700)
assert.equal(replies[1].result.serverInfo.name, 'SiteHowl')
assert.equal(replies[2].result.tools[0].name, 'check_website')
assert.equal(replies[3].result.isError, true)
