import type Stripe from 'stripe'
import type { CheckoutSnapshot } from './checkout-snapshot'
import { CheckoutError } from './checkout-errors'

type CheckoutPayment = Pick<Stripe.PaymentIntent,
  'amount' | 'amount_capturable' | 'currency' | 'capture_method' | 'status' | 'metadata'>

export function assertCheckoutPayment(
  payment: CheckoutPayment,
  snapshot: CheckoutSnapshot,
  requireAuthorization = true,
): void {
  if (payment.metadata.user_id !== snapshot.userId) {
    throw new CheckoutError(403, 'Payment does not belong to this account.')
  }
  if (payment.currency !== 'usd' || payment.capture_method !== 'manual' ||
      payment.amount !== snapshot.amountCents) {
    throw new CheckoutError(402, 'Authorized payment does not match the order total or currency.')
  }
  if (payment.metadata.checkout_version !== '1' || payment.metadata.checkout_digest !== snapshot.digest) {
    throw new CheckoutError(409, 'The order changed after payment was prepared. Restart checkout.')
  }
  if (requireAuthorization && (payment.status !== 'requires_capture' ||
      payment.amount_capturable !== snapshot.amountCents)) {
    throw new CheckoutError(402, 'Payment must be fully authorized before submitting.')
  }
}
