import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { activeDraft, draftHash } from '@/lib/orders/checkout-draft'
import { assertPayment, matchOrder, PaymentConflict, type PaymentOrder } from './order-payment'
import { associationPin } from './checkout-pin'
import { proofDeadline } from './proof-deadline'
import { recordedCents } from './refund-history'

const id = z.string().uuid()
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const time = z.string().datetime({ offset:true })
const keySchema = z.object({
  id, owner_id:id, draft_id:id, intent_id:z.string().regex(/^pi_[a-zA-Z0-9]+$/),
  charge_id:z.string().regex(/^\S+$/), capture_before:time,
  amount_cents:z.number().int().positive().safe(), quote_revision:hash,
})
type Key = z.infer<typeof keySchema>
const original = z.object({
  id, created_by:id, status:z.literal('submitted'), submitted_at:time,
  payment_status:z.literal('authorized'), total_cost:z.number(), amount_authorized:z.number(),
  amount_captured:z.literal(0).nullish(), amount_refunded:z.literal(0).nullish(),
  captured_at:z.null().optional(), refunded_at:z.null().optional(),
  proof_urls:z.null().optional(), proof_approved_at:z.null().optional(), proof_approved_by:z.null().optional(),
  stripe_payment_intent_id:z.string(),
  metadata:z.object({
    checkout_draft_id:id, attempt_id:id, capture_before:time, charge_id:z.string(),
    proof_sha256:z.null().optional(), pricing_inputs:z.object({quoteRevision:hash}),
    checkout_review:z.object({previewId:id, draftRevision:time, approvedAt:time, expiresAt:time,
      amountCents:z.number().int().positive().safe(), pdfHash:hash}),
    order_state:z.object({
      approval:z.object({approvedBy:id,approvedAt:time,termsAccepted:z.literal(true),
        designLocked:z.literal(true),quoteRevision:hash}),
      payment:z.object({paymentIntentId:z.string(),amount:z.number(),currency:z.literal('usd'),
        status:z.literal('authorized'),livemode:z.boolean(),quoteRevision:hash}),
    }),
  }),
})
type Submitted = z.infer<typeof original>

async function linked(db:SupabaseClient,key:Key,orderId:string,finishDraft=false) {
  const result=await db.from('checkout_attempts').select('id,pending_draft_id,review_draft_revision')
    .match(key).eq('order_id',orderId).maybeSingle()
  if(result.error)throw Error('Checkout lookup unavailable')
  if (result.data?.id!==key.id) return false
  const revision=result.data.review_draft_revision
  if (finishDraft && result.data.pending_draft_id===key.draft_id && time.safeParse(revision).success) {
    await closeOriginalDraft(db,key.owner_id,key.draft_id,revision,orderId)
  }
  return true
}

// This is the only transition from an unassigned attempt to an order.
// If the receipt is lost, look up the same association once. Never try another payment.
export async function attachCheckout(db:SupabaseClient,orderId:string,key:Key) {
  assertPayment(keySchema.safeParse(key).success && id.safeParse(orderId).success &&
    proofDeadline(key.capture_before) && Date.parse(key.capture_before)>Date.now())
  let uncertain=false
  try {
    const write=await db.from('checkout_attempts').update({order_id:orderId})
      .match(key).is('order_id',null).is('decision',null).is('decided_at',null)
      .gt('capture_before',new Date().toISOString()).select('id').maybeSingle()
    if (!write.error && write.data?.id===key.id) return
    uncertain=!!write.error
  } catch {
    uncertain=true
  }
  if (await linked(db,key,orderId)) return
  if (uncertain) throw Error('Could not confirm the payment association')
  throw new PaymentConflict('Checkout changed')
}

export async function closeOriginalDraft(db:SupabaseClient,owner:string,draft:string,revision:string,orderId?:string) {
  // A linked order survives an interrupted close. Keep the two references in
  // place until the original revision is confirmed submitted. A later submit
  // replay can finish this step without touching the payment or the order.
  try {
    const result=await db.from('order_drafts').update({status:'submitted'})
      .eq('id',draft).eq('user_id',owner).eq('status','active').eq('updated_at',revision)
      .select('id').maybeSingle()
    if (result.error || result.data?.id!==draft) {
      const current=await db.from('order_drafts').select('id')
        .eq('id',draft).eq('user_id',owner).eq('status','submitted').eq('updated_at',revision).maybeSingle()
      if (current.error || current.data?.id!==draft) throw Error('Draft closure unconfirmed')
    }
    if (!orderId) return // Legacy links have no private reservation receipt.
    const ack=await db.from('checkout_attempts').update({closed_draft_revision:revision})
      .eq('owner_id',owner).eq('draft_id',draft).eq('order_id',orderId)
      .eq('review_draft_revision',revision).is('closed_draft_revision',null).select('id').maybeSingle()
    if (!ack.error && ack.data?.id) return
    const done=await db.from('checkout_attempts').select('id')
      .eq('owner_id',owner).eq('draft_id',draft).eq('order_id',orderId)
      .eq('review_draft_revision',revision).eq('closed_draft_revision',revision).maybeSingle()
    if (!done.error && done.data?.id) return
  } catch {
    // Never turn an acknowledged link into a new submission.
  }
  console.error('Submitted draft needs review')
}

