import { describe, expect, it } from 'vitest';
import { derivePartnerAccess, baseAnonymousPartnerAccess } from '@/lib/server/partner-access';

function org(overrides: Record<string, unknown> = {}) {
  return {
    id: 'org-1',
    name: 'First Bank',
    slug: 'first-bank',
    type: 'bank',
    plan: 'team',
    status: 'active',
    seats: 5,
    ...overrides,
  };
}

describe('baseAnonymousPartnerAccess', () => {
  it('denies everything', () => {
    const access = baseAnonymousPartnerAccess();
    expect(access.isPartner).toBe(false);
    expect(access.canManageClients).toBe(false);
    expect(access.canManageMembers).toBe(false);
    expect(access.primaryOrganization).toBeNull();
  });
});

describe('derivePartnerAccess', () => {
  it('a user with no memberships is not a partner', () => {
    const access = derivePartnerAccess({ memberships: [] });
    expect(access.isPartner).toBe(false);
    expect(access.organizations).toEqual([]);
  });

  it('owner membership grants full management rights', () => {
    const access = derivePartnerAccess({ memberships: [{ role: 'owner', organization: org() }] });
    expect(access.isPartner).toBe(true);
    expect(access.canManageMembers).toBe(true);
    expect(access.canManageClients).toBe(true);
    expect(access.primaryOrganization?.role).toBe('owner');
  });

  it('admin membership grants member management', () => {
    const access = derivePartnerAccess({ memberships: [{ role: 'admin', organization: org() }] });
    expect(access.canManageMembers).toBe(true);
  });

  it('plain member can manage clients but not members', () => {
    const access = derivePartnerAccess({ memberships: [{ role: 'member', organization: org() }] });
    expect(access.canManageClients).toBe(true);
    expect(access.canManageMembers).toBe(false);
  });

  it('suspended organizations are excluded', () => {
    const access = derivePartnerAccess({
      memberships: [{ role: 'owner', organization: org({ status: 'suspended' }) }],
    });
    expect(access.isPartner).toBe(false);
  });

  it('canceled organizations are excluded', () => {
    const access = derivePartnerAccess({
      memberships: [{ role: 'owner', organization: org({ status: 'canceled' }) }],
    });
    expect(access.isPartner).toBe(false);
  });

  it('memberships with null organization are skipped safely', () => {
    const access = derivePartnerAccess({ memberships: [{ role: 'owner', organization: null }] });
    expect(access.isPartner).toBe(false);
  });

  it('primary organization prefers highest role across multiple orgs', () => {
    const access = derivePartnerAccess({
      memberships: [
        { role: 'member', organization: org({ id: 'org-a', slug: 'a' }) },
        { role: 'owner', organization: org({ id: 'org-b', slug: 'b' }) },
      ],
    });
    expect(access.organizations).toHaveLength(2);
    expect(access.primaryOrganization?.id).toBe('org-b');
    expect(access.canManageMembers).toBe(true);
  });

  it('unknown roles degrade to member privileges', () => {
    const access = derivePartnerAccess({
      memberships: [{ role: 'superuser', organization: org() }],
    });
    expect(access.primaryOrganization?.role).toBe('member');
    expect(access.canManageMembers).toBe(false);
  });
});
