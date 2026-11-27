import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSiteUrl } from '@/lib/stripe/server-products';
import { getStripeClient } from '@/lib/server/partner-billing';
import { getOrganizationMembershipRole } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

export const runtime = 'nodejs';

const portalSchema = z.object({
  organizationId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = portalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid billing portal request' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, parsed.data.organizationId);
  if (role !== 'owner' && role !== 'admin') {
    return NextResponse.json({ error: 'Owner or admin access is required' }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  const { data: organization } = await admin
    .from('organizations')
    .select('stripe_customer_id')
    .eq('id', parsed.data.organizationId)
    .maybeSingle();

  const customerId = (organization as Record<string, unknown> | null)?.stripe_customer_id;
  if (typeof customerId !== 'string' || !customerId) {
    return NextResponse.json({ error: 'No Stripe customer exists for this organization yet' }, { status: 404 });
  }

  try {
    const stripe = getStripeClient();
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${getSiteUrl().replace(/\/$/, '')}/partner`,
    });
    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'billing_portal_opened',
      entityType: 'organization',
      entityId: parsed.data.organizationId,
      metadata: { customerId },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('[PARTNER_BILLING] Portal failed:', error);
    return NextResponse.json({ error: 'Failed to create billing portal session' }, { status: 500 });
  }
}
