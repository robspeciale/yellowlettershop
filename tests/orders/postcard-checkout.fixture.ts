// Run in its own Node process so simulated service bindings never leak into other tests.
import { strict as assert } from 'node:assert'
import { createHash, randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PrintProduct } from '@/lib/orders/production-check'
import { sampleArtwork, candidate, sampleCard } from './postcard-sample'
import { estimatePostcard } from '@/lib/orders/postcard-costs'
import { orderRecoveryMessage, summarizeOrderRow } from '@/lib/orders/order-summary'
import { lateChanges } from './checkout-changes.fixture'
import { checkoutInterruption } from './checkout-interruption'
import { prepareList } from './postcard-sources'
import { checkCatalogPricing } from './catalog-pricing.fixture'
import { checkCheckoutReview, type ReviewFault } from './checkout-review.fixture'
import { withAlteredProof, checkProofAtHandoff } from './postcard-proof.fixture'
import { PDFDocument } from 'pdf-lib'
import { canDispatch } from '@/lib/fulfillment/dispatch-core'
import { buildOrderPayload, buildRedstoneCsv } from '@/lib/fulfillment/redstone-core'
import { freezeProofReference } from '@/lib/fulfillment/proof-reference'

type Row = Record<string, unknown>
const owner = randomUUID()
const draft = randomUUID()
const now = new Date().toISOString()
const card = sampleCard(owner, randomUUID())
const design = randomUUID()
const vendor = randomUUID()
const art = sampleArtwork()
const printColor = process.argv.includes('approve') ? '4/1' : '4/4'
if (printColor === '4/1') Object.assign(art.pages.back[0], { color:'#000000' })
// This isolated candidate accepts 1–12 pieces. The retail balance after postage
// includes the margin, so do not use the printer's unit cost as a selling price.
const smallRun = estimatePostcard('postcard_4x6', 1, 'first_class').unit
const postageCents = smallRun.postageMills / 10
const nonPostageCents = smallRun.retailCents - postageCents
const state: Row = {
  orderId:draft, design:{ designId:design, designJson:art }, contactCard:card,
  mailingOptions:{ mailPieceFormat:art.formatId, serviceLevel:'full_service', includePostage:true,
    paperStock:'standard_14pt', finish:'matte', postageType:'first_class_forever', shippingAddress:card.contactCardData.address },
}
const tables: Record<string, Row[]> = {
  user_profiles: [{ user_id: owner, stripe_customer_id: 'buyer' }],
  order_drafts: [{ id: draft, user_id: owner, status: 'active', expires_at: new Date(Date.now()+600000).toISOString() }],
  orders: [], refund_operations:[], checkout_attempts: [], checkout_reviews: [],
  mailing_list_records: [], mailing_lists: [], validation_receipts: [],
  contact_cards:[{ id:card.contactCardId,user_id:owner,is_soft_deleted:false, first_name:'Robin',
    last_name:'Example',company:'Juniper Garden Club',email:'sample@example.test',phone:'202-555-0109',
    street_address:'100 EXAMPLE WAY',suite_unit_apt:null,city:'BOSTON',state:'MA',zip_code:'02108' }],
  pricing_config: [
    ['mail_piece','postcard_4x6',nonPostageCents], ['postage','first_class_forever',postageCents], ['paper_stock','standard_14pt',0],
    ['finish','matte',0], ['shipping','full_service',0],
  ].map(([category,key,unit_amount]) => ({ category,key,unit_amount,is_active:true,
    pricing_model: category === 'shipping' ? 'flat' : 'per_unit' })),
  vendors: [{ id: vendor, is_active: true, contact_info:{ integration:'redstone' } }],
  accuzip_validation_jobs: [],
  saved_designs: [{ id: design, user_id: owner, design_data: art }],
}
let draftReservationConflict = false
let failInsert = true
let dropLink = false
const decisionFault:{afterReservation?:()=>void}={}
let lostReply = true
let renderFails = false
let rateReads = 0
let truncateRates = false
let storedMime='application/pdf'
const files = new Map<string, Buffer>()
const fileInfo = new Map<string, Row>()
const interrupted = checkoutInterruption(owner)
const reviewFault: ReviewFault = { signedIn: owner, interrupted }
const interruptNotices=process.argv.includes('upload')
const notices:string[]=[]
let lookups=0
const notice=(kind:string)=>{
  const metadata=tables.orders[0].metadata as Row
  return (metadata.order_notices as Record<string,Row>)[kind]?.state
}
const db = {
  auth: { admin: { getUserById: async (id:string) => {
    assert.equal(id,owner)
    if(++lookups===1 && interruptNotices)throw Error('Simulated lookup failure')
    return {data:{user:{id:owner,email:'qa@example.test',email_confirmed_at:now}}}
  } } },
  storage: { from: (bucketId: string) => ({
    upload: async (path: string, bytes: Buffer, options?: { metadata?: { yls_preview?: string; yls_draft?: string; yls_binding?: string }; upsert?: boolean }) => {
      if (files.has(path)) {
        assert.equal(options?.upsert, false)
        assert.match(path, /\/proofs\/order-/)
        assert.deepEqual(files.get(path), bytes)
        return { error: { statusCode: '409' } }
      }
      files.set(path, bytes)
      fileInfo.set(path, { name: path, bucketId, createdAt: new Date().toISOString(),
        metadata: { ylsPreview: options?.metadata?.yls_preview,
          ylsDraft: options?.metadata?.yls_draft, ylsBinding: options?.metadata?.yls_binding } })
      reviewFault.afterUpload?.()
      return {}
    },
    info: async (path: string) => files.has(path) ? { data: fileInfo.get(path) } : { error: { statusCode: '404' } },
    download: async (path: string) => {
      if (!files.has(path)) return { error: { statusCode: '404' } }
      const data = new Blob([new Uint8Array(files.get(path)!)], { type: storedMime })
      interrupted.pause('preview')
      reviewFault.afterDownload?.()
      return { data }
    },
    createSignedUrl: async () => ({ data: { signedUrl: 'https://example.test/fixture' } }),
  }) },
  from(table: string) {
    const rows = tables[table]
    assert.ok(rows, table)
    const filters: Row = {}
    let exclusions = false
    let patch: Row | null = null
    let insertion: Row | null = null
    const laterThan: Row = {}
    const read = () => {
      if (table === 'orders' && filters['metadata->>checkout_draft_id']) interrupted.pause('reserve')
      if (table === 'pricing_config') rateReads++
      if (table === 'checkout_attempts' && changeLinkDuringReceipt && filters.charge_id === 'ch_fixture') {
        tables.user_profiles[0].stripe_customer_id = 'other'
      }
      if (table === 'checkout_reviews' && patch?.approval_id) reviewFault.beforeApproval?.()
      if (insertion) {
        if (table === 'orders' && failInsert) {
          failInsert = false
          throw Error('Simulated order insert failure')
        }
        const row = { id: randomUUID(), created_at: now, ...(table === 'validation_receipts' ? { stage:'reserved' } : {}),
          ...(table === 'checkout_attempts' ? { capture_before: null, charge_id: null, order_id:null, decision: null, decided_at:null,
            pending_draft_id: insertion.draft_id, closed_draft_revision:null } : {}),
          ...(table === 'refund_operations' ? { status:'reserved' } : {}),
          ...structuredClone(insertion) }
        rows.push(row)
        return [row]
      }
      const parent = (row: Row) => tables.mailing_lists.find(list => list.id === row.mailing_list_id)
      const selected = rows.filter(row => (!exclusions || row.status !== 'active') &&
        Object.entries(laterThan).every(([key, value]) => Date.parse(String(row[key])) > Date.parse(String(value))) &&
        Object.entries(filters).every(([key,value]) => {
          if (key === 'mailing_lists.created_by') return value === (exclusions ? owner : parent(row)?.created_by)
          if (key === 'mailing_lists.is_active') return value === parent(row)?.is_active
          if (key === 'mailing_lists.metadata->orderUploadStage') {
            return value === null && !Object.hasOwn(parent(row)?.metadata ?? {}, 'orderUploadStage')
          }
          const [field,sub] = key.split('->>')
          return ((sub ? (row[field] as Row)?.[sub] : row[field]) ?? null) === value
        }))
      if (table==='checkout_attempts' && patch?.order_id && dropLink && selected.length) {
        dropLink=false
        throw Error('Simulated failure after order insert')
      }
      if (patch) selected.forEach(row => {
        Object.assign(row, structuredClone(patch))
        if (table === 'checkout_attempts') row.pending_draft_id =
          row.order_id && (!row.review_draft_revision || row.closed_draft_revision) ? null : row.draft_id
      })
      if (table==='checkout_attempts' && patch?.decision==='capture' && selected.length) decisionFault.afterReservation?.()
      if ('mailing_lists.created_by' in filters) {
        return structuredClone(selected.map(row => ({
          mailing_lists: exclusions ? { created_by: owner } : parent(row), ...row,
        })))
      }
      return structuredClone(selected)
    }
    return {
      eq(k:string,v:unknown) { filters[k]=v; return this },
      match(keys:Row) { Object.assign(filters,keys); return this },
      is(k:string,v:unknown) { filters[k]=v; return this },
      or() { exclusions=true; return this }, in() { return this }, neq() { return this },
      gte() { return this }, lte() { return this }, limit(n:number) { return n===1 ? this : { data:read() } },
      gt(k:string,v:unknown) {
        if (table === 'checkout_reviews' || table === 'order_drafts') laterThan[k]=v
        return this
      }, contains() { return this },
      select() { return this }, order() { return this },
      upsert(value:Row, options?: { onConflict?: string }) {
        if (table === 'checkout_reviews') {
          assert.equal(options?.onConflict, 'draft_id')
          if (rows.some(r => r.draft_id === value.draft_id)) {
            filters.draft_id = value.draft_id
            patch = value
          } else insertion = value
        } else if (!rows.length) insertion = value
        return this
      },
      insert(value:Row) { insertion=value; return this },
      update(value:Row) { patch=value; return this },
      range() { const data=read(); return { data, count:data.length } },
      then(fn:(value:Row)=>unknown) {
        const data = read()
        return fn({ data, count: data.length + (table === 'pricing_config' && truncateRates ? 1 : 0) })
      },
      single() { const results=read(); return { data: results[0], error: results.length !== 1 } },
      maybeSingle() {
        if (table === 'order_drafts' && patch && draftReservationConflict) return { data:null, error:{code:'23503'} }
        const results=read(); return { data: results[0] ?? null, error: results.length > 1 } },
    }
  },
}

