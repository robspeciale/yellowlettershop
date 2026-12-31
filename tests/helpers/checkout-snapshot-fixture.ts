import { createCheckoutSnapshot } from '../../lib/orders/checkout-snapshot'
import { CheckoutMailingOptionsSchema } from '../../lib/orders/checkout-input'
import { calculatePricing } from '../../lib/orders/pricing'
import { toPricingBreakdown } from '../../lib/orders/pricing-breakdown'
import type { CheckoutQuote } from '../../lib/orders/checkout-quote'

export const CHECKOUT_USER = '11111111-1111-4111-8111-111111111111'
export const CHECKOUT_JOB = '22222222-2222-4222-8222-222222222222'
export const CHECKOUT_LIST = '33333333-3333-4333-8333-333333333333'
export const CHECKOUT_RECIPIENT = {
  first_name: 'Sample', last_name: 'Customer', address_line_1: '100 Example Ave',
  address_line_2: '', city: 'Example', state: 'NY', zip_code: '10001',
  company: '', email: '', phone: '',
}

export function checkoutQuoteFixture(count = 2): CheckoutQuote {
  const mailingOptions = CheckoutMailingOptionsSchema.parse({
    serviceLevel: 'full_service', mailPieceFormat: 'postcard_4x6',
    postageType: 'first_class_forever', includePostage: true,
  })
  const pricing = calculatePricing(mailingOptions, count)
  const snapshot = createCheckoutSnapshot({
    version: 1, userId: CHECKOUT_USER, validationJobId: CHECKOUT_JOB,
    sourceKind: 'saved_list', sourceListId: CHECKOUT_LIST, sourceDigest: 'a'.repeat(64),
    recordCount: count, amountCents: Math.round(pricing.total * 100), currency: 'usd',
    mailingOptions,
    recipients: Array.from({ length: count }, (_, i) => ({ ...CHECKOUT_RECIPIENT, first_name: `Sample ${i}` })),
  })
  return { snapshot, pricing: toPricingBreakdown(pricing), totalRecords: count + 1 }
}
