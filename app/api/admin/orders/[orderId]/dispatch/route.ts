import { NextRequest, NextResponse } from 'next/server';
import { consistentProofDecision } from '@/lib/orders/proof-review';
import { z } from 'zod';
import { withAdmin } from '@/lib/admin/require-admin';
import { dispatchOrder } from '@/lib/fulfillment/dispatch-service';
import { updateDispatchStatus } from '@/lib/fulfillment/dispatch-status';
import { paymentEvidenceFields, productionStep, projectedPackage } from '@/lib/fulfillment/production-evidence';
import { proofPreparationVerified } from '@/lib/fulfillment/proof-preparation';
import { consistentAttempts, dispatchReadLimit, pendingMailingReview, recordedMailingReview, safeStagingFailure } from '@/lib/orders/mailing-review';
import type { AdminUser } from '@/lib/admin/types';
import { createServiceClient } from '@/utils/supabase/service';

// Vendor fulfillment hand-off for a single order.
//   POST   → dispatch to a vendor (named, or the active print vendor)
//   PATCH  → advance the dispatch (accepted → in_production → shipped → delivered)
//   GET    → the current dispatch, if any

const dispatchSchema = z.object({
  vendorId: z.string().uuid().optional(),
});

const tracking = z.string().trim().min(1).max(100).regex(/^[^/:\\\p{Cc}]+$/u).refine(value => !/^www\./i.test(value));
const carrier = z.string().trim().min(1).max(50);
const statusSchema = z.object({
  dispatchId: z.string().uuid(),
  status: z.enum(['accepted', 'in_production', 'shipped', 'delivered', 'failed']),
  trackingNumber: tracking.optional(),
  trackingCarrier: carrier.optional(),
  trackingCorrection: z.object({
    previousNumber: tracking.nullable(),
    previousCarrier: carrier.nullable(),
    supplierReference: z.string().trim().min(1).max(160),
  }).strict().optional(),
}).strict().refine(v => (!v.trackingCarrier && !v.trackingCorrection || !!v.trackingNumber) &&
  (v.status === 'shipped' || !v.trackingNumber));

/** Path is /api/admin/orders/<orderId>/dispatch → orderId is second from last. */
function orderIdFrom(request: NextRequest): string {
  return new URL(request.url).pathname.split('/').at(-2)!;
}

/**
 * Guard refusals ("not captured", "already dispatched", "no active print
 * vendor") are actionable, so they return 409 with the message intact rather
 * than a generic 500.
 *
 * "was just dispatched|updated" cover the two concurrency losers — a race that
 * the database resolved correctly is a 409, not a server error, and paging
 * someone at 3am for one is noise.
 */
function handleError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  console.error(fallback);
  const isGuard =
    error instanceof Error &&
    /not found|already dispatched|manual handoff|dispatch pending|was just dispatched|was just updated|no active print vendor|refusing to dispatch|only captured|no recipients|no approved proof|no contact email|inactive|Cannot move|not been dispatched|Unknown dispatch state/i.test(
      message
    );
  return NextResponse.json({ error: isGuard ? message : fallback }, { status: isGuard ? 409 : 500 });
}

