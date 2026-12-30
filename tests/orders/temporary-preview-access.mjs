// Standalone local integration check. Run with node tests/orders/temporary-preview-access.mjs --local.
// Add --review-db to use the real review migration and REST queries in disposable PostgreSQL.
// Add --built after a local build to repeat the reads through Next.js with session cookies.
// Real YLS preview handlers, auth, PDF rendering and local private Storage. Only the
// fictional checkout inputs and supplier qualification live in this test process.
import { createRequire } from 'node:module'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync, fork } from 'node:child_process'
import { once } from 'node:events'
import { mock } from 'node:test'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { PDFDocument } from 'pdf-lib'
import { localAccounts } from '../reconciliation/staff-session.mjs'
import { previewSnapshot, senderRecord } from './preview-records.mjs'

const require = createRequire(import.meta.url)
require('../setup/register.js')
const { NextRequest } = require('next/server')
const { sampleArtwork, sampleCard, candidate } = require('./postcard-sample')
const { mapDirectRecords } = require('@/lib/orders/accuzip-intake')
const { previewPath } = require('@/lib/orders/preview-retention')
const { pilotValidationPolicy } = require('@/lib/orders/pilot-validation')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const people = []
const files = new Map()
const bucket = 'design-previews'
const local = 'http://127.0.0.1:3010'
const built = process.argv[3] === '--built'
const migrated = process.argv[3] === '--review-db'
let reviewDb
const request = globalThis.fetch
let server
const vendor = randomUUID()
const product = candidate(vendor)
const tables = {
  order_drafts: [], checkout_reviews: [], saved_designs: [], contact_cards: [], accuzip_validation_jobs: [], mailing_list_records: [],
  pricing_config: [
    ['mail_piece', 'postcard_4x6', 100], ['postage', 'first_class_forever', 65],
    ['paper_stock', 'standard_14pt', 0], ['finish', 'matte', 0], ['shipping', 'full_service', 0],
  ].map(([category, key, unit_amount]) => ({
    category, key, unit_amount, is_active: true, pricing_model: category === 'shipping' ? 'flat' : 'per_unit',
  })),
}
let admin, storage, guest, serviceOrigin, phase = 'local preflight'
class TestFailure extends Error {}
const check = (ok, label) => { if (!ok) throw new TestFailure(label) }
const fail = label => { console.error('FAILED:', label); process.exitCode = 1 }

function configure() {
  check(process.argv.length === (built || migrated ? 4 : 3) && process.argv[2] === '--local' &&
    process.env.NODE_ENV !== 'production', 'Local only')
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
  check(!process.env.DOCKER_HOST && docker('context', 'show') === 'desktop-linux' &&
    docker('context', 'inspect', 'desktop-linux', '-f', '{{.Endpoints.docker.Host}}') === 'npipe:////./pipe/dockerDesktopLinuxEngine',
  'Verify Docker Desktop')
  // Checks the YLS container and exact loopback port before using local credentials.
  localAccounts().configure()
  const env = process.env
  env.NODE_ENV = 'test'
  env.ACCUZIP_CACHE_ONLY = 'true'
  check(!pilotValidationPolicy.pilotOpen && !pilotValidationPolicy.paidValidation && !pilotValidationPolicy.freeMonthStarted,
    'Pilot must remain closed')
  serviceOrigin = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin
  const net = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    const target = new URL(typeof url === 'string' ? url : url.url ?? url)
    check(target.origin === serviceOrigin && /^\/(auth|rest|storage)\/v1\//.test(target.pathname), 'Nonlocal access denied')
    return net(url, { ...options, redirect: 'error' })
  }
  admin = client(env.SUPABASE_SERVICE_ROLE_KEY)
  guest = client()
  storage = admin.storage.from(bucket)
}

