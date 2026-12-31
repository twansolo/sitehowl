import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cwd = mkdtempSync(join(tmpdir(), 'sitehowl-'))
const npm = (args, dir = cwd) => execFileSync(process.execPath, [process.env.npm_execpath, ...args],
  { cwd: dir, encoding: 'utf8', env: { ...process.env, npm_config_loglevel: 'error' } }).trim()
try {
  const [archive] = JSON.parse(npm(['pack','--json','--pack-destination',cwd], process.cwd()))
  assert.ok(archive.files.some(f => f.path === 'LICENSE'))
  assert.ok(!archive.files.some(f => /\.test\.|\.(png|webp|jpe?g|svg)$/i.test(f.path)))
  writeFileSync(join(cwd, 'package.json'), '{"private":true}')
  npm(['install','--ignore-scripts','--no-audit','--no-fund','./' + archive.filename])
  const cli = (...args) => npm(['exec','--offline','--','sitehowl',...args])
  assert.equal(cli('--version'), archive.version)
  assert.match(cli('--help'), /sitehowl dns/)
  execFileSync(process.execPath, ['--input-type=module','-e',`
    for (const path of ['', '/domain', '/diagnostic', '/regions', '/health','/seo','/email','/ai','/audit']) await import('sitehowl' + path)
    import { createRequire } from 'node:module'
    createRequire(import.meta.url)('sitehowl/schema.json')
  `], { cwd })
  console.log(archive.filename, 'installed successfully. CLI and exports passed.')
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
