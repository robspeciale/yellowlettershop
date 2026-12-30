import 'server-only'
import { isDeepStrictEqual } from 'node:util'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/utils/supabase/service'
import { logAdminAction } from '@/lib/admin/audit-logger'
import { trySendEmail } from '@/lib/email'
import { orderShippedEmail } from '@/lib/email/templates'
import { getUserEmail } from '@/lib/orders/generate-proof'
import { firstProofUrl } from '@/lib/orders/order-summary'
import { applyDispatchTransition, canDispatch, canReconcileDispatch, type DispatchableOrder, type DispatchTransition } from './dispatch-core'
import { matchesDispatchManifest, prepareDispatchPackage } from './dispatch-package'
import { loadRecipients } from './dispatch-recipients'
import { latestDispatch } from './dispatch-service'
import { consistentAttempts, dispatchReadLimit } from '@/lib/orders/mailing-review'
import { matchesShipment, orderDatesAgree, paymentEvidenceFields, productionEvidence, projectedPackage, receiptFields } from './production-evidence'

type Correction = {
  previousNumber: string | null
  previousCarrier: string | null
  supplierReference: string
}

type Request = {
  orderId: string
  dispatchId: string
  actorId: string
  status: DispatchTransition
  trackingNumber?: string
  trackingCarrier?: string
  trackingCorrection?: Correction
}

type Dispatch = {
  id: string
  order_id: string
  vendor_id: string
  status: string
  dispatched_at: string
  updated_at: string
  shipped_at: string | null
  delivered_at: string | null
  tracking_number: string | null
  tracking_carrier: string | null
  package: Record<string, unknown> & {
    shipmentNotice?: 'pending' | 'sending' | 'sent' | 'review'
    trackingCorrection?: Correction & { pending: boolean }
  }
}

type Order = DispatchableOrder & {
  created_by: string
  payment_status: string
  postage_type?: string | null
  tracking_numbers: unknown
  shipped_at?: string | null
  delivered_at?: string | null
  order_dispatches?: unknown
  vendor_assignments: { dispatchId?: string; vendorId?: string } | null
}

const refresh = 'Dispatch was just updated. Refresh before making another change.'
const review = 'Cannot move this dispatch. Check the order, printer and shipment details.'

// An assignment write may succeed before the acceptance write fails. Recheck the
// same package on either path, without regenerating files or contacting the printer.
function verifyAcceptance(order: Order, dispatch: Dispatch) {
  const staged = dispatch.package
  const proofPath = firstProofUrl(order.proof_urls)
  const payment = order.metadata?.order_state?.payment as { livemode?: boolean } | undefined
  if (!proofPath || payment?.livemode !== true || !canDispatch(order).ok || !Number.isFinite(Date.parse(dispatch.dispatched_at)) ||
      staged.vendorId !== dispatch.vendor_id || staged.reviewHold != null || staged.retryStage != null ||
      staged.safeToRetry === true || staged.apiTest === true ||
      staged.csvPath !== `dispatch/${order.id}/${dispatch.id}/recipients.csv`) {
    throw new Error(review)
  }
  let prepared
  try {
    prepared = prepareDispatchPackage({
      order, proofPath, records: loadRecipients(order), vendorId: dispatch.vendor_id,
    })
  } catch {
    // Missing legacy snapshots and unsupported product revisions require manual reconciliation.
    throw new Error(review)
  }
  if (!matchesDispatchManifest(staged, prepared.manifest)) throw new Error(review)
}

const columns = 'id,status,created_by,payment_status,tracking_numbers,vendor_assignments'
const progressColumns = `${columns},shipped_at,delivered_at,record_count,proof_approved_by,proof_approved_at,${paymentEvidenceFields},order_dispatches(id,order_id,vendor_id,status,dispatched_at,updated_at,accepted_at,shipped_at,delivered_at,tracking_number,tracking_carrier,review_hold:package->>reviewHold,${receiptFields},correction:package->trackingCorrection)` as const

// Every status change and notice rechecks the history, including the overflow row.
async function progressOrder(db: SupabaseClient, dispatch: Dispatch, withProof = false) {
  const fields = withProof ? `${progressColumns},mail_class,postage_type,metadata` as const : progressColumns
  const result = await db.from('orders').select(fields).eq('id', dispatch.order_id)
    .order('dispatched_at', { ascending: false, referencedTable: 'order_dispatches' })
    .limit(dispatchReadLimit, { referencedTable: 'order_dispatches' }).single()
  if (result.error || !result.data) throw Error(review)
  const order = result.data as unknown as Order
  const rows = order.order_dispatches
  if (!consistentAttempts(dispatch.order_id, rows) || rows[0]?.id !== dispatch.id ||
      rows[0].vendor_id !== dispatch.vendor_id || rows[0].updated_at !== dispatch.updated_at ||
      rows[0].status !== dispatch.status || rows[0].review_hold != null) throw Error(review)
  return order
}

