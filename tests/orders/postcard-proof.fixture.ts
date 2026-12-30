import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import type { lateChanges } from './checkout-changes.fixture'
import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>

// Cover the address panel without changing the page count, trim, bleed or crop marks.
// The file, path, stored checksum and requested revision all agree.
export async function withAlteredProof(order: Row, files: Map<string, Buffer>, check: (revision: string) => Promise<void>) {
  const metadata = order.metadata as Row
  const digest = metadata.proof_sha256
  const receipt = metadata.checkout_review as Row
  assert.equal(receipt.pdfHash, digest)
  const urls = order.proof_urls as string[]
  const original = files.get(urls[0])
  assert.ok(original)
  const altered = await PDFDocument.load(original, { updateMetadata: false })
  altered.getPage(1).drawRectangle({ x:180, y:36, width:288, height:144 })
  const wrong = Buffer.from(await altered.save())
  const revision = createHash('sha256').update(wrong).digest('hex')
  const path = urls[0].replace(String(digest), revision)
  assert.notEqual(path, urls[0])
  files.set(path, wrong)
  order.proof_urls = [path]
  metadata.proof_sha256 = receipt.pdfHash = revision
  try {
    await check(revision)
    assert.deepEqual(files.get(path), wrong)
  } finally {
    files.delete(path)
    order.proof_urls = urls
    metadata.proof_sha256 = receipt.pdfHash = digest
  }
}

// Only called inside the isolated checkout runner with the payment client stubbed and network disabled.
export async function checkProofAtHandoff(db: SupabaseClient, order: Row, files: Map<string, Buffer>,
  intent: Row, vendor: string, timing?: ReturnType<typeof lateChanges> | null) {
  const { recheckProduction } = await import('@/lib/orders/recheck-production')
  const metadata = order.metadata as Row
  const snapshot = metadata.order_state as Row
  const payment = snapshot.payment as Row
  const check = (revision: string) => recheckProduction(db, String(order.id), String(order.created_by),
    revision, { vendor, channel:'redstone', snapshot })
  assert.equal(process.env.STRIPE_SECRET_KEY, 'sk_test_simulated')
  assert.equal(payment.livemode, false)
  assert.equal(intent.livemode, false)
  try {
    process.env.STRIPE_SECRET_KEY = 'sk_live_simulated'
    payment.livemode = intent.livemode = true
    assert.equal(await check(String(metadata.proof_sha256)), null)
    if (timing) {
      await timing.refuse(async () => {
        for (let retry = 0; retry < 2; retry++) {
          assert.match(await check(String(metadata.proof_sha256)) ?? '', /excluded address/)
        }
      }, 'afterRender', 1)
      // The card changes after the approved PDF matched, during the final
      // payment read. Neither attempt may use the replacement sender.
      const approved = structuredClone(order)
      const original = new Map([...files].map(([path, bytes]) => [path, Buffer.from(bytes)] as const))
      await timing.refuse(async () => {
        for (let retry = 0; retry < 2; retry++) {
          assert.match(await check(String(metadata.proof_sha256)) ?? '', /sender/i)
        }
      }, 'duringPaymentRead', 1, timing.changeSender)
      assert.deepEqual(order, approved)
      assert.deepEqual(files, original)
    }
    await withAlteredProof(order, files, async revision => {
      assert.match(await check(revision) ?? '', /needs review/)
    })
    assert.equal(await check(String(metadata.proof_sha256)), null)
  } finally {
    payment.livemode = intent.livemode = false
    process.env.STRIPE_SECRET_KEY = 'sk_test_simulated'
  }
}
