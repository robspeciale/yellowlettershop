// Compile the actual YLS mapping component and its save function. No provider
// configuration, production page, developer session or external URL is loaded.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { bundle } from './order-browser-bundle.mjs'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline'

const host = '127.0.0.1:3010'
const origin = 'http://' + host
const cookie = 'yls-order-exercise-' + randomBytes(6).toString('hex')
const root = process.cwd()

export async function serve(db,api,csv,workbook) {
  const {scripts,css} = await bundle()
  let session, busy=false, failed=false
  const results = new Set()
  const page = '<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>YLS local order rehearsal</title><link rel="stylesheet" href="/styles.css"><main></main><script src="/component.js"></script></html>'
  async function respond(req,res) {
    const { url,method,headers } = req
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self'")
    const send = (status,body='',type='text/plain') => res.writeHead(status,{'Content-Type':type}).end(body)
    const json = (status,obj={})=>send(status,JSON.stringify(obj),'application/json')
    if (headers.host!==host || headers.authorization || (headers.origin && headers.origin!==origin) ||
        (headers['sec-fetch-site'] && !['none','same-origin'].includes(headers['sec-fetch-site']))) return send(403)
    if (method==='GET' && url==='/') return send(200,page,'text/html; charset=utf-8')
    if (method==='GET' && url==='/styles.css') return send(200,css,'text/css')
    if (method==='GET' && url==='/favicon.ico') return send(204)
    if (method==='GET' && scripts.has(url)) return send(200,scripts.get(url),'application/javascript; charset=utf-8')
    if (method==='GET' && /^\/_next\/static\/media\/[0-9a-f-]+-s(?:\.p)?\.woff2$/.test(url)) {
      return send(200,await readFile(join(root,'.next/static/media',basename(url))),'font/woff2')
    }
    if (method!=='GET' && (headers.origin!==origin || method!=='POST')) return send(403)
    const bound = session && (headers.cookie??'').split(/; */).includes(cookie+'='+session.marker)
    const token = bound ? session.access : ''
    if (method==='GET' && url==='/api/orders/upload-list') {
      const view = await api.list(token)
      if (bound && session.name==='neighbor' && view.status===200 && view.count===0) results.add('empty')
      return json(view.status, view)
    }
    if (method==='GET' && bound && session.name==='owner' && ['/sample/good','/sample/bad','/sample/excel'].includes(url)) {
      if (url==='/sample/excel') return send(200,workbook,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      const sample = url==='/sample/good'?csv:csv.replace('"Unit"', '" STREET "')
      return send(200,sample,'text/csv; charset=utf-8')
    }
    if (method!=='POST' || busy) return send(403)
    busy=true
    try {
      if (url==='/session/owner' || url==='/session/neighbor') {
        if (session) return send(409)
        const name = url.split('/').at(-1)
        const value = await db.access.signIn(name)
        session = { name, access:value.access, marker:randomBytes(20).toString('hex') }
        res.setHeader('Set-Cookie',cookie+'='+session.marker+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=1200')
        return json(200)
      }
      if (url==='/session/end' && bound) {
        const prior = session
        session=undefined
        res.setHeader('Set-Cookie',cookie+'=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict')
        await db.access.signOut(prior.access)
        if (prior.name==='owner' && results.has('saved')) results.add('closed')
        return json(200)
      }
      if (url==='/check') {
        const status=await api.verify(token)
        if (bound && session.name==='neighbor' && status===404) results.add('other')
        if (!bound && status===401) results.add('signed-out')
        if (bound && session.name==='owner' && status===200 && results.has('closed')) results.add('reload')
        return json(status)
      }
      if (url==='/api/orders/upload-list' && bound && session.name==='owner') {
        let input=''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          input+=chunk
          if(input.length>8192) return send(413)
        }
        const body = JSON.parse(input)
        if (!results.has('interruption')) {
          if (body.name !== 'Fictional mailing.xlsx' || body.mappedFields.company !== null) {
            return json(400,{ error:'Clear the optional Company mapping in the fictional worksheet before the retry check.' })
          }
          results.add('interruption')
          return json(503,{error:'Fictional interrupted save before writing.'})
        }
        if (body.name !== 'Fictional mailing.xlsx') return json(400)
        const saved=await api.upload(token,body)
        if(saved.ok && !results.has('unconfirmed')) {
          results.add('unconfirmed')
          return json(503,{error:'Fictional loss of confirmation after publication.'})
        }
        if(saved.ok) results.add('saved')
        return json(saved.status,await saved.json())
      }
      return send(403)
    } finally { busy=false }
  }
  const server = createServer((req,res)=>respond(req,res).catch(()=>{
    failed=true
    if (!res.headersSent) res.writeHead(500)
    res.end()
    console.error('Local upload check failed at a request')
  }))
  await new Promise((ok,fail)=>server.once('error',fail).listen(3010,'127.0.0.1',ok))
  const input=createInterface({input:process.stdin})
  const timeout=setTimeout(()=>input.close(),20*60_000)
  console.log('YLS order exercise ready at '+origin+'/. Use status or stop.')
  try {
    for await (const line of input) {
      if (line.trim()==='status') console.log('Browser checks', [...results].sort().join(', '), 'failure',failed)
      if (line.trim()==='stop') break
    }
  } finally {
    clearTimeout(timeout)
    input.close()
    server.closeAllConnections()
    await new Promise(ok=>server.close(ok))
  }
  if (results.size!==8 || failed) throw Error('Incomplete browser verification')
  console.log('Owner reload and signed-out and cross-account denials verified in the local UI.')
}
