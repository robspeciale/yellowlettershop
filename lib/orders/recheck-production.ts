import type { SupabaseClient } from '@supabase/supabase-js'
import { proofBytes } from './proof-file'
import { isDeepStrictEqual } from 'node:util'
import { firstProofUrl } from './order-summary'
import { PROOF_BUCKET } from './proof-storage'
import { beforeProofDeadline } from '../payments/proof-deadline'
import { matchOrder, verifyHandoffPayment } from '../payments/order-payment'
import { currentMailing, mailingHold as hold, sameMailing, unchangedOrder, type MailingOrder } from './current-mailing'

type Handoff = { vendor: string; channel: 'redstone' | 'email'; snapshot: unknown }
type Decision = { original: MailingOrder; approvedAt?: string | null; stage: 'review' | 'capture' }

export async function recheckProduction(db: SupabaseClient, orderId: string, owner: string,
  expectedProof: string, boundary: Handoff | Decision) {
  const { data: order, error } = await db.from('orders').select('*').eq('id', orderId).eq('created_by', owner).single()
  const handoff = 'vendor' in boundary ? boundary : null
  if (error || !order || order.id !== orderId || order.created_by !== owner ||
      !order.stripe_payment_intent_id || order.amount_refunded || order.refunded_at!=null ||
      (order.payment_status==='authorized' && order.captured_at!=null) ||
      order.status !== (handoff ? 'processing' : 'submitted') ||
      !['authorized','captured'].includes(order.payment_status)) return hold
  if ('original' in boundary && (!sameMailing(order, boundary.original, boundary.approvedAt) ||
      (boundary.stage === 'capture' && !boundary.approvedAt))) return hold
  const { cents, live } = matchOrder(order, order.stripe_payment_intent_id)
  if (order.proof_approved_at != null) {
    const approved = Date.parse(order.proof_approved_at)
    if (!(approved <= Date.now()) || !beforeProofDeadline(order.metadata.capture_before, approved)) return hold
  }
  const proof = firstProofUrl(order.proof_urls)
  if (!Array.isArray(order.proof_urls) || order.proof_urls.length !== 1 ||
      !expectedProof || expectedProof !== order.metadata?.proof_sha256 ||
      proof !== owner + '/proofs/order-' + orderId + '-' + expectedProof + '.pdf') return hold
  if (handoff && (!live || order.payment_status !== 'captured' || !order.proof_approved_at ||
      order.proof_approved_by !== owner || Math.round(order.amount_captured * 100) !== cents ||
      !isDeepStrictEqual(order.metadata.order_state, handoff.snapshot))) return hold
  const file = await db.storage.from(PROOF_BUCKET).download(proof)
  const bytes = !file.error && await proofBytes(file.data, expectedProof)
  if (!bytes) return hold
  const stored = Buffer.from(bytes)

  // The final provider lookup follows successful rendering. Re-read the exact
  // approved bytes and mutable eligibility after that lookup, without introducing
  // another render between this decision and capture.
  if (!('stage' in boundary && boundary.stage === 'capture')) {
    const result = await currentMailing(db, order)
    if (!result.ok) return result.error
    const { product } = result
    if (!product || (handoff && (product.vendor !== handoff.vendor || product.channel !== handoff.channel))) return hold
    if (product.format === 'postcard_4x6') {
      try {
        const { renderOrderStatePdf } = await import('./render-proof')
        const rebuilt = await renderOrderStatePdf(result.snapshot)
        if (rebuilt.formatId !== product.format || !stored.equals(rebuilt.bytes)) return hold
      } catch {
        return 'The approved postcard could not be verified. Keep the order paused for review.'
      }
    }
  }
  if (handoff) {
    try {
      const { requireStripe } = await import('@/lib/payments/stripe-config')
      await verifyHandoffPayment(db, requireStripe(), order)
    } catch {
      return 'Payment confirmation requires review. Keep printing paused and check the original charge.'
    }
    const refunds = await db.from('refund_operations').select('id').eq('order_id', orderId)
      .in('status', ['reserved','pending','succeeded']).limit(1)
    if (refunds.error || !refunds.data || refunds.data.length) return hold
  }

  const current = await currentMailing(db, order)
  if (!current.ok) return current.error
  return await unchangedOrder(db, order) ? null : hold
}
