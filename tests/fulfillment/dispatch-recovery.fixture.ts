import { mock } from 'node:test'
import { productionExample } from './production-example'
import { projectedPackage, receiptFields } from '@/lib/fulfillment/production-evidence'
import * as evidenceSource from '@/lib/fulfillment/production-record'
// Isolate service substitutions. No database, email or printer connection.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { register } from 'tsconfig-paths'
import { NextRequest } from 'next/server'
import type { PrintProduct } from '@/lib/orders/production-check'
import { candidate, sampleArtwork, sampleCard } from '../orders/postcard-sample'

type Row = Record<string, unknown>
const orderId = randomUUID()
const dispatchId = randomUUID()
const actorId = randomUUID()
const ownerId = randomUUID()
const vendorId = randomUUID()
const token = randomUUID()
let calls = 0
let notices = 0
let emailOk = true
let failReceipt = false
let failDispatch = false
let failOrder = false
let loseNoticeWrite = false
const receipts: Row[] = []
const dispatch: Row = {}
const order: Row = {}
let release: ReturnType<typeof productionExample>['record'] | null
let rival: Row | null = null
let olderAttempts: Row[] = []
let loseAtLookup = false
let loseAfterClaim = false
let loseOnDispatchWrite = false
let loseOnOrderWrite = false
let duplicateOwnerRow = false
let olderFile = false
function customerRead() {
  if (!olderFile) return structuredClone(order)
  const digest = 'c'.repeat(64)
  return { ...order, revision:digest, metadata:{ proof_sha256:digest },
    proof_urls:[ownerId + '/proofs/order-' + orderId + '-' + digest + '.pdf'] }
}

function reset(verified = true) {
  const example = productionExample(orderId, ownerId, vendorId, dispatchId)
  release = verified ? example.record : null
  if (release) Object.assign(release.shipment, { number:'00001', carrier:'USPS' })
  for (const row of [dispatch, order]) for (const field of Object.keys(row)) delete row[field]
  Object.assign(dispatch, example.dispatch, { updated_at:new Date().toISOString(),
    package:{ ...(verified ? example.details : {}), provider:'redstone', vendorId,
      packageSha256:'b'.repeat(64), recordCount:2, csvPath:'redacted' } })
  Object.assign(order, example.order, { status:'processing' })
}