// Isolate Next from the mock catalog, guest cookie client and TS loader.
async function serveReads() {
  const records = previewSnapshot(tables)
  server = fork(new URL('./temporary-preview-server.mjs', import.meta.url), ['--local'], {
    windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
  const ready = Promise.race([
    once(server, 'message', { signal: AbortSignal.timeout(90000) }), once(server, 'exit'),
  ])
  server.send(records)
  check((await ready)[0] === 'listening', 'Read-only local app unavailable')
}
function client(key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  return createClient(serviceOrigin, key, {
    global: { fetch: globalThis.fetch }, auth: { autoRefreshToken: false, persistSession: false },
  })
}

// No new checkout or draft data goes to the regular local database.
function from(name) {
  if (reviewDb && (name === 'order_drafts' || name === 'checkout_reviews')) return reviewDb.from(name)
  check(Object.hasOwn(tables, name), 'Unexpected checkout source')
  let rows = tables[name]
  let update
  const result = () => ({ data: structuredClone(rows), count: rows.length, error: null })
  return {
    upsert(row) {
      check(name === 'checkout_reviews' && tables.order_drafts.some(d => d.id === row.draft_id &&
        d.user_id === row.owner_id && d.updated_at === row.draft_revision), 'Unexpected review')
      tables.checkout_reviews = [...rows.filter(r => r.draft_id !== row.draft_id), structuredClone(row)]
      return { error: null }
    },
    update(change) {
      check(name === 'checkout_reviews' && change.approval_id && change.approved_at, 'Unexpected update')
      update = change
      return this
    },
    match(fields) { for (const [key, value] of Object.entries(fields)) this.eq(key, value); return this },
    is(key, value) { return this.eq(key, value) },
    select() { return this },
    eq(k, value) { rows = rows.filter(row => row[k] === value); return this },
    in(k, values) { rows = rows.filter(row => values.includes(row[k])); return this },
    or() { check(name === 'mailing_list_records' && rows.length === 0, 'Unexpected exclusions'); return this },
    order() { return this },
    range() { return result() },
    maybeSingle() {
      check(rows.length < 2, 'Ambiguous source')
      if (update && rows[0]) Object.assign(rows[0], update)
      return { data: result().data[0] ?? null, error: null }
    },
    then(resolve) { return resolve(result()) },
  }
}

function checkout(owner, label) {
  const art = sampleArtwork()
  art.pages.front[0].content = label + ' CHECKOUT ONLY'
  const designId = randomUUID()
  tables.saved_designs.push({ id: designId, user_id: owner, design_data: art })
  const card = sampleCard(owner, randomUUID())
  const sender = card.contactCardData
  const { address } = sender
  tables.contact_cards.push(senderRecord(card, new Date().toISOString()))
  const jobId = randomUUID()
  const mapping = { firstName: 'first', lastName: 'last', address: 'street', city: 'city', state: 'state', zipCode: 'zip' }
  const manualRecords = ['One', 'Two'].map((first, i) => ({
    id: randomUUID(), first, last: 'Example', street: (i + 1) + ' TEST ST', city: 'BOSTON', state: 'MA', zip: '02108',
  }))
  const records = mapDirectRecords(manualRecords, mapping)
  // Fictional cache records never leave memory. No validation provider or billing code runs.
  tables.accuzip_validation_jobs.push({
    id: jobId, user_id: owner, status: 'completed', total_records: 2, deliverable_count: 2,
    column_mapping: { ...mapping, validationMode: 'live' }, completed_at: new Date().toISOString(),
    records_data: records, validated_records: records.map(row => ({
      ...row, is_deliverable: true, was_standardized: true, validation_errors: null,
      standardized_address: { address_line_1: row.address_line_1, city: row.city, state: row.state, zip: row.zip, zip_plus_4: '0005' },
    })),
  })
  const orderId = randomUUID()
  const orderState = {
    orderId, design: { designId, designJson: art }, contactCard: card, listData: { manualRecords },
    accuzipValidation: { orderId: jobId }, mailingOptions: {
      mailPieceFormat: art.formatId, serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever',
      paperStock: 'standard_14pt', finish: 'matte', shippingAddress: address,
    },
  }
  tables.order_drafts.push({ id: orderId, user_id: owner, status: 'active', updated_at: new Date().toISOString(),
    expires_at: new Date(Date.now()+3600000).toISOString(), order_state: structuredClone(orderState) })
  return { orderState }
}

async function createCustomer(label) {
  const email = 'preview-' + randomUUID() + '@example.invalid'
  const password = randomBytes(32).toString('hex') + 'Z2!'
  const { data: { user } } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  check(user?.email === email, 'Disposable account setup failed')
  const cookies = new Map()
  const session = createServerClient(serviceOrigin, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { fetch: globalThis.fetch },
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: items => items.forEach(({ name, value }) => value ? cookies.set(name, value) : cookies.delete(name)),
    },
  })
  const account = { owner: user.id, email, label, session, cookies }
  people.push(account)
  const profile = await admin.from('user_profiles').select('role').eq('user_id', user.id).single()
  check(profile.data?.role === 'user', 'Expected ordinary customer')
  const login = await account.session.auth.signInWithPassword({ email, password })
  check(login.data.user?.id === user.id && cookies.size, 'Customer authentication failed')
  account.checkout = checkout(user.id, label)
  const designState = sampleArtwork()
  designState.pages.front[0].content = label + ' DESIGNER ONLY'
  account.designer = { designState, formatId: designState.formatId, orientation: designState.orientation, addCropMarks: true }
}

