// Run only in the network-disabled checkout fixture with in-memory customers and payment records.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import type { OrderState } from '@/types/orders'

type Row = Record<string, unknown>
type Step = 'afterDownload' | 'afterRender' | 'duringPaymentRead' | 'afterUpload'
export type LateChanges = Partial<Record<Step, () => void>>
type Request = (status: number) => Promise<unknown>
type Change = () => () => void

// Exercise the actual resume serializer only after the local doubles are installed.
export async function legacyResume(saved: Row) {
  const { draftPayload } = await import('@/lib/orders/wizard-state')
  const { sameInputs } = await import('@/lib/orders/checkout-review')
  const draft = saved as Parameters<typeof sameInputs>[0]
  const { design, contactCard, mailingOptions, listData, accuzipValidation, orderId } = draft.order_state
  const columns = ['first_name', 'last_name', 'address_line_1', 'city', 'state', 'zip_code']
  const nested: Row = {
    step: 5, orderId, designAndContent: { design, contactCard },
    campaignSettings: { mailingOptions, campaignOptions: { isSplitCampaign: false, isRepeating: false } },
    dataAndMapping: { listData, columnMapping: { mappedFields: Object.fromEntries(columns.map(k => [k, k])) } },
    accuzipValidation: { ...accuzipValidation as Row, validationMode: 'live', totalRecords: 2,
      deliverableRecords: 2, undeliverableRecords: 0, validatedAt: new Date().toISOString() },
  }
  // An older ID alone can still identify the work. It cannot prove the
  // recipient count or age needed to open Review.
  const incomplete = { ...nested, accuzipValidation } as unknown as OrderState
  assert.equal(draftPayload(incomplete).step, 2)
  const original = structuredClone(nested)
  const resumed: Row = JSON.parse(JSON.stringify(draftPayload(nested as unknown as OrderState)))
  assert.equal(resumed.step, 5)
  const matches = (left: Row, right: Row) => sameInputs({ ...draft, order_state: left }, right)
  assert.ok(matches(nested, resumed), 'A saved nested-only draft must match its resumed checkout')
  assert.ok(matches(resumed, nested))
  for (const key of ['contactCard', 'design', 'mailingOptions', 'campaignOptions', 'listData', 'columnMapping']) {
    assert.ok(resumed[key])
    const conflict = { ...resumed, [key]: { ...resumed[key] as Row, changed: true } }
    assert.equal(matches(nested, conflict), false)
    assert.equal(matches(conflict, conflict), false, 'Conflicting copies of ' + key)
    assert.equal(matches(nested, { ...resumed, [key]: null }), false)
  }
  for (const key of ['designAndContent', 'campaignSettings', 'dataAndMapping']) {
    const extra = { ...resumed, [key]: { ...resumed[key] as Row, changed: true } }
    assert.equal(matches(nested, extra), false)
    for (const invalid of [false, null, []]) {
      const malformed = { ...resumed, [key]: invalid }
      assert.equal(matches(malformed, malformed), false)
    }
  }
  assert.equal(matches(nested, { ...resumed, accuzipValidation: {} }), false)
  assert.deepEqual(nested, original)
  return { nested, resumed }
}

function replace(row: Row, key: string, value: unknown): Change {
  return () => {
    const present = Object.hasOwn(row, key)
    const original = row[key]
    row[key] = value
    return () => {
      if (present) row[key] = original
      else delete row[key]
    }
  }
}

