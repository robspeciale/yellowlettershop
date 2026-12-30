// Run only against the isolated build described in tests/orders/README.md.
// Regular Next pages and checkout PDF GET. No API writes to the application.
import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { anon, inputPlaceholder, localAccounts, navigation, origin } from './preview-loopback-services.mjs'

const { hostname, host, port } = new URL(origin)
if (process.argv.length !== 3 || process.argv[2] !== '--fictional' || process.env.NODE_ENV === 'production' ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== origin || process.env.NEXT_PUBLIC_APP_URL !== origin ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== anon || process.env.SUPABASE_SERVICE_ROLE_KEY !== 'fictional-service') {
  throw Error('Use the isolated test configuration only.')
}
const assets = '.next/static'
const chunks = readdirSync(assets,{ recursive:true }).filter(f => f.endsWith('.js'))
const flags = new Set()
for (const name of chunks) {
  const js = readFileSync(join(assets,name),'utf8')
  for (const expected of [origin, anon]) if (js.includes(expected)) flags.add(expected)
  if (/fictional-service|sk_test_offline|SUPABASE_SERVICE_ROLE_KEY|https:\/\/[\w-]+\.supabase\.co/.test(js)) {
    throw Error('Stop and check this build.')
  }
}
if (flags.size !== 2) throw Error('The current build does not use the test origin and anonymous placeholder.')