function validateOriginal(order:Submitted,key:Key) {
  const {checkout_review:receipt,order_state:{approval,payment}}=order.metadata
  const approved=Date.parse(receipt.approvedAt),expires=Date.parse(receipt.expiresAt)
  const submitted=Date.parse(order.submitted_at)
  assertPayment(order.metadata.checkout_draft_id===key.draft_id &&
    receipt.amountCents===key.amount_cents && recordedCents(payment.amount)===key.amount_cents &&
    approval.approvedBy===key.owner_id && approval.quoteRevision===key.quote_revision &&
    approval.approvedAt===receipt.approvedAt && approved>=expires-30*60_000 && approved<=submitted &&
    submitted<expires && submitted<=Date.now() && proofDeadline(key.capture_before) &&
    Date.parse(key.capture_before)>Date.now())
}

async function originalReview(db:SupabaseClient,order:Submitted,key:Key) {
  const receipt=order.metadata.checkout_review
  // Only compare the original receipt. Do not re-open the sample, require it
  // to still be downloadable, copy the approval token or extend its lifetime.
  const check=await db.from('checkout_reviews').select('approval_id, issued_at, draft_hash').match({
    owner_id:key.owner_id,draft_id:key.draft_id,preview_id:receipt.previewId,
    draft_revision:receipt.draftRevision,pdf_hash:receipt.pdfHash,amount_cents:key.amount_cents,
    quote_revision:key.quote_revision,approved_at:receipt.approvedAt,expires_at:receipt.expiresAt,
  }).maybeSingle()
  if(check.error)throw Error('Checkout receipt unavailable')
  const row=z.object({approval_id:id,issued_at:time,draft_hash:hash}).safeParse(check.data)
  assertPayment(row.success &&
    Date.parse(row.data.issued_at)===Date.parse(receipt.expiresAt)-30*60_000)
  return row.data
}

async function currentDraft(db:SupabaseClient,key:Key,revision:string,digest:string) {
  const row=await activeDraft(db,key.owner_id,key.draft_id)
  return row?.updated_at===revision && draftHash(row)===digest
}

// A linked replay can also finish closing the original pinned draft. No repair
// is allowed on legacy, superseded, used, expired or conflicting evidence.
export async function checkoutAssociation(db:SupabaseClient,owner:string,order:PaymentOrder,
  mode:'inspect'|'restore'|'submit',submittedDraft?:string) {
  const {revision,cents}=matchOrder(order,order.stripe_payment_intent_id)
  const metadata=order.metadata as PaymentOrder['metadata'] & {checkout_draft_id?:string}
  const parsed=keySchema.safeParse({
    id:metadata.attempt_id,owner_id:owner,draft_id:submittedDraft??metadata.checkout_draft_id,
    intent_id:order.stripe_payment_intent_id,charge_id:metadata.charge_id,
    capture_before:metadata.capture_before,amount_cents:cents,quote_revision:revision,
  })
  assertPayment(order.created_by===owner && parsed.success && id.safeParse(order.id).success &&
    recordedCents(order.total_cost)===cents && recordedCents(order.amount_authorized)===cents &&
    (!metadata.checkout_draft_id || !submittedDraft || metadata.checkout_draft_id===submittedDraft))
  const key=parsed.data
  if (mode==='submit' && await linked(db,key,order.id,true)) return 'linked'
  const validated=original.safeParse(order)
  assertPayment(validated.success)
  const source=validated.data
  validateOriginal(source,key)
  const attempt=await db.from('checkout_attempts').select(
    'id,order_id,decision,decided_at,pending_draft_id,review_draft_revision,review_preview_id,review_approved_at,review_expires_at,review_pdf_hash'
  )
    .match(key).maybeSingle()
  if (attempt.error) throw Error('Checkout unavailable')
  assertPayment(attempt.data?.id===key.id && attempt.data.decision===null && attempt.data.decided_at===null)
  if (attempt.data.order_id===order.id) return 'linked'
  assertPayment(attempt.data.order_id===null)
  const binding=associationPin(attempt.data,key.draft_id,{
    amountCents:key.amount_cents,review:source.metadata.checkout_review,
  })
  assertPayment(binding!==null)
  const receipt=await originalReview(db,source,key)
  const revisionDate=source.metadata.checkout_review.draftRevision
  if (!await currentDraft(db,key,revisionDate,receipt.draft_hash)) {
    if (mode!=='inspect' && await linked(db,key,order.id)) return 'linked'
    throw new PaymentConflict('Draft changed')
  }
  if (mode==='inspect') return 'restore_link'
  const fresh=await db.from('orders').select('*').eq('id',order.id).eq('created_by',owner).single()
  if (fresh.error) throw Error('Order unavailable')
  const now=original.safeParse(fresh.data)
  assertPayment(now.success && JSON.stringify(now.data)===JSON.stringify(source))
  const latest=await originalReview(db,source,key)
  assertPayment(latest.approval_id===receipt.approval_id && latest.draft_hash===receipt.draft_hash)
  if (!await currentDraft(db,key,revisionDate,receipt.draft_hash)) {
    if (await linked(db,key,order.id)) return 'linked'
    throw new PaymentConflict('Draft changed')
  }
  await attachCheckout(db,order.id,{...key,...binding})
  await closeOriginalDraft(db,owner,key.draft_id,revisionDate,'review_draft_revision' in binding ? order.id : undefined)
  return 'linked'
}