async function headers(account) {
  if (!account) return {}
  const { data: { session } } = await account.session.auth.getSession()
  check(session?.user.id === account.owner, 'Wrong test session')
  return { authorization: 'Bearer ' + session.access_token }
}

function routes() {
  const service = require('@/utils/supabase/service')
  mock.method(service, 'createServiceClient', () => admin)
  const writer = {
    async upload(path, bytes, options) {
      check(previewPath.test(path) && people.some(p => path.startsWith(p.owner + '/')) &&
        options.upsert === false && options.metadata?.yls_preview === 'temporary-v1', 'Unexpected file')
      check(!files.has(path), 'Repeated object')
      const saved = await storage.upload(path, bytes, options)
      if (!saved.error) files.set(path, digest(bytes))
      return saved
    },
    async info(path) {
      check(previewPath.test(path) && people.some(p => path.startsWith(p.owner + '/')), 'Unexpected metadata path')
      const info = await storage.info(path)
      if (files.has(path)) check(info.data?.metadata?.ylsPreview === 'temporary-v1', 'Missing marker')
      else check(info.error && !info.data, 'Unexpected metadata result')
      return info
    },
    download(path) {
      check(files.has(path), 'Unexpected download')
      return storage.download(path)
    },
  }
  mock.method(service, 'createClient', () => ({
    from, storage: { from(name) { check(name === bucket, 'Unexpected bucket'); return writer } },
  }))
  // Use the same Next server condition as the standalone checkout fixture.
  require('tsconfig-paths').register({
    baseUrl: process.cwd(),
    paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
  })
  return {
    designer: require('@/app/api/design/preview/route'),
    checkout: require('@/app/api/orders/proof/route'),
    approval: require('@/app/api/orders/proof/approve/route'),
  }
}

