import { describe, expect, it } from 'vitest';
import {
  derivePartnerBillingState,
  getPartnerPlanForPriceId,
  getActiveClientLimitForPartnerPlan,
  getPartnerPlanPriceId,
  getSeatsForPartnerPlan,
  isPartnerSelfServePlan,
  isUsableSubscriptionStatus,
  normalizeStripeSubscriptionStatus,
  subscriptionNeedsAttention,
} from '@/lib/stripe/partner-billing';

const env = {
  STRIPE_PRICE_ID_PARTNER_SOLO: 'price_solo',
  STRIPE_PRICE_ID_PARTNER_TEAM: 'price_team',
  STRIPE_PRICE_ID_PARTNER_OFFICE: 'price_office',
};

describe('partner billing derivation', () => {
  it('recognizes self-serve plans only', () => {
    expect(isPartnerSelfServePlan('solo')).toBe(true);
    expect(isPartnerSelfServePlan('team')).toBe(true);
    expect(isPartnerSelfServePlan('enterprise')).toBe(false);
    expect(isPartnerSelfServePlan('trial')).toBe(false);
  });

  it('maps plans to configured Stripe prices and back', () => {
    expect(getPartnerPlanPriceId('team', env)).toBe('price_team');
    expect(getPartnerPlanForPriceId('price_office', env)).toBe('office');
    expect(getPartnerPlanForPriceId('price_missing', env)).toBeNull();
    expect(getPartnerPlanPriceId('solo', {})).toBeNull();
  });

  it('normalizes and classifies Stripe subscription statuses', () => {
    expect(normalizeStripeSubscriptionStatus(' active ')).toBe('active');
    expect(normalizeStripeSubscriptionStatus(null)).toBe('incomplete');
    expect(isUsableSubscriptionStatus('active')).toBe(true);
    expect(isUsableSubscriptionStatus('trialing')).toBe(true);
    expect(isUsableSubscriptionStatus('past_due')).toBe(false);
    expect(subscriptionNeedsAttention('past_due')).toBe(true);
    expect(subscriptionNeedsAttention('active')).toBe(false);
  });

  it('derives portal billing state', () => {
    const state = derivePartnerBillingState({
      plan: 'team',
      subscriptionStatus: 'active',
      stripeCustomerId: 'cus_1',
      stripeSubscriptionId: 'sub_1',
      currentPeriodEnd: '2026-03-01T00:00:00Z',
      cancelAtPeriodEnd: false,
    });

    expect(state.isActive).toBe(true);
    expect(state.canOpenBillingPortal).toBe(true);
    expect(state.label).toBe('Active');
    expect(state.currentPeriodEnd).toBe('2026-03-01T00:00:00.000Z');
  });

  it('derives cancellation and payment-attention labels', () => {
    expect(derivePartnerBillingState({ plan: 'team', subscriptionStatus: 'active', cancelAtPeriodEnd: true }).label).toBe('Cancels at period end');
    expect(derivePartnerBillingState({ plan: 'team', subscriptionStatus: 'past_due' }).label).toBe('Payment attention needed');
    expect(derivePartnerBillingState({ plan: 'trial' }).label).toBe('Trial');
  });

  it('allocates seats by plan', () => {
    expect(getSeatsForPartnerPlan('solo')).toBe(1);
    expect(getSeatsForPartnerPlan('team')).toBe(5);
    expect(getSeatsForPartnerPlan('office')).toBe(25);
    expect(getSeatsForPartnerPlan('trial')).toBe(1);
  });

  it('allocates active client limits by plan', () => {
    expect(getActiveClientLimitForPartnerPlan('trial')).toBe(5);
    expect(getActiveClientLimitForPartnerPlan('solo')).toBe(10);
    expect(getActiveClientLimitForPartnerPlan('team')).toBe(50);
    expect(getActiveClientLimitForPartnerPlan('office')).toBe(200);
    expect(getActiveClientLimitForPartnerPlan('enterprise')).toBe(1000);
  });
});
