import type { User } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export type OrgRole = 'owner' | 'admin' | 'member';

export type PartnerOrganization = {
  id: string;
  name: string;
  slug: string;
  type: string;
  plan: string;
  status: string;
  seats: number;
  role: OrgRole;
};

export type PartnerAccess = {
  isPartner: boolean;
  organizations: PartnerOrganization[];
  primaryOrganization: PartnerOrganization | null;
  canManageMembers: boolean;
  canManageClients: boolean;
};

export type DerivePartnerAccessInput = {
  memberships: Array<{
    role: string;
    organization: {
      id: string;
      name: string;
      slug: string;
      type: string;
      plan: string;
      status: string;
      seats: number;
    } | null;
  }>;
};

const VALID_ROLES = new Set<OrgRole>(['owner', 'admin', 'member']);

export function derivePartnerAccess(input: DerivePartnerAccessInput): PartnerAccess {
  const organizations: PartnerOrganization[] = input.memberships
    .filter((membership) => membership.organization && membership.organization.status === 'active')
    .map((membership) => {
      const org = membership.organization!;
      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        type: org.type,
        plan: org.plan,
        status: org.status,
        seats: org.seats,
        role: (VALID_ROLES.has(membership.role as OrgRole) ? membership.role : 'member') as OrgRole,
      };
    });

  // Prefer the organization where the user has the highest privilege.
  const rank = (role: OrgRole) => (role === 'owner' ? 3 : role === 'admin' ? 2 : 1);
  const primaryOrganization =
    organizations.length > 0
      ? organizations.reduce((best, org) => (rank(org.role) > rank(best.role) ? org : best), organizations[0]!)
      : null;

  const isPartner = organizations.length > 0;
  const primaryRole = primaryOrganization?.role ?? null;

  return {
    isPartner,
    organizations,
    primaryOrganization,
    canManageMembers: primaryRole === 'owner' || primaryRole === 'admin',
    canManageClients: isPartner,
  };
}

export function baseAnonymousPartnerAccess(): PartnerAccess {
  return {
    isPartner: false,
    organizations: [],
    primaryOrganization: null,
    canManageMembers: false,
    canManageClients: false,
  };
}

export async function resolvePartnerAccessForUser(
  user: Pick<User, 'id' | 'email'> | null,
): Promise<PartnerAccess> {
  if (!user?.id) {
    return baseAnonymousPartnerAccess();
  }

  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('organization_members')
    .select('role, organization:organizations(id,name,slug,type,plan,status,seats)')
    .eq('user_id', user.id)
    .limit(25);

  const memberships = (data ?? []).map((row) => {
    const orgValue = (row as { organization?: unknown }).organization;
    const org = Array.isArray(orgValue) ? (orgValue[0] ?? null) : orgValue ?? null;
    return {
      role: String((row as { role?: unknown }).role ?? 'member'),
      organization: org as DerivePartnerAccessInput['memberships'][number]['organization'],
    };
  });

  return derivePartnerAccess({ memberships });
}

export async function canPartnerPreviewClient(
  user: Pick<User, 'id' | 'email'> | null,
  clientAccountId: string,
): Promise<boolean> {
  if (!user?.id || !clientAccountId) {
    return false;
  }

  const admin = getSupabaseAdmin();
  const { data: clientRow } = await admin
    .from('client_accounts')
    .select('organization_id')
    .or(`id.eq.${clientAccountId},user_id.eq.${clientAccountId}`)
    .maybeSingle();

  const organizationId = (clientRow as { organization_id?: unknown } | null)?.organization_id;
  if (!organizationId || typeof organizationId !== 'string') {
    return false;
  }

  const { data: membership } = await admin
    .from('organization_members')
    .select('role')
    .eq('organization_id', organizationId)
    .eq('user_id', user.id)
    .maybeSingle();

  return Boolean(membership);
}