function confirmProgress(order: Order, dispatch: Dispatch, request: Request) {
  const evidence = productionEvidence(order, { ...dispatch, ...projectedPackage(dispatch.package) })
  if (!evidence || !orderDatesAgree(order, evidence)) throw Error(review)
  if (dispatch.status === 'accepted' || dispatch.status === 'in_production') {
    if (order.status !== 'processing' || order.tracking_numbers !== null || dispatch.tracking_number !== null ||
        dispatch.tracking_carrier !== null || dispatch.package.trackingCorrection != null ||
        dispatch.package.shipmentNotice != null) throw Error(review)
  }
  if (request.status === 'in_production') return evidence
  const newTracking = !!request.trackingCorrection || dispatch.status === 'in_production'
  const number = newTracking ? request.trackingNumber ?? null : dispatch.tracking_number
  const carrier = newTracking ? request.trackingCarrier ?? null : dispatch.tracking_carrier
  const correction = request.trackingCorrection ?? dispatch.package.trackingCorrection
  if (!matchesShipment(evidence, number, carrier, correction) ||
      (request.status === 'delivered' && !evidence.delivery)) throw Error(review)
  return evidence
}

// A receipt or customer payment can be withdrawn after the first write.
// Verify again before changing the other record or closing a correction.
async function confirmCurrent(db: SupabaseClient, original: Order, dispatch: Dispatch, request: Request) {
  const current = await progressOrder(db, dispatch)
  if (current.created_by !== original.created_by || current.status !== original.status ||
      !isDeepStrictEqual(current.tracking_numbers, original.tracking_numbers)) throw Error(review)
  confirmProgress(current, dispatch, request)
}

async function checkNotice(db: SupabaseClient, original: Order, dispatch: Dispatch, request: Request) {
  const current = await progressOrder(db, dispatch)
  if (current.created_by !== original.created_by || current.status !== 'shipped' ||
      !isDeepStrictEqual(current.tracking_numbers, tracking(dispatch.tracking_number, dispatch.tracking_carrier))) {
    throw Error(review)
  }
  confirmProgress(current, dispatch, request)
}

// Guard every step, including changes that keep the same status. A losing request
// must reload the committed state before attempting the next step.
async function change(db: SupabaseClient, previous: Dispatch, update: Partial<Dispatch>) {
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(previous.updated_at) + 1)).toISOString()
  const { data, error } = await db.from('order_dispatches')
    .update({ ...update, updated_at: updatedAt })
    .eq('id', previous.id).eq('order_id', previous.order_id).eq('vendor_id', previous.vendor_id)
    .eq('status', previous.status).eq('updated_at', previous.updated_at)
    .select('*').maybeSingle()
  if (error) throw new Error('Failed to update dispatch')
  if (!data || data.id !== previous.id || data.order_id !== previous.order_id) throw new Error(refresh)
  return data as Dispatch
}

function tracking(number: string | null, carrier: string | null) {
  if (!number) return null
  return carrier ? [{ number, carrier }] : [{ number }]
}

// A failed order write can resume on this exact dispatch. Never reverse a later
// order stage, replace unrelated tracking or resend a shipment announcement.
async function saveOrder(db: SupabaseClient, order: Order, update: Record<string, unknown>) {
  let query = db.from('orders').update(update).eq('id', order.id)
    .eq('created_by', order.created_by)
    .eq('status', order.status).eq('payment_status', order.payment_status)
  for (const field of ['shipped_at', 'delivered_at'] as const) {
    query = order[field] == null ? query.is(field, null) : query.eq(field, order[field])
  }
  query = order.vendor_assignments == null
    ? query.is('vendor_assignments', null)
    : query.eq('vendor_assignments', JSON.stringify(order.vendor_assignments))
  query = order.tracking_numbers == null
    ? query.is('tracking_numbers', null)
    : query.eq('tracking_numbers', JSON.stringify(order.tracking_numbers))
  const { data, error } = await query.select('id').maybeSingle()
  if (error) throw new Error('Failed to advance order')
  if (!data || data.id !== order.id) throw new Error(refresh)
}

