import { derivePartnerWorkspaceEntitlement, type PartnerWorkspaceEntitlement } from '@/lib/stripe/partner-billing';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export async function getOrganizationMembershipRole(userId: string, organizationId: string): Promise<string | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('organization_members')
    .select('role, organization:organizations(status)')
    .eq('organization_id', organizationId)
    .eq('user_id', userId)
    .maybeSingle();

  if (!data?.role) return null;
  const organizationValue = (data as { organization?: unknown }).organization;
  const organization = Array.isArray(organizationValue) ? organizationValue[0] : organizationValue;
  const status = organization && typeof organization === 'object'
    ? String((organization as { status?: unknown }).status ?? '')
    : '';
  return status === 'active' ? String(data.role) : null;
}

export async function isOrganizationMember(userId: string, organizationId: string): Promise<boolean> {
  return (await getOrganizationMembershipRole(userId, organizationId)) !== null;
}

export async function isOrganizationAdmin(userId: string, organizationId: string): Promise<boolean> {
  const role = await getOrganizationMembershipRole(userId, organizationId);
  return role === 'owner' || role === 'admin';
}
export async function getPartnerOrganizationEntitlement(organizationId: string): Promise<PartnerWorkspaceEntitlement | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('organizations')
    .select('plan,subscription_status,created_at')
    .eq('id', organizationId)
    .maybeSingle();

  if (!data) return null;
  return derivePartnerWorkspaceEntitlement({
    plan: typeof data.plan === 'string' ? data.plan : 'trial',
    subscriptionStatus: typeof data.subscription_status === 'string' ? data.subscription_status : null,
    organizationCreatedAt: typeof data.created_at === 'string' ? data.created_at : null,
  });
}

export function partnerWorkspaceReadOnlyError(entitlement: PartnerWorkspaceEntitlement) {
  return {
    error: `${entitlement.reason}. Partner workspace changes are read-only until billing is updated.`,
    code: 'partner_workspace_read_only',
    entitlement,
  };
}
