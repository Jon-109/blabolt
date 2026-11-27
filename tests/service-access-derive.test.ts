import { describe, expect, it } from 'vitest';
import {
  deriveServiceAccess,
  baseAnonymousAccess,
  type DeriveServiceAccessInput,
} from '@/lib/server/service-access-derive';
import { TEMPLATE_TYPES } from '@/lib/stripe/catalog';

function input(overrides: Partial<DeriveServiceAccessInput> = {}): DeriveServiceAccessInput {
  return {
    purchaseProductTypes: [],
    requestedServiceTypes: [],
    hasSignedBrokerAgreement: false,
    clientAccount: null,
    isAdmin: false,
    ...overrides,
  };
}

describe('baseAnonymousAccess', () => {
  it('denies everything', () => {
    const access = baseAnonymousAccess();
    expect(access.isAuthenticated).toBe(false);
    expect(access.availableTemplates).toEqual([]);
    expect(access.canAccessLoanPackaging).toBe(false);
    expect(access.canAccessTemplates).toBe(false);
    expect(access.role).toBe('anonymous');
  });
});

describe('deriveServiceAccess — admin', () => {
  it('admin gets everything with zero purchases', () => {
    const access = deriveServiceAccess(input({ isAdmin: true }));
    expect(access.role).toBe('admin');
    expect(access.canAccessLoanPackaging).toBe(true);
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
    expect(access.hasPaidComprehensiveAccess).toBe(true);
  });
});

describe('deriveServiceAccess — free/basic user', () => {
  it('a user with no purchases gets no templates and no packaging', () => {
    const access = deriveServiceAccess(input());
    expect(access.role).toBe('basic');
    expect(access.availableTemplates).toEqual([]);
    expect(access.canAccessTemplates).toBe(false);
    expect(access.canAccessLoanPackaging).toBe(false);
    expect(access.hasLoanPackaging).toBe(false);
    expect(access.hasLoanBrokering).toBe(false);
    expect(access.hasPaidComprehensiveAccess).toBe(false);
  });

  it('comprehensive cash flow access is always true (free tier)', () => {
    expect(deriveServiceAccess(input()).canAccessComprehensive).toBe(true);
  });
});

describe('deriveServiceAccess — loan packaging', () => {
  it('loan_packaging purchase grants packaging + full template bundle', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['loan_packaging'] }));
    expect(access.hasLoanPackaging).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(true);
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
    expect(access.hasPaidComprehensiveAccess).toBe(true);
    expect(access.role).toBe('full_service');
  });

  it('a loan_request with service_type loan_packaging grants packaging even without purchase', () => {
    const access = deriveServiceAccess(input({ requestedServiceTypes: ['loan_packaging'] }));
    expect(access.hasLoanPackaging).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(true);
  });
});

describe('deriveServiceAccess — loan brokering', () => {
  it('loan_brokering purchase grants full service including templates', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['loan_brokering'] }));
    expect(access.hasLoanBrokering).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(true);
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
    expect(access.role).toBe('full_service');
  });

  it('a signed broker agreement alone grants brokering access', () => {
    const access = deriveServiceAccess(input({ hasSignedBrokerAgreement: true }));
    expect(access.hasLoanBrokering).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(true);
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
  });
});

describe('deriveServiceAccess — templates', () => {
  it('templates_bundle purchase grants all five templates but NOT packaging', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['templates_bundle'] }));
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
    expect(access.canAccessTemplates).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(false);
    expect(access.role).toBe('basic');
  });

  it('individual template purchase grants only that template', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['balance_sheet'] }));
    expect(access.availableTemplates).toEqual(['balance_sheet']);
    expect(access.canAccessTemplates).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(false);
  });

  it('multiple individual purchases accumulate', () => {
    const access = deriveServiceAccess(
      input({ purchaseProductTypes: ['balance_sheet', 'income_statement'] }),
    );
    expect(access.availableTemplates).toHaveLength(2);
    expect(access.availableTemplates).toContain('balance_sheet');
    expect(access.availableTemplates).toContain('income_statement');
  });

  it('admin-granted template types work without purchase', () => {
    const access = deriveServiceAccess(
      input({ clientAccount: { granted_template_types: ['personal_financial_statement'] } }),
    );
    expect(access.availableTemplates).toEqual(['personal_financial_statement']);
  });

  it('invalid granted template strings are filtered out', () => {
    const access = deriveServiceAccess(
      input({ clientAccount: { granted_template_types: ['not_a_template', 'balance_sheet'] } }),
    );
    expect(access.availableTemplates).toEqual(['balance_sheet']);
  });
});

describe('deriveServiceAccess — client account service levels', () => {
  it('service_level packaging grants packaging + templates', () => {
    const access = deriveServiceAccess(input({ clientAccount: { service_level: 'packaging' } }));
    expect(access.canAccessLoanPackaging).toBe(true);
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
    expect(access.role).toBe('full_service');
  });

  it('service_level brokering grants packaging + templates', () => {
    const access = deriveServiceAccess(input({ clientAccount: { service_level: 'brokering' } }));
    expect(access.canAccessLoanPackaging).toBe(true);
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
  });

  it('service_level templates grants templates but NOT packaging', () => {
    const access = deriveServiceAccess(input({ clientAccount: { service_level: 'templates' } }));
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
    expect(access.canAccessLoanPackaging).toBe(false);
  });

  it('access_packaging flag grants full service', () => {
    const access = deriveServiceAccess(input({ clientAccount: { access_packaging: true } }));
    expect(access.canAccessLoanPackaging).toBe(true);
  });

  it('access_templates flag grants full bundle', () => {
    const access = deriveServiceAccess(input({ clientAccount: { access_templates: true } }));
    expect(access.availableTemplates).toEqual(TEMPLATE_TYPES);
  });

  it('access_comprehensive alone does not grant templates or packaging', () => {
    const access = deriveServiceAccess(input({ clientAccount: { access_comprehensive: true } }));
    expect(access.hasPaidComprehensiveAccess).toBe(true);
    expect(access.canAccessLoanPackaging).toBe(false);
    expect(access.availableTemplates).toEqual([]);
  });
});

describe('deriveServiceAccess — comprehensive-only purchase', () => {
  it('cash_flow_analysis purchase yields comprehensive_only role without templates/packaging', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['cash_flow_analysis'] }));
    expect(access.role).toBe('comprehensive_only');
    expect(access.hasComprehensiveOnlyPurchase).toBe(true);
    expect(access.hasPaidComprehensiveAccess).toBe(true);
    expect(access.availableTemplates).toEqual([]);
    expect(access.canAccessLoanPackaging).toBe(false);
  });
});

describe('deriveServiceAccess — edge cases', () => {
  it('ignores blank/whitespace product types', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['', '  '] }));
    expect(access.role).toBe('basic');
    expect(access.availableTemplates).toEqual([]);
  });

  it('unknown product types grant nothing', () => {
    const access = deriveServiceAccess(input({ purchaseProductTypes: ['unknown_product'] }));
    expect(access.role).toBe('basic');
    expect(access.canAccessLoanPackaging).toBe(false);
  });

  it('null client account fields are handled safely', () => {
    const access = deriveServiceAccess(
      input({
        clientAccount: {
          service_level: null,
          access_comprehensive: null,
          access_templates: null,
          access_packaging: null,
          granted_template_types: null,
        },
      }),
    );
    expect(access.role).toBe('basic');
    expect(access.availableTemplates).toEqual([]);
  });

  it('authenticated users are always marked authenticated', () => {
    expect(deriveServiceAccess(input()).isAuthenticated).toBe(true);
  });
});
