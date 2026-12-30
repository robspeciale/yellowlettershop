import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import {
  summarizeOrderRow,
  deriveDisplayStatus,
  orderRecoveryMessage,
  firstProofUrl,
  statusProgress,
  ORDER_STATUS_STEPS,
} from '../../../lib/orders/order-summary'

describe('summarizeOrderRow (normalized orders)', () => {
  it('reads the normalized columns directly', () => {
    const s = summarizeOrderRow({
      id: 'o1',
      status: 'processing',
      submitted_at: '2026-06-12T00:00:00Z',
      proof_urls: ['https://x/proof.pdf'],
      proof_approved_at: '2026-06-12T01:00:00Z',
      payment_status: 'captured',
      amount_authorized: 123.45,
      amount_captured: 123.45,
      total_cost: 123.45,
      record_count: 250,
      mail_class: 'first_class',
      postage_type: 'forever',
    })
    assert.equal(s.id, 'o1')
    assert.equal(s.total, 123.45)
    assert.equal(s.recordCount, 250)
    assert.equal(s.mailClass, 'first_class')
    assert.equal(s.amountCaptured, 123.45)
    assert.equal(s.proofUrl, 'https://x/proof.pdf')
    assert.equal(s.displayStatus, 'processing')
  })

  it('falls back to created_at when submitted_at is absent and defaults numerics', () => {
    const s = summarizeOrderRow({ id: 'o2', status: 'draft', created_at: '2026-06-01T00:00:00Z' })
    assert.equal(s.submittedAt, '2026-06-01T00:00:00Z')
    assert.equal(s.displayStatus,'draft')
    assert.equal(s.totalUnavailable,true)
    assert.match(orderRecoveryMessage(s),/no recorded submission/)
    for (const change of [{proof_urls:['file']},{proof_approved_at:'time'},{submitted_at:'time'},
      {payment_status:'captured'},{amount_captured:1},{amount_authorized:1}]) {
      assert.equal(deriveDisplayStatus({id:'o2',status:'draft',...change}),'review')
    }
    assert.equal(s.total, 0)
    assert.equal(s.recordCount, 0)
    assert.equal(s.proofUrl, null)
  })

  it('exposes vendor tracking when a dispatch supplies it', () => {
    const s = summarizeOrderRow(
      { id: 'o3', status: 'shipped' },
      { tracking_number: '9400111899', tracking_carrier: 'USPS' }
    )
    assert.equal(s.trackingNumber, '9400111899')
    assert.equal(s.trackingCarrier, 'USPS')
  })

  it('defaults tracking to null when no dispatch is passed', () => {
    const s = summarizeOrderRow({ id: 'o4', status: 'processing' })
    assert.equal(s.trackingNumber, null)
    assert.equal(s.trackingCarrier, null)
  })
})

describe('deriveDisplayStatus', () => {
  it('maps fulfillment statuses straight through', () => {
    assert.equal(deriveDisplayStatus({ id: 'x', status: 'processing' }), 'processing')
    assert.equal(deriveDisplayStatus({ id: 'x', status: 'shipped' }), 'shipped')
    for (const status of ['mailed', 'delivered', 'in_production', 'unknown']) {
      const held = summarizeOrderRow({ id:'x', status, proof_approved_at:'2026-12-10T12:00:00Z' })
      assert.equal(held.displayStatus, 'review')
      assert.equal(held.status, 'review')
    }
    assert.equal(deriveDisplayStatus({ id: 'x', status: 'completed' }), 'completed')
  })
  it('refines submitted by the proof gate', () => {
    assert.equal(deriveDisplayStatus({ id: 'x', status: 'submitted' }), 'submitted')
    assert.equal(
      deriveDisplayStatus({ id: 'x', status: 'submitted', proof_urls: ['u'] }),
      'proof_ready'
    )
    assert.equal(
      deriveDisplayStatus({ id: 'x', status: 'submitted', proof_urls: ['u'], proof_approved_at: 't' }),
      'proof_approved'
    )
  })
  it('passes terminal failure states through as off-path', () => {
    assert.equal(deriveDisplayStatus({ id: 'x', status: 'failed' }), 'failed')
    assert.equal(statusProgress('failed'), -1)
  })
})

describe('firstProofUrl', () => {
  it('handles string, array, and object jsonb shapes', () => {
    assert.equal(firstProofUrl('u'), 'u')
    assert.equal(firstProofUrl(['a', 'b']), 'a')
    assert.equal(firstProofUrl({ front: 'f' }), 'f')
    assert.equal(firstProofUrl({ url: 'z' }), 'z')
    assert.equal(firstProofUrl(null), null)
    assert.equal(firstProofUrl({}), null)
  })
})

describe('statusProgress timeline', () => {
  it('is strictly increasing along the happy path', () => {
    const order = ['submitted', 'proof_ready', 'proof_approved', 'processing', 'shipped', 'completed']
    const idx = order.map(statusProgress)
    for (let i = 1; i < idx.length; i++) assert.ok(idx[i] > idx[i - 1])
    assert.equal(ORDER_STATUS_STEPS.length, order.length)
  })
})

describe('Released authorizations', () => {
  it('never offers approval again for a canceled hold', () => {
    assert.equal(deriveDisplayStatus({ id: 'id', status: 'submitted', proof_urls: ['proof'],
      payment_status: 'canceled' }), 'cancelled')
  })
  it('shows the same cancellation guidance before and after proof generation', () => {
    for (const proof_urls of [null, ['proof']]) {
      for (const status of ['submitted', 'failed', 'cancelled']) {
        const order = summarizeOrderRow({ id: 'x', status, payment_status: 'canceled', proof_urls })
        assert.equal(order.displayStatus, 'cancelled')
        assert.equal(statusProgress(order.displayStatus), -1)
        assert.match(orderRecoveryMessage(order), /cancelled.*support@yellowlettershop\.com/i)
        assert.doesNotMatch(orderRecoveryMessage(order), /rejected|no payment|no charge|follow up/i)
      }
    }
  })
  it('directs failed orders and conflicting payment records to support without guessing the outcome', () => {
    for (const fields of [
      { status: 'failed' },
      { status: 'submitted', payment_status: 'failed' },
      { status: 'failed', payment_status: 'canceled', amount_captured: 10 },
      { status: 'submitted', payment_status: 'canceled', proof_approved_at: 't' },
      { status: 'cancelled', payment_status: 'captured' },
      { status: 'cancelled', payment_status: 'canceled', amount_captured: 1 },
      { status: 'cancelled', payment_status: 'refunded' },
    ]) {
      const order = summarizeOrderRow({ id: 'x', ...fields })
      assert.equal(statusProgress(order.displayStatus), -1)
      const message = orderRecoveryMessage(order)
      assert.match(message, /review.*support@yellowlettershop\.com/i)
      assert.doesNotMatch(message, /rejected|no payment|no charge|follow up|released/i)
    }
  })
  it('only reports rejection for a recorded rejection', () => {
    const order = summarizeOrderRow({ id: 'x', status: 'rejected' })
    assert.match(orderRecoveryMessage(order), /proof was rejected/i)
  })
})
