import 'server-only'
import { createHash } from 'node:crypto'
import { createClient } from '@/utils/supabase/service'
import { renderOrderStatePdf } from '@/lib/orders/render-proof'
import { readyForProof, sameMailing } from './current-mailing'
import { proofBytes } from './proof-file'
import { PROOF_BUCKET } from '@/lib/orders/proof-storage'
import { customerProofUrl } from '@/lib/orders/customer-proof'
import { notifyOrder, stageNotice } from './order-notice'

export interface ProofGenerationResult {
  ok: boolean
  proofUrl?: string
  error?: string
}

async function verifyFile(db: ReturnType<typeof createClient>, path: string, digest: string) {
  const { data, error } = await db.storage.from(PROOF_BUCKET).download(path)
  if (error || !await proofBytes(data, digest)) {
    throw new Error('Proof storage needs review')
  }
}

/** Look up the account email for transactional sends. */
export async function getUserEmail(userId: string): Promise<string | null> {
  const supabase = createClient()
  const { data, error } = await supabase.auth.admin.getUserById(userId)
  if (error || !data?.user?.email) return null
  return data.user.email
}

/** Publish the verified private file first. Email has its own receipt. */
export async function generateProofForOrder(
  orderId: string,
  userId: string
): Promise<ProofGenerationResult> {
  try {
    const supabase = createClient()

    const { data: order, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('created_by', userId)
      .single()

    if (error || !order || order.id !== orderId || order.created_by !== userId) return { ok: false, error: 'Order not found' }
    if (order.proof_urls || order.proof_approved_at || order.proof_approved_by || order.payment_status !== 'authorized' ||
        !order.metadata?.attempt_id || order.status !== 'submitted') {
      return { ok: false, error: 'Check the proof on the existing order.' }
    }

    const hold = { ok: false, error: 'The mailing changed or the original hold needs review.' }
    const current = await readyForProof(supabase, order)
    if (!current) return hold
    const { bytes, formatId } = await renderOrderStatePdf(current.snapshot)

    const digest = createHash('sha256').update(bytes).digest('hex')
    if (formatId !== current.product?.format ||
        (formatId === 'postcard_4x6' && order.metadata.checkout_review?.pdfHash !== digest) ||
        !await readyForProof(supabase, order)) return hold
    const path = `${userId}/proofs/order-${orderId}-${digest}.pdf`
    try {
      await supabase.storage.from(PROOF_BUCKET)
        .upload(path, Buffer.from(bytes), { contentType: 'application/pdf', upsert: false })
    } catch {
      // The upload could have succeeded. Only the original immutable object can settle it.
    }
    await verifyFile(supabase, path, digest)
    if (!await readyForProof(supabase, order)) return hold
    const pending = stageNotice({ ...order.metadata, proof_sha256: digest }, 'proof')
    if (!pending) return hold
    const publication = { proof_urls: [path], metadata: pending.metadata }
    const write = supabase.from('orders').update(publication)
      .eq('status', 'submitted').eq('payment_status', 'authorized')
      .is('proof_approved_at', null).is('proof_approved_by', null).is('proof_urls', null)
      .eq('stripe_payment_intent_id', order.stripe_payment_intent_id)
      .eq('metadata->>attempt_id', order.metadata.attempt_id)
      .eq('metadata->>charge_id', order.metadata.charge_id)
      .eq('metadata->>capture_before', order.metadata.capture_before)
      .eq('record_count', order.record_count).eq('total_cost', order.total_cost)
      .eq('amount_authorized', order.amount_authorized)
      .is('metadata->>proof_sha256', null).is('captured_at', null).is('refunded_at', null)
      .eq('id', orderId).eq('created_by', userId)
    if (pending.previous) write.eq('metadata->>notice_revision', pending.previous)
    else write.is('metadata->>notice_revision', null)
    try {
      await write.select('id').maybeSingle()
    } catch {
      // Resolve a lost publication reply with the same read as an acknowledged write.
    }
    const fresh = await supabase.from('orders').select('*')
      .eq('id', orderId).eq('created_by', userId).maybeSingle()
    if (fresh.error || !fresh.data || !sameMailing(fresh.data, { ...order, ...publication })) return hold
    await notifyOrder(supabase, pending, {
      id: orderId, owner: userId, intent: order.stripe_payment_intent_id,
      amount: order.total_cost, count: order.record_count,
    })

    // A saved reference can outlast a file or order change during notification.
    // A failed message by itself never invalidates a readable current proof.
    await verifyFile(supabase, path, digest)
    const latest = await supabase.from('orders').select('*')
      .eq('id', orderId).eq('created_by', userId).maybeSingle()
    if (latest.error || !latest.data || !sameMailing(latest.data, {
      ...order, ...publication, metadata: {
        ...pending.metadata, notice_revision: latest.data.metadata?.notice_revision,
        order_notices: latest.data.metadata?.order_notices,
      },
    })) return hold
    return { ok: true, proofUrl: customerProofUrl(orderId, digest) }
  } catch {
    console.error('Proof generation requires review')
    return { ok: false, error: 'The proof could not be saved. Check the existing order.' }
  }
}
