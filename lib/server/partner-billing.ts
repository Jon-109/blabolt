import 'server-only';

import Stripe from 'stripe';
import {
  getPartnerPlanForPriceId,
  getSeatsForPartnerPlan,
  isPartnerSelfServePlan,
  normalizeStripeSubscriptionStatus,
} from '@/lib/stripe/partner-billing';

let stripeClient: Stripe | null = null;

export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error('Stripe is not configured');
  }

  stripeClient ??= new Stripe(secretKey, { apiVersion: '2025-06-30.basil' });
  return stripeClient;
}

export function getStripeId(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'id' in value && typeof (value as { id?: unknown }).id === 'string') {
    return (value as { id: string }).id;
  }
  return null;
}

export function getSubscriptionPeriodEnd(subscription: Stripe.Subscription): string | null {
  const firstItem = subscription.items?.data?.[0] as { current_period_end?: unknown } | undefined;
  const periodEnd = firstItem?.current_period_end;
  if (typeof periodEnd !== 'number' || !Number.isFinite(periodEnd)) return null;
  return new Date(periodEnd * 1000).toISOString();
}

export function getSubscriptionPriceId(subscription: Stripe.Subscription): string | null {
  const firstItem = subscription.items?.data?.[0] as { price?: unknown } | undefined;
  return getStripeId(firstItem?.price);
}

export function buildOrganizationSubscriptionUpdate(subscription: Stripe.Subscription): Record<string, unknown> {
  const priceId = getSubscriptionPriceId(subscription);
  const pricePlan = getPartnerPlanForPriceId(priceId);
  const metadataPlan = subscription.metadata?.plan;
  const plan = pricePlan ?? (isPartnerSelfServePlan(metadataPlan) ? metadataPlan : null);
  const status = normalizeStripeSubscriptionStatus(subscription.status);
  const canceled = status === 'canceled';

  return {
    stripe_customer_id: getStripeId(subscription.customer),
    stripe_subscription_id: subscription.id,
    stripe_price_id: priceId,
    subscription_status: status,
    current_period_end: getSubscriptionPeriodEnd(subscription),
    cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
    plan: canceled ? 'trial' : plan ?? 'trial',
    seats: canceled ? 1 : getSeatsForPartnerPlan(plan),
    updated_at: new Date().toISOString(),
  };
}