function attempts(raw = false) {
  const rows = [dispatch, ...(rival ? [rival] : []), ...olderAttempts].slice(0,21)
  return raw ? rows : rows.map(({package:details,...row}) => ({ ...row, ...projectedPackage(details),
    correction:(details as Row).trackingCorrection ?? null }))
}
const db = {
  from(table: string) {
    const rows = table === 'orders' ? [order] : table === 'order_dispatches' ? [dispatch] :
      table === 'vendor_status_callbacks' ? receipts : null
    if (!rows) throw new Error('Unexpected table ' + table)
    let insert: Row | null = null
    let update: Row | null = null
    const filters: Row = {}
    let dispatchDetail = false
    let raw = false
    const resolve = () => {
      if (insert) {
        assert.equal(table, 'vendor_status_callbacks')
        if (failReceipt) return { error:{ code:'simulated' } }
        if (insert.dedupe_key && receipts.some(row => row.dedupe_key === insert?.dedupe_key)) {
          return { error:{ code:'23505' } }
        }
        const data = { id:randomUUID(), ...structuredClone(insert) }
        receipts.push(data)
        return { data }
      }
      const row = rows.find(entry => Object.entries(filters).every(([key, value]) =>
        isDeepStrictEqual(entry[key], ['tracking_numbers','vendor_assignments'].includes(key) &&
          typeof value === 'string' ? JSON.parse(value) : value)))
      if (!row) return { data:null }
      if (update) {
        if (row === order && failOrder) return { error: { message:'injected order failure' } }
        if (row === dispatch && failDispatch) return { error: { message:'injected dispatch failure' } }
        if (row === dispatch && loseNoticeWrite && (update.package as Row)?.shipmentNotice === 'sent') {
          return { error:{ message:'lost email write' } }
        }
        Object.assign(row, structuredClone(update))
        if ((row === order && loseOnOrderWrite) || (row === dispatch && loseOnDispatchWrite)) release = null
        if (row === dispatch && loseAfterClaim && (update.package as Row)?.shipmentNotice === 'sending') release = null
      }
      if (row === order && filters.created_by && !update && !dispatchDetail) return { data:customerRead() }
      return { data:structuredClone(dispatchDetail ? { ...row,order_dispatches:attempts(raw) } : row) }
    }
    return {
      select(columns?:string) {
        dispatchDetail = table === 'orders' && !!columns?.includes('order_dispatches(') && !columns.includes('pieces:package->recordCount')
        if (table === 'orders' && columns?.includes('order_dispatches(')) {
          raw = columns.includes(',package)')
          if (!raw) assert.ok(columns.includes(receiptFields))
        }
        return this
      },
      order(column:string, options?:{ referencedTable?:string, ascending:boolean }) {
        if (options?.referencedTable) {
          assert.equal(column,'dispatched_at')
          assert.equal(options.referencedTable,'order_dispatches')
          assert.equal(options.ascending,false)
        }
        return this
      },
      in(column:string, ids:string[]) {
        assert.equal(table, 'orders')
        assert.equal(column,'id')
        assert.deepEqual(ids,[orderId])
        assert.equal(filters.created_by,ownerId)
        return this
      },
      limit(count:number, options?:{ referencedTable:string }) {
        if (table === 'orders' && !options && count === 51) {
          assert.equal(filters.created_by,ownerId)
          return { data:[customerRead()] }
        }
        if (!options?.referencedTable) return this
        assert.equal(options.referencedTable,'order_dispatches')
        assert.equal(count,21)
        if (dispatchDetail) return this
        assert.equal(filters.created_by,ownerId)
        const joined = { ...order, order_dispatches:attempts() }
        return { data:duplicateOwnerRow ? [{ ...joined, payment_status:'refunded' }, joined] : [joined] }
      },
      eq(key:string, value:unknown) { filters[key] = value; return this },
      is(key:string, value:unknown) { filters[key] = value; return this },
      insert(value:Row) { insert = value; return this },
      update(value:Row) { update = value; return this },
      single:resolve, maybeSingle:resolve,
    }
  },
}

function stub(name:string, exports:unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename:id, loaded:true, exports } as NodeModule
}

