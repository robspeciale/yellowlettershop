import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { before, describe, it } from 'mocha'
import { summarizeOrderRow } from '@/lib/orders/order-summary'
import { proofReview } from '@/lib/orders/proof-review'

const ready = {
  ...summarizeOrderRow({ id: 'order', status: 'submitted', payment_status: 'authorized',
    proof_urls: ['proof.pdf'], amount_authorized: 130 }),
  proofRevision: 'a'.repeat(64),
  proofApprovalDeadline: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
}
const approved = { ...ready, proofApprovedAt: new Date().toISOString(), displayStatus: 'proof_approved' }

describe('Customer proof review', () => {
  // Radix selects its layout effect on first import. Keep server rendering
  // out of the designer tests' DOM environment, regardless of test order.
  let output: string
  let pages: Record<string, string>
  before(function () {
    this.timeout(60000)
    const paid = { ...approved, paymentStatus: 'captured', proofApprovalDeadline: null, amountCaptured: 130 }
    const examples = {
      ready,
      loading: ready,
      brokenLink: { ...ready, displayStatus:'submitted',paymentReview:'restore_link' },
      captureStarted: { ...ready,paymentReview:'capture_interrupted' },
      unavailable: { ...approved,paymentReview:'unverified' },
      release: { ...ready,paymentReview:'release_pending' },
      releasingHeld: { ...ready, displayStatus:'review',mailingReview:'sender',paymentReview:'release_pending' },
      afterCutoff: { ...approved,proofApprovalDeadline:'2000-01-01T00:00:00.000Z' },
      excluded: { ...ready, displayStatus: 'review', mailingReview: 'excluded', canReleaseMailingHold: true },
      unverified: { ...approved, mailingReview: 'unverified' },
      pending: { ...ready, displayStatus: 'submitted', mailingReview: 'excluded' },
      paidReview: { ...paid, displayStatus: 'review', mailingReview: 'production' },
      missing: { ...ready, proofApprovalDeadline: undefined },
      unknown: { ...ready, proofApprovalDeadline: null },
      invalid: { ...ready, proofApprovalDeadline: 'bad' },
      impossible: { ...ready, proofApprovalDeadline: '2099-02-31T00:00:00.000Z' },
      closed: { ...ready, proofApprovalDeadline: '2000-01-01T00:00:00.000Z' },
      paused: { ...approved, proofApprovalDeadline: null },
      waiting: { ...ready, displayStatus: 'submitted', proofApprovalDeadline: null },
      paid,
      missingRevision: { ...paid, proofRevision: undefined },
      captured: { ...ready, paymentStatus: 'captured' },
      partial: { ...ready, amountCaptured: 130 },
      processing: { ...paid, displayStatus: 'processing', status: 'processing' },
    }
    output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/proof-review.fixture.ts',
    ], { input: JSON.stringify(examples), encoding: 'utf8', timeout: 55000, windowsHide: true, stdio: 'pipe' })
    pages = JSON.parse(output.trim().split('\n').at(-1)!)
  })

  it('closes the instant the projected cutoff arrives and leaves rejection available', () => {
    const at = Date.parse(ready.proofApprovalDeadline)
    assert.ok(proofReview(ready, at - 1).canApprove)
    assert.ok(!proofReview(ready, at).canApprove)
    assert.ok(proofReview(ready, at).canRelease)
    assert.ok(!proofReview(approved, at).canApprove)
    assert.ok(!proofReview(approved, at).canRelease)
    assert.ok(!proofReview({ ...ready, proofRevision: undefined }, at - 1).canApprove)
    assert.match(pages.ready, /Approve your proof before/)
    assert.doesNotMatch(pages.ready, /disabled=/)
    assert.match(pages.loading, /disabled=/)
  })

  it('retains proof access and hold release when the deadline is missing, invalid or closed', () => {
    for (const html of [pages.missing, pages.unknown, pages.invalid, pages.impossible, pages.closed]) {
      assert.match(html, /Approval is paused/)
      assert.match(html, /Review PDF/)
      assert.match(html, /disabled=/)
      assert.match(html, /Reject proof/)
      assert.equal((html.match(/disabled=/g) ?? []).length, 1)
    }
    assert.match(pages.paused, /Payment is paused/)
    assert.match(pages.waiting, /Retry proof/)
    assert.match(pages.waiting, /Release hold/)
  })

  it('keeps interrupted decisions separate and preserves access to the original PDF',()=>{
    assert.match(pages.brokenLink,/Restore checkout link/)
    assert.match(pages.captureStarted,/Do not pay again/)
    assert.match(pages.captureStarted,/Review PDF/)
    assert.match(pages.unavailable,/could not verify the original payment/i)
    for (const page of [pages.brokenLink,pages.captureStarted,pages.unavailable,pages.release,pages.releasingHeld]) {
      assert.doesNotMatch(page,/Reject proof|Release hold|Approve &amp; pay|Retry proof|Check and complete payment|Check existing payment/)
    }
    assert.match(pages.release,/Check hold release/)
    assert.match(pages.releasingHeld,/Check hold release/)
    assert.match(pages.afterCutoff,/Check existing payment/)
    assert.doesNotMatch(pages.afterCutoff,/Check and complete payment|Reject proof|Release hold/)
  })

  it('limits an existing payment check to approved orders with a current proof', () => {
    assert.match(pages.paid, /Check existing payment/)
    assert.doesNotMatch(pages.paid, /Approve &amp; pay|Release hold|complete payment|Reject proof/)
    assert.doesNotMatch(pages.missingRevision, /Check existing payment/)
    for (const html of [pages.captured, pages.partial]) {
      assert.match(html, /Review PDF/)
      assert.doesNotMatch(html, /Approve &amp; pay|Reject proof|Check existing payment/)
    }
    assert.equal(pages.processing, '')
  })

  it('shows support steps during review and only permits a verified unused hold to be released', () => {
    assert.match(pages.excluded, /recipient is excluded/)
    assert.match(pages.excluded, /Release hold/)
    assert.match(pages.unverified, /could not verify the recipients/)
    for (const html of [pages.excluded, pages.unverified, pages.pending, pages.paidReview]) {
      assert.match(html, /Mailing needs review/)
      assert.match(html, /Do not pay again/)
      assert.match(html, /support@yellowlettershop.com/)
      assert.doesNotMatch(html, /Approve &amp; pay|Retry proof|complete payment|Check existing payment|Reject proof/i)
    }
    for (const html of [pages.unverified, pages.pending, pages.paidReview]) assert.doesNotMatch(html, /Release hold/)
  })

  it('projects only the matching owner deadline while retaining proof access on lookup failure', () => {
    assert.match(output, /Verified private proof cutoff/)
  })
})
