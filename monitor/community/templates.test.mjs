import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const release = 'ghcr.io/twansolo/sitehowl-monitor:0.1.1'

test('prebuilt Compose stack keeps the source deployment defaults and history volume', () => {
  assert.equal(read('compose.yaml'), read('../../compose.yaml').replace(/build:[\s\S]*?(?=\n    restart:)/,'image: '+release))
})

test('community templates use loopback, opt into real probes and select the same release', () => {
  const [template] = JSON.parse(read('portainer.json')).templates
  assert.equal(template.type,3)
  assert.equal(template.repository.stackfile,'monitor/community/compose.yaml')
  const defaults = Object.fromEntries(template.env.map(item=>[item.name,item.default]))
  assert.equal(defaults.DEMO,'true')
  assert.equal(defaults.PORT,'4747')
  const xml = read('sitehowl.xml')
  assert.ok(xml.includes('<Repository>'+release+'</Repository>'))
  assert.ok(xml.includes('--publish=127.0.0.1:4747:4747'))
  assert.match(xml,/Target="DEMO".*>true<\/Config>/)
})
