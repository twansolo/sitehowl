import { createInterface } from 'node:readline'
import { rpc, limitedFetch } from './howl.mjs'

const send = limitedFetch((url, options) => {
  const key = process.env.SITEHOWL_AGENT_KEY
  if (!key) return new Response(null, {status:401})
  return fetch(url, {...options, headers:{...options.headers, authorization:"Bearer "+key}})
})
// One outstanding request at a time. Keep stdout exclusively for MCP messages.
for await (const line of createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
})) {
  let response
  try {
    response = await rpc(JSON.parse(line), send)
  } catch (error) {
    const parse = error instanceof SyntaxError
    response = {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: parse ? -32700 : -32603,
        message: parse ? 'Parse error' : 'Internal error',
      },
    }
  }
  if (response) console.log(JSON.stringify(response))
}
