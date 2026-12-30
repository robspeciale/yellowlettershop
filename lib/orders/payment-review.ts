import type { SupabaseClient } from '@supabase/supabase-js'
import { checkoutAssociation } from '@/lib/payments/checkout-link'
import { isChargeId, matchOrder, PaymentConflict, type PaymentOrder } from '@/lib/payments/order-payment'
import { proofDeadline } from '@/lib/payments/proof-deadline'
import { recordedCents } from '@/lib/payments/refund-history'
import type { OrderSummary } from './order-summary'
import { consistentProofDecision } from './proof-review'

type Evidence=PaymentOrder & {
  status:string
  captured_at?:string|null
  refunded_at?:string|null
  proof_approved_by?:string|null
  proof_approved_at?:string|null
}

// Project only the next safe step. A customer can still inspect the original
// PDF while payments need review. This read never binds a hold or contacts Stripe.
export async function showPaymentReview(db:SupabaseClient,row:Evidence,order:OrderSummary) {
  if (row.status!=='submitted' || !['authorized','captured'].includes(row.payment_status)) return
  const paid=row.payment_status==='captured'
  const approved=row.proof_approved_at
  if (!paid) order.proofApprovalDeadline=null
  order.paymentReview='unverified'
  const meta=row.metadata
  if (!meta?.attempt_id || !isChargeId(meta.charge_id) || !row.stripe_payment_intent_id ||
      row.refunded_at!=null || recordedCents(row.amount_refunded??0)!==0) return
  const cutoff=proofDeadline(meta.capture_before)
  try {
    const result=await db.from('checkout_attempts')
      .select('id,owner_id,order_id,intent_id,capture_before,decision,decided_at,charge_id,amount_cents,quote_revision')
      .match({ id:meta.attempt_id,owner_id:row.created_by,order_id:row.id,intent_id:row.stripe_payment_intent_id })
      .maybeSingle()
    if (result.error) return
    const attempt=result.data
    if (!attempt) {
      if (!paid && await checkoutAssociation(db,row.created_by,row,'inspect')==='restore_link') {
        order.paymentReview='restore_link'
      }
      return
    }
    const {revision,cents}=matchOrder(row,row.stripe_payment_intent_id)
    if (attempt.id!==meta.attempt_id || attempt.owner_id!==row.created_by || attempt.order_id!==row.id ||
        attempt.intent_id!==row.stripe_payment_intent_id || attempt.charge_id!==meta.charge_id ||
        attempt.quote_revision!==revision || attempt.amount_cents!==cents ||
        recordedCents(row.total_cost)!==cents || recordedCents(row.amount_authorized)!==cents ||
        recordedCents(row.amount_captured??0)!==(paid?cents:0) || !consistentProofDecision(row.created_by,row) ||
        !cutoff || proofDeadline(attempt.capture_before)!==cutoff ||
        (!paid && row.captured_at!=null)) return

    const decided=typeof attempt.decided_at==='string' ? Date.parse(attempt.decided_at) : NaN
    if (attempt.decision==='capture') {
      if (!approved || !(decided<=Date.parse(approved) && Date.parse(approved)<Date.parse(cutoff)) ||
          !order.proofRevision || (paid && !(Date.parse(row.captured_at??'')>=Date.parse(approved) &&
            Date.parse(row.captured_at??'')<=Date.now()))) {
        order.paymentReview='capture_interrupted'
        return
      }
    } else {
      if (paid || approved!=null) return
      if (attempt.decision==='release') {
        if (decided<=Date.now()) order.paymentReview='release_pending'
        return
      }
      if (attempt.decision!==null || attempt.decided_at!=null || Date.parse(attempt.capture_before)<=Date.now()) return
      if (order.mailingReview) order.canReleaseMailingHold=true
    }
    delete order.paymentReview
    if (!paid) order.proofApprovalDeadline=cutoff
  } catch (error) {
    if (!(error instanceof PaymentConflict)) console.error('Could not verify the proof approval deadline')
  }
}