async function finishShipment(db: SupabaseClient, dispatch: Dispatch, order: Order, request: Request) {
  await confirmCurrent(db, order, dispatch, request)
  if (dispatch.status !== 'shipped' || !dispatch.shipped_at) throw new Error(review)
  const notice = dispatch.package.shipmentNotice
  const expected = tracking(dispatch.tracking_number, dispatch.tracking_carrier)
  if (order.status === 'processing' && notice === 'pending' && order.tracking_numbers == null) {
    await saveOrder(db, order, { status: 'shipped', shipped_at: dispatch.shipped_at, tracking_numbers: expected })
  } else if (order.status !== 'shipped' || !isDeepStrictEqual(expected, order.tracking_numbers)) {
    throw new Error(review)
  }
  if (notice === 'sent') return
  if (notice !== 'pending') {
    throw new Error('Cannot move this dispatch. Verify the previous shipment notice before retrying.')
  }
  const email = await getUserEmail(order.created_by)
  if (!email) throw new Error('Cannot move this dispatch. Check the order owner email and retry the notice.')
  const message = orderShippedEmail({
    orderId: order.id,
    shortId: order.id.split('-')[0].toUpperCase(),
    trackingNumber: dispatch.tracking_number,
    trackingCarrier: dispatch.tracking_carrier,
    appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3010',
  })
  // A crash after this claim leaves an uncertain notice in review. The two
  // configured mail providers do not share a reliable delivery lookup.
  await checkNotice(db, order, dispatch, request)
  const claimed = await change(db, dispatch, { package: { ...dispatch.package, shipmentNotice: 'sending' } })
  await checkNotice(db, order, claimed, request)
  const ok = await trySendEmail(email, message)
  await change(db, claimed, { package: { ...claimed.package, shipmentNotice: ok ? 'sent' : 'review' } })
  if (!ok) throw new Error('Cannot move this dispatch. Verify shipment notice delivery with the email provider.')
}

// Only a staff user with evidence from the printer can apply a correction.
// The caller must identify the exact tracking being superseded. A delayed
// callback cannot perform this operation or determine supplier chronology.
async function correctTracking(db: SupabaseClient, prior: Dispatch, order: Order, opts: Request) {
  const evidence = opts.trackingCorrection!
  if (order.status !== 'shipped' || prior.status !== 'shipped' || prior.package.shipmentNotice !== 'sent' ||
      !opts.trackingNumber || !evidence.supplierReference.trim()) throw new Error(review)
  const before = tracking(evidence.previousNumber, evidence.previousCarrier)
  const after = tracking(opts.trackingNumber, opts.trackingCarrier ?? null)
  const current = tracking(prior.tracking_number, prior.tracking_carrier)
  if (isDeepStrictEqual(before, after)) throw new Error(review)
  const correction = prior.package.trackingCorrection
  let dispatch = prior
  if (isDeepStrictEqual(current, after) && correction?.supplierReference === evidence.supplierReference &&
      correction.previousNumber === evidence.previousNumber && correction.previousCarrier === evidence.previousCarrier) {
    if (!correction.pending && isDeepStrictEqual(order.tracking_numbers, after)) return
    if (!correction.pending) throw new Error(review)
  } else {
    if (correction?.pending || !isDeepStrictEqual(before, current) || !isDeepStrictEqual(order.tracking_numbers, before)) {
      throw new Error(review)
    }
    dispatch = await change(db, prior, {
      tracking_number: opts.trackingNumber, tracking_carrier: opts.trackingCarrier ?? null,
      package: { ...prior.package, trackingCorrection: { ...evidence, pending: true } },
    })
  }
  if (isDeepStrictEqual(order.tracking_numbers, before)) {
    await confirmCurrent(db, order, dispatch, opts)
    await saveOrder(db, order, { tracking_numbers: after })
  } else if (!isDeepStrictEqual(order.tracking_numbers, after)) {
    throw new Error(review)
  }
  await confirmCurrent(db, { ...order, tracking_numbers:after }, dispatch, opts)
  await change(db, dispatch, {
    package: { ...dispatch.package, trackingCorrection: { ...evidence, pending: false } },
  })
}

