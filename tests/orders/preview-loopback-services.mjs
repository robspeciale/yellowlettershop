// Only used by the single-host preview exercise. No remote transport.
import { randomUUID } from 'node:crypto'
import { createServerClient, parseCookieHeader } from '@supabase/ssr'
import { browserRecords, previewReads } from './preview-records.mjs'
import { fictionalDraft, fixtureFile, previewAction } from './preview-loopback-data.mjs'

export const origin = 'http://127.0.0.37:3010'
export const anon = 'fictional-anon'
export const inputPlaceholder = 'Example-Only-42'
const deny = (status = 403) => Response.json({ error:'Local review only.' }, { status })
const routes = {
  designer:'/design/customize?draftId=',
  checkout:'/orders/new?draftId=',
}
export function navigation(account, destination) {
  if (!(destination in routes) || !Object.hasOwn(routes, destination)) throw Error('Unknown fixture path')
  return routes[destination] + account.draft
}

export function localAccounts() {
  const accounts = ['ALPHA','BRAVO'].map(fictionalDraft)
  const sessions = new Map()
  const byToken = token => sessions.get(token)?.account
  const read = previewReads(origin, () => browserRecords(accounts))
  const within = url => url.origin === origin && !url.username && !url.password
  const from = request => request.headers.get('authorization')?.replace(/^Bearer /,'')
  const authorized = token => {
    const result = sessions.get(token)
    if (!result || result.expires_at * 1000 <= Date.now()) return
    return result
  }

  async function identity(request, client = false) {
    const url = new URL(request.url)
    if (!within(url)) return deny()
    if (client && request.headers.get('apikey') !== anon) return deny()
    const path = url.pathname
    if (client && request.method === 'POST' && path === '/auth/v1/token' &&
        url.search === '?grant_type=password') {
      const input = await request.json().catch(() => null)
      if (!input || typeof input !== 'object') return deny(400)
      const { email, password } = input
      const account = accounts.find(item => item.email === email)
      if (!account || password !== inputPlaceholder) return deny(400)
      const user = { id:account.owner, email:account.email, created_at:account.updatedAt,
        aud:'authenticated', role:'authenticated', app_metadata:{ provider:'email', providers:['email'] },
        user_metadata:{ full_name:account.label + ' Example' } }
      const expires_at = Math.floor(Date.now() / 1000) + 3600
      const access_token = 'fixture-' + randomUUID()
      sessions.set(access_token,{ user, account, expires_at })
      return Response.json({ user, access_token, expires_in:3600, expires_at,
        token_type:'bearer', refresh_token:'unusable-' + randomUUID() })
    }
    const token = from(request)
    const session = authorized(token)
    if (!session) return deny(401)
    if (path === '/auth/v1/user' && request.method === 'GET') return Response.json(session.user)
    if (client && path === '/auth/v1/logout' && request.method === 'POST') {
      sessions.delete(token)
      return new Response(null, { status:204 })
    }
    return deny()
  }

  // The built checkout download reads the exact synthetic session, PDF,
  // active draft, saved sender and review. Unknown requests cannot fall
  // through to an external fetch or the developer's database.
  async function service(input, init) {
    const request = new Request(input,init)
    const url = new URL(request.url)
    if (!within(url) || request.method !== 'GET') return deny()
    if (url.pathname === '/auth/v1/user') return identity(request)
    if (from(request) !== 'fictional-service') return deny()
    if (url.pathname.startsWith('/rest/v1/')) return read(request)
    const file = /^\/storage\/v1\/object\/(info\/)?design-previews\/([a-f0-9-]{36})\/proofs\/([a-f0-9-]{36})\.pdf$/.exec(url.pathname)
    if (!file || url.search) return deny()
    const who = accounts.find(account => account.owner === file[2])
    const item = who && fixtureFile(who, '/api/orders/proof?id=' + file[3])
    if (!item) return Response.json({ statusCode:'404', error:'Missing file', message:'Unavailable.' }, { status:404 })
    if (file[1]) return Response.json({
      name:who.owner + '/proofs/' + item.id + '.pdf', bucket_id:'design-previews',
      created_at:item.issuedAt, metadata:{ yls_preview:'temporary-v1' },
    })
    return new Response(item.bytes, { headers:{ 'Content-Type':'application/pdf' } })
  }

  async function current(cookie) {
    if (!cookie) return
    const jar = parseCookieHeader(cookie)
    const client = createServerClient(origin, anon, {
      global:{ fetch:service }, cookies:{ getAll:() => jar, setAll:() => {} },
    })
    const { data, error } = await client.auth.getUser()
    if (error) return
    return accounts.find(a => a.owner === data.user?.id)
  }

  async function handle(request) {
    const url = new URL(request.url)
    const path = url.pathname
    if (!within(url) || !['GET','POST'].includes(request.method)) return deny()
    if (request.method === 'POST' && request.headers.get('origin') !== origin) return deny()
    if (path.startsWith('/auth/v1/')) return identity(request, true)
    if (!path.startsWith('/api/')) return deny()
    const account = await current(request.headers.get('cookie'))
    if (!account) return deny(401)
    const token = from(request)
    if (token && (!authorized(token) || byToken(token) !== account)) return deny()
    const expected = request.headers.get('X-YLS-Viewer')
    if (expected !== null && expected !== account.owner) return deny(409)
    if (request.method === 'GET' && path === '/api/design/preview') {
      const pdf = fixtureFile(account, path + url.search)
      if (!pdf || pdf.kind !== 'designer') return deny(404)
      return new Response(pdf.bytes, { headers:{ 'Content-Type':'application/pdf' } })
    }
    if (request.method === 'GET' && path === '/api/orders/catalog' && !url.search) {
      return Response.json({ product:{ format:'postcard_4x6',orientation:'landscape' } })
    }
    if (url.search || (!expected && (request.method !== 'GET' ||
        !['/api/assets','/api/designer/fonts','/api/contact-cards'].includes(path)))) return deny()
    let data
    if (request.method === 'POST') {
      const allowed = ['/api/orders/proof', '/api/orders/proof/approve', '/api/design/preview',
        '/api/designer/recipients', '/api/accuzip/results/' + account.state.accuzipValidation.orderId]
      if (!allowed.includes(path)) return deny(404)
      try { data = await request.json() } catch (error) {
        if (error instanceof SyntaxError) return deny(400)
        throw error
      }
    }
    const answer = await previewAction(account, path, data)
    if (expected) answer.headers.set('X-YLS-Viewer','matched')
    return answer
  }
  return { accounts, current, service, handle }
}