export const GET = withAdmin(async (request: NextRequest) => {
  try {
    const orderId = z.string().uuid().safeParse(orderIdFrom(request));
    if (!orderId.success) return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
    const db = createServiceClient();
    const order = await db.from('orders')
      .select(`id,created_by,status,payment_status,record_count,proof_approved_at,proof_approved_by,vendor_assignments,tracking_numbers,shipped_at,delivered_at,metadata,${paymentEvidenceFields},order_dispatches(id,order_id,vendor_id,status,dispatched_at,accepted_at,shipped_at,delivered_at,tracking_number,tracking_carrier,package)` as const)
      .eq('id', orderId.data)
      .order('dispatched_at', { ascending: false, referencedTable: 'order_dispatches' })
      .limit(dispatchReadLimit, { referencedTable: 'order_dispatches' }).maybeSingle();
    if (order.error) throw new Error('Failed to load order');
    if (!order.data || order.data.id !== orderId.data) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    const attempts: unknown = order.data.order_dispatches;
    if (!consistentAttempts(orderId.data, attempts)) {
      return NextResponse.json({ dispatch: null, orderStatus: 'review', mailingReview: 'production', submissionEnabled: false },
        { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const dispatch = attempts[0] ?? null;
    const details = dispatch?.package as Record<string, unknown> | null;
    const conflict = (!dispatch || dispatch.status === 'failed') && (order.data.vendor_assignments != null ||
      order.data.tracking_numbers != null || order.data.shipped_at != null || order.data.delivered_at != null);
    const retry = !conflict && dispatch?.status === 'failed' && attempts.length < dispatchReadLimit - 1 && safeStagingFailure(dispatch);
    // Never copy a release flag from the printer package. A current receipt
    // must independently cover this order, dispatch, revision and tracking.
    const proofOnly = details?.purpose === 'proof_preparation';
    const progress = dispatch && productionStep(order.data, { ...dispatch, ...projectedPackage(details) });
    const mailed = dispatch?.status === 'shipped' || dispatch?.status === 'delivered';
    const productionVerified = !!progress;
    const confirmedShipment = progress === 'confirmed' && mailed;
    const needsEvidence = !!dispatch && dispatch.status !== 'failed' &&
      (!proofOnly || mailed || dispatch.status === 'in_production');
    const unverified = !productionVerified &&
      (conflict || needsEvidence || (dispatch?.status === 'failed' && !retry) || ['shipped', 'completed'].includes(order.data.status));
    const uncertain = order.data.status === 'submitted' && !consistentProofDecision(order.data.created_by, order.data);
    const mailingReview = recordedMailingReview(details?.reviewHold) ??
      ((!dispatch && !conflict || retry) ? await pendingMailingReview(db, order.data.created_by, order.data) : undefined) ??
      (uncertain || unverified ? 'production' : undefined);
    // Only project fields used by the staff panel. Raw printer errors, responses,
    // package paths, notes and receipt identifiers can include private data.
    const summary = dispatch && {
      id: dispatch.id, vendor_id: dispatch.vendor_id, status: unverified ? 'review' : dispatch.status,
      dispatched_at: dispatch.dispatched_at, accepted_at: unverified ? null : dispatch.accepted_at,
      shipped_at: confirmedShipment && !mailingReview ? dispatch.shipped_at : null,
      delivered_at: confirmedShipment && !mailingReview ? dispatch.delivered_at : null,
      tracking_number: confirmedShipment && !mailingReview ? dispatch.tracking_number : null,
      tracking_carrier: confirmedShipment && !mailingReview ? dispatch.tracking_carrier : null,
      package: {
        recordCount: Number.isSafeInteger(details?.recordCount) ? details?.recordCount : undefined,
        proofOnly: proofOnly ? true : undefined,
        productionVerified: productionVerified && !mailingReview ? true : undefined,
        safeToRetry: retry && !mailingReview, retryStage: retry && !mailingReview ? 'file_staging' : undefined,
        reviewHold: details?.reviewHold === 'excluded_address' || details?.reviewHold === 'production'
          ? details.reviewHold : undefined,
        shipmentNotice: productionVerified && !mailingReview && ['pending', 'sent', 'sending', 'review'].includes(String(details?.shipmentNotice))
          ? String(details?.shipmentNotice) : undefined,
      },
    };
    return NextResponse.json({ dispatch: summary, orderStatus: unverified || (mailingReview && mailed) ? 'review' : order.data.status, mailingReview,
      submissionEnabled: !mailingReview && proofPreparationVerified() },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleError(error, 'Failed to load dispatch');
  }
});

export const POST = withAdmin(async (request: NextRequest, admin: AdminUser) => {
  if (!z.string().uuid().safeParse(orderIdFrom(request)).success) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = dispatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid input', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  if (!proofPreparationVerified()) {
    return NextResponse.json({ error: 'Printer submission is on hold until the supplier confirms the proof workflow.' },
      { status: 409 });
  }
  try {
    const result = await dispatchOrder({
      orderId: orderIdFrom(request),
      actorId: admin.userId,
      vendorId: parsed.data.vendorId,
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleError(error, 'Failed to dispatch order');
  }
});

export const PATCH = withAdmin(async (request: NextRequest, admin: AdminUser) => {
  if (!z.string().uuid().safeParse(orderIdFrom(request)).success) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
  }
  // Malformed JSON degrades to {} → structured 400 from Zod, matching POST.
  const parsed = statusSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid input', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await updateDispatchStatus({
      orderId: orderIdFrom(request),
      actorId: admin.userId,
      ...parsed.data,
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleError(error, 'Failed to update dispatch');
  }
});