async function run() {
  process.env.REDSTONE_WEBHOOK_TOKEN = token
  mock.method(evidenceSource, 'readProductionRecord', () => structuredClone(release))
  global.fetch = async () => { calls++; throw Error('Disabled network') }
  register({ baseUrl:process.cwd(), paths:{ '@/*':['./*'], 'server-only':['node_modules/next/dist/compiled/server-only/empty.js'] } })
  stub('@/utils/supabase/service', { createServiceClient:() => db, createClient:() => db })
  stub('@/lib/auth/middleware', { withAuth:(fn:(request:NextRequest, context:Row) => unknown) =>
    (req:NextRequest) => fn(req, { userId:ownerId }) })
  stub('@/lib/admin/audit-logger', { logAdminAction:async () => {} })
  stub('@/lib/admin/require-admin', { withAdmin:(fn:(request: NextRequest, user:Row) => unknown) =>
    (req:NextRequest) => fn(req, { userId:actorId }) })
  stub('@/lib/email', { trySendEmail:async () => { notices++; return emailOk } })
  stub('@/lib/email/templates', { orderShippedEmail:() => ({}) })
  stub('@/lib/orders/generate-proof', { getUserEmail:async (id:string) => {
    assert.equal(id, ownerId)
    if (loseAtLookup) release = null
    return 'owner@example.test'
  } })
  stub('@/lib/fulfillment/dispatch-service', {
    latestDispatch:async (id:string) => id === orderId ? structuredClone(dispatch) : null,
    dispatchOrder:async () => { calls++; throw Error('Unexpected dispatch') },
  })
  const webhook = await import('../../app/api/webhooks/redstone/[token]/route')
  const admin = await import('../../app/api/admin/orders/[orderId]/dispatch/route')
  const customer = await import('../../app/api/orders/[orderId]/route')
  const list = await import('../../app/api/orders/route')
  const callback = async (body:Row, code=200, provided:string=token) => {
    const req = new NextRequest('http://localhost/api/webhooks/redstone/test',
      { method:'POST', body:JSON.stringify(body) })
    const res = await webhook.POST(req, { params:Promise.resolve({token:provided}) })
    assert.equal(res.status, code)
    const result = await res.json()
    assert.equal(result.fail, code !== 200)
  }
  const url = 'http://localhost/api/admin/orders/' + orderId + '/dispatch'
  const patch = async (body:Row, status:number) => {
    const req = new NextRequest(url,{ method:'PATCH', body:JSON.stringify({ dispatchId, ...body }) })
    const res = await admin.PATCH(req)
    const data = await res.json()
    assert.equal(res.status, status, JSON.stringify(data))
    assert.doesNotMatch(JSON.stringify(data), /injected|redacted/)
  }
  const readTracking = async (number:string|null) => {
    const reply = await customer.GET(new NextRequest('http://localhost/api/orders/' + orderId), {})
    assert.equal(reply.status, 200)
    const result = await reply.json()
    const expected = number ? order.status : 'review'
    if (!number && order.status !== 'processing') assert.equal(result.order.status,'review')
    assert.doesNotMatch(JSON.stringify(result), /fictional-job|ch_Fictional|dispatchId|vendorId|order_dispatches|package_digest/)
    assert.equal(result.order.displayStatus,expected)
    const listing = await list.GET(new NextRequest('http://localhost/api/orders'), {})
    assert.equal(listing.status,200)
    assert.equal(listing.headers.get('Cache-Control'),'private, no-store')
    const { orders } = await listing.json()
    assert.equal(orders.length,1)
    assert.equal(orders[0].displayStatus,expected)
    assert.equal(orders[0].trackingNumber,number)
    assert.equal(orders[0].vendor_assignments,undefined)
    assert.equal(orders[0].order_dispatches,undefined)
    assert.equal(result.order.trackingNumber, number)
    assert.equal(result.order.trackingCarrier, number ? 'USPS' : null)
    assert.equal(result.order.vendor_assignments, undefined)
  }
  const checkStaff = async (verified:boolean, number:string|null) => {
    const reply = await admin.GET(new NextRequest(url))
    assert.equal(reply.status,200)
    const result = await reply.json()
    assert.equal(result.dispatch.package.productionVerified, verified || undefined)
    assert.equal(result.dispatch.tracking_number,number)
    if (!number) {
      assert.equal(result.dispatch.shipped_at,null)
      assert.equal(result.dispatch.delivered_at,null)
    }
    if (!verified) {
      assert.equal(result.mailingReview,'production')
      assert.equal(result.dispatch.status,'review')
      assert.equal(result.orderStatus,'review')
    }
    assert.doesNotMatch(JSON.stringify(result), /fictional-job|ch_Fictional|supplierReference|packageSha256|redacted/)
  }
  const a = { id:orderId, status:'shipped', tracking:'00001', carrier:'USPS' }
  const b = { ...a, tracking:'00002' }
  const mailed = { status:'shipped', trackingNumber:'00001', trackingCarrier:'USPS' }
  reset(false)
  // A legacy package, even with a matching assignment and captured status,
  // cannot authorize production or a customer shipment notice.
  await patch(mailed, 409)
  assert.equal(dispatch.status, 'in_production')
  assert.equal(order.status, 'processing')
  assert.equal(notices, 0)
  reset()
  release = null
  await checkStaff(false,null)
  await patch(mailed,409)
  reset(false)
  const oldSummary = await (await admin.GET(new NextRequest(url))).json()
  assert.equal(oldSummary.mailingReview, 'production')
  assert.equal(oldSummary.dispatch.package.productionVerified, undefined)
  await patch({ ...mailed, productionVerified:true }, 400)
  for (const bad of [{ purpose:undefined }, { purpose:'proof_preparation' }, { apiTest:true },
    { supplierJobId:'different' }, { proofRevision:2 }, { packageSha256:'c'.repeat(64) }]) {
    reset()
    Object.assign(dispatch.package as Row, bad, { productionVerified:true })
    await patch(mailed,409)
  }
  reset()
  const interrupted = release!
  loseOnDispatchWrite = true
  await patch(mailed,409)
  loseOnDispatchWrite = false
  assert.equal(order.status,'processing')
  assert.equal(notices,0)
  await checkStaff(false,null)
  release = interrupted
  await checkStaff(true,null)
  reset()
  rival = { ...dispatch,id:randomUUID() }
  await patch(mailed,409)
  const earlier = { ...dispatch,id:randomUUID(),status:'failed',dispatched_at:'2026-12-08T10:00:00Z',
    accepted_at:null, package:{ safeToRetry:true, retryStage:'file_staging' } }
  for (const bad of [{ ...earlier, package:{} }, { ...earlier, tracking_number:'old' },
    { ...earlier, package:{...earlier.package,supplierJobId:'received'} }]) {
    rival = bad
    await patch(mailed,409)
  }
  rival = earlier
  dispatch.status = 'accepted'
  await patch({ status:'failed' },409)
  await patch(mailed,409)
  const past = (index:number):Row => ({ ...earlier,id:randomUUID(),
    dispatched_at:new Date(Date.parse(earlier.dispatched_at)-1000*index).toISOString() })
  for (const concealed of [
    [past(0)], [{ ...past(1),id:rival.id }], [{ ...past(1),status:'accepted' }],
    [{ ...past(1),package:{ ...earlier.package,apiTest:false } }],
    [{ ...past(1),package:{ ...earlier.package,proofRevision:2 } }],
    [{ ...past(1),package:{ ...earlier.package,shipmentNotice:'sent' } }],
    Array.from({length:19},(_,i) => past(i+1)),
  ]) {
    olderAttempts = concealed
    const before = structuredClone({dispatch,order})
    await patch({ status:'in_production' },409)
    await readTracking(null)
    const response = await admin.GET(new NextRequest(url))
    assert.equal(response.status,200)
    assert.deepEqual(await response.json(),{ dispatch:null,orderStatus:'review',mailingReview:'production',submissionEnabled:false })
    assert.deepEqual({dispatch,order},before)
  }
  olderAttempts = Array.from({length:18},(_,i) => past(i+1))
  await patch({ status:'in_production' },200)
  assert.equal(dispatch.status,'in_production')
  olderAttempts = []
  rival = null
  await patch({ status:'failed' },409)
  assert.equal(notices,0)
  assert.equal(calls,0)
  reset()
  dispatch.status = 'accepted'
  dispatch.package = { purpose: 'proof_preparation', printerInstructions: 'private', csvPath: 'private' }
  const held = await admin.GET(new NextRequest(url))
  assert.equal(held.status, 200)
  const summary = await held.json()
  assert.equal(summary.submissionEnabled, false)
  assert.deepEqual(summary.dispatch.package, { proofOnly: true, safeToRetry: false })
  const denied = await admin.POST(new NextRequest(url, { method: 'POST', body: '{}' }))
  assert.equal(denied.status, 409)
  assert.match((await denied.json()).error, /on hold/)
  await patch({ status: 'in_production' }, 409)
  assert.equal(dispatch.status, 'accepted')
  assert.equal(calls, 0)
  for (const details of [
    { retryStage:'file_staging',safeToRetry:true },
    { reviewHold:'excluded_address',safeToRetry:false },
    { reviewHold:'production',safeToRetry:false },
  ]) {
    reset()
    dispatch.status='failed'
    dispatch.package={ ...details, csvPath:'redacted', printerInstructions:'redacted' }
    if (details.safeToRetry) {
      await checkStaff(false,null)
      dispatch.accepted_at = null
      order.vendor_assignments = null
    }
    const reply = await admin.GET(new NextRequest(url))
    assert.equal(reply.status,200)
    const result = await reply.json()
    if (details.safeToRetry) {
      // This old fixture lacks the recipient snapshot for a new attempt.
      assert.equal(result.mailingReview,'unverified')
      assert.deepEqual(result.dispatch.package,{ safeToRetry:false })
    } else assert.deepEqual(result.dispatch.package,details)
  }
  reset()
  await callback(a, 401, 'wrong')
  failReceipt = true
  await callback(a, 503)
  failReceipt = false
  assert.equal(receipts.length, 0)
  await callback(a)
  await callback(a)
  await callback(b)
  assert.deepEqual(receipts.map(r => [r.outcome,r.tracking_number]), [['review','00001'],['review','00002']])
  assert.equal(dispatch.status, 'in_production')
  assert.equal(order.status, 'processing')
  assert.equal(notices, 0)
  await patch({ ...mailed, dispatchId:undefined },400)
  await patch({ ...mailed, dispatchId:randomUUID() },409)
  await patch({ ...mailed, trackingNumber:'https://example.test/track/123' },400)
  failDispatch = true
  await patch(mailed,500)
  failDispatch = false
  assert.equal(dispatch.status,'in_production')
  failOrder = true
  await patch(mailed,500)
  assert.equal(dispatch.status,'shipped')
  assert.equal(order.status,'processing')
  assert.equal(notices,0)
  await readTracking(null)
  const info = await admin.GET(new NextRequest(url))
  const body = await info.json()
  assert.equal(body.dispatch.package.shipmentNotice,'pending')
  assert.equal(body.dispatch.package.productionVerified,true)
  assert.equal(body.dispatch.tracking_number,null)
  assert.equal(body.dispatch.shipped_at,null)
  assert.equal(body.orderStatus,'processing')
  assert.equal(body.dispatch.package.csvPath,undefined)
  failOrder = false
  const originalRelease = release!
  release = null
  await patch({status:'shipped'},409)
  assert.equal(notices,0)
  release = originalRelease
  await patch({status:'shipped'},200)
  await patch(mailed,200)
  assert.equal(order.status,'shipped')
  await readTracking(a.tracking)
  await checkStaff(true,a.tracking)
  olderFile = true
  await readTracking(null)
  olderFile = false
  duplicateOwnerRow = true
  await readTracking(null)
  duplicateOwnerRow = false
  const originalShipment = structuredClone(order)
  for (const bad of [{ tracking_numbers:null }, { shipped_at:null }, { delivered_at:release!.delivery.at },
    { payment_status:'refunded' }, { shipped_at:'2026-12-11T15:00:00Z' }]) {
    Object.assign(order,bad)
    await readTracking(null)
    await checkStaff(false,null)
    await patch({ status:'delivered' },409)
    Object.assign(order,originalShipment)
  }
  assert.equal(notices,1)
  await patch({ ...mailed, trackingNumber:b.tracking },409)
  const correction = { ...mailed, trackingNumber:b.tracking,
    trackingCorrection:{ previousNumber:a.tracking, previousCarrier:a.carrier, supplierReference:'verified-example-B' } }
  // A reference typed into the request alone is not current supplier evidence.
  await patch(correction,409)
  Object.assign(release!.shipment, { number:b.tracking, correction:correction.trackingCorrection })
  await patch({ ...correction, trackingCorrection:{ ...correction.trackingCorrection, supplierReference:'stale' } },409)
  loseOnDispatchWrite = true
  await patch(correction,409)
  loseOnDispatchWrite = false
  assert.deepEqual(order.tracking_numbers,originalShipment.tracking_numbers)
  await checkStaff(false,null)
  release = originalRelease
  failOrder = true
  await patch(correction,500)
  failOrder = false
  await readTracking(null)
  await patch({status:'delivered'},409)
  loseOnOrderWrite = true
  await patch(correction,409)
  loseOnOrderWrite = false
  assert.equal(((dispatch.package as Row).trackingCorrection as Row).pending,true)
  release = originalRelease
  await checkStaff(false,null)
  await patch(correction,200)
  await patch(correction,200)
  await callback(a)
  await callback({ id:orderId, status:'failed' })
  await patch(mailed,409)
  await patch({status:'failed'},409)
  assert.equal(dispatch.tracking_number,b.tracking)
  assert.deepEqual(order.tracking_numbers,[{ number:b.tracking, carrier:b.carrier }])
  await readTracking(b.tracking)
  assert.equal(notices,1)
  await checkStaff(true,b.tracking)
  loseOnDispatchWrite = true
  await patch({ status:'delivered' },409)
  loseOnDispatchWrite = false
  assert.equal(order.status,'shipped')
  await checkStaff(false,null)
  release = originalRelease
  await checkStaff(true,null)
  failOrder = true
  await patch({status:'delivered'},500)
  failOrder = false
  assert.equal(order.status,'shipped')
  await readTracking(null)
  await patch({status:'delivered'},200)
  await patch({status:'failed'},409)
  assert.equal(order.status,'completed')
  assert.equal(dispatch.status,'delivered')
  await checkStaff(true,b.tracking)
  const complete = { ...order }
  order.delivered_at = order.shipped_at
  await readTracking(null)
  await checkStaff(false,null)
  await patch({ status:'delivered' },409)
  Object.assign(order,complete)
  await readTracking(b.tracking)
  for (const change of [{ id:randomUUID() }, { vendor_id:randomUUID() }, { status:'shipped' },
    { tracking_number:a.tracking },{ tracking_carrier:'Other' }, { package:{ trackingCorrection:{ pending:true } } }]) {
    const previous = structuredClone(dispatch)
    Object.assign(dispatch, change)
    await readTracking(null)
    Object.assign(dispatch, previous)
  }
  reset()
  loseAtLookup = true
  await patch(mailed,409)
  loseAtLookup = false
  assert.equal(notices,1)
  await readTracking(null)
  await patch(mailed,409)
  assert.equal(notices,1)
  reset()
  loseAfterClaim = true
  await patch(mailed,409)
  loseAfterClaim = false
  assert.equal((dispatch.package as Row).shipmentNotice,'sending')
  assert.equal(notices,1)
  await readTracking(null)
  reset()
  emailOk = false
  await patch(mailed,409)
  emailOk = true
  await patch(mailed,409)
  assert.equal((dispatch.package as Row).shipmentNotice,'review')
  await readTracking(null)
  assert.equal(notices,2)
  reset()
  loseNoticeWrite = true
  await patch(mailed,500)
  loseNoticeWrite = false
  await patch(mailed,409)
  assert.equal((dispatch.package as Row).shipmentNotice,'sending')
  assert.equal(notices,3)
  reset()
  const racing = await Promise.all([1,2].map(() => admin.PATCH(
    new NextRequest(url, { method:'PATCH', body:JSON.stringify({ dispatchId, ...mailed }) }))))
  assert.deepEqual(racing.map(response => response.status).sort(),[200,409])

  const { approvedProducts } = await import('@/lib/orders/production-check')
  const { prepareDispatchPackage } = await import('@/lib/fulfillment/dispatch-package')
  const product = candidate(vendorId)
  const catalog = approvedProducts as PrintProduct[]
  catalog.push(product)
  const records = ['One','Two'].map((first_name, i) => ({
    id:randomUUID(), zip:'02108-0005', first_name, last_name:'Example', address_line_1:(i+1) + ' TEST ST', city:'BOSTON', state:'MA', zip_code:'02108-0005',
  }))
  const state = {
    approval:{ quoteRevision:'b'.repeat(64), approvedBy:ownerId }, payment:{ livemode:true },
    accuzipValidation:{ validationMode:'live' }, fulfillmentRecipients:records, printColor:'4/4',
    mailingOptions:{ mailPieceFormat:product.format, paperStock:product.stock, finish:product.finish,
      includePostage:true, postageType:product.postage, serviceLevel:'full_service' },
    designAndContent:{ design:{ designJson:sampleArtwork() }, contactCard:sampleCard(ownerId,randomUUID()) },
  }
  const proof = 'a'.repeat(64)
  const proofPath = ownerId + '/proofs/order-' + orderId + '-' + proof + '.pdf'
  const source = {
    id:orderId, created_by:ownerId, status:'processing', payment_status:'captured', record_count:records.length,
    proof_urls:[proofPath], mail_class:'full_service', postage_type:product.postage,
    metadata:{ proof_sha256:proof, order_state:state },
  }
  const { manifest } = prepareDispatchPackage({ order:source, proofPath, records, vendorId })
  for (const status of ['sending','sent']) {
    const staged = {
      ...manifest, csvPath:'dispatch/' + orderId + '/' + dispatchId + '/recipients.csv',
      ...(status === 'sent' ? { safeToRetry:false, outcome:'accepted', apiTest:false } : {}),
    }
    reset()
    Object.assign(order, source)
    dispatch.status = status
    order.vendor_assignments = { dispatchId:randomUUID(), vendorId }
    await patch({status:'accepted'},409)
    order.vendor_assignments = null
    await patch(mailed,409)
    // A historical placeholder digest cannot establish what the printer received.
    await patch({status:'accepted'},409)
    assert.equal(order.vendor_assignments,null)
    for (const mismatch of [
      { packageSha256:'e'.repeat(64) }, { csvSha256:'d'.repeat(64) }, { quoteRevision:'f'.repeat(64) },
      { proofSha256:'c'.repeat(64) }, { recordCount:1 }, { vendorId:randomUUID() }, { provider:'email' },
      { printColor:'4/1' }, { printerInstructions:'changed' }, { csvPath:staged.csvPath.replace(dispatchId, randomUUID()) },
      { reviewHold:'excluded_address' }, { reviewHold:'production' }, { retryStage:'file_staging' }, { safeToRetry:true },
      { apiTest:true }, { purpose:'production' },
    ]) {
      dispatch.package = { ...staged, ...mismatch }
      await patch({status:'accepted'},409)
      assert.equal(order.vendor_assignments,null)
      assert.equal(dispatch.status,status)
    }
    dispatch.package = staged
    rival = { ...dispatch,id:randomUUID() }
    await patch({ status:'accepted' },409)
    assert.equal(order.vendor_assignments,null)
    rival = null
    order.metadata = null
    await patch({status:'accepted'},409)
    order.metadata = { ...source.metadata, order_state:{ ...state, payment:{} } }
    await patch({status:'accepted'},409)
    order.metadata = source.metadata
    state.payment.livemode = false
    await patch({status:'accepted'},409)
    state.payment.livemode = true
    state.accuzipValidation.validationMode = 'skipped_dev'
    await patch({status:'accepted'},409)
    state.accuzipValidation.validationMode = 'live'
    state.printColor = '4/1'
    await patch({status:'accepted'},409)
    state.printColor = '4/4'
    records.reverse()
    await patch({status:'accepted'},409)
    records.reverse()
    assert.equal(order.vendor_assignments,null)
    failOrder = true
    await patch({status:'accepted'},500)
    failOrder = false
    assert.equal(dispatch.status,status)
    failDispatch = true
    await patch({status:'accepted'},500)
    failDispatch = false
    assert.equal(dispatch.status,status)
    assert.deepEqual(order.vendor_assignments,{ dispatchId, vendorId, dispatchedAt:dispatch.dispatched_at })
    dispatch.package = { ...staged, csvSha256:'d'.repeat(64) }
    await patch({status:'accepted'},409)
    dispatch.package = staged
    await patch({status:'accepted'},200)
    assert.equal(dispatch.status,'accepted')
    await patch({status:'in_production'},409)
    await patch(mailed,409)
    await patch({status:'delivered'},409)
    assert.equal(dispatch.status,'accepted')
    assert.equal(order.status,'processing')
    assert.deepEqual(order.vendor_assignments,{ dispatchId, vendorId, dispatchedAt:dispatch.dispatched_at })
  }
  assert.equal(catalog.pop(),product)
  assert.equal(notices,4)
  assert.equal(calls,0)
  console.log('Verified dispatch recovery')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
