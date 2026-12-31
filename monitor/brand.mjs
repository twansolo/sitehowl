import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('./brand/',import.meta.url))
const manifest = [
  ['header.webp','brand/header.webp','image/webp','14f3b8c14a0f5ef199362a298de2a91e33d1d5beb7004e5c4c914dfc01bbd6e1'],
  ['favicon.ico','favicon.ico','image/x-icon','fad52f9bf85ec852a7bc1099029aad4446975f3bbc61bc7f5cb66b575b38aaf8'],
  ['apple-icon.png','apple-icon.png','image/png','0efc939d94740f0a2f91d4bd1c15c152bd903617a30f5ac6f1725d4d0af1a543']
]
function verify(bytes,sha) {
  if (createHash('sha256').update(bytes).digest('hex') !== sha) throw Error('Unexpected SiteHowl brand asset')
  return bytes
}

export function loadBrand() {
  try {
    return manifest.map(([file,,type,sha])=>['/'+file,[type,verify(readFileSync(join(dir,file)),sha)]])
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return []
  }
}

// Explicit build step only. Viewing the dashboard never requests remote resources.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(dir,{recursive:true})
  for (const [file,path,,sha] of manifest) {
    const response = await fetch('https://www.sitehowl.com/'+path,{redirect:'error',signal:AbortSignal.timeout(15000)})
    if (!response.ok) throw Error('Missing SiteHowl brand asset')
    const bytes = new Uint8Array(await response.arrayBuffer())
    writeFileSync(join(dir,file),verify(bytes,sha))
  }
}