const calls: string[] = []
let intent: Row = {}
let changeLinkDuringReceipt = false
class SimulatedStripe {
  static errors = { StripeError: class extends Error {} }
  paymentMethods = { retrieve: () => {
    interrupted.pause('card')
    return { id:'pm_fixture', type:'card', customer:'buyer', card:{}, livemode:false }
  } }
  refunds = {
    create(input:Row) {
      calls.push('refund')
      return { ...input, payment_intent:intent.id, id:'re_fixture', status:'succeeded',currency:'usd' }
    },
  }
  paymentIntents = {
    create(input:Row) {
      interrupted.pause('intent')
      calls.push('create')
      assert.equal(tables.checkout_attempts.length, 1)
      intent = { ...input, id:'pi_fixture', livemode:false, status:'requires_payment_method' }
      return intent
    },
    retrieve: () => {
      interrupted.pause('submit')
      calls.push('read')
      reviewFault.duringPaymentRead?.()
      return intent
    },
    confirm() {
      interrupted.pause('confirm')
      calls.push('authorize')
      const latest_charge = { id:'ch_fixture', payment_intent:intent.id, amount:intent.amount, customer:'buyer', currency:'usd',
        captured:false, amount_captured:0, amount_refunded:0, disputed:false,
        payment_method_details: { card: { capture_before: Math.floor(Date.now()/1000)+86400 } } }
      return Object.assign(intent, { status:'requires_capture', amount_capturable:intent.amount,
        payment_method:'pm_fixture', latest_charge })
    },
    cancel() {
      calls.push('release')
      return Object.assign(intent, { status:'canceled' })
    },
    capture() {
      calls.push('capture')
      Object.assign(intent.latest_charge as Row,{ id:'ch_fixture',amount_refunded:0,captured:true,amount_captured:intent.amount })
      Object.assign(intent, { status:'succeeded', amount_received:intent.amount })
      if (lostReply) { lostReply = false; throw Error('Lost capture reply') }
      return intent
    },
  }
}
function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename:id, loaded:true, exports } as NodeModule
}

