import type { CheckoutQuote } from './checkout-quote'
import { CheckoutError } from './checkout-errors'
import { stateObject } from './checkout-input'

export interface OrderInsert {
  checkout_version: 1
  created_by: string
  status: string
  record_count: number
  total_cost: number
  cost_per_piece: number | null
  mail_class: string | null
  postage_type: string | null
  stripe_payment_intent_id: string | null
  amount_authorized: number | null
  payment_status: string
  submitted_at: string
  metadata: Record<string, unknown>
}

/** No count or price is taken from the submitted wizard state. */
export function buildOrderInsert(
  orderState: Record<string, unknown>,
  userId: string,
  payment: { paymentIntentId: string; amountAuthorized: number },
  now: string,
  quote: CheckoutQuote,
): OrderInsert {
  const { snapshot, pricing, totalRecords } = quote
  const { mailingOptions: mailing, recordCount } = snapshot
  const total = snapshot.amountCents / 100
  if (snapshot.userId !== userId || payment.amountAuthorized !== total || !payment.paymentIntentId) {
    throw new CheckoutError(402, 'The verified checkout does not match the payment.')
  }
  // Store one recipient snapshot, not three large copies in both wizard shapes.
  // Proof generation and dispatch explicitly read metadata.checkout for version 1.
  const listData = {
    useMailingData: true,
    dataSource: snapshot.sourceKind === 'saved_list' ? 'mlm_select' : 'manual_entry',
    ...(snapshot.sourceListId ? { selectedListId: snapshot.sourceListId } : {}),
    totalRecords: recordCount,
  }
  const validation = {
    orderId: snapshot.validationJobId,
    totalRecords,
    deliverableRecords: recordCount,
    undeliverableRecords: totalRecords - recordCount,
  }
  const verifiedState = {
    ...orderState,
    listData,
    dataAndMapping: { ...stateObject(orderState.dataAndMapping), listData },
    mailingOptions: mailing,
    campaignSettings: { ...stateObject(orderState.campaignSettings), mailingOptions: mailing },
    addressValidation: validation,
    accuzipValidation: validation,
    pricing,
    payment: { paymentIntentId: payment.paymentIntentId, amount: total, status: 'authorized' },
  }
  return {
    checkout_version: 1,
    created_by: userId,
    status: 'submitted',
    record_count: recordCount,
    total_cost: total,
    cost_per_piece: Number((total / recordCount).toFixed(4)),
    mail_class: mailing.serviceLevel,
    postage_type: mailing.postageType ?? null,
    stripe_payment_intent_id: payment.paymentIntentId,
    amount_authorized: payment.amountAuthorized,
    payment_status: 'authorized',
    submitted_at: now,
    metadata: { order_state: verifiedState, checkout: snapshot },
  }
}
