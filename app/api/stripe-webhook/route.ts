import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getCheckoutPurchasesFromMetadata,
  upsertCheckoutPurchases,
} from '@/lib/stripe/checkout-session-purchases';
import {
  buildOrganizationSubscriptionUpdate,
  getStripeClient,
  getStripeId,
} from '@/lib/server/partner-billing';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

export const runtime = 'nodejs';

type UnknownRecord = Record<string, unknown>;

async function updateOrganizationFromSubscription(
  supabase: SupabaseClient,
  subscription: Stripe.Subscription,
  fallbackOrganizationId?: string | null,
  fallbackEmail?: string | null,
) {
  const metadataOrgId = subscription.metadata?.organization_id;
  let organizationId = typeof metadataOrgId === 'string' && metadataOrgId ? metadataOrgId : fallbackOrganizationId ?? null;

  if (!organizationId) {
    const customerId = getStripeId(subscription.customer);
    const selectors = [`stripe_subscription_id.eq.${subscription.id}`];
    if (customerId) selectors.push(`stripe_customer_id.eq.${customerId}`);
    const { data } = await supabase
      .from('organizations')
      .select('id')
      .or(selectors.join(','))
      .maybeSingle();
    organizationId = typeof (data as UnknownRecord | null)?.id === 'string' ? String((data as UnknownRecord).id) : null;
  }

  if (!organizationId) {
    return { error: new Error('No organization found for Stripe subscription') };
  }

  const update = buildOrganizationSubscriptionUpdate(subscription);
  if (fallbackEmail) {
    update.billing_email = fallbackEmail;
  }

  const { error } = await supabase
    .from('organizations')
    .update(update)
    .eq('id', organizationId);

  if (!error) {
    await recordPartnerAuditEvent({
      organizationId,
      actorRole: 'system',
      action: 'billing_subscription_synced',
      entityType: 'organization',
      entityId: organizationId,
      metadata: {
        stripeSubscriptionId: subscription.id,
        stripeCustomerId: getStripeId(subscription.customer),
        subscriptionStatus: subscription.status,
        plan: update.plan,
      },
    });
  }

  return { error };
}

async function handlePartnerCheckoutSession(
  supabase: SupabaseClient,
  session: Stripe.Checkout.Session,
) {
  const organizationId = session.metadata?.organization_id ?? null;
  const subscriptionId = getStripeId(session.subscription);
  if (!subscriptionId) {
    return { error: new Error('Missing subscription id in partner checkout session') };
  }

  const stripe = getStripeClient();
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ['items.data.price'],
  });

  return updateOrganizationFromSubscription(
    supabase,
    subscription,
    organizationId,
    session.customer_details?.email ?? session.customer_email ?? null,
  );
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get('stripe-signature');
  if (!sig) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 });
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!stripeSecretKey || !webhookSecret || !supabaseUrl || !supabaseServiceRoleKey) {
    return NextResponse.json({ error: 'Webhook server is not fully configured' }, { status: 500 });
  }

  const stripe = new Stripe(stripeSecretKey, {
    apiVersion: '2025-06-30.basil',
  });
  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

  let event: Stripe.Event;
  try {
    const body = Buffer.from(await req.arrayBuffer());
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown signature verification error';
    console.error('[WEBHOOK] Signature verification failed:', message);
    return NextResponse.json({ error: 'Webhook signature verification failed' }, { status: 400 });
  }

  if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const subscription = event.data.object as Stripe.Subscription;
    const { error } = await updateOrganizationFromSubscription(supabase, subscription);
    if (error) {
      console.error('[WEBHOOK] Failed to sync partner subscription:', error.message);
      return NextResponse.json({ error: 'Failed to sync partner subscription' }, { status: 500 });
    }
    return NextResponse.json({ received: true });
  }

  if (event.type !== 'checkout.session.completed') {
    return NextResponse.json({ received: true });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
    return NextResponse.json({ received: true });
  }

  const metadata = session.metadata || {};

  if (metadata.kind === 'partner_subscription') {
    try {
      const { error } = await handlePartnerCheckoutSession(supabase, session);
      if (error) {
        console.error('[WEBHOOK] Failed to sync partner checkout:', error.message);
        return NextResponse.json({ error: 'Failed to sync partner subscription' }, { status: 500 });
      }
      return NextResponse.json({ received: true });
    } catch (error) {
      console.error('[WEBHOOK] Partner checkout sync failed:', error);
      return NextResponse.json({ error: 'Failed to sync partner subscription' }, { status: 500 });
    }
  }

  const user_id = metadata.user_id;
  const purchases = getCheckoutPurchasesFromMetadata(metadata);

  if (!user_id || purchases.length === 0) {
    return NextResponse.json({ error: 'Missing metadata in Stripe session' }, { status: 400 });
  }

  const { error: purchaseError } = await upsertCheckoutPurchases({
    session,
    supabase,
    purchases,
    userId: user_id,
  });

  if (purchaseError) {
    console.error('[WEBHOOK] Failed to upsert purchase:', purchaseError.message);
    return NextResponse.json({ error: 'Failed to record purchase' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
