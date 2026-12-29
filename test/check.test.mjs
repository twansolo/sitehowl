import test from 'node:test'
import assert from 'node:assert/strict'
import { check, target, publicIPv4 } from '../src/check.mjs'
test('public domains and standard ports only', () => {
  assert.equal(target('example.com').protocol, 'https:')
  for (const value of ['file:///etc','localhost','127.1','http://0x7f000001','https://[::1]','a:b@example.com','example.com:8080'])
    assert.throws(()=>target(value))
  for (const ip of ['127.0.0.1','169.254.169.254','10.0.0.1','192.168.0.1','100.64.0.2','::1','0.0.0.0'])
    assert.equal(publicIPv4(ip), false)
  assert.ok(publicIPv4('93.184.216.34'))
})
test('follows relative redirects and reports errors', async () => {
  const result = await check('example.com',async url=>url.pathname==='/'?{status:302,location:'/new'}:{status:503})
  assert.equal(result.redirects,1)
  assert.equal(result.status,503)
  assert.equal(result.https,true)
})
test('rejects loops and nonpublic redirects',async()=>{
  for (const location of ['/','http://127.0.0.1/']) await assert.rejects(check('example.com',async()=>({status:301,location})))
})
