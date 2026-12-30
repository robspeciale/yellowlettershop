// Read-only loopback UI. The component bundle replaces authentication and
// fetch with synthetic responses. No application environment or database.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { createInterface } from 'node:readline'
import { bundle } from './order-browser-bundle.mjs'

const host='127.0.0.1:3010'
const exercise = process.argv[2] ?? 'mailing-review'
if (!['mailing-review', 'standalone-list', 'private-lists', 'catalog'].includes(exercise)) throw Error('Unknown local exercise')
const {scripts,css}=await bundle(exercise)
const page='<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>YLS local mailing checks</title><link rel="stylesheet" href="/styles.css"><main></main><script src="/component.js"></script></html>'
let errors=0
async function respond(req,res) {
  const { headers, method, url }=req
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'none'")
  const send = (status,body='',type='text/plain') => res.writeHead(status,{'Content-Type':type}).end(body)
  if (headers.host!==host || method!=='GET' || headers.authorization ||
      (headers.origin && headers.origin!=='http://'+host) ||
      (headers['sec-fetch-site'] && !['none','same-origin'].includes(headers['sec-fetch-site']))) return send(403)
  if (url==='/') return send(200,page,'text/html; charset=utf-8')
  if (url==='/away' && exercise==='private-lists') {
    return send(200,'<!doctype html><html lang="en"><title>Local navigation test</title><main><p>Outside the lists</p><a href="/">Return to lists</a></main></html>','text/html; charset=utf-8')
  }
  if (url==='/styles.css') return send(200,css,'text/css')
  if (url==='/favicon.ico') return send(204)
  if (scripts.has(url)) return send(200,scripts.get(url),'application/javascript; charset=utf-8')
  if (/^\/_next\/static\/media\/[0-9a-f-]+-s(?:\.p)?\.woff2$/.test(url)) {
    return send(200,await readFile(join(process.cwd(),'.next/static/media',basename(url))),'font/woff2')
  }
  errors++
  send(404)
}
const server=createServer((req,res)=>respond(req,res).catch(()=>{
  errors++
  if (!res.headersSent) res.writeHead(500)
  res.end()
}))
await new Promise((ok,fail)=>server.once('error',fail).listen(3010,'127.0.0.1',ok))
const input=createInterface({input:process.stdin})
const timeout=setTimeout(()=>input.close(),15*60_000)
console.log('Ready at http://'+host+'/. Type stop to finish.')
try {
  for await (const line of input) if (line.trim()==='stop') break
} finally {
  clearTimeout(timeout)
  input.close()
  server.closeAllConnections()
  await new Promise(ok=>server.close(ok))
}
console.log('Unexpected local asset requests or errors:',errors)
if (errors) process.exitCode=1
