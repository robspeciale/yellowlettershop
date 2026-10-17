import type { ServerTotalOk } from './server-total'

/**
 * Stripe PaymentIntent metadata, built ONLY from server-verified values.
 *
 * Never put the customer's email, name, or any browser-supplied free text
 * here. Everything below is either the session user id or a pricing input
 * that already passed the server-side enum whitelist in server-total.ts, so a
 * later audit can recompute the total and compare it to the authorized amount.
 */
export const PRICING_METADATA_VERSION = '1'

export type PaymentIntentMetadata = Record<string, string>

export function buildPaymentIntentMetadata(userId: string, priced: ServerTotalOk): PaymentIntentMetadata {
  const m = priced.mailingOptions
  return {
    user_id: userId,
    order_type: 'direct_mail',
    service_level: m.serviceLevel,
    record_count: String(priced.recordCount),
    mail_piece_format: m.mailPieceFormat ?? 'default',
    paper_stock: m.paperStock ?? 'default',
    finish: m.finish ?? 'default',
    postage_type: m.postageType ?? 'none',
    postage_included: m.includePostage === true ? 'true' : 'false',
    server_total_cents: String(Math.round(priced.total * 100)),
    pricing_metadata_version: PRICING_METADATA_VERSION,
  }
}

/** Metadata patch applied to the PaymentIntent once the order row exists. */
export function orderIdMetadataPatch(orderId: string): PaymentIntentMetadata {
  return { order_id: orderId }
}

export function describePaymentIntent(priced: ServerTotalOk): string {
  return `Direct Mail Order - ${priced.mailingOptions.serviceLevel.replace(/_/g, ' ')} service`
}

type PaymentIntentUpdater = {
  paymentIntents: {
    update: (id: string, params: { metadata: PaymentIntentMetadata }) => Promise<unknown>
  }
}

/**
 * After the order row exists, stamp its id onto the PaymentIntent so every
 * authorization can be traced back to the order and re-priced in an audit.
 * Stripe merges metadata keys, so the pricing inputs set at creation stay.
 * Never throws: the order is already saved and the card is already held.
 */
export async function attachOrderIdToPaymentIntent(
  stripe: PaymentIntentUpdater,
  paymentIntentId: string,
  orderId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await stripe.paymentIntents.update(paymentIntentId, { metadata: orderIdMetadataPatch(orderId) })
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'update failed' }
  }
}

/** Pricing inputs stored on the order row (orders.metadata.server_pricing). */
export function serverPricingRecord(userId: string, priced: ServerTotalOk): PaymentIntentMetadata {
  const { user_id: _omit, ...rest } = buildPaymentIntentMetadata(userId, priced)
  void _omit
  return rest
}
