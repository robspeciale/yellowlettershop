import 'server-only'
import { recheckProduction } from '@/lib/orders/recheck-production'
import { excludedAddressIssue } from '@/lib/orders/recipient-check'
import { canRetryDispatch } from '@/lib/orders/dispatch-controls'
import { consistentAttempts, dispatchReadLimit, handoffEvidence, safeStagingFailure } from '@/lib/orders/mailing-review'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { completeDispatchAttempt, sendDispatchEmail, type DispatchOutcome } from './dispatch-attempt'
import { createServiceClient } from '@/utils/supabase/service'
import { logAdminAction } from '@/lib/admin/audit-logger'
import { trySendEmail } from '@/lib/email'
import { vendorDispatchEmail } from '@/lib/email/templates'
import { firstProofUrl } from '@/lib/orders/order-summary'
import { PROOF_BUCKET, signProofUrl } from '@/lib/orders/proof-storage'
import { getVendor } from '@/lib/vendors/vendor-directory'
import {
  canDispatch,
  isOrderProof,
  vendorContactEmail,
  type DispatchableOrder,
} from './dispatch-core'
import { loadRecipients } from './dispatch-recipients'
import { isRedstoneVendor } from './redstone-core'
import { matchesDispatchManifest, prepareDispatchPackage, verifiedCsv } from './dispatch-package'
import { proofPreparationVerified } from './proof-preparation'
import { getRedstoneConfig } from './redstone-client'
import { handOffToRedstone } from './redstone-dispatch'

/**
 * Vendor fulfillment hand-off (IO layer). Pure decisions live in dispatch-core,
 * recipient loading (and its authorization gate) in dispatch-recipients, and
 * the forward lifecycle in dispatch-status.
 *
 * Reserve one sending row before staging files. Only the winner of this
 * reservation may send. Each attempt has its own file and immutable history.
 */

/** Vendor links must outlive a vendor's turnaround, unlike customer proof links. */
const VENDOR_LINK_TTL_SECONDS = 60 * 60 * 24 * 7 // 7 days

const ORDER_COLUMNS = 'id,status,payment_status,stripe_payment_intent_id,record_count,proof_urls,metadata,mail_class,postage_type,created_by,vendor_assignments,shipped_at,delivered_at,tracking_numbers'

export interface DispatchResult {
  dispatchId: string
  vendorId: string
  vendorName: string
  recordCount: number
}

interface OrderRow extends DispatchableOrder {
  vendor_assignments: unknown
  shipped_at: unknown
  delivered_at: unknown
  tracking_numbers: unknown
  postage_type?: string | null
  created_by?: string | null
}

// Only transport failures before either printer channel can authorize a manual retry.
function stagingFailure(error: string): DispatchOutcome {
  return { status: 'failed', error, details: { retryStage: 'file_staging', safeToRetry: true } }
}

function productionHold(error: string): DispatchOutcome {
  const reviewHold = error === excludedAddressIssue ? 'excluded_address' : 'production'
  return { status: 'failed', error, details: { reviewHold } }
}

async function readAttempts(supabase: ReturnType<typeof createServiceClient>, orderId: string): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase
    .from('order_dispatches')
    .select('id,order_id,vendor_id,status,dispatched_at,updated_at,accepted_at,shipped_at,delivered_at,tracking_number,tracking_carrier,package')
    .eq('order_id', orderId)
    .order('dispatched_at', { ascending: false })
    .limit(dispatchReadLimit)

  if (error || !Array.isArray(data)) throw new Error('Failed to load dispatch')
  return data
}

export async function latestDispatch(orderId: string): Promise<Record<string, unknown> | null> {
  const rows = await readAttempts(createServiceClient(), orderId)
  if (!consistentAttempts(orderId, rows)) throw new Error('Cannot move this dispatch. Review the earlier attempts.')
  return rows[0] ?? null
}

/**
 * Hand an order to a print vendor. Throws with an actionable message on every
 * refusal — callers surface it (admin) or log it (auto-dispatch).
 */
