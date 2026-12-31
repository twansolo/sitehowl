import test from 'node:test'
import assert from 'node:assert/strict'
import {seo} from '../src/seo.mjs'
import {run} from '../src/commands.mjs'
import {rpc} from '../plugins/sitehowl/howl.mjs'
const home='https://example.com'
const head='<title>Hello</title><meta name=description content="private"><link href="/" rel="canonical">'
const page={status:200,type:'text/html; charset=UTF-8',body:'<head>'+head+'</head>'}
const defaults={page,robots:{status:200,body:'User-agent: *\nAllow: /\nSitemap: https://example.com/private'},sitemap:{status:200,body:'<?xml version="1.0"?><urlset/>'}}
const fixture=(changes={})=>async(url,signal,kind)=>({...defaults[kind],...changes[kind]})
const scan=(changes={})=>seo(home,fixture(changes))
test('final origin, same-host discovery paths, no declared target fetches or raw content',async()=>{
 const calls=[]
 const row=await seo('http://example.com/private?token',async(u,s,k)=>{
  calls.push(u.href)
  return u.protocol==='http:'?{status:308,location:home}:defaults[k]
 })
 assert.deepEqual(calls,['http://example.com/private?token',home+'/',home+'/robots.txt',home+'/sitemap.xml'])
 assert.equal(row.verdict,'observed')
 assert.equal(row.canonical,'self')
 assert.equal(row.titleChars,5)
 assert.equal(row.descriptionChars,7)
 assert.equal(row.sitemapDeclared,true)
 assert.equal(row.sitemap,'urlset')
 assert.doesNotMatch(JSON.stringify(row),/private|token|Hello/)
})
test('parses quoted attributes, comments, scripts, template content, directives and base URLs',async()=>{
 const body='<head><!--<title>no</title>--><script>"<title>no</title>"</script><template><meta name=robots content=noindex></template><title>A &amp; B</title><base href="https://www.example.com/"><LINK REL=canonical href="./"><meta NAME="robots" content="follow, NOINDEX"></head>'
 const row=await scan({page:{body}})
 assert.equal(row.titleChars,5)
 assert.equal(row.descriptionChars,0)
 assert.equal(row.canonical,'other_origin')
 assert.equal(row.indexing,'noindex_meta')
 assert.equal((await scan({page:{header:'noindex, follow'}})).indexing,'noindex_header')
 assert.equal((await scan({page:{body:head+'<link rel=canonical href="/other">'}})).canonical,'multiple')
 assert.equal((await scan({page:{body:'<head></head>'}})).canonical,'missing')
})
test('separate generic robots groups and distinguish XML roots from a soft 404',async()=>{
 const row=await scan({robots:{body:'User-agent: *\nDisallow: / # all'},sitemap:{body:'<sitemapindex/>'}})
 assert.equal(row.nextAction,'review_robots')
 assert.equal(row.sitemap,'sitemapindex')
 assert.equal((await scan({robots:{body:'User-agent: *\nAllow: /\nUser-agent: bot\nDisallow: /'}})).robots,'read')
 assert.equal((await scan({sitemap:{body:'<html>oops</html>'}})).sitemap,'unrecognized')
})
test('unknown when truncated or unreadable, partial when auxiliary lookup fails',async()=>{
 for(const change of [{body:'<head><title>cut',truncated:true},{unreadable:true},{type:'application/json'}]){
  const row=await scan({page:change})
  assert.equal(row.titleChars,null)
  assert.equal(row.verdict,'partial')
 }
 const row=await seo(home,async(u,s,k)=>{if(k==='robots')throw Error('timeout');return defaults[k]})
 assert.equal(row.robotsStage,'timeout')
 assert.equal(row.sitemap,'urlset')
 assert.equal(row.verdict,'partial')
})
test('denials and invalid redirects stop further work',async()=>{
 for(const status of [403,429,503]){
  let n=0
  const row=await seo(home,async()=>{n++;return {status}})
  assert.equal(n,1)
  assert.equal(row.status,status)
  assert.equal(row.robotsStage,'skipped')
 }
 assert.equal((await scan({page:{status:302,location:'http://127.0.0.1'}})).failureStage,'rejected')
 assert.equal((await scan({page:{status:302,location:'/'}})).failureStage,'redirect')
 await assert.rejects(seo('file:///private',assert.fail))
})
test('CLI and MCP agree, including malformed reports and access boundaries',async()=>{
 const data=await scan()
 const cli=await run(['seo',home,'--json'],{probe:{seo:async()=>data}})
 assert.equal(cli.code,0)
 assert.deepEqual(JSON.parse(cli.output),data)
 assert.equal((await run(['seo',home],{probe:{seo:()=>scan({page:{status:403}})}})).code,1)
 assert.equal((await run(['seo','localhost'])).code,2)
 const call=(domain,send)=>rpc({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'check_seo',arguments:{domain}}},send).then(v=>v.result)
 const result=await call(home,async(_,opts)=>{
  assert.equal(opts.headers['x-sitehowl-seo'],'1')
  return Response.json({...data,body:'private'})
 })
 assert.deepEqual(result.structuredContent,data)
 assert.deepEqual(JSON.parse(result.content[0].text),data)
 assert.equal((await call(home+'/private',assert.fail)).isError,true)
 for(const bad of [{titleChars:-1},{checkedAt:'2020-01-01T00:00:00.000Z'},{canonical:'private'}])
  assert.equal((await call(home,async()=>Response.json({...data,...bad}))).isError,true)
})
