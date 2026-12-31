import type { SupabaseClient } from '@supabase/supabase-js'
import { calculatePricing } from './pricing'
import { loadPricingConfig } from './pricing-config'
import { toPricingBreakdown } from './pricing-breakdown'
import { CheckoutError } from './checkout-errors'
import { resolveCheckoutInput } from './checkout-input'
import { createCheckoutSnapshot } from './checkout-snapshot'
import { loadVerifiedRecipients } from './checkout-validation'

/** Shared authority for the displayed quote, Stripe amount, and submitted order. */
export async function createCheckoutQuote(
  supabase: SupabaseClient,
  userId: string,
  orderState: Record<string, unknown>,
) {
  const input = resolveCheckoutInput(orderState)
  const verified = await loadVerifiedRecipients(supabase, userId, input)
  const mailingOptions = { ...input.mailingOptions }
  if (mailingOptions.serviceLevel === 'full_service' && verified.recipients.length < 200 &&
      (mailingOptions.postageType === 'standard' || mailingOptions.postageType === 'first_class_discounted')) {
    mailingOptions.postageType = 'first_class_forever'
  }
  const config = await loadPricingConfig(supabase, { strict: true })
  const result = calculatePricing(mailingOptions, verified.recipients.length, config)
  const amountCents = Math.round(result.total * 100)
  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999) {
    throw new CheckoutError(400, 'The order total is outside the supported payment limits.')
  }
  const snapshot = createCheckoutSnapshot({
    version: 1,
    userId,
    validationJobId: verified.validationJobId,
    sourceKind: verified.source.kind,
    sourceListId: verified.source.listId,
    sourceDigest: verified.source.digest,
    recordCount: verified.recipients.length,
    amountCents,
    currency: 'usd',
    mailingOptions,
    recipients: verified.recipients,
  })
  return {
    snapshot,
    pricing: toPricingBreakdown({ ...result, total: amountCents / 100 }),
    totalRecords: verified.totalRecords,
  }
}

export type CheckoutQuote = Awaited<ReturnType<typeof createCheckoutQuote>>