export async function updateDispatchStatus(opts: Request): Promise<{ orderStatus: string | null }> {
  const { orderId, dispatchId, actorId, status } = opts
  if (!actorId || !dispatchId) throw new Error(review)
  const db = createServiceClient()
  const dispatch = await latestDispatch(orderId) as Dispatch | null
  if (!dispatch) throw new Error('Order has not been dispatched yet')
  if (dispatch.order_id !== orderId || dispatch.id !== dispatchId || !dispatch.package) throw new Error(review)
  // Receipt of files is separate from permission to print. Until written
  // approval is verified, even a status callback cannot advance a proof job.
  if (dispatch.package.purpose === 'proof_preparation' && status !== 'accepted' && status !== 'failed') {
    throw new Error(review)
  }
  const progress = status === 'in_production' || status === 'shipped' || status === 'delivered'
  if (status === 'failed' && (dispatch.package.purpose !== 'proof_preparation' ||
      !['sending', 'sent', 'accepted'].includes(dispatch.status))) throw Error(review)
  const order = await progressOrder(db, dispatch, status === 'accepted')
  if (!progress && (order.tracking_numbers != null || order.shipped_at != null || order.delivered_at != null)) {
    throw Error(review)
  }
  if (order.id !== orderId || !order.created_by || order.payment_status !== 'captured' ||
      (!order.vendor_assignments && status !== 'accepted' && status !== 'failed') ||
      (order.vendor_assignments && (order.vendor_assignments.dispatchId !== dispatch.id ||
        order.vendor_assignments.vendorId !== dispatch.vendor_id))) throw new Error(review)

  const evidence = progress ? confirmProgress(order, dispatch, opts) : null
  if (opts.trackingCorrection) {
    if (status !== 'shipped') throw new Error(review)
    await correctTracking(db, dispatch, order, opts)
  } else {
    if (dispatch.package.trackingCorrection?.pending) throw new Error(review)
    let saved = dispatch
    if (status !== dispatch.status) {
      const step = applyDispatchTransition(dispatch.status, status, canReconcileDispatch(dispatch.dispatched_at))
      if (!step.ok) throw new Error(step.reason)
      const expected = status === 'delivered' ? 'shipped' : 'processing'
      if (order.status !== expected) throw new Error(review)
      const time = new Date().toISOString()
      const update: Partial<Dispatch> & { accepted_at?: string } = { status }
      if (status === 'accepted') {
        verifyAcceptance(order, dispatch)
        // A verified, earlier handoff may have lost the order assignment write.
        // Repair it without contacting the printer or replacing another attempt.
        if (!order.vendor_assignments) {
          await saveOrder(db, order, {
            vendor_assignments: { dispatchId, vendorId:dispatch.vendor_id, dispatchedAt:dispatch.dispatched_at },
          })
        }
        update.accepted_at = time
      }
      if (status === 'shipped') {
        if (dispatch.status !== 'in_production' || order.tracking_numbers != null || !evidence?.shipment) throw new Error(review)
        update.shipped_at = new Date(evidence.shipment.at).toISOString()
        update.tracking_number = opts.trackingNumber ?? null
        update.tracking_carrier = opts.trackingCarrier ?? null
        update.package = { ...dispatch.package, shipmentNotice: 'pending' }
      }
      if (status === 'delivered') {
        if (dispatch.package.shipmentNotice !== 'sent' ||
            !isDeepStrictEqual(order.tracking_numbers, tracking(dispatch.tracking_number, dispatch.tracking_carrier))) {
          throw new Error(review)
        }
        if (!evidence?.delivery) throw Error(review)
        update.delivered_at = new Date(evidence.delivery.at).toISOString()
      }
      saved = await change(db, dispatch, update)
    } else if (status !== 'shipped' && status !== 'delivered') {
      throw new Error(refresh)
    }
    if (status === 'shipped') {
      if ((opts.trackingNumber && opts.trackingNumber !== saved.tracking_number) ||
          (opts.trackingCarrier && opts.trackingCarrier !== saved.tracking_carrier)) throw new Error(review)
      await finishShipment(db, saved, order, opts)
    }
    if (status === 'delivered') {
      if (!saved.delivered_at || saved.package.shipmentNotice !== 'sent' ||
          !isDeepStrictEqual(order.tracking_numbers, tracking(saved.tracking_number, saved.tracking_carrier))) {
        throw new Error(review)
      }
      await confirmCurrent(db, order, saved, opts)
      if (order.status === 'shipped') {
        await saveOrder(db, order, { status: 'completed', delivered_at: saved.delivered_at })
      } else if (order.status !== 'completed') throw new Error(review)
    }
  }

  await logAdminAction({
    actorId, action: 'order_dispatch_status_changed', targetType: 'order', targetId: orderId,
    oldValue: { dispatchId, status: dispatch.status },
    newValue: { dispatchId, status, trackingNumber: opts.trackingNumber, trackingCarrier: opts.trackingCarrier,
      supplierReference: opts.trackingCorrection?.supplierReference },
  })
  return { orderStatus: status === 'shipped' ? 'shipped' : status === 'delivered' ? 'completed' : null }
}
