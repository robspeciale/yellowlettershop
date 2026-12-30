// Run with Node 22+ from the YLS root after a local build. Loopback only.
// The regular YLS login owns the browser session. This server never signs it in.
// Optional --retry adds console commands. Use "revise ALPHA", "expire ALPHA",
// "missing ALPHA" or "restore ALPHA" for a draft, "read-error ALPHA" for its
// last file, "partial ALPHA", "interrupt ALPHA" or "short ALPHA" before generation.
// "short" simulates a preview with 30 seconds left on the UI clock only.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { execFileSync } from 'node:child_process'
import { createServerClient, parseCookieHeader } from '@supabase/ssr'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { PDFDocument, rgb } from 'pdf-lib'
import { localAccounts } from '../reconciliation/staff-session.mjs'
import { browserCards, browserRecipients, browserRecords, currentPreview, previewDraft, previewReads, previewReceipt, senderRecord } from './preview-records.mjs'

const local = 'http://127.0.0.1:3010'
const check = (ok, message) => { if (!ok) throw Error(message) }
const retry = process.argv.length === 4 && process.argv[3] === '--retry'
check((retry || process.argv.length === 3) && process.argv[2] === '--local' && process.env.NODE_ENV !== 'production', 'Local only')
check(execFileSync('docker',['context','show'],{encoding:'utf8'}).trim()==='desktop-linux' && !process.env.DOCKER_HOST &&
  execFileSync('docker',['context','inspect','desktop-linux','-f','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim()==='npipe:////./pipe/dockerDesktopLinuxEngine','Check Docker Desktop')
const config=localAccounts()
const env = parse(readFileSync('.env.local'))
const db = env.NEXT_PUBLIC_SUPABASE_URL
const bucket='design-previews'
const localFetch = globalThis.fetch
const transport = {fetch(url,options) {
  check(new URL(typeof url==='string'?url:url.url??url).origin===new URL(db).origin,'Nonlocal access blocked')
  return localFetch(url,{...options,redirect:'error'})
}}
const client=(key)=>createClient(db,key,{global:transport,auth:{persistSession:false,autoRefreshToken:false}})
const admin=client(env.SUPABASE_SERVICE_ROLE_KEY)
const store=admin.storage.from(bucket)
const isPrivate=async()=>check((await admin.storage.getBucket(bucket)).data?.public===false,'Verify private storage')
await isPrivate()
const records=[]
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
async function prepare(label,password) {
  const email='preview-session-'+randomUUID()+'@example.invalid'
  const user=(await admin.auth.admin.createUser({email,password,email_confirm:true})).data.user
  check(user?.email===email,'Account setup failed')
  const account = { email, label, owner: user.id, draft: randomUUID(), files: {} }
  records.push(account)
  const profile = await admin.from('user_profiles').select('role').eq('user_id', user.id).single()
  check(profile.data?.role === 'user', 'Fictional customer only')
  const text = (side) => ({
    id: side, type: 'text', content: label + ' DESIGNER ' + side, x: 25, y: 90, width: 493, height: 60,
    fontFamily: 'arial', fontSize: 26, fontWeight: 'bold', color: '#153C50', zIndex: 1,
  })
  const art = {
    templateId: 'blank', templateName: label + ' Fictional card', formatId: 'postcard_4x6',
    orientation: 'landscape', updatedAt: new Date().toISOString(),
    pages: { front: [text('FRONT')], back: [text('BACK')] },
  }
  const first = label, last = 'Example', street = '100 Test St', city = 'Boston', state = 'MA', zip = '02108'
  const cardId = randomUUID()
  account.state = {
    step: 5, totalSteps: 6, isDraft: true, entryPoint: 'quick_order', validationErrors: {},
    design: { designId: randomUUID(), designJson: art, variablesUsed: [], isCustomDesign: true },
    listData: { dataSource: 'manual_entry', manualRecords: [{ first, last, street, city, state, zip }] },
    columnMapping: { mappedFields: {
      first_name: 'first', last_name: 'last', address_line_1: 'street', city: 'city', state: 'state', zip_code: 'zip',
    } },
    contactCard: { contactCardId:cardId, contactCardData: { id:cardId, userId:account.owner,
      firstName:first, lastName:last, company:'Example', email:label.toLowerCase()+'@example.invalid',
      phone:'202-555-0109', address: { address_line_1:street, address_line_2:'', city, state, zip_code:zip } } },
    accuzipValidation: { orderId: randomUUID(), deliverableRecords: 1, validationMode: 'skipped_dev' },
    mailingOptions: { serviceLevel: 'full_service', includePostage: true, mailPieceFormat: 'postcard_4x6',
      postageType: 'first_class_forever', paperStock: 'standard_14pt', finish: 'matte',
      shippingAddress: { address_line_1: street, city, state, zip_code: zip } },
    campaignOptions: { isSplitCampaign:false, isRepeating:false },
  }
  account.version = 1
  account.updatedAt = art.updatedAt
  account.expiresAt = new Date(Date.now() + 3600000).toISOString()
  account.card = senderRecord(account.state.contactCard, account.updatedAt)
  account.count = 0
  for (const kind of ['designer', 'checkout']) await makeFile(account,kind)
}

async function makeFile(account, kind) {
    const {label, owner, version} = account
    const draft = previewDraft(account)
    const slot = account.files[kind] ? 'attempt' + account.count : kind
    check(!account.files[slot], 'Unexpected fixture collision')
    const id = randomUUID()
    const name = owner + (kind === 'designer' ? '/' : '/proofs/') + id + '.pdf'
    const pdf = await PDFDocument.create()
    for (const side of ['FRONT', 'BACK']) {
      const page = pdf.addPage([504, 360])
      page.drawText(label + ' ' + kind.toUpperCase(), { x: 24, y: 198, size: 35, color: rgb(0.1, 0.3, 0.45) })
      if (retry) page.drawText('DRAFT ' + version, { x: 24, y: 255, size: 24 })
      page.drawText(side + '   /   FICTIONAL ONLY', { x: 24, y: 130, size: 22 })
      page.drawText('LOCAL TEST - DO NOT MAIL', { x: 24, y: 55, size: 14 })
    }
    const bytes = Buffer.from(await pdf.save())
    const issued = new Date().toISOString()
    const put = await store.upload(name, bytes, {
      contentType: 'application/pdf', upsert: false, metadata: { yls_preview: 'temporary-v1' },
    })
    check(!put.error && put.data.path === name, 'Check test upload')
    const url = (kind === 'designer' ? '/api/design/preview' : '/api/orders/proof') + '?id=' + id
    account.files[slot] = { name, id, url, hash: digest(bytes), version }
    if (kind === 'checkout') {
      account.files[slot].review = previewReceipt(draft, id, bytes, issued)
      account.last = account.files[slot]
    }
    return account.files[slot]
}

function control(command) {
  const [mode,label] = command.split(' ')
  const r = records.find(record => record.label === label)
  if (!r) return
  if (mode === 'revise') {
    r.version++
    r.updatedAt = new Date().toISOString()
    const art = r.state.design.designJson
    art.updatedAt = r.updatedAt
    art.templateName = label + ' revision ' + r.version
    art.pages.front[0].content = art.templateName
    r.state.design.designId = randomUUID()
    r.state.contactCard.contactCardData.lastName = 'Revision ' + r.version
    r.card = senderRecord(r.state.contactCard, r.updatedAt)
  } else if (mode === 'expire' && r.last) r.last.expired = true
  else if (mode === 'interrupt') r.interrupt = true
  else if (mode === 'partial') r.partial = true
  else if (mode === 'short') r.short = true
  else if (mode === 'read-error' && r.last) r.last.broken = true
  else if (mode === 'missing' || mode === 'restore') r.missing = mode === 'missing'
  else return
  console.log(label, 'draft', r.version, mode)
}

async function customer(cookie) {
  const jar = parseCookieHeader(cookie).filter(c => /^sb-.+-auth-token(?:\.\d+)?$/.test(c.name))
  if (!jar.length) return
  const session = createServerClient(db, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: transport, cookies: { getAll: () => jar, setAll: () => {} },
  })
  const { data, error } = await session.auth.getUser()
  return !error && records.find(r => r.owner === data.user?.id)
}

async function cleanup() {
  for (const r of records) {
    check((await admin.auth.admin.getUserById(r.owner)).data.user?.email === r.email, 'Identity mismatch')
    for (const { name, hash } of Object.values(r.files)) {
      const file = await store.download(name)
      check(file.data && digest(new Uint8Array(await file.data.arrayBuffer())) === hash, 'Changed object')
      check((await store.remove([name])).data?.[0]?.name === name, 'File removal failed')
    }
    for (const suffix of ['/proofs', '']) check((await store.list(r.owner + suffix)).data?.length === 0, 'Check folder')
    check(!(await admin.auth.admin.deleteUser(r.owner)).error, 'Check user removal')
    const profile = await admin.from('user_profiles').select('role').eq('user_id',r.owner)
    check(profile.data?.length === 0 && (await admin.auth.admin.getUserById(r.owner)).error?.status === 404,
      'Account still present')
  }
  await isPrivate()
  console.log('Verified disposal of', records.length, 'customers and', records.flatMap(r => Object.keys(r.files)).length, 'PDFs.')
}

// Reuse the local build. Clear external integrations and admit only read requests
// to the regular app. Draft and preview POSTs use fictional responses below.
for(const file of ['.env','.env.local','.env.production','.env.production.local']){
  try { for(const k of Object.keys(parse(readFileSync(file)))) process.env[k]='' }
  catch(error){if(error.code!=='ENOENT')throw error}
}
Object.assign(process.env,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_APP_URL:local,REDSTONE_API_TEST:'true'})
config.configure()
globalThis.fetch = previewReads(new URL(db).origin, () => browserRecords(records), localFetch)
const {default:next}=await import('next')
const app=next({dev:false,hostname:'127.0.0.1',port:3010})
await app.prepare()
const handle=app.getRequestHandler()
const code=String(randomInt(100000,1000000))
const pair='proof-test-'+randomBytes(20).toString('hex')+'='+randomBytes(20).toString('hex')
let values, paired=false, bound=false
async function respond(req,res) {
  const {method,url}=req
  const path=url.split('?')[0]
  const reject=()=>res.writeHead(403,{'Cache-Control':'no-store'}).end()
  if(req.headers.host!=='127.0.0.1:3010' || req.headers.origin && req.headers.origin!==local)return reject()
  const cookie=req.headers.cookie??''
  const page=html=>res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none';form-action 'self';frame-ancestors 'none'"}).end(html)
  if(method==='GET' && url==='/__preview/start' && !paired && req.headers['sec-fetch-dest']==='document'){
    if(/sb-.+-auth-token/.test(cookie))return page('Existing sign-in. Stop.')
    paired=true
    res.setHeader('Set-Cookie',pair+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600')
    return page('<h1>Local proof test '+code+'</h1><form method="post" action="/__preview/pair"><label>Alpha<input name="a" type="password" autocomplete="new-password"></label><label>Bravo<input name="b" type="password" autocomplete="new-password"></label><button>Prepare fictional profiles</button></form>')
  }
  if (!cookie.split(/; */).includes(pair)) return reject()
  if(method==='POST' && url==='/__preview/pair' && !bound && !values && req.headers.origin===local &&
    req.headers['sec-fetch-site']==='same-origin' && req.headers['content-type']==='application/x-www-form-urlencoded'){
    let s=''
    for await(const chunk of req){s+=chunk;if(s.length>200)return reject()}
    const data=new URLSearchParams(s)
    const temp=['a','b'].map(k=>data.get(k))
    if(values || bound || temp[0]===temp[1] || !temp.every(v=>/^[a-zA-Z0-9!_-]{30,60}$/.test(v)))return reject()
    values=temp
    return page('Ready to pair '+code+' <a href="/__preview/menu">Continue</a>')
  }
  if (!bound) return reject()
  const json = (data, status = 200) => res.writeHead(status, {
    'Content-Type': 'application/json', 'Cache-Control': 'private, no-store',
  }).end(JSON.stringify(data))
  if (method === 'GET' && path === '/__preview/menu') {
    const active = await customer(cookie)
    return page('<h1>Local preview session</h1><h2>' + (active?.label || 'Signed out') + '</h2>' +
      records.map(a => '<p>' + a.label + ' ' + a.email + '</p>' +
        '<p><a href="/design/customize?draftId=' + a.draft + '">' + a.label + ' designer</a> ' +
        '<a href="/orders/new?draftId=' + a.draft + '">' + a.label + ' checkout</a> ' +
        Object.entries(a.files).map(([kind, f]) => '<a href="' + f.url + '">' + a.label + ' ' + kind + ' PDF</a>').join(' ') +
        '</p>').join('') + '<p><a href="/?auth=login">Regular sign in</a> <a href="/">Home</a></p>')
  }
  if (path === '/__preview/away' && method === 'GET') return page('<h1>Neutral page</h1>')
  if (path.startsWith('/api/')) {
    const proof = ['/api/design/preview', '/api/orders/proof'].includes(path)
    if (method === 'GET' && proof && records.some(r => Object.values(r.files).some(f => f.url === url))) {
      if (retry) {
        const reader = await customer(cookie)
        const file = reader && Object.values(reader.files).find(f => f.url === url)
        if (file?.broken) {
          console.log(reader.label, 'read draft', file.version, 'simulated lost read')
          file.broken = false
          return res.destroy()
        }
      }
      // Actual production-build handler, including authentication and file checks.
      res.once('finish', () => console.log(path, 'PDF', res.statusCode))
      return handle(req, res)
    }
    const viewer = await customer(cookie)
    if (!viewer) return json({ error: 'Sign in' }, 401)
    const expectedOwner = req.headers['x-yls-viewer']
    if (expectedOwner !== undefined) {
      if (expectedOwner !== viewer.owner) return json({ error: 'Check the current account.' }, 409)
      res.setHeader('X-YLS-Viewer', 'matched')
    }
    if (method === 'GET') {
      if (path === '/api/contact-cards') return json(browserCards(viewer))
      if (path === '/api/orders/drafts/' + viewer.draft) {
        if (retry) console.log(viewer.label, 'draft GET', viewer.missing ? 'missing' : viewer.version)
        if (viewer.missing) return json({error:'Missing draft'},404)
        return json({updatedAt: viewer.updatedAt, orderState: viewer.state})
      }
      if (path.startsWith('/api/orders/drafts/')) return json({error: 'Missing draft'}, 404)
      if (path === '/api/designer/fonts') return json({ fonts: [] })
      if (path === '/api/assets') return json([])
    }
    if (method !== 'POST' || req.headers.origin !== local || !(proof || path === '/api/orders/drafts' ||
        path === '/api/orders/proof/approve' || path === '/api/designer/recipients')) return reject()
    let input = ''
    for await (const chunk of req) { input += chunk; if (input.length > 64000) return reject() }
    const data = JSON.parse(input)
    if (path === '/api/designer/recipients') {
      const result = browserRecipients(viewer, expectedOwner, data)
      return result && path === url ? json(result) : json({ error: 'Check the current sample.' }, 409)
    }
    if (path === '/api/orders/proof/approve') {
      const sample = viewer.last
      const valid = currentPreview(viewer, sample) && sample.version === viewer.version &&
        data.orderId === viewer.draft && data.previewId === sample.id && data.pdfHash === sample.hash &&
        data.totalPrice === 1.65 && data.quoteRevision === sample.review.quote_revision && data.designLocked === true &&
        data.termsAccepted === true && JSON.stringify(data.pages) === '[1,2]'
      console.log(viewer.label, 'simulated review', valid ? 'matched' : 'blocked', viewer.version)
      if (!valid) return json({error:'Review required'},409)
      sample.receipt ??= { approvalId: randomUUID(), approvedAt: new Date().toISOString() }
      sample.review.approval_id = sample.receipt.approvalId
      sample.review.approved_at = sample.receipt.approvedAt
      return json(sample.receipt)
    }
    if (path === '/api/design/preview') {
      if (data.recipient !== undefined || data.designState?.templateName !== viewer.state.design.designJson.templateName ||
          data.draft?.draftId !== viewer.draft || data.draft.revision !== viewer.updatedAt ||
          data.draft.senderId !== viewer.state.contactCard.contactCardId) return reject()
      return json({ pdfUrl: viewer.files.designer.url, previewId: viewer.files.designer.id, widthIn: 4.25, heightIn: 6.25, dpi: 300 })
    }
    if ((data.orderId || data.orderState?.orderId) !== viewer.draft) return reject()
    if (path === '/api/orders/drafts') {
      if (retry && (viewer.missing || data.expectedUpdate !== viewer.updatedAt)) return json({error:'Draft changed'},409)
      viewer.updatedAt = new Date().toISOString()
      return json({ orderId: viewer.draft, updatedAt: viewer.updatedAt })
    }
    const current = data.orderState?.design?.designId === viewer.state.design.designId &&
      isDeepStrictEqual(data.orderState?.contactCard, viewer.state.contactCard)
    viewer.count++
    if (retry) console.log(viewer.label, 'proof POST', viewer.count, current ? 'current' : 'STALE', 'draft',viewer.version)
    if (!current || viewer.missing) return json({error:'Reload the current draft.'},409)
    let file = viewer.last
    if ((retry && viewer.count > 1) || !currentPreview(viewer, file)) file = await makeFile(viewer,'checkout')
    if (!currentPreview(viewer,file)) return json({error:'Reload the current draft.'},409)
    if (retry) {
      if (viewer.partial) {
        viewer.partial = false
        console.log(viewer.label, 'simulated truncated generation response')
        res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'})
        return res.end('{"proofId":')
      }
      if (viewer.interrupt) {
        viewer.interrupt = false
        console.log(viewer.label, 'simulated loss after generation')
        return res.destroy()
      }
    }
    const generatedAt = viewer.short ? new Date(Date.now() - 1770000).toISOString() : file.review.issued_at
    viewer.short = false
    return json({ proofUrl: file.url, proofId: file.id, generatedAt, pricing: {
      recordCount: 1, quoteRevision: file.review.quote_revision, basePrice: 1, addOnServices: [], postageCharges: 0.65,
      shippingCharges: 0, taxAmount: 0, totalPrice: 1.65, pricePerPiece: 1.65,
    } })
  }
  if (method !== 'GET') return reject()
  res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: http://localhost:42440 http://127.0.0.1:42440; frame-ancestors 'none'; form-action 'self'")
  return handle(req,res)
}
const server=createServer((req,res)=>respond(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()}))
await new Promise((yes,no)=>server.once('error',no).listen(3010,'127.0.0.1',yes))
console.log('Ready at '+local+'/__preview/start. Confirm browser code using seed, open /__preview/menu, use /__preview/away for navigation, then stop.')
const input=createInterface({input:process.stdin})
setTimeout(()=>input.close(),50*60_000).unref()
process.on('SIGINT',()=>input.close())
try {
 for await (const line of input) {
  if(line.trim()==='stop') break
  if (retry && bound) control(line.trim())
  if(line.trim()==='seed '+code && values && !bound) {
    await prepare('ALPHA',values[0])
    await prepare('BRAVO',values[1])
    values=undefined
    bound=true
    console.log('Two disposable ordinary users, four PDFs and two in-memory drafts ready')
  }
 }
} catch {
 console.error('Local proof test stopped. Check the last successful step.')
 process.exitCode=1
} finally {
 server.close()
 server.closeAllConnections()
 await cleanup()
 await app.close()
 process.exit(process.exitCode??0)
}