export async function dispatchOrder(opts: {
  orderId: string
  actorId: string
  vendorId?: string
  auto?: boolean
}): Promise<DispatchResult> {
  const { orderId, actorId, vendorId } = opts
  const supabase = createServiceClient()

  const { data: orderData, error: orderError } = await supabase
    .from('orders')
    .select(ORDER_COLUMNS)
    .eq('id', orderId)
    .maybeSingle()

  if (orderError) throw new Error('Failed to load order')
  if (!orderData || orderData.id !== orderId) throw new Error('Order not found')
  const order = orderData as unknown as OrderRow
  if (order.vendor_assignments != null || order.shipped_at != null || order.delivered_at != null || order.tracking_numbers != null) {
    throw new Error('Order already dispatched. Verify its printer assignment and shipment history.')
  }

  const guard = canDispatch(order, opts.auto)
  if (!guard.ok) throw new Error(guard.reason)

  // A generic failure or legacy retry flag cannot supersede a review hold.
  const history = await readAttempts(supabase, orderId)
  const existing = history[0]
  if (!consistentAttempts(orderId, history) || history.length >= dispatchReadLimit - 1 ||
      (existing?.status === 'failed' && !safeStagingFailure(existing))) {
    throw new Error('Refusing to dispatch. Review the previous attempt before proceeding.')
  }
  if (existing && (existing.status !== 'failed' || opts.auto)) {
    throw new Error(
      `Order already dispatched (status '${existing.status}') — update that dispatch instead of creating another`
    )
  }

  const recipients = loadRecipients(order)
  if (recipients.length === 0) {
    throw new Error('Order has no recipients to mail — nothing to dispatch')
  }

  if (recipients.length !== order.record_count) {
    throw new Error('Refusing to dispatch a recipient count different from the paid order')
  }

  const proofPath = firstProofUrl(order.proof_urls)
  if (!proofPath || !isOrderProof(proofPath, order.created_by, orderId)) {
    throw new Error('Order has no approved proof for this customer and order')
  }

  const { csv, manifest } = prepareDispatchPackage({ order, proofPath, vendorId, records: recipients })
  if (!proofPreparationVerified()) throw new Error('Proof preparation is disabled pending supplier verification')
  function matchesRetry(row: Record<string, unknown>) {
    const prior = row.package as Record<string, unknown> | null
    return row.vendor_id === manifest.vendorId && typeof row.id === 'string' && !!row.id &&
      prior?.csvPath === `dispatch/${orderId}/${row.id}/recipients.csv` &&
      safeStagingFailure(row) && matchesDispatchManifest(prior, manifest)
  }
  if (!history.every(matchesRetry)) throw new Error('Refusing to dispatch. Review the original dispatch package before retrying')
  const vendor = await getVendor(manifest.vendorId)
  const useRedstone = manifest.provider === 'redstone'
  if (!vendor || !vendor.isActive || vendor.id !== manifest.vendorId || !vendor.vendorType.includes('print') ||
      isRedstoneVendor(vendor.contactInfo) !== useRedstone) {
    throw new Error('Refusing to dispatch to an unavailable or mismatched print vendor')
  }
  const dispatchId = randomUUID()
  const csvPath = `dispatch/${orderId}/${dispatchId}/recipients.csv`
  const staged = { csvPath, ...manifest }

  // The unique non-failed index blocks concurrent sends, including retries.
  const { error: insertError } = await supabase
    .from('order_dispatches')
    .insert({
      id: dispatchId,
      order_id: orderId,
      vendor_id: vendor.id,
      status: 'sending',
      package: staged,
      created_by: actorId,
    })
  if (insertError) {
    if (insertError.code === '23505') {
      throw new Error('Order was just dispatched by another request — refresh to see it')
    }
    throw new Error('Failed to reserve dispatch')
  }

  // The unique index releases failed attempts. Check our claim and the full
  // prior snapshot both after reserving and after file and payment checks.
  let claimedAt: string | undefined
  async function checkReservation() {
    const [rows, current] = await Promise.all([
      readAttempts(supabase, orderId),
      supabase.from('orders').select(ORDER_COLUMNS).eq('id', orderId).eq('created_by', order.created_by).maybeSingle(),
    ])
    const [claim, ...prior] = rows
    if (claim?.id !== dispatchId || claim.order_id !== orderId || claim.vendor_id !== manifest.vendorId ||
        claim.status !== 'sending' || handoffEvidence(claim) || !isDeepStrictEqual(claim.package, staged) ||
        typeof claim.updated_at !== 'string' || (claimedAt !== undefined && claimedAt !== claim.updated_at)) {
      // Preserve a changed or disputed claim rather than overwrite its receipt.
      throw new Error('Dispatch pending. Review the current reservation before any retry.')
    }
    claimedAt = claim.updated_at
    if (!consistentAttempts(orderId, rows) || !isDeepStrictEqual(prior, history)) {
      const excluded = prior.some(row => (row?.package as Record<string, unknown> | null)?.reviewHold === 'excluded_address')
      return productionHold(excluded
        ? excludedAddressIssue : 'Refusing to dispatch. Review the other attempt before proceeding.')
    }
    if (current.error || !isDeepStrictEqual(order, current.data)) {
      return productionHold('Refusing to dispatch. Review the order and printer assignment before proceeding.')
    }
  }

  const shortId = orderId.split('-')[0].toUpperCase()
  await completeDispatchAttempt(async () => {
    const changed = await checkReservation()
    if (changed) return changed

    if (!/^[sr]k_live_/.test(process.env.STRIPE_SECRET_KEY ?? '')) {
      return productionHold('Vendor dispatch is disabled for test payments')
    }
    const redstone = getRedstoneConfig()
    if (useRedstone && (!redstone || redstone.testMode)) {
      return productionHold('Redstone is not configured for live printing')
    }

    let csvUrl: string | null
    let proofUrl: string | null
    try {
      const { error } = await supabase.storage
        .from(PROOF_BUCKET)
        .upload(csvPath, csv, { contentType: 'text/csv', upsert: false })
      if (error) return stagingFailure('Failed to stage recipient list')
      const file = await supabase.storage.from(PROOF_BUCKET).download(csvPath)
      if (file.error || !file.data) return stagingFailure('Failed to retrieve the staged recipient list')
      if (!verifiedCsv(new Uint8Array(await file.data.arrayBuffer()), staged.csvSha256)) {
        return productionHold('Staged recipients do not match the approved mailing')
      }
      ;[csvUrl, proofUrl] = await Promise.all([
        signProofUrl(supabase, csvPath, VENDOR_LINK_TTL_SECONDS),
        signProofUrl(supabase, proofPath, VENDOR_LINK_TTL_SECONDS),
      ])
    } catch {
      return stagingFailure('Failed to prepare the vendor files')
    }
    if (!csvUrl || !proofUrl) return stagingFailure('Failed to sign vendor download links')

    const digest = (order.metadata as { proof_sha256?: string })?.proof_sha256
    if (!order.created_by || !digest) return productionHold('Proof needs review before printing')
    try {
      const hold = await recheckProduction(supabase, orderId, order.created_by, digest, {
        vendor: vendor.id, channel: useRedstone ? 'redstone' : 'email', snapshot: order.metadata?.order_state,
      })
      if (hold !== null) return productionHold(hold)
    } catch {
      return productionHold('Unable to verify production eligibility. Review the order before printing.')
    }

    const interrupted = await checkReservation()
    if (interrupted) return interrupted
    if (useRedstone) {
      return handOffToRedstone({
        orderId,
        shortId,
        recordCount: recipients.length,
        csvUrl,
        proofUrl,
        mailPieceFormat: staged.format,
        printColor: staged.printColor,
        postageType: staged.postage,
        serviceLevel: staged.service,
        printerInstructions: staged.printerInstructions,
      })
    }
    const content = vendorDispatchEmail({
      shortId,
      vendorName: vendor.name,
      recordCount: recipients.length,
      mailClass: staged.service,
      postageType: staged.postage,
      printerInstructions: staged.printerInstructions,
      proofUrl,
      csvUrl,
    })
    return sendDispatchEmail(vendorContactEmail(vendor.contactInfo), async (to) => {
      if (!await trySendEmail(to, content)) throw new Error('Check vendor receipt before retrying')
      return true
    })
  }, async ({ status, error, details }) => {
    if (!claimedAt) throw new Error('Dispatch pending. Verify the current reservation.')
    const { data, error: updateError } = await supabase
      .from('order_dispatches')
      .update({
        status,
        error,
        package: { ...staged, ...details, safeToRetry: status === 'failed' && canRetryDispatch(details) },
        updated_at: new Date().toISOString(),
      })
      .eq('id', dispatchId)
      .eq('order_id', orderId)
      .eq('vendor_id', vendor.id)
      .eq('updated_at', claimedAt)
      .eq('status', 'sending')
      .select('id')
      .maybeSingle()
    if (updateError || data?.id !== dispatchId) {
      throw new Error('Dispatch pending. Verify vendor receipt before any retry')
    }
    if (status === 'failed') {
      await logAdminAction({
        actorId,
        action: 'order_dispatch_status_changed',
        targetType: 'order',
        targetId: orderId,
        oldValue: { status: 'sending' },
        newValue: { status, error, vendorId: vendor.id, dispatchId },
      })
    }
  })

  const { data: assigned, error: assignmentError } = await supabase
    .from('orders')
    .update({
      vendor_assignments: {
        vendorId: vendor.id,
        vendorName: vendor.name,
        dispatchId,
        dispatchedAt: new Date().toISOString(),
      },
    })
    .eq('id', orderId)
    .eq('created_by', order.created_by)
    .eq('status', 'processing')
    .eq('payment_status', 'captured')
    .is('vendor_assignments', null)
    .select('id').maybeSingle()

  if (assignmentError || assigned?.id !== orderId) {
    throw new Error('Dispatch pending. Reconcile the existing assignment with the printer before any retry')
  }

  await logAdminAction({
    actorId,
    action: 'order_dispatched',
    targetType: 'order',
    targetId: orderId,
    newValue: { vendorId: vendor.id, vendorName: vendor.name, dispatchId, handoff: staged.provider },
  })

  return { dispatchId, vendorId: vendor.id, vendorName: vendor.name, recordCount: recipients.length }
}
