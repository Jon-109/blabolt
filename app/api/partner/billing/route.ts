import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { derivePartnerBillingState } from '@/lib/stripe/partner-billing';
import { getOrganizationMembershipRole } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const organizationId = req.nextUrl.searchParams.get('organizationId');
  if (!organizationId || !z.string().uuid().safeParse(organizationId).success) {
    return NextResponse.json({ error: 'A valid organizationId is required' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  const { data: organization, error } = await admin
    .from('organizations')
    .select('id,name,plan,status,seats,stripe_customer_id,stripe_subscription_id,subscription_status,stripe_price_id,current_period_end,cancel_at_period_end,billing_email')
    .eq('id', organizationId)
    .maybeSingle();

  if (error || !organization) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }

  const row = organization as Record<string, unknown>;
  return NextResponse.json({
    organization: {
      id: row.id,
      name: row.name,
      plan: row.plan,
      status: row.status,
      seats: row.seats,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: row.cancel_at_period_end,
    },
    billing: derivePartnerBillingState({
      plan: typeof row.plan === 'string' ? row.plan : 'trial',
      subscriptionStatus: typeof row.subscription_status === 'string' ? row.subscription_status : null,
      stripeCustomerId: typeof row.stripe_customer_id === 'string' ? row.stripe_customer_id : null,
      stripeSubscriptionId: typeof row.stripe_subscription_id === 'string' ? row.stripe_subscription_id : null,
      currentPeriodEnd: typeof row.current_period_end === 'string' ? row.current_period_end : null,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    }),
    canManage: role === 'owner' || role === 'admin',
  });
}
