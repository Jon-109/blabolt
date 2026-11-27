import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPartnerPlanPriceId, isUsableSubscriptionStatus } from '@/lib/stripe/partner-billing';
import { getSiteUrl } from '@/lib/stripe/server-products';
import { getStripeClient, getStripeId } from '@/lib/server/partner-billing';
import { getOrganizationMembershipRole } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

export const runtime = 'nodejs';

const checkoutSchema = z.object({
  organizationId: z.string().uuid(),
  plan: z.enum(['solo', 'team', 'office']),
});

function siteUrl(): string {
  return getSiteUrl().replace(/\/$/, '');
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = checkoutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid billing checkout request', details: parsed.error.flatten() }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, parsed.data.organizationId);
  if (role !== 'owner' && role !== 'admin') {
    return NextResponse.json({ error: 'Owner or admin access is required' }, { status: 403 });
  }

  const priceId = getPartnerPlanPriceId(parsed.data.plan);
  if (!priceId) {
    return NextResponse.json({ error: `Stripe price configuration is missing for the ${parsed.data.plan} plan` }, { status: 500 });
  }

  const admin = getSupabaseAdmin();
  const { data: organization } = await admin
    .from('organizations')
    .select('id,name,plan,stripe_customer_id,stripe_subscription_id,subscription_status,billing_email')
    .eq('id', parsed.data.organizationId)
    .maybeSingle();

  if (!organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const org = organization as Record<string, unknown>;
  if (typeof org.stripe_subscription_id === 'string' && isUsableSubscriptionStatus(typeof org.subscription_status === 'string' ? org.subscription_status : null)) {
    return NextResponse.json({ error: 'This organization already has an active subscription. Use the billing portal to change plans.' }, { status: 409 });
  }

  try {
    const stripe = getStripeClient();
    let customerId = typeof org.stripe_customer_id === 'string' ? org.stripe_customer_id : null;
    const billingEmail = auth.user.email ?? (typeof org.billing_email === 'string' ? org.billing_email : undefined);

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: billingEmail,
        name: String(org.name ?? 'Partner organization'),
        metadata: {
          organization_id: parsed.data.organizationId,
          kind: 'partner_organization',
        },
      });
      customerId = customer.id;
      await admin
        .from('organizations')
        .update({ stripe_customer_id: customerId, billing_email: billingEmail ?? null, updated_at: new Date().toISOString() })
        .eq('id', parsed.data.organizationId);
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${siteUrl()}/partner?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl()}/partner?billing=cancelled`,
      client_reference_id: parsed.data.organizationId,
      allow_promotion_codes: true,
      metadata: {
        kind: 'partner_subscription',
        organization_id: parsed.data.organizationId,
        plan: parsed.data.plan,
      },
      subscription_data: {
        metadata: {
          kind: 'partner_subscription',
          organization_id: parsed.data.organizationId,
          plan: parsed.data.plan,
        },
      },
    });

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'billing_checkout_started',
      entityType: 'organization',
      entityId: parsed.data.organizationId,
      metadata: { plan: parsed.data.plan, customerId: getStripeId(session.customer) },
    });

    return NextResponse.json({ url: session.url, customerId: getStripeId(session.customer) });
  } catch (error) {
    console.error('[PARTNER_BILLING] Checkout failed:', error);
    return NextResponse.json({ error: 'Failed to create billing checkout session' }, { status: 500 });
  }
}
