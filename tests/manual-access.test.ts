import { describe, expect, it } from 'vitest';
import { updateServiceGrants } from '@/lib/admin/manual-access';
import { deriveServiceAccess } from '@/lib/server/service-access-derive';
import { TEMPLATE_TYPES } from '@/lib/stripe/catalog';

function effective(clientAccount: Record<string, unknown>, purchaseProductTypes: string[] = []) {
  return deriveServiceAccess({ clientAccount, purchaseProductTypes, isAdmin: false, hasSignedBrokerAgreement: false });
}

describe('manual client access', () => {
  it('removes a packaging grant from both legacy fields while retaining purchases', () => {
    const updated = updateServiceGrants({ service_level: 'packaging', access_packaging: true }, 'revoke_packaging');
    expect(effective(updated).canAccessLoanPackaging).toBe(false);
    expect(effective(updated, ['loan_packaging']).canAccessLoanPackaging).toBe(true);
  });

  it('preserves independent grants through brokering changes', () => {
    const account = updateServiceGrants({ service_level: 'packaging' }, 'grant_brokering');
    const updated = updateServiceGrants(account, 'revoke_brokering');
    expect(effective(updated).canAccessLoanPackaging).toBe(true);
    expect(effective(updateServiceGrants(updated, 'revoke_packaging')).canAccessLoanPackaging).toBe(false);
  });

  it('removes the duplicate legacy bundle but honors an individual purchase', () => {
    const account = { service_level: 'templates', access_templates: true, granted_template_types: TEMPLATE_TYPES };
    const updated = { ...account, ...updateServiceGrants(account, 'revoke_templates') };
    expect(effective(updated, ['balance_sheet']).availableTemplates).toEqual(['balance_sheet']);
  });
});