async function run() {
  configure()
  check((await admin.storage.getBucket(bucket)).data?.public === false, 'Private bucket required')
  if (migrated) {
    phase = 'disposable checkout review database'
    const { openReviewDb } = await import('./disposable-review-db.mjs')
    reviewDb = await openReviewDb()
    check(reviewDb && typeof reviewDb.seed === 'function', 'Disposable database unavailable')
  }
  phase = 'route loading'
  const handlers = routes()
  const catalog = require('@/lib/orders/production-check')
  check(catalog.approvedProducts.length === 0, 'Check current catalog')
  const cookieClient = require('@/utils/supabase/server')
  // The standalone server has no Next.js cookie context. Use an empty guest session.
  mock.method(cookieClient, 'createClient', () => guest)
  async function issue(kind, account, input) {
    const url = local + '/api/' + (kind === 'designer' ? 'design/preview' :
      kind === 'approval' ? 'orders/proof/approve' : 'orders/proof')
    const response = await handlers[kind].POST(new NextRequest(url, {
      method: 'POST', headers: { ...await headers(account), 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    }), {})
    if (response.ok) check(response.headers.get('cache-control') === 'private, no-store', 'Metadata may be cached')
    return { status: response.status, body: await response.json() }
  }
  phase = 'fictional customer preparation'
  for (const label of ['ALPHA', 'BRAVO']) await createCustomer(label)
  check(people[0].owner !== people[1].owner, 'Accounts must be distinct')
  if (reviewDb) {
    phase = 'fictional draft insert'
    for (const draft of tables.order_drafts) await reviewDb.seed(draft)
  }
  const previews = []
  async function generate(person, kind) {
    phase = person.label + ' ' + kind + ' creation'
    const { status, body } = await issue(kind, person, person[kind])
    check(status === 200, 'Preview setup failed')
    const id = kind === 'designer' ? body.previewId : body.proofId
    const link = kind === 'designer' ? body.pdfUrl : body.proofUrl
    const url = new URL(link, local)
    const path = person.owner + (kind === 'designer' ? '/' : '/proofs/') + id + '.pdf'
    const route = kind === 'designer' ? '/api/design/preview' : '/api/orders/proof'
    check(files.has(path) && link === route + '?id=' + id &&
      !JSON.stringify(body).includes('/storage/v1/'), 'Unexpected preview link')
    const original = await storage.download(path)
    check(original.data && digest(new Uint8Array(await original.data.arrayBuffer())) === files.get(path), 'Stored PDF mismatch')
    if (kind === 'checkout') {
      phase = person.label + ' checkout approval'
      const other = people.find(p => p !== person)
      const bytes = await original.data.arrayBuffer()
      const pages = (await PDFDocument.load(bytes)).getPageIndices().map(i => i + 1)
      const input = { orderId: person.checkout.orderState.orderId, previewId: id, pdfHash: digest(new Uint8Array(bytes)),
        totalPrice: body.pricing.totalPrice, quoteRevision: body.pricing.quoteRevision,
        designLocked: true, termsAccepted: true, pages }
      check((await issue('approval', null, input)).status === 401, 'Guest approval accepted')
      check((await issue('approval', other, input)).status === 409, 'Foreign approval accepted')
      phase = person.label + ' owner confirmation'
      const approved = await issue('approval', person, input)
      check(approved.status === 200 && approved.body.approvalId && approved.body.approvedAt, 'Owner approval failed')
      if (reviewDb) {
        const { data, error } = await reviewDb.from('checkout_reviews').select('*')
          .eq('draft_id', input.orderId).maybeSingle()
        check(!error && data?.approval_id === approved.body.approvalId &&
          data.owner_id === person.owner && data.pdf_hash === input.pdfHash &&
          data.preview_id === input.previewId && data.amount_cents === Math.round(input.totalPrice * 100) &&
          data.quote_revision === input.quoteRevision && data.page_count === pages.length &&
          Date.parse(data.expires_at) - Date.parse(data.issued_at) === 1800000,
        'Stored review did not match this checkout')
      }
      const repeat = await issue('approval', person, input)
      check(repeat.status === 200 && repeat.body.approvalId === approved.body.approvalId &&
        repeat.body.approvedAt === approved.body.approvedAt, 'Repeated approval changed')
      check((await issue('approval', other, input)).status === 409, 'Foreign receipt recovered')
      if (reviewDb) {
        phase = person.label + ' server check before payment'
        const db = require('@/utils/supabase/service').createClient()
        const { loadTrustedCheckout } = require('@/lib/orders/trusted-checkout')
        const { loadPricingConfig } = require('@/lib/orders/pricing-config')
        const config = await loadPricingConfig(db)
        const state = {
          ...person.checkout.orderState, pricing: { ...body.pricing, previewId: id,
            previewExpiresAt: Date.parse(body.generatedAt) + 1800000 },
          approval: { ...approved.body, approvedBy: person.owner, previewId: id, designLocked: true,
            termsAccepted: true, quoteRevision: input.quoteRevision },
        }
        const verify = () => loadTrustedCheckout(db, person.owner, state, config)
        const ready = await verify()
        check(ready.ok && ready.review?.pdfHash === input.pdfHash, 'Payment readiness did not match receipt')
        state.pricing.totalPrice += 0.01
        check(!(await verify()).ok, 'Incorrect price accepted')
        state.pricing.totalPrice = input.totalPrice
        const preview = { person, kind, url, path }
        check(await read(preview, person) === '200 exact PDF', 'Current checkout PDF unavailable')
        const { error, data } = await reviewDb.from('order_drafts').update({updated_at: new Date().toISOString()})
          .eq('id', input.orderId).eq('user_id', person.owner).select('id').single()
        check(!error && data?.id === input.orderId && !(await verify()).ok, 'Stale revision accepted')
        check(await read(preview, person) === '404 denied', 'Stale checkout PDF available')
        check((await issue('approval', person, input)).status === 409, 'Old confirmation replayed after save')
        console.log(person.label, 'migrated review verified before payment. Price and revision changes blocked.')
      }
      console.log(person.label, 'own approval and retry matched. Guest and other customer denied.')
    }
    previews.push({ person, kind, url, path })
  }
  phase = 'guest and pilot checks'
  for (const kind of ['designer', 'checkout']) {
    const result = await issue(kind, null, people[0][kind])
    check(result.status === 401, 'Guest generation accepted')
  }
  for (const account of people) {
    const blocked = await issue('checkout', account, account.checkout)
    check(blocked.status === 409 && !blocked.body.proofUrl && files.size === 0, 'Expected closed checkout')
  }
  console.log('Guest creation denied in both flows. Closed catalog withheld both checkout previews.')
  for (const person of people) await generate(person, 'designer')

  // Only this isolated test supplies an eligible product and fictional printer.
  // Neither the real approved catalog nor the service's release gates are changed.
  const productCheck = mock.method(catalog, 'approvedProduct', (options, count) =>
    catalog.matchesProduct(product, options, count) ? product : undefined)
  const printer = mock.method(catalog, 'approvedPrinter', async (_db, item) => item === product)
  try {
    for (const person of people) {
      const other = people.find(p => p !== person)
      phase = 'foreign checkout inputs'
      const denied = await issue('checkout', other, person.checkout)
      check(denied.status === 409 && !denied.body.proofUrl, 'Foreign checkout data accepted')
      await generate(person, 'checkout')
    }
  } finally {
    productCheck.mock.restore()
    printer.mock.restore()
  }
  phase = 'pilot recheck'
  check(catalog.approvedProducts.length === 0 && (await issue('checkout', people[0], people[0].checkout)).status === 409,
    'Checkout gate changed')
  check(files.size === 4 && new Set(files.values()).size === 4, 'Expected four distinct previews')
  console.log('Two designer and two simulated checkout previews created. Foreign checkout inputs denied. Pilot still closed.')
  if (built) {
    phase = 'start local read-only build'
    await serveReads()
  }

  async function read(preview, viewer, kind = preview.kind) {
    const url = new URL(preview.url)
    url.pathname = kind === 'designer' ? '/api/design/preview' : '/api/orders/proof'
    const response = await handlers[kind].GET(new NextRequest(url, { headers: await headers(viewer) }), {})
    check(!response.headers.has('location'), 'Preview redirected')
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (built) {
      check(server.connected && url.origin === local, 'Local listener required')
      const cookie = viewer ? [...viewer.cookies].map(([k, v]) => k + '=' + v).join('; ') : ''
      const served = await request(url, { headers: { cookie }, cache: 'no-store', redirect: 'error' })
      check(served.status === response.status, 'Cookie read ' + served.status + ', direct read ' + response.status)
      check(!served.headers.has('location'), 'Cookie response redirected')
      if (served.status === 200) {
        check(served.headers.get('cache-control')?.includes('no-store'), 'Cookie read cache policy')
        check(served.headers.get('content-type') === 'application/pdf', 'Cookie read file type')
      }
      check(digest(new Uint8Array(await served.arrayBuffer())) === digest(bytes), 'Cookie read bytes differ')
    }
    const match = digest(bytes) === files.get(preview.path)
    if (match) {
      check(response.status === 200 && response.headers.get('cache-control') === 'private, no-store' &&
        response.headers.get('content-type')?.startsWith('application/pdf') &&
        (await PDFDocument.load(bytes)).getPageCount() === 2, 'Unexpected PDF')
      return '200 exact PDF'
    }
    check([400, 401, 403, 404].includes(response.status) && !response.headers.get('content-type')?.includes('pdf') &&
      !Buffer.from(bytes).toString().match(/%PDF-|storage\/v1|token=/),
      'Unclear response')
    return response.status + ' denied'
  }
  phase = 'private paths and copied links'
  let failures = 0
  for (const preview of previews) {
    const { person, kind, path } = preview
    const other = people.find(p => p !== person)
    for (const stranger of [other.session, guest]) {
      const direct = await stranger.storage.from(bucket).download(path)
      check(direct.error && !direct.data, 'Raw object exposure')
    }
    const plain = new URL('/storage/v1/object/sign/' + bucket + '/' + path, serviceOrigin)
    const unsigned = await fetch(plain, { cache: 'no-store' })
    check([400, 401, 403, 404].includes(unsigned.status) &&
      digest(new Uint8Array(await unsigned.arrayBuffer())) !== files.get(path), 'Unsigned request accepted')
    const owner = await read(preview, person)
    check(owner === (reviewDb && kind === 'checkout' ? '404 denied' : '200 exact PDF'), 'Unexpected owner result')
    check(await read(preview, person, kind === 'designer' ? 'checkout' : 'designer') === '404 denied',
      'Wrong preview type accepted')
    const foreign = await read(preview, other)
    if (foreign !== '404 denied') failures++
    console.log(person.label, kind, 'private path denied to other and guest, unsigned denied, owner', owner, 'other', foreign)
  }
  phase = 'signed-out links'
  for (const person of people) {
    check(!(await person.session.auth.signOut({ scope: 'local' })).error &&
      !(await person.session.auth.getSession()).data.session && !person.cookies.size, 'Could not sign out')
  }
  for (const preview of previews) {
    const result = await read(preview, null)
    if (result !== '401 denied') failures++
    console.log(preview.person.label, preview.kind, 'after sign-out', result)
  }
  if (failures) fail(failures + ' of 8 copied-link denials failed')
  else console.log('All eight copied-link denials passed.')
  if (built) console.log('Local Next.js cookie responses matched all 16 direct reads, including wrong preview types.')
}

async function cleanup() {
  for (const [path, expected] of files) {
    const saved = await storage.download(path)
    check(saved.data && digest(new Uint8Array(await saved.data.arrayBuffer())) === expected, 'Changed test object')
    const removed = await storage.remove([path])
    check(!removed.error && removed.data?.[0]?.name === path, 'Removal failed')
  }
  for (const { owner, email } of people) {
    check((await admin.auth.admin.getUserById(owner)).data.user?.email === email, 'Wrong temporary account')
    for (const prefix of [owner + '/proofs', owner]) {
      check((await storage.list(prefix)).data?.length === 0, 'Folder not empty')
    }
    check(!(await admin.auth.admin.deleteUser(owner)).error, 'Account removal failed')
    const profiles = await admin.from('user_profiles').select('user_id').eq('user_id', owner)
    check(profiles.data?.length === 0 && (await admin.auth.admin.getUserById(owner)).error?.status === 404,
      'Check disposable account cleanup')
  }
  if (admin) check((await admin.storage.getBucket(bucket)).data?.public === false, 'Bucket privacy changed')
  console.log('Verified cleanup of', people.length, 'temporary accounts and', files.size, 'temporary PDFs.')
}

try {
  await run()
} catch (error) {
  // Never echo request details, storage links, tokens or raw provider errors.
  fail(phase + ' (' + (error instanceof TestFailure ? error.message : error.name) +
    ', line ' + (error.stack?.match(/temporary-preview-access\.mjs:(\d+)/)?.[1] ?? '?') + ')')
} finally {
  if (server?.connected) server.disconnect()
  mock.restoreAll()
  try { await cleanup() } catch { fail('Inspect temporary preview cleanup') }
  if (reviewDb) {
    try {
      await reviewDb.close()
      console.log('Disposable review database removed.')
    } catch { fail('Inspect disposable database cleanup') }
  }
}
