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
