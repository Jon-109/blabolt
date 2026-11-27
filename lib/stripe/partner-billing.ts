export const PARTNER_SELF_SERVE_PLANS = ['solo', 'team', 'office'] as const;
export type PartnerSelfServePlan = (typeof PARTNER_SELF_SERVE_PLANS)[number];
export type PartnerPlanCode = 'trial' | PartnerSelfServePlan | 'enterprise';

export type PartnerBillingPlan = {
  code: PartnerSelfServePlan;
  name: string;
  monthlyPriceUsd: number;
  seats: number;
  activeClientLimit: number;
  stripePriceEnvVar: string;
  description: string;
};

export const PARTNER_BILLING_PLANS: Record<PartnerSelfServePlan, PartnerBillingPlan> = {
  solo: {
    code: 'solo',
    name: 'Solo Advisor',
    monthlyPriceUsd: 149,
    seats: 1,
    activeClientLimit: 10,
    stripePriceEnvVar: 'STRIPE_PRICE_ID_PARTNER_SOLO',
    description: 'For independent advisors managing a focused borrower roster.',
  },
  team: {
    code: 'team',
    name: 'Professional Team',
    monthlyPriceUsd: 399,
    seats: 5,
    activeClientLimit: 50,
    stripePriceEnvVar: 'STRIPE_PRICE_ID_PARTNER_TEAM',
    description: 'For CPA firms, brokers, and advisory teams collaborating on files.',
  },
  office: {
    code: 'office',
    name: 'Banker/Broker Office',
    monthlyPriceUsd: 899,
    seats: 25,
    activeClientLimit: 200,
    stripePriceEnvVar: 'STRIPE_PRICE_ID_PARTNER_OFFICE',
    description: 'For higher-volume offices that need team controls and scale.',
  },
};

export function isPartnerSelfServePlan(value: unknown): value is PartnerSelfServePlan {
  return typeof value === 'string' && (PARTNER_SELF_SERVE_PLANS as readonly string[]).includes(value);
}

export function getPartnerPlanPriceId(
  plan: PartnerSelfServePlan,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const priceId = env[PARTNER_BILLING_PLANS[plan].stripePriceEnvVar];
  return priceId && priceId.trim().length > 0 ? priceId : null;
}

export function getPartnerPlanForPriceId(
  priceId: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): PartnerSelfServePlan | null {
  if (!priceId) return null;
  for (const plan of PARTNER_SELF_SERVE_PLANS) {
    if (getPartnerPlanPriceId(plan, env) === priceId) return plan;
  }
  return null;
}

export function normalizeStripeSubscriptionStatus(value: unknown): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : 'incomplete';
}

export function isUsableSubscriptionStatus(status: string | null | undefined): boolean {
  return status === 'active' || status === 'trialing';
}

export function subscriptionNeedsAttention(status: string | null | undefined): boolean {
  return status === 'past_due' || status === 'unpaid' || status === 'incomplete' || status === 'incomplete_expired';
}

export function derivePartnerBillingState(input: {
  plan: string | null | undefined;
  subscriptionStatus?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean | null;
}) {
  const plan = input.plan ?? 'trial';
  const subscriptionStatus = input.subscriptionStatus ?? null;
  const hasSubscription = Boolean(input.stripeSubscriptionId);
  const isActive = isUsableSubscriptionStatus(subscriptionStatus);
  const needsAttention = subscriptionNeedsAttention(subscriptionStatus);
  const currentPeriodEnd = input.currentPeriodEnd ? new Date(input.currentPeriodEnd) : null;
  const periodEndValid = Boolean(currentPeriodEnd && Number.isFinite(currentPeriodEnd.getTime()));

  let label = 'Trial';
  if (isActive) label = input.cancelAtPeriodEnd ? 'Cancels at period end' : 'Active';
  if (needsAttention) label = 'Payment attention needed';
  if (subscriptionStatus === 'canceled') label = 'Canceled';

  return {
    plan,
    hasSubscription,
    isActive,
    needsAttention,
    canOpenBillingPortal: Boolean(input.stripeCustomerId),
    label,
    currentPeriodEnd: periodEndValid ? currentPeriodEnd!.toISOString() : null,
    cancelAtPeriodEnd: Boolean(input.cancelAtPeriodEnd),
  };
}


export const PARTNER_TRIAL_DAYS = 14;

export type PartnerWorkspaceEntitlement = {
  accessLevel: 'full' | 'read_only';
  canWrite: boolean;
  reason: string;
  trialEndsAt: string | null;
  trialDaysRemaining: number | null;
};

export function derivePartnerWorkspaceEntitlement(input: {
  plan: string | null | undefined;
  subscriptionStatus?: string | null;
  organizationCreatedAt?: string | null;
}, now = new Date()): PartnerWorkspaceEntitlement {
  const plan = input.plan ?? 'trial';
  const subscriptionStatus = input.subscriptionStatus ?? null;

  if (plan === 'enterprise') {
    return {
      accessLevel: 'full',
      canWrite: true,
      reason: 'Enterprise access is managed manually',
      trialEndsAt: null,
      trialDaysRemaining: null,
    };
  }

  if (isUsableSubscriptionStatus(subscriptionStatus)) {
    return {
      accessLevel: 'full',
      canWrite: true,
      reason: 'Subscription is active',
      trialEndsAt: null,
      trialDaysRemaining: null,
    };
  }

  if (plan === 'trial') {
    const createdAt = input.organizationCreatedAt ? new Date(input.organizationCreatedAt) : null;
    const trialEndsAt = createdAt && Number.isFinite(createdAt.getTime())
      ? new Date(createdAt.getTime() + PARTNER_TRIAL_DAYS * 24 * 60 * 60 * 1000)
      : null;

    if (trialEndsAt && trialEndsAt.getTime() > now.getTime()) {
      const trialDaysRemaining = Math.ceil((trialEndsAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      return {
        accessLevel: 'full',
        canWrite: true,
        reason: 'Trial is active',
        trialEndsAt: trialEndsAt.toISOString(),
        trialDaysRemaining,
      };
    }

    return {
      accessLevel: 'read_only',
      canWrite: false,
      reason: 'Trial has expired',
      trialEndsAt: trialEndsAt?.toISOString() ?? null,
      trialDaysRemaining: 0,
    };
  }

  if (subscriptionNeedsAttention(subscriptionStatus)) {
    return {
      accessLevel: 'read_only',
      canWrite: false,
      reason: 'Subscription payment needs attention',
      trialEndsAt: null,
      trialDaysRemaining: null,
    };
  }

  return {
    accessLevel: 'read_only',
    canWrite: false,
    reason: subscriptionStatus === 'canceled' ? 'Subscription is canceled' : 'No active subscription',
    trialEndsAt: null,
    trialDaysRemaining: null,
  };
}

export function getSeatsForPartnerPlan(plan: string | null | undefined): number {
  if (isPartnerSelfServePlan(plan)) return PARTNER_BILLING_PLANS[plan].seats;
  if (plan === 'enterprise') return 100;
  return 1;
}

export function getActiveClientLimitForPartnerPlan(plan: string | null | undefined): number {
  if (isPartnerSelfServePlan(plan)) return PARTNER_BILLING_PLANS[plan].activeClientLimit;
  if (plan === 'enterprise') return 1000;
  return 5;
}
