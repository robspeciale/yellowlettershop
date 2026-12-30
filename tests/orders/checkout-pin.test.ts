import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { associationPin, checkoutPin, matchesCheckoutPin, receiptFields } from '@/lib/payments/checkout-pin'

describe('Pending checkout snapshot', () => {
  const draft = randomUUID()
  const base = Date.UTC(2026, 11, 29, 18)
  const time = (ms: number) => new Date(base + ms).toISOString()
  const review = {
    draftRevision: time(-60000), approvedAt: time(4000), expiresAt: time(1800000),
    previewId: randomUUID(), amountCents: 1250, pdfHash: 'a'.repeat(64),
  }
  const quote = { amountCents: 1250, review }
  const actual = {
    review_preview_id: review.previewId, review_draft_revision: review.draftRevision,
    review_approved_at: review.approvedAt, review_expires_at: review.expiresAt,
    review_pdf_hash: review.pdfHash,
  }
  const reserved = { ...actual, pending_draft_id: draft }
  it('uses a current server review and preserves the original evidence after expiry', () => {
    assert.equal(checkoutPin(quote, base + 3999), null)
    assert.deepEqual(checkoutPin(quote, base + 4000), actual)
    assert.deepEqual(checkoutPin(quote, base + 1799999), actual)
    assert.equal(checkoutPin(quote, base + 1800000), null)
    assert.equal(matchesCheckoutPin(reserved, draft, quote, base + 1799999), true)
    assert.equal(matchesCheckoutPin(reserved, draft, quote, base + 1800000), false)
    assert.deepEqual(associationPin(reserved, draft, quote), actual)
    assert.deepEqual(receiptFields(reserved), actual)
    assert.deepEqual(checkoutPin({ ...quote, review: { ...review, approvalId: randomUUID() } }, base + 4000), actual)
  })
  it('allows legacy evidence only for independent recovery, never a new hold', () => {
    for (const old of [{}, Object.fromEntries(Object.keys(actual).map(key => [key, null]))]) {
      assert.equal(matchesCheckoutPin(old, draft, quote, base + 5000), false)
      assert.deepEqual(associationPin(old, draft, quote), {})
      assert.deepEqual(receiptFields(old), {})
    }
    assert.equal(checkoutPin({ amountCents: 1250 }, base + 5000), null)
    assert.equal(checkoutPin({ ...quote, amountCents: 1249 }, base + 5000), null)
    assert.equal(matchesCheckoutPin(reserved, randomUUID(), quote, base + 5000), false)
  })
  for (const key of Object.keys(actual)) {
    it('holds a missing or conflicting ' + key, () => {
      const partial = { ...reserved, [key]: null }
      assert.equal(matchesCheckoutPin(partial, draft, quote, base + 5000), false)
      assert.equal(associationPin(partial, draft, quote), null)
      assert.throws(() => receiptFields(partial), /Incomplete/)
      const changed = { ...reserved, [key]: 'unrelated' }
      assert.equal(matchesCheckoutPin(changed, draft, quote, base + 5000), false)
      assert.equal(associationPin(changed, draft, quote), null)
    })
  }
  it('refuses a replacement with the same price and PDF and a different source revision', () => {
    for (const patch of [
      { previewId: randomUUID() }, { pdfHash: 'b'.repeat(64) }, { approvedAt: time(4500) },
      { expiresAt: time(1800001) }, { draftRevision: time(-59999) },
    ]) {
      const newer = { ...quote, review: { ...review, ...patch } }
      assert.equal(matchesCheckoutPin(reserved, draft, newer, base + 5000), false)
      assert.equal(associationPin(reserved, draft, newer), null)
    }
  })
})