// Prevent Next from filling unset values from local environment files. The
// parent process supplies only fictional settings, never account credentials.
process.env.NODE_ENV = 'production'
process.env.NEXT_TELEMETRY_DISABLED = '1'
for (const file of ['.env','.env.local','.env.production','.env.production.local']) {
  try {
    const names = readFileSync(file,'utf8').matchAll(/^\s*(?:export\s+)?([a-zA-Z_][a-zA-Z_0-9]*)\s*=/gm)
    for (const [,name] of names) process.env[name] ??= ''
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
const local = localAccounts()
globalThis.fetch = local.service
const { default: next } = await import('next')
const app = next({ dev:false, hostname, port:Number(port) })
await app.prepare()
const pages = app.getRequestHandler()
const pair = 'yls-rehearsal=' + randomUUID()
const policy = [
  "default-src 'self'", "connect-src 'self' blob:", "img-src 'self' data: blob:",
  "font-src 'self' data:", "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'", "frame-ancestors 'none'", "form-action 'self'",
  "base-uri 'self'", "object-src 'none'", "worker-src 'self' blob:",
].join('; ')
const events = new Map()
// Only the four public homepage font definitions. Do not allow arbitrary JSON.
const fonts = new Set(['Pacifico','Parisienne','SatisfySL','shadows-into-light'].map(f => '/fonts/' + f + '.json'))
function requestGroup(path, headers) {
  if (path === '/favicon.ico') return 'Favicon'
  if (fonts.has(path)) return 'Homepage font'
  if (path.startsWith('/_next/static/')) return 'Built asset'
  if (headers.rsc === '1') return 'Other navigation data'
  const dest = headers['sec-fetch-dest']
  return ['image','document','font','script','style','worker','empty'].includes(dest) ? dest : 'Other'
}
function record(name, status) {
  const key = name + ' ' + status
  events.set(key,(events.get(key) ?? 0) + 1)
}
function report() {
  console.log('Request totals',Object.fromEntries(events))
}
function menu(active) {
  const entry = (a,kind) => {
    const target = navigation(a, kind)
    return '<li><a href="' + (active ? target : '/?auth=login&amp;redirectedFrom=' + encodeURIComponent(target)) +
      '">' + a.label + ' ' + kind + '</a></li>'
  }
  return '<h1>Fictional YLS browser review</h1><p>' + (active?.label ?? 'Signed out') + '</p>' +
    '<p>Offline accounts only. Use ' + inputPlaceholder + ' for this exercise.</p>' +
    local.accounts.map(a => '<h2>' + a.email + '</h2><ul>' +
      entry(a,'designer') + entry(a,'checkout') + '</ul>').join('') +
    '<a href="/__preview/away">Neutral page</a>'
}

let paired = false
async function serve(req, res) {
  const { method, headers } = req
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Content-Security-Policy',policy)
  res.setHeader('Referrer-Policy','same-origin')
  const deny = () => res.writeHead(403).end()
  if (!['GET','POST'].includes(method) || headers.host !== host ||
      headers.origin && headers.origin !== origin || method === 'POST' && headers.origin !== origin ||
      headers['next-action'] || headers['x-middleware-subrequest']) return deny()
  const url = new URL(req.url, origin)
  if (url.origin !== origin || req.url !== url.pathname + url.search) return deny()
  const cookie = headers.cookie ?? ''
  const path = url.pathname
  const html = body => res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' }).end(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>YLS local exercise</title>' +
    '<body><main>' + body + '</main></body></html>')
  if (path === '/__preview/start' && method === 'GET' && !paired && headers['sec-fetch-dest'] === 'document') {
    if (/sb-.+-auth-token/.test(cookie)) return html('This browser origin is busy. Leave it unchanged.')
    paired = true
    res.setHeader('Set-Cookie',pair + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600')
    return html('<a href="/__preview/menu">Open fictional customer list</a>')
  }
  if (!paired || !cookie.split(/; */).includes(pair)) return deny()
  if (method === 'GET' && path === '/__preview/menu') return html(menu(await local.current(cookie)))
  if (method === 'GET' && path === '/__preview/away') return html('<h1>Neutral page</h1><a href="/__preview/menu">Menu</a>')
  if (method === 'GET' && path === '/__preview/end' && !await local.current(cookie)) {
    res.setHeader('Set-Cookie','yls-rehearsal=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
    return html('Signed out. Fictional exercise closed.')
  }
  if (method === 'GET' && path === '/api/orders/proof') {
    res.once('finish', () => record('Built checkout PDF',res.statusCode))
    return pages(req,res)
  }
  if (path.startsWith('/auth/v1/') || path.startsWith('/api/')) {
    let value = ''
    for await (const part of req) {
      value += part
      if (value.length > 64000) return deny()
    }
    const request = new Request(url, { method, headers, ...(method === 'POST' && { body:value }) })
    const reply = await local.handle(request)
    record(method + ' ' + path.replace(/[0-9a-f-]{36}/gi,'{id}'), reply.status)
    for (const name of ['content-type','x-yls-viewer']) {
      const v = reply.headers.get(name)
      if (v) res.setHeader(name,v)
    }
    res.writeHead(reply.status)
    return res.end(Buffer.from(await reply.arrayBuffer()))
  }
  if (method !== 'GET') return deny()
  if (path === '/favicon.ico') return res.writeHead(204).end()
  if (fonts.has(path) || ['/','/login','/design/customize','/orders/new'].includes(path) ||
      path.startsWith('/_next/static/') || /^\/[\w./-]+\.(png|webp|svg|jpg|ico|woff2)$/.test(path)) {
    res.once('finish', () => { if (res.statusCode >= 400) record(requestGroup(path, headers),res.statusCode) })
    return pages(req,res)
  }
  if (headers['next-router-prefetch'] || headers.purpose === 'prefetch') return res.writeHead(204).end()
  record('Unlisted ' + requestGroup(path,headers),403)
  return deny()
}

const server = createServer((req,res) => serve(req,res).catch(() => {
  record('Unhandled local request',500)
  if (!res.headersSent) res.writeHead(500)
  res.end()
}))
await new Promise((resolve,reject) => server.once('error',reject).listen(Number(port),hostname,resolve))
console.log('Ready',origin + '/__preview/start')
const input = createInterface({ input:process.stdin })
const end = setTimeout(() => input.close(), 50 * 60_000)
process.on('SIGINT', () => input.close())
try {
  for await (const line of input) {
    if (line.trim() === 'stop') break
    if (line.trim() === 'report') report()
  }
} finally {
  clearTimeout(end)
  server.close()
  server.closeAllConnections()
  report()
  await app.close()
  console.log('Stopped fictional preview exercise')
  process.exit(0)
}
