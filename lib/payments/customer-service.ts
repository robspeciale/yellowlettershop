/**
 * Customer Management Service
 * Handles Stripe customer creation and management
 */

import Stripe from 'stripe';
import { requireStripe } from './stripe-config';
import { createServiceClient } from '@/utils/supabase/service';
import { PaymentServiceError } from './types';
import { paymentCustomerMatches } from './payment-customer';
import { providerMode } from './order-payment';

export class CustomerService {
  private supabase = createServiceClient();

  private verifyOwner(userId: string, id: string, customer: Stripe.Customer): string {
    if (customer.id !== id || !providerMode(customer.livemode) ||
        customer.metadata?.userId !== userId || customer.metadata?.source !== 'yellowlettershop') {
      throw new PaymentServiceError('Check the saved payment account.', 'CUSTOMER_MISMATCH', 409);
    }
    return id;
  }

  matchesProfile(userId: string, customer: string) {
    return paymentCustomerMatches(this.supabase, userId, customer);
  }

  /** A read or removal must never create a billing account. */
  async linkedCustomer(userId: string): Promise<string | null> {
    const { data, error } = await this.supabase.from('user_profiles')
      .select('stripe_customer_id').eq('user_id', userId).single();
    if (error || !data) throw new PaymentServiceError('Profile unavailable', 'PROFILE_NOT_FOUND', 404);
    const id = data.stripe_customer_id;
    if (!id) return null;
    return this.verifyOwner(userId, id, await this.getCustomer(id));
  }

  /**
   * Ensure customer exists in Stripe and database
   */
  async ensureCustomer(userId: string, userEmail?: string, signal?: AbortSignal): Promise<string> {
    const stripe = requireStripe();

    // Check if customer already exists
    const { data: profile, error: profileError } = await this.supabase
      .from('user_profiles')
      .select('stripe_customer_id, full_name')
      .eq('user_id', userId)
      .single();

    if (profileError || !profile) {
      throw new PaymentServiceError(
        'Failed to retrieve user profile',
        'PROFILE_NOT_FOUND',
        404,
        profileError
      );
    }

    if (profile.stripe_customer_id) {
      const id = profile.stripe_customer_id;
      return this.verifyOwner(userId, id, await this.getCustomer(id));
    }

    // Get user email if not provided
    let email = userEmail;
    if (!email) {
      const { data: authUser, error: authError } = await this.supabase.auth.admin.getUserById(userId);
      if (authError || !authUser.user?.email) {
        throw new PaymentServiceError(
          'Failed to retrieve user email',
          'EMAIL_RETRIEVAL_ERROR',
          500,
          authError
        );
      }
      email = authUser.user.email;
    }

    // Once creation starts, preserve its reference even if the browser goes away.
    signal?.throwIfAborted();
    try {
      // Create new Stripe customer
      const customer = await stripe.customers.create({
        email,
        name: profile.full_name || undefined,
        metadata: {
          userId,
          source: 'yellowlettershop',
        },
      }, { idempotencyKey: `yls-customer:${userId}` });

      this.verifyOwner(userId, customer.id, customer);
      // A concurrent request may have linked this customer while Stripe replied.
      const { data: linked, error: updateError } = await this.supabase
        .from('user_profiles')
        .update({ stripe_customer_id: customer.id })
        .eq('user_id', userId).is('stripe_customer_id', null).select('stripe_customer_id').maybeSingle();

      if (updateError || (linked?.stripe_customer_id ?? await this.linkedCustomer(userId)) !== customer.id) {
        throw new PaymentServiceError(
          'Failed to update user profile with customer ID',
          'PROFILE_UPDATE_ERROR',
          500,
          updateError
        );
      }

      return customer.id;
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) {
        throw new PaymentServiceError(
          'Stripe customer creation failed',
          'STRIPE_CUSTOMER_ERROR',
          400,
          error
        );
      }
      throw error;
    }
  }

  /**
   * Get customer details from Stripe
   */
  async getCustomer(customerId: string): Promise<Stripe.Customer> {
    const stripe = requireStripe();

    try {
      const customer = await stripe.customers.retrieve(customerId);
      if (customer.deleted) {
        throw new PaymentServiceError(
          'Customer has been deleted',
          'CUSTOMER_DELETED',
          404
        );
      }
      return customer as Stripe.Customer;
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) {
        throw new PaymentServiceError(
          'Failed to retrieve customer',
          'STRIPE_CUSTOMER_ERROR',
          400,
          error
        );
      }
      throw error;
    }
  }

  /**
   * Update customer information
   */
  async updateCustomer(
    customerId: string,
    updates: {
      email?: string;
      name?: string;
      metadata?: Record<string, string>;
    }
  ): Promise<Stripe.Customer> {
    const stripe = requireStripe();

    try {
      return await stripe.customers.update(customerId, updates);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) {
        throw new PaymentServiceError(
          'Failed to update customer',
          'STRIPE_CUSTOMER_ERROR',
          400,
          error
        );
      }
      throw error;
    }
  }
}
