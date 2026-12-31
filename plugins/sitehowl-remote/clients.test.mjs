import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const json = path => JSON.parse(read(path))
const url = 'https://www.sitehowl.com/mcp'
const tools = ['check_website', 'check_global_availability','check_redirects','check_seo','check_email_health','check_ai_readiness']
const http = { type: 'http', url }

test('plugins share one hosted endpoint and matching guidance', () => {
  const claude = json('.claude-plugin/plugin.json')
  const cursor = json('.cursor-plugin/plugin.json')
  const gemini = json('gemini-extension.json')
  for (const plugin of [claude, cursor, gemini]) {
    assert.equal(plugin.name, 'sitehowl')
    assert.equal(plugin.version, '0.1.0')
  }
  assert.deepEqual(claude.mcpServers, { sitehowl: http })
  assert.equal(cursor.mcpServers, './clients/remote.json')
  assert.deepEqual(json(cursor.mcpServers), { mcpServers: { sitehowl: { url } } })
  assert.deepEqual(gemini.mcpServers, { sitehowl: { httpUrl: url, includeTools: tools } })
  const guide = read(gemini.contextFileName)
  assert.ok(read('skills/availability/SKILL.md').endsWith(guide))
  for (const tool of tools) assert.ok(guide.includes(tool))
})

test('client settings have no credentials, launch commands or automatic approvals', () => {
  assert.deepEqual(json('clients/vscode.json'), { servers: { sitehowl: http } })
  assert.equal(read('clients/codex.toml').trim(), [
    '[mcp_servers.sitehowl]', 'url = "' + url + '"', 'enabled_tools = ' + JSON.stringify(tools)
  ].join('\n'))
  const mcp = { type: 'mcp', server_label: 'sitehowl', server_url: url, allowed_tools: tools }
  assert.deepEqual(json('clients/openai.json'), { tools: [{ ...mcp, require_approval: 'always' }] })
  assert.deepEqual(json('clients/grok.json'), { tools: [mcp] })
})

test('both marketplace entries resolve to the licensed remote plugin', () => {
  for (const host of ['claude','cursor']) {
    const folder = '.' + host + '-plugin/'
    const catalog = json('../../' + folder + 'marketplace.json')
    assert.equal(catalog.name, 'sitehowl-tools')
    assert.equal(catalog.plugins.length, 1)
    const [entry] = catalog.plugins
    assert.equal(entry.source.replace(/^\.\//,''), 'plugins/sitehowl-remote')
    const plugin = json('../../' + entry.source + '/' + folder + 'plugin.json')
    assert.equal(entry.name, plugin.name)
    assert.equal(plugin.author.name, 'SiteHowl')
    assert.equal(plugin.license, 'MIT')
  }
  assert.equal(read('LICENSE').trim(), read('../../LICENSE').trim())
  assert.equal(json('.claude-plugin/plugin.json').privacyPolicyUrl, 'https://www.sitehowl.com/privacy')
})
