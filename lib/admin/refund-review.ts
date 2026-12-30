import { recordedCents } from '@/lib/payments/refund-history'

interface Payment {
  status:string|null
  amount:number|null
  amount_captured:number|null
  amount_refunded:number|null
  stripe_payment_intent_id:string|null
}

export function refundableBalance(payment:Payment) {
  const captured=recordedCents(payment.amount_captured)
  const refunded=recordedCents(payment.amount_refunded ?? 0)
  if (payment.status!=='captured' || !payment.stripe_payment_intent_id ||
      !/^pi_[A-Za-z0-9]+$/.test(payment.stripe_payment_intent_id) ||
      captured===null || captured!==recordedCents(payment.amount) || refunded===null ||
      captured<=refunded) return null
  return {refundedCents:refunded, remainingCents:captured-refunded}
}
