import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, it } from 'mocha'
import { mock } from 'node:test'
import * as source from '@/lib/fulfillment/production-record'
import { productionExample } from '../../fulfillment/production-example'
import { confirmCustomerShipment } from '@/lib/orders/customer-fulfillment'
import { orderStatusLabel } from '@/components/orders/order-status-badge'
import { summarizeOrderRow } from '@/lib/orders/order-summary'

function sample(delivered = false) {
  const { order: purchase, projected, record } = productionExample()
  const status = delivered ? 'completed' : 'shipped'
  const order = { ...summarizeOrderRow({ ...purchase, status }), proofRevision:purchase.approved_pdf }
  const row = {
    ...projected, status: delivered ? 'delivered' : 'shipped', notice: 'sent',
    shipped_at: record.shipment.at, delivered_at: delivered ? record.delivery.at : null,
    correction: null, tracking_number: null, tracking_carrier: null,
  }
  const evidence = { ...purchase, status, shipped_at:row.shipped_at, delivered_at:row.delivered_at, order_dispatches: [row] }
  return { order, row, evidence, record }
}

let restore: (() => void) | undefined
function withReceipt(record: ReturnType<typeof productionExample>['record']) {
  restore?.()
  const reader = mock.method(source, 'readProductionRecord', () => record)
  restore = () => reader.mock.restore()
}