export function lateChanges(tables: Record<string, Row[]>, calls: string[], fault: LateChanges) {
  const rows = tables.mailing_list_records
  const effects = () => calls.filter(action => action !== 'read')

  function exclude() {
    const row = { id: randomUUID(), status: 'doNotContact', address_line1: '1 Test Street', zip_code: '02108' }
    rows.push(row)
    return () => { assert.equal(rows.pop(), row) }
  }

  // Remove only the injected change between independent cases. Keep all actual
  // route writes visible, including a decision made before a later interruption.
  async function refuse(request: Request, step: Step, occurrence: number, change: Change = exclude) {
    const before = effects()
    assert.equal(fault[step], undefined)
    let restore: (() => void) | undefined
    let times = 0
    fault[step] = () => { if (++times === occurrence) restore = change() }
    try {
      await request(409)
      assert.ok(restore, 'Exercise ' + step + ' before rejecting')
      assert.deepEqual(effects(), before)
    } finally {
      delete fault[step]
      restore?.()
    }
  }

  async function sample(request: Request, occurrence: number) {
    const receipt = structuredClone(tables.checkout_reviews[0])
    await refuse(request, 'afterDownload', occurrence)
    assert.deepEqual(tables.checkout_reviews[0], receipt)
    assert.equal(tables.orders.length, 0)
  }

  async function proof(request: Request, files: Map<string, Buffer>) {
    const prior = structuredClone(tables.orders[0])
    const order = tables.orders[0]
    const receipt = (order.metadata as Row).checkout_review as Row
    const rejected = [exclude, replace(receipt, 'expiresAt', receipt.approvedAt),
      replace(receipt, 'pdfHash', '4'.repeat(64)), replace(receipt, 'amountCents', 1),
      replace(order, 'amount_captured', 1), replace(order, 'mail_class', 'changed'),
      replace(order, 'postage_type', 'changed')]
    for (const inject of rejected) {
      const undo = inject()
      try { await request(409) } finally { undo() }
      assert.deepEqual(tables.orders[0], prior)
      assert.equal(files.size, 0)
    }
    await refuse(request, 'afterRender', 1)
    assert.equal(files.size, 0)
    await refuse(request, 'afterRender', 1, replace(rows[0], 'address_line2', 'Unit 17'))
    const previousTime=new Date(Date.now()-1000).toISOString()
    for (const field of ['captured_at','refunded_at']) {
      await refuse(request, 'afterRender', 1, replace(order, field, previousTime))
    }
    await refuse(request, 'afterRender', 1, replace(tables.checkout_attempts[0], 'decided_at', previousTime))
    await refuse(request, 'afterRender', 1, replace(tables.checkout_attempts[0], 'decision', 'release'))
    await refuse(request, 'afterRender', 1, replace(tables.checkout_attempts[0], 'charge_id', 'ch_replaced'))
    await refuse(request, 'afterRender', 1, replace(tables.checkout_attempts[0], 'capture_before', new Date(0).toISOString()))
    assert.equal(files.size, 0)
    assert.deepEqual(tables.orders[0], prior)
    await refuse(request, 'afterUpload', 1)
    assert.deepEqual(tables.orders[0], prior)
    // Interrupted after private staging. The same immutable bytes must be reusable.
    assert.equal(files.size, 1)
  }

  async function decision(approve: Request) {
    const order = tables.orders[0]
    const metadata = order.metadata as Row
    const count = tables.mailing_list_records.length
    const protectedState = structuredClone(metadata)
    await refuse(approve, 'afterRender', 1)
    assert.ok(!order.proof_approved_at && !tables.checkout_attempts[0].decision)

    await refuse(approve, 'afterRender', 2)
    assert.equal(order.proof_approved_by, order.created_by)
    const approvedAt = order.proof_approved_at
    assert.ok(approvedAt)
    assert.equal(tables.checkout_attempts[0].decision, 'capture')
    // The second read sees the provider's original hold, after the customer decision.
    for (const change of [
      exclude, replace(rows[0], 'id', randomUUID()), replace(rows[0], 'first_name', 'Changed'),
      replace(rows[0], 'address_line2', 'Unit 23'), replace(rows[0], 'status', 'returnedMail'),
      replace(tables.mailing_lists[0], 'is_active', false), replace(tables.mailing_lists[0], 'created_by', randomUUID()),
      replace(tables.pricing_config[0], 'unit_amount', 1), replace(tables.vendors[0], 'is_active', false),
      replace(tables.accuzip_validation_jobs[0], 'completed_at', new Date(0).toISOString()),
      replace(tables.contact_cards[0], 'company', 'Changed sender'),
      replace(order, 'mail_class', 'different'), replace(order, 'postage_type', 'different'),
      replace(order, 'proof_approved_at', new Date(0).toISOString()), replace(order, 'proof_approved_at', null), replace(order, 'proof_approved_by', randomUUID()),
      replace(order, 'status', 'failed'), replace(order, 'stripe_payment_intent_id', 'pi_replaced'),
      replace(metadata, 'attempt_id', randomUUID()), replace(metadata, 'charge_id', 'ch_replaced'),
      replace(metadata, 'proof_sha256', 'a'.repeat(64)), replace(order, 'amount_refunded', 1),
      replace(order, 'captured_at', new Date().toISOString()),replace(order, 'refunded_at', new Date().toISOString()),
      replace(tables.checkout_attempts[0], 'decided_at', null),
    ]) {
      await refuse(approve, 'duringPaymentRead', 2, change)
      assert.equal(rows.length, count)
      assert.equal(order.proof_approved_at, approvedAt)
      assert.equal(order.payment_status, 'authorized')
      assert.deepEqual(order.metadata, protectedState)
    }
    assert.deepEqual(effects(), ['create', 'authorize'])
  }

  async function afterSampleExpiry(request: Request) {
    const order = tables.orders[0]
    const metadata = order.metadata as Row
    const receipt = metadata.checkout_review as Row
    const expiry = Date.parse(String(receipt.expiresAt))
    const cutoff = Date.parse(String(metadata.capture_before)) - 4 * 60 * 60_000
    assert.ok(expiry < cutoff)
    const time = mock.method(Date, 'now', () => cutoff)
    try {
      await request(409)
      assert.ok(!order.proof_urls && !order.proof_approved_at)
      time.mock.mockImplementation(() => expiry + 1)
      await request(200)
      assert.ok(order.proof_urls && !order.proof_approved_at)
      assert.deepEqual(effects(), ['create', 'authorize'])
    } finally { time.mock.restore() }
  }

  return { sample, proof, decision, afterSampleExpiry, refuse, exclude,
    changeSender: replace(tables.contact_cards[0], 'company', 'Changed sender') }
}
