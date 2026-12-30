/**
 * Payment Intent Service
 * Handles payment intent creation, capture, and refunds
 */

import Stripe from 'stripe';
import { requireStripe } from './stripe-config';
import {
  PaymentServiceError,
  PaymentIntent,
  CreatePaymentIntentParams,
  CapturePaymentParams,
  RefundPaymentParams,
  RefundOutcome
} from './types';

export class PaymentIntentService {
  // Keep legacy callers from bypassing the order, proof and operation checks.
  async createPaymentIntent(_params: CreatePaymentIntentParams): Promise<PaymentIntent> {
    void _params
    throw new Error('Use the verified order checkout.')
  }

  async capturePayment(_params: CapturePaymentParams): Promise<PaymentIntent> {
    void _params
    throw new Error('Only the order owner can approve a verified proof.')
  }

  async refundPayment(_params: RefundPaymentParams): Promise<RefundOutcome> {
    void _params
    throw new Error('Use the order refund operation.')
  }

  /**
   * Get payment intent details
   */
  async getPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    const stripe = requireStripe();

    try {
      return await stripe.paymentIntents.retrieve(paymentIntentId);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) {
        throw new PaymentServiceError(
          'Failed to retrieve payment intent',
          'STRIPE_PAYMENT_INTENT_ERROR',
          400,
          error
        );
      }
      throw error;
    }
  }

}