describe('customer shipment evidence', () => {
  afterEach(() => { restore?.(); restore = undefined })
  it('names search, status and sort controls independently of the selected values', () => {
    const html = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/lib/orders/order-history.fixture.ts',
    ], { encoding: 'utf8', windowsHide: true, stdio: 'pipe', timeout: 12000 })
    for (const label of ['Search by order ID', 'Filter by status', 'Sort orders']) {
      assert.ok(html.includes('aria-label="' + label + '"'), label)
    }
  })

  it('distinguishes paid processing from a held attempt without exposing the package', () => {
    const { row, evidence } = sample()
    const order = summarizeOrderRow({ id:evidence.id, status:'processing', payment_status:'captured' },
      { tracking_number:'old', tracking_carrier:'old' })
    const attempt = { ...row, status:'failed', review_hold:'excluded_address', package:{ secret:'private payload' } }
    const processing = { ...evidence, status:'processing', shipped_at:null, delivered_at:null, vendor_assignments:null, order_dispatches:[attempt] }
    const known = confirmCustomerShipment(order, processing)
    assert.equal(known.displayStatus,'review')
    assert.equal(known.mailingReview,'excluded')
    assert.equal(known.trackingNumber,null)
    assert.equal(known.trackingCarrier,null)
    assert.doesNotMatch(JSON.stringify(known), /private payload|excluded_address|order_dispatches/)
    for (const candidate of [
      undefined, { ...processing, id:randomUUID() }, { ...processing, status:'shipped' },
      { ...processing, order_dispatches:[{ ...attempt, order_id:randomUUID() }] },
      { ...processing, order_dispatches:[{ ...attempt, review_hold:null }] },
      { ...processing, order_dispatches:[{ ...attempt, review_hold:'unknown' }] },
      { ...processing, order_dispatches:[attempt, { ...attempt, id:randomUUID() }] },
      { ...processing, order_dispatches:[attempt, { ...attempt, dispatched_at:'invalid' }] },
      { ...processing, order_dispatches:[], vendor_assignments:evidence.vendor_assignments },
    ]) {
      const held = confirmCustomerShipment(order,candidate)
      assert.equal(held.displayStatus,'review')
      assert.equal(held.mailingReview,'production')
      assert.equal(held.trackingNumber,null)
    }
    assert.equal(confirmCustomerShipment(order,{ ...processing, order_dispatches:[] }).displayStatus,'processing')
    assert.equal(confirmCustomerShipment(order,{ ...processing,
      order_dispatches:[{...attempt,status:'accepted',review_hold:null}] }).displayStatus,'review')
    const proof = { ...attempt, purpose:'proof_preparation', status:'accepted', review_hold:null,
      shipped_at:null, delivered_at:null, notice:null }
    const waiting = confirmCustomerShipment(order,{ ...processing, order_dispatches:[proof] })
    assert.equal(waiting.displayStatus, 'processing')
    assert.equal(waiting.trackingNumber, null)
    for (const change of [{ api_test:true }, { api_test:null }, { provider:'other' }, { notice:'sent' },
      { tracking_number:'00001' }, { shipped_at:row.shipped_at }]) {
      assert.equal(confirmCustomerShipment(order,{ ...processing,
        order_dispatches:[{ ...proof, ...change }] }).displayStatus,'review')
    }
    const mailed = summarizeOrderRow({ id:evidence.id, status:'shipped' })
    assert.equal(confirmCustomerShipment(mailed,{ ...evidence,
      order_dispatches:[{ ...row,review_hold:'production' }] }).displayStatus,'review')
  })

  it('requires a confirmed production release even when the stored shipment and assignment match', () => {
    const { order, evidence } = sample()
    const held = confirmCustomerShipment(order, evidence)
    assert.equal(held.displayStatus, 'review')
    assert.equal(held.status, 'review')
    assert.equal(held.mailingReview, 'production')
  })

  it('reports matching mailed and delivered jobs even without tracking', () => {
    for (const delivered of [false, true]) {
      const { order, evidence, record } = sample(delivered)
      withReceipt(record)
      const confirmed = confirmCustomerShipment(order, evidence)
      assert.equal(orderStatusLabel(confirmed.displayStatus), delivered ? 'Delivered' : 'Mailed')
      assert.equal(confirmed.trackingNumber, null)
    }
    assert.equal(orderStatusLabel('proof_approved'), 'Approved')
    assert.equal(orderStatusLabel('review'), 'Needs review')
  })

  it('withholds stale, missing, ambiguous and inconsistent delivery claims', () => {
    const { order, evidence, row, record } = sample(true)
    withReceipt(record)
    for (const candidate of [
      undefined, { ...evidence, vendor_assignments: null }, { ...evidence, id: randomUUID() },
      { ...evidence, status: 'shipped' }, { ...evidence, order_dispatches: [] },
      { ...evidence, order_dispatches: [row, { ...row, id: randomUUID() }] },
      { ...evidence, tracking_numbers: [{ number: '1234' }] },
      { ...evidence, shipped_at:null }, { ...evidence, delivered_at:row.shipped_at },
      { ...evidence, shipped_at:'2026-12-11T13:11:00Z' },
      ...[{ id: randomUUID() }, { order_id: randomUUID() }, { vendor_id: randomUUID() },
        { purpose: 'proof_preparation' }, { api_test:true }, { purpose: undefined },
        { notice:'pending' }, { notice:'sending' }, { notice:'review' }, { notice:null },
        { status: 'shipped' }, { shipped_at: null }, { delivered_at: null },
        { delivered_at: '2026-12-11T13:00:00Z' }, { correction: { pending: true } },
      ].map(change => ({ ...evidence, order_dispatches: [{ ...row, ...change }] })),
    ]) {
      const result = confirmCustomerShipment(order, candidate)
      assert.equal(result.displayStatus, 'review')
      assert.equal(result.trackingNumber, null)
      assert.equal(result.trackingCarrier, null)
      assert.equal('vendor_assignments' in result, false)
    }
  })

  it('checks the newest record and requires agreement on tracking', () => {
    const { order, evidence, row, record } = sample()
    record.shipment.number = '00001'
    record.shipment.carrier = 'USPS'
    withReceipt(record)
    for (const change of [{ total:2 }, { amountCaptured:2 }, { recordCount:1 }, { proofRevision:undefined }, { proofRevision:'c'.repeat(64) },
      { proofApprovedAt:'2026-12-10T11:34:00Z' }]) {
      const invalid = confirmCustomerShipment({ ...order, ...change }, {
        ...evidence, tracking_numbers:[{ number:'00001', carrier:'USPS' }],
        order_dispatches:[{ ...row, tracking_number:'00001', tracking_carrier:'USPS' }],
      })
      assert.equal(invalid.displayStatus, 'review')
      assert.equal(invalid.trackingNumber, null)
    }
    const prior = { order_id:row.order_id, vendor_id:row.vendor_id, id: randomUUID(),
      dispatched_at: '2026-12-09T12:00:00Z', status: 'failed',
      shipped_at:null, delivered_at:null, accepted_at:null, notice:null, job_id:null,
      tracking_number:null, tracking_carrier:null, correction:null,
      can_retry:true, retry_stage:'file_staging' }
    const check = (number: string) => confirmCustomerShipment(order, {
      ...evidence, tracking_numbers: [{ number, carrier: 'USPS' }],
      order_dispatches: [{ ...row, correction: null, tracking_number: number, tracking_carrier: 'USPS' }, prior],
    })
    assert.equal(check('00001').trackingNumber, '00001')
    for (const change of [{ can_retry:'true' }, { can_retry:false }, { retry_stage:null }, { retry_stage:'submitted' },
      { accepted_at:row.accepted_at }, { shipped_at:row.shipped_at }, { notice:'pending' },
      { job_id:'other-job' }, { tracking_number:'00001' }, { tracking_carrier:'USPS' },
      { correction:{pending:false} }, { delivered_at:row.shipped_at }]) {
      const held = confirmCustomerShipment(order, { ...evidence, tracking_numbers:[{number:'00001', carrier:'USPS'}],
        order_dispatches:[{ ...row, tracking_number:'00001', tracking_carrier:'USPS' }, { ...prior, ...change }] })
      assert.equal(held.displayStatus,'review', Object.keys(change).join(','))
    }
    assert.equal(check('00002').displayStatus, 'review')
    assert.doesNotMatch(JSON.stringify(check('00001')), /fictional-job|ch_Fictional|vendorId|supplierPdf|productionVerified/)
    assert.equal(check('https://example.test/00001').displayStatus, 'review')
    assert.equal(confirmCustomerShipment(order, { ...evidence, order_dispatches: [prior, row] }).displayStatus, 'review')
  })

  it('checks every preceding attempt, including the oldest row and the overflow sentinel', () => {
    const { order, evidence, row, record } = sample()
    withReceipt(record)
    const prior = Array.from({length:20}, (_,position) => ({
      id:randomUUID(), vendor_id:row.vendor_id, order_id:order.id, status:'failed',
      dispatched_at:new Date(Date.parse(row.dispatched_at) - (position + 1)*1000).toISOString(),
      can_retry:true, retry_stage:'file_staging', accepted_at:null, shipped_at:null, delivered_at:null,
      tracking_number:null, tracking_carrier:null, correction:null, notice:null, job_id:null,
    }))
    const check = (...older:unknown[]) => confirmCustomerShipment(order,{ ...evidence,order_dispatches:[row,...older] })
    assert.equal(check(...prior.slice(0,19)).displayStatus,'shipped')
    assert.equal(check(...prior).displayStatus,'review')
    for (const mutation of [
      { accepted_at:row.accepted_at }, { notice:'sent' }, { job_id:'older' }, { outcome:'accepted' },
      { api_test:false }, { supplier_pdf:'receipt' }, { proof_revision:1 }, { due_date:'today' }, { job_type:'printer' },
      { review_hold:'manual' }, { status:'sent' }, { can_retry:'true' }, { order_id:randomUUID() },
      { id:row.id }, { id:prior[0].id }, { dispatched_at:prior[0].dispatched_at.replace('000Z','000001Z') },
      { dispatched_at:'invalid' }, { dispatched_at:row.dispatched_at },
    ]) {
      const held = check(prior[0],{ ...prior[1], ...mutation })
      assert.equal(held.displayStatus,'review',Object.keys(mutation).join(','))
      assert.equal(held.trackingNumber,null)
    }
    assert.equal(check(...prior.slice(0,18),{...prior[18],tracking_number:'older'}).displayStatus,'review')
  })

  it('holds both stages when shipment predates the printer handoff', () => {
    for (const delivered of [false, true]) {
      const { order, evidence, row, record } = sample(delivered)
      withReceipt(record)
      const future = { ...row, dispatched_at: '2026-12-15T00:00:00Z' }
      assert.equal(confirmCustomerShipment(order, { ...evidence, order_dispatches: [future] }).displayStatus, 'review')
    }
  })
})