export async function runPostcardRegression() {
  process.env.STRIPE_SECRET_KEY = 'sk_test_simulated'
  process.env.ACCUZIP_CACHE_ONLY = 'true'
  global.fetch = async () => { throw Error('Network disabled in fixture') }
  stub('stripe', SimulatedStripe)
  stub('@/lib/auth/middleware', { withAuth: (fn: (req:NextRequest,ctx:Row)=>unknown) =>
    (req:NextRequest) => fn(req,{ userId:reviewFault.signedIn }) })
  stub('@/utils/supabase/service', { createClient: () => db, createServiceClient: () => db })
  stub('@/lib/payments/customer-service', { CustomerService: class {
    ensureCustomer() { interrupted.pause('customer'); reviewFault.duringPaymentRead?.(); return 'buyer' }
  } })
  stub('@/lib/email', { trySendEmail: (to:string,message:{kind:string}) => {
    notices.push(message.kind)
    assert.equal(to,'qa@example.test')
    assert.equal(notice(message.kind),'sending')
    if(interruptNotices && message.kind==='payment')throw Error('Simulated acceptance interruption')
    return !interruptNotices
  } })
  stub('@/lib/email/templates', { orderConfirmationEmail: () => ({kind:'confirmation'}),
    paymentCapturedEmail: () => ({kind:'payment'}), proofReadyEmail: () => ({kind:'proof'}) })
  const { renderOrderStatePdf: render, addReturnAddress } = await import('@/lib/orders/render-proof')
  stub('@/lib/orders/render-proof', { addReturnAddress, renderOrderStatePdf: async (input:Row) => {
    if (renderFails) { renderFails = false; throw Error('Simulated render failure') }
    const proof = await render(input)
    reviewFault.afterRender?.()
    return proof
  } })
  stub('@/lib/fulfillment/dispatch-service', { dispatchOrder: () => { calls.push('handoff') } })
  const gate = await import('@/lib/fulfillment/proof-preparation')
  assert.equal(gate.proofPreparationVerified(), false)
  let simulateVerifiedHold = false
  stub('@/lib/fulfillment/proof-preparation', {
    proofPreparationVerified: () => simulateVerifiedHold || gate.proofPreparationVerified(),
  })
  const product = candidate(vendor)
  const source = process.argv.includes('legacy-upload') ? 'legacy-upload' :
    process.argv.includes('upload') ? 'upload' : process.argv.includes('saved') ? 'saved' :
    process.argv.includes('reuse') ? 'reuse' : 'manual'
  const timing = source === 'upload' ? lateChanges(tables, calls, reviewFault) : null
  const { count, ...prepared } = await prepareList(db as unknown as SupabaseClient,tables,owner,source)
  Object.assign(state,prepared)
  const catalog = await import('@/lib/orders/production-check')
  const post = async (path:string, body:Row, status:number) => {
    const api = await import('../../app/api/' + path + '/route')
    const url = 'http://localhost/api/' + path.replace('[orderId]', String(tables.orders[0]?.id))
    const res = await api.POST(new NextRequest(url,{ method:'POST', body:JSON.stringify(body) }))
    const result = await res.json()
    assert.equal(res.status, status, path + ' ' + res.status + ' ' + JSON.stringify(result))
    return result
  }
  const initialRevision = '2026-01-01T00:00:00.000Z'
  tables.order_drafts[0].updated_at = initialRevision
  const edit = { orderId:draft, orderState:{ step:1 }, expectedUpdate:initialRevision }
  await post('orders/drafts', { ...edit, expectedUpdate:undefined }, 409)
  draftReservationConflict = true
  await post('orders/drafts', edit, 409)
  assert.equal(tables.order_drafts[0].updated_at, initialRevision)
  draftReservationConflict = false
  const saved = await post('orders/drafts', edit, 200)
  await post('orders/drafts', { ...edit, orderState:{ step:2 } }, 409)
  assert.equal(tables.order_drafts[0].updated_at, saved.updatedAt)
  assert.equal((tables.order_drafts[0].order_state as Row).step, 1)
  const input = { orderState:state, paymentIntentId:'pi_fixture', paymentMethodId:'pm_fixture' }
  const create = (code:number) => post('payments/intent', input, code)
  const confirm = (code:number) => post('payments/authorize', input, code)
  const submit = (code:number) => post('orders/submit', input, code)
  await create(409)
  const estimate = { mailingOptions:state.mailingOptions,recordCount:count }
  await post('orders/calculate-pricing',estimate,409)
  const simulatedCatalog = catalog.approvedProducts as PrintProduct[]
  simulatedCatalog.push(product)
  const { GET } = await import('../../app/api/orders/catalog/route')
  const closed = await GET(new NextRequest('http://localhost/api/orders/catalog'), {})
  assert.equal(closed.status, 200)
  assert.deepEqual(await closed.json(), { product: null })
  await post('orders/calculate-pricing',estimate,409)
  await post('orders/pricing',input,409)
  await create(409)
  await confirm(409)
  assert.equal(calls.length, 0)
  simulateVerifiedHold = true
  if (process.argv.includes('approve')) {
    await checkCatalogPricing(simulatedCatalog,tables.pricing_config,post,input,estimate,() => rateReads)
    truncateRates = true
    await post('orders/calculate-pricing',estimate,500)
    await post('orders/pricing',input,500)
    await create(500)
    truncateRates = false
    assert.equal(calls.length, 0)
  }
  const title = art.pages.front[1]
  assert.ok(title.type==='text')
  const headline = title.content
  title.content = 'Hello {{first_name}}'
  await create(409)
  await confirm(409)
  assert.equal(calls.length, 0)
  title.content = headline
  const price = await post('orders/calculate-pricing',estimate,200)
  assert.equal(price.total,count*1.25)
  assert.equal(price.postage,count*0.65)
  assert.equal('costMills' in price,false)
  const originalSender = tables.contact_cards[0]
  for (const change of [{is_soft_deleted:true},{user_id:randomUUID()},{street_address:'200 EXAMPLE WAY'}]) {
    tables.contact_cards[0] = { ...originalSender,...change }
    await post('orders/pricing',input,409)
  }
  tables.contact_cards[0] = originalSender
  tables.pricing_config[4].metadata = { perPiece:2 }
  await post('orders/calculate-pricing',estimate,409)
  tables.pricing_config[4].metadata = { perPiece:0 }
  const postage = tables.pricing_config[1]
  postage.is_active=false
  await post('orders/pricing',input,409)
  postage.is_active=true
  const quote = await post('orders/pricing', input, 200)
  for (const held of [state.addressValidation ?? state.accuzipValidation ?? { jobId:state.validationJobId },
    { jobId:randomUUID() }, null]) {
    state.validationReview = held
    await post('orders/pricing',input,400)
    await create(400)
    assert.equal(calls.length,0)
    delete state.validationReview
  }
  const currentRevision = product.revision
  product.revision = 'local-4x6-20261215-1'
  const earlier = await post('orders/pricing', input, 200)
  product.revision = currentRevision
  assert.notEqual(earlier.quoteRevision,quote.quoteRevision)
  state.approval = { termsAccepted:true, designLocked:true, quoteRevision:earlier.quoteRevision }
  await create(409)
  assert.equal(calls.length,0)
  delete state.approval
  assert.equal(quote.totalPrice,price.total)
  const { proof, checkGate, discardSamples } = await checkCheckoutReview({
    post, input, owner, draft, tables, quote, files, fileInfo, reviewFault, calls,
  })
  if (process.argv.includes('approve')) {
    // The final checkGate scenario intentionally reaches customer lookup after reservation.
    for (const action of ['intent','confirm','submit'] as const) await interrupted.send(action, input, true)
    await interrupted.send('reserve', input)
    assert.equal(tables.checkout_attempts.length, 0)
  }
  await checkGate(create)
  renderFails = true
  simulateVerifiedHold = false
  await create(409)
  assert.equal(calls.length, 0)
  simulateVerifiedHold = true
  const blocked = { id:randomUUID(), status:'doNotContact', address_line1:'1 Test Street', zip_code:'02108' }
  tables.mailing_list_records.push(blocked)
  await create(409)
  tables.mailing_list_records.pop()
  await timing?.sample(create, 2)
  if (process.argv.includes('approve')) {
    await interrupted.send('customer', input)
    assert.equal(tables.checkout_attempts.length, 1)
    assert.deepEqual(calls, [])
    reviewFault.duringPaymentRead = () => { tables.user_profiles[0].stripe_customer_id = 'other' }
    await create(409)
    assert.equal(tables.user_profiles[0].stripe_customer_id, 'other')
    assert.equal(calls.length, 0)
    reviewFault.duringPaymentRead = undefined
    tables.user_profiles[0].stripe_customer_id = 'buyer'
    await interrupted.send('intent', input)
    assert.deepEqual(calls, ['create'])
    assert.equal(tables.checkout_attempts[0].intent_id, input.paymentIntentId)
    // A saved reference survived the interruption. It cannot turn a
    // mismatched receipt into a success on the following request.
    const original = structuredClone(intent)
    tables.user_profiles[0].stripe_customer_id = 'other'
    await create(409)
    await create(409)
    tables.user_profiles[0].stripe_customer_id = 'buyer'
    for (const patch of [
      { id:'pi_unrelated' }, { customer:'other' }, { livemode:true }, { currency:'cad' },
      { metadata:{ ...intent.metadata as Row, attempt_id:randomUUID() } }, { status:'canceled' },
      { amount:Number(intent.amount) + 1 }, { metadata:{ ...intent.metadata as Row, user_id:randomUUID() } },
    ]) {
      intent = { ...original, ...patch }
      await create(409)
    }
    intent = original
    const revision = tables.order_drafts[0].updated_at
    reviewFault.duringPaymentRead = () => { tables.order_drafts[0].updated_at = initialRevision }
    await create(409)
    reviewFault.duringPaymentRead = undefined
    tables.order_drafts[0].updated_at = revision
    assert.equal(tables.checkout_attempts[0].intent_id, input.paymentIntentId)
    assert.deepEqual(calls.filter(call => call !== 'read'), ['create'])
  }
  for (let retry = 0; retry < 2; retry++) {
    const result = await create(200)
    assert.equal(result.paymentIntentId, input.paymentIntentId)
  }
  const verifiedCalls = [...calls]
  assert.equal(verifiedCalls.at(-1), 'read')
  assert.deepEqual(verifiedCalls.filter(call => call !== 'read'), ['create'])
  if (process.argv.includes('approve')) {
    const reservation = tables.checkout_attempts[0]
    const held = structuredClone(reservation)
    const proofCount = files.size
    await post('orders/proof', input, 409)
    assert.equal(files.size, proofCount)
    const bound = tables.checkout_reviews[0]
    for (const [key, value] of [
      ['review_preview_id', randomUUID()], ['review_draft_revision', new Date(0).toISOString()],
      ['review_approved_at', null], ['review_expires_at', null], ['review_pdf_hash', '0'.repeat(64)],
      ['pending_draft_id', randomUUID()],
    ] as const) {
      reservation[key] = value
      await create(409)
      await confirm(409)
      Object.assign(reservation, held)
    }
    assert.equal(reservation.review_preview_id, bound.preview_id)
    assert.equal(reservation.review_pdf_hash, bound.pdf_hash)
    assert.equal(reservation.review_draft_revision, bound.draft_revision)
    assert.equal(JSON.stringify(intent).includes(String(bound.approval_id)), false)
    assert.equal(JSON.stringify(reservation).includes(String(bound.approval_id)), false)
    assert.deepEqual(calls, verifiedCalls)
    assert.equal(tables.checkout_attempts.length, 1)
  }
  simulateVerifiedHold = false
  await confirm(409)
  assert.deepEqual(calls, verifiedCalls)
  simulateVerifiedHold = true
  tables.mailing_list_records.push(blocked)
  await confirm(409)
  tables.mailing_list_records.pop()
  assert.deepEqual(calls, verifiedCalls)
  await checkGate(confirm)
  await timing?.sample(confirm, 2)
  if (process.argv.includes('approve')) {
    await interrupted.send('card', input)
    assert.equal(calls.includes('authorize'), false)
    await interrupted.send('confirm', input)
    assert.equal(tables.checkout_attempts[0].charge_id, 'ch_fixture')
    assert.equal(tables.orders.length, 0)
  }
  await confirm(200)
  assert.equal(intent.amount,count*125)
  if (process.argv.includes('approve')) {
    for (const paymentMethodId of [undefined, 'pm_other', { id:'pm_fixture' }]) {
      state.payment = { paymentIntentId:'pi_fixture', paymentMethodId }
      await submit(409)
      assert.equal(tables.orders.length, 0)
      assert.equal(tables.checkout_attempts[0].charge_id, 'ch_fixture')
    }
  }
  state.payment = { paymentIntentId:'pi_fixture', paymentMethodId:'pm_fixture' }
  await checkGate(submit)
  await timing?.sample(submit, 2)
  if (process.argv.includes('approve')) {
    // The original hold receipt is still valid evidence. A new order
    // cannot use it if the profile link changes during reconciliation.
    changeLinkDuringReceipt = true
    await submit(409)
    assert.equal(tables.user_profiles[0].stripe_customer_id, 'other')
    assert.equal(tables.checkout_attempts[0].charge_id, 'ch_fixture')
    assert.equal(tables.orders.length, 0)
    changeLinkDuringReceipt = false
    tables.user_profiles[0].stripe_customer_id = 'buyer'
    await interrupted.send('submit', input)
    assert.equal(tables.orders.length, 0)
    assert.deepEqual(calls.filter(action => action !== 'read'), ['create','authorize'])
  }
  const capture = ((intent.latest_charge as Row).payment_method_details as Row).card as Row
  const until = capture.capture_before
  capture.capture_before = Math.floor(Date.now()/1000) - 1
  await submit(409)
  assert.equal(tables.orders.length,0)
  capture.capture_before = until
  await submit(500)
  const charge = intent.latest_charge as Row
  charge.id = 'ch_substitute'
  await submit(409)
  assert.equal(tables.orders.length, 0)
  assert.equal(tables.checkout_attempts[0].charge_id, 'ch_fixture')
  charge.id = 'ch_fixture'
  dropLink=process.argv.includes('approve')
  const first=dropLink
    ? await (await import('./checkout-link-path')).recoverThroughOrder(state,tables,owner,calls)
    : await submit(200)
  assert.equal(dropLink,false)
  discardSamples()
  if (process.argv.includes('approve')) {
    const { GET } = await import('../../app/api/orders/drafts/[id]/route')
    const url = 'http://localhost/api/orders/drafts/' + draft
    const read = async (status:number) => {
      const response = await GET(new NextRequest(url), {})
      assert.equal(response.status, status, 'draft recovery')
      assert.match(response.headers.get('cache-control') ?? '', /private, no-store/)
      return response.json()
    }
    const before = calls.slice()
    const attempt = tables.checkout_attempts[0]
    const order = tables.orders[0]
    const savedDraft = tables.order_drafts[0]
    const recovered = { submittedOrderId:first.orderId }
    assert.deepEqual(await read(200), recovered)
    savedDraft.status = 'active' // lost draft-close write
    assert.deepEqual(await read(200), recovered)
    assert.equal(attempt.order_id,first.orderId)
    const originalAttempt = structuredClone(attempt)
    const interrupted = async () => {
      assert.deepEqual(await read(409), { error: 'Check your orders before trying again.' })
    }
    // A committed authorization can outlive the order insert, the link and the
    // browser receipt. No response may disclose editable data in that state.
    tables.checkout_attempts.pop()
    await interrupted()
    tables.checkout_attempts.push(attempt)
    Object.assign(attempt, { order_id: null, intent_id: null, charge_id: null, capture_before: null })
    await interrupted()
    Object.assign(attempt,originalAttempt)
    tables.orders.push({ ...order, id: randomUUID(), stripe_payment_intent_id: 'pi_other' })
    await interrupted()
    tables.orders.pop()
    tables.orders.pop()
    attempt.order_id = null
    await interrupted()
    attempt.charge_id = attempt.capture_before = null
    await interrupted()
    attempt.intent_id = null
    // The reservation predates the provider receipt. A second tab must
    // not reopen it for editing even if no intent has been recorded.
    await interrupted()
    tables.checkout_attempts.pop()
    const preflight = await read(200)
    assert.deepEqual(Object.keys(preflight).sort(), ['orderState', 'updatedAt'])
    tables.checkout_attempts.push(attempt)
    for (const [key, value] of [['charge_id', 'ch_fixture'], ['capture_before', now],
      ['decision', 'capture'], ['decided_at', now], ['order_id', randomUUID()]] as const) {
      attempt[key] = value
      await interrupted()
      attempt[key] = null
    }
    Object.assign(attempt,originalAttempt)
    tables.orders.push(order)
    const mismatch = await GET(new NextRequest(url, { headers: { 'X-YLS-Viewer': randomUUID() } }), {})
    assert.equal(mismatch.status, 409)
    assert.equal(mismatch.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(Object.keys(await mismatch.json()), ['error'])
    const pinned = await GET(new NextRequest(url, { headers: { 'X-YLS-Viewer': owner } }), {})
    assert.equal(pinned.headers.get('X-YLS-Viewer'), 'matched')
    assert.deepEqual(await pinned.json(), recovered)
    for (const [row, key, value] of [
      [savedDraft,'user_id',randomUUID()], [order,'created_by',randomUUID()],
      [attempt,'order_id',randomUUID()], [attempt,'intent_id','pi_other'],
      [attempt,'quote_revision','a'.repeat(64)], [attempt,'amount_cents',1],
      [order.metadata as Row,'attempt_id',randomUUID()], [order.metadata as Row,'checkout_draft_id',randomUUID()],
      [attempt,'charge_id','ch_wrong'], [order.metadata as Row,'charge_id','ch_other'],
      [attempt,'capture_before',null], [order.metadata as Row,'capture_before',new Date(0).toISOString()],
    ] as const) {
      const old = row[key]
      row[key] = value
      const body = await read(row === savedDraft ? 404 : 409)
      assert.deepEqual(Object.keys(body), ['error'])
      row[key] = old
    }
    savedDraft.status = 'submitted'
    attempt.owner_id = randomUUID()
    await read(409)
    attempt.owner_id = owner
    assert.deepEqual(calls, before)
  }
  const replay = await submit(200)
  assert.equal(first.orderId,replay.orderId)
  const originalOrder = structuredClone(tables.orders[0])
  const beforeReplay = calls.slice()
  for (const status of ['shipped', 'completed', 'in_production', 'mailed', 'other']) {
    tables.orders[0].status = status
    assert.deepEqual(await submit(200), { orderId:first.orderId, status:'review' })
    assert.deepEqual(tables.orders[0], { ...originalOrder, status })
  }
  tables.orders[0].status = originalOrder.status
  assert.deepEqual(calls, beforeReplay)
  assert.equal(tables.orders.length,1)
  const missingLink=process.argv.includes('approve')
  const initial:string[]=missingLink||interruptNotices?[]:['confirmation']
  assert.equal(notice('confirmation'),missingLink?'pending':interruptNotices?'review':'accepted')
  assert.deepEqual(notices,initial)
  assert.equal(files.size,0)
  const rejectProof = process.argv.includes('reject-proof')
  if (rejectProof || process.argv.includes('reject')) {
    if (rejectProof) await post('orders/[orderId]/proof',{},200)
    const revision = (tables.orders[0].metadata as Row).proof_sha256 ?? '0'.repeat(64)
    const reject = (code:number) => post('orders/[orderId]/approve', { action:'reject' }, code)
    const beforeDecision = structuredClone(tables.orders[0])
    const beforeRequests = [...calls]
    for (const who of [owner, randomUUID()]) {
      tables.orders[0].proof_approved_by = who
      await reject(409)
      await post('orders/[orderId]/approve', { action:'approve', proofRevision:revision }, 409)
      assert.deepEqual(calls, beforeRequests, 'Do not touch a hold while proof evidence is incomplete')
    }
    tables.orders[0] = beforeDecision
    await reject(200)
    await reject(409)
    await post('orders/[orderId]/approve', { action:'approve', proofRevision:revision }, 409)
    assert.equal(tables.orders[0].payment_status,'canceled')
    const { id, status, payment_status, proof_urls } = tables.orders[0]
    assert.ok(typeof id === 'string' && typeof status === 'string' && typeof payment_status === 'string')
    const summary = summarizeOrderRow({ id, status, payment_status, proof_urls })
    assert.equal(summary.displayStatus, 'cancelled')
    assert.match(orderRecoveryMessage(summary), /cancelled.*support@yellowlettershop\.com/i)
    assert.deepEqual(calls.filter(x => x !== 'read'), ['create','authorize','release'])
    assert.equal(files.size, rejectProof ? 1 : 0)
    assert.deepEqual(notices,rejectProof?[...initial,'proof']:initial)
    assert.equal(notice('payment'),undefined)
    console.log('Verified one simulated release ' + (rejectProof ? 'after proof' : 'without a proof'))
    return
  }
  const retryProof = (code: number) => post('orders/[orderId]/proof', {}, code)
  if (timing) {
    await timing.proof(retryProof, files)
    await timing.afterSampleExpiry(retryProof)
  } else await retryProof(200)
  await post('orders/[orderId]/proof',{},409)
  assert.equal(notice('proof'),interruptNotices?'review':'accepted')
  assert.deepEqual(notices,[...initial,'proof'])
  const digest = (tables.orders[0].metadata as Row).proof_sha256
  assert.equal(createHash('sha256').update(proof).digest('hex'),digest)
  const approve = (status:number) => post('orders/[orderId]/approve',{ action:'approve',proofRevision:digest },status)
  simulateVerifiedHold = false
  const pending = structuredClone(tables.orders[0])
  await approve(409)
  assert.deepEqual(tables.orders[0], pending)
  assert.deepEqual(calls.filter(x => x !== 'read'), ['create','authorize'])
  simulateVerifiedHold = true
  product.revision = currentRevision + '-changed'
  await approve(409)
  product.revision = currentRevision
  assert.deepEqual(files.get(Array.from(files.keys())[0]),proof)
  await post('orders/[orderId]/approve',{ action:'approve', proofRevision:'0'.repeat(64) },409)
  tables.mailing_list_records.push(blocked)
  await approve(409)
  tables.mailing_list_records.pop()
  const [path,original] = Array.from(files.entries())[0]
  const savedOrder=tables.orders[0]
  const prior=savedOrder.metadata as Row
  const issues:Row[]=[
    {notice_revision:'invalid'}, {order_notices:{version:2}},
    {order_notices:{...prior.order_notices as Row,payment:{state:'pending',at:now}}},
    {order_notices:{...prior.order_notices as Row,proof:{state:'other',at:now}}},
  ]
  for(const changes of issues){
    savedOrder.metadata={...prior,...changes}
    try{await approve(409)}finally{savedOrder.metadata=prior}
    assert.ok(!savedOrder.proof_approved_at && !tables.checkout_attempts[0].decision)
    assert.ok(!calls.includes('capture') && !calls.includes('handoff'))
  }
  storedMime='text/plain'
  try { await approve(409) } finally { storedMime='application/pdf' }
  const urls=savedOrder.proof_urls
  savedOrder.proof_urls=[path,path]
  try { await approve(409) } finally { savedOrder.proof_urls=urls }
  assert.ok(!calls.includes('capture') && !calls.includes('handoff'))
  assert.deepEqual(notices,[...initial,'proof'])
  files.set(path, Buffer.from('changed'))
  await approve(409)
  files.set(path,original)
  if (process.argv.includes('approve')) {
    const order = tables.orders[0]
    const before = structuredClone(order)
    await withAlteredProof(order, files, async revision => {
      await post('orders/[orderId]/approve', { action:'approve', proofRevision:revision }, 409)
    })
    renderFails = true
    await approve(409)
    assert.equal(renderFails, false)
    assert.deepEqual(order, before)
    assert.ok(!calls.includes('capture') && !calls.includes('handoff'))
  }
  tables.orders[0].record_count = count + 1
  await approve(409)
  tables.orders[0].record_count = count
  tables.contact_cards[0] = { ...originalSender,company:'Changed' }
  await approve(409)
  tables.contact_cards[0] = originalSender
  const snapshot = (tables.orders[0].metadata as Row).order_state as Row
  assert.equal(snapshot.printColor,printColor)
  snapshot.printColor = printColor === '4/1' ? '4/4' : '4/1'
  await approve(409)
  snapshot.printColor = printColor
  const recipients = snapshot.fulfillmentRecipients
  delete snapshot.fulfillmentRecipients
  await approve(409)
  snapshot.fulfillmentRecipients = recipients
  tables.pricing_config[0].unit_amount = nonPostageCents + 1
  await approve(409)
  tables.pricing_config[0].unit_amount = nonPostageCents
  assert.ok(!calls.includes('capture'))
  if (process.argv.includes('approve')) {
    const {interruptDecision}=await import('./decision-interruption')
    await interruptDecision(tables,decisionFault,post,calls)
  }
  await timing?.decision(approve)
  if (timing) {
    await post('orders/[orderId]/approve',{action:'reconcile',proofRevision:digest},409)
    assert.ok(!calls.includes('capture'))
  }
  await approve(500)
  assert.ok(!calls.includes('handoff'))
  if (timing) {
    const restore = timing.exclude()
    try {
      await approve(409)
      assert.equal(calls.filter(value => value === 'capture').length, 1)
      assert.ok(!calls.includes('handoff'))
    } finally { restore() }
  }
  await approve(200)
  await approve(409)
  assert.equal(files.size,1)
  const doc = await PDFDocument.load(original)
  assert.equal(doc.getPageCount(),2)
  for (const page of doc.getPages()) {
    assert.deepEqual(page.getMediaBox(),{ x:0,y:0,width:504,height:360 })
    assert.deepEqual(page.getTrimBox(),{ x:36,y:36,width:432,height:288 })
    assert.deepEqual(page.getBleedBox(),{ x:27,y:27,width:450,height:306 })
  }
  const { id, status, payment_status } = tables.orders[0]
  assert.ok(typeof id === 'string')
  assert.equal(status, 'processing')
  assert.equal(payment_status, 'captured')
  assert.equal(notice('payment'),interruptNotices?'review':'accepted')
  assert.deepEqual(notices,[...initial,'proof','payment'])
  assert.equal(calls.filter(c=>c==='handoff').length,1)
  if(interruptNotices)console.log('Verified failed lookup, rejected proof notice and lost payment notice without duplicate effects')
  const dispatch = canDispatch({ id, status, payment_status, metadata: { order_state: snapshot } })
  assert.ok(!dispatch.ok && dispatch.reason.includes('Test payments'))
  assert.ok(Array.isArray(recipients))
  const { loadTrustedCheckout } = await import('@/lib/orders/trusted-checkout')
  const { loadPricingConfig } = await import('@/lib/orders/pricing-config')
  const client = db as unknown as SupabaseClient
  if (process.argv.includes('approve') || timing) {
    stub('@/lib/payments/stripe-config', { requireStripe: () => new SimulatedStripe() })
    await checkProofAtHandoff(client, tables.orders[0], files, intent, vendor, timing)
    if (timing) console.log('Verified late changes through checkout, official proof, capture and handoff')
  }
  const check = async () => loadTrustedCheckout(client,owner,snapshot,await loadPricingConfig(client),true,true)
  assert.equal((await check()).ok,true)
  snapshot.validationReview = { jobId:randomUUID() }
  assert.equal((await check()).ok,false)
  delete snapshot.validationReview
  tables.mailing_list_records.push(blocked)
  for (let retry = 0; retry < 2; retry++) {
    const result = await check()
    assert.ok(!result.ok && result.error.includes('excluded address'))
  }
  tables.mailing_list_records.pop()
  const csv = buildRedstoneCsv(recipients)
  const reference = await freezeProofReference(tables.orders[0], original, {
    ownerId:owner,orderId:id,quoteRevision:quote.quoteRevision,productRevision:product.revision,
    proofSha256:createHash('sha256').update(original).digest('hex'),
    csvSha256:createHash('sha256').update(csv).digest('hex'),
  },render)
  assert.equal(reference.snapshot().record.printColor,printColor)
  assert.equal(reference.snapshot().csv,csv)
  const lines = csv.trim().split('\n')
  assert.equal(lines.length,count+1)
  assert.equal(lines[1], (source === 'reuse' ? 'New' : 'One') + ',Example,1 TEST ST,,BOSTON,MA,02108-0005,')
  if (count===2) assert.equal(lines[2],'Two,Example,2 TEST ST,UNIT 2,BOSTON,MA,02108-0005,')
  const request = buildOrderPayload({
    orderId:String(tables.orders[0].id),campaignName:'Example',recordCount:count,apiTest:true,
    dataUrl:'https://example.test/list.csv',artUrl:'https://example.test/proof.pdf',dueDate:'2030-01-01',
    serviceLevel:'full_service',mailPieceFormat:product.format,postageType:product.postage,
    printColor,
  })
  assert.deepEqual([request.postcardW,request.postcardH,request.color,request.bleeds,request.api_test,
    request.postage_class,request.postage_type,request.qty_est],[6,4,printColor,true,true,'Full Rate (Stamp Only)','Stamp',count])
  assert.equal(tables.orders[0].payment_status,'captured')
  assert.ok(Date.parse(String(tables.orders[0].proof_approved_at)) <= Date.parse(String(tables.orders[0].captured_at)))
  assert.deepEqual(calls.filter(x => x !== 'read'), ['create','authorize','capture','handoff'])
  const { refundPayment } = await import('@/lib/payments/order-payment')
  const refund = { operationId:randomUUID(), paymentIntentId:'pi_fixture', amount:count * 125, expectedRefundedCents:0 }
  const actor = randomUUID()
  const submitRefund = () => refundPayment(db as unknown as SupabaseClient,new SimulatedStripe() as unknown as Stripe,
    actor, String(tables.orders[0].id), refund)
  assert.equal(await submitRefund(),'succeeded')
  assert.equal(await submitRefund(),'succeeded')
  assert.equal(calls.filter(action=>action==='refund').length,1)
  assert.equal(tables.refund_operations.length,1)
  console.log('Verified one simulated payment and one dispatch request')
}
