import { TEMPLATE_TYPES, isTemplateType } from '@/lib/stripe/catalog';
import type { TemplateType } from '@/lib/templates/types';

function parseGrantedTemplateTypes(source: unknown): TemplateType[] {
  if (!Array.isArray(source)) {
    return [];
  }
  return source.filter((value): value is TemplateType => typeof value === 'string' && isTemplateType(value));
}

export type ServiceAccess = {
  availableTemplates: TemplateType[];
  isAuthenticated: boolean;
  isAdmin: boolean;
  hasLoanPackaging: boolean;
  hasLoanBrokering: boolean;
  hasComprehensiveOnlyPurchase: boolean;
  hasPaidComprehensiveAccess: boolean;
  canAccessLoanPackaging: boolean;
  canAccessTemplates: boolean;
  canAccessComprehensive: boolean;
  role: 'anonymous' | 'admin' | 'full_service' | 'comprehensive_only' | 'basic';
};

const FULL_ACCESS_PRODUCT_TYPES = new Set(['loan_packaging', 'loan_brokering']);

export function baseAnonymousAccess(): ServiceAccess {
  return {
    availableTemplates: [],
    isAuthenticated: false,
    isAdmin: false,
    hasLoanPackaging: false,
    hasLoanBrokering: false,
    hasComprehensiveOnlyPurchase: false,
    hasPaidComprehensiveAccess: false,
    canAccessLoanPackaging: false,
    canAccessTemplates: false,
    canAccessComprehensive: false,
    role: 'anonymous',
  };
}

export type DeriveServiceAccessInput = {
  purchaseProductTypes: string[];
  requestedServiceTypes: string[];
  hasSignedBrokerAgreement: boolean;
  clientAccount: Record<string, unknown> | null;
  isAdmin: boolean;
};

export function deriveServiceAccess(input: DeriveServiceAccessInput): ServiceAccess {
  const purchaseTypes = new Set(
    input.purchaseProductTypes.map((type) => String(type ?? '').trim()).filter(Boolean),
  );
  const purchasedTemplateTypes = new Set(
    Array.from(purchaseTypes).filter((type): type is TemplateType => isTemplateType(type)),
  );

  const hasLoanPackaging =
    purchaseTypes.has('loan_packaging') || input.requestedServiceTypes.includes('loan_packaging');

  const hasLoanBrokering =
    purchaseTypes.has('loan_brokering') || input.hasSignedBrokerAgreement;

  const hasComprehensiveOnlyPurchase = purchaseTypes.has('cash_flow_analysis');
  const hasTemplatesBundlePurchase = purchaseTypes.has('templates_bundle');

  const clientAccount = input.clientAccount;
  const accountServiceLevel = String(clientAccount?.service_level ?? 'none');
  const accountComprehensive = Boolean(clientAccount?.access_comprehensive);
  const accountTemplates = Boolean(clientAccount?.access_templates);
  const accountPackaging = Boolean(clientAccount?.access_packaging);
  const grantedTemplateTypes = new Set(parseGrantedTemplateTypes(clientAccount?.granted_template_types));
  const isAdmin = input.isAdmin;

  const hasFullService =
    hasLoanPackaging ||
    hasLoanBrokering ||
    accountPackaging ||
    accountServiceLevel === 'packaging' ||
    accountServiceLevel === 'brokering' ||
    Array.from(purchaseTypes).some((type) => FULL_ACCESS_PRODUCT_TYPES.has(type));

  const hasPaidComprehensiveAccess =
    isAdmin ||
    hasFullService ||
    accountComprehensive ||
    accountServiceLevel === 'comprehensive' ||
    accountServiceLevel === 'packaging' ||
    accountServiceLevel === 'brokering' ||
    hasComprehensiveOnlyPurchase;

  const canAccessLoanPackaging = isAdmin || hasFullService;
  // Loan Packaging and Loan Brokering both include the full templates bundle.
  const hasIncludedTemplatesBundleAccess = hasFullService;
  const availableTemplates =
    isAdmin ||
    hasIncludedTemplatesBundleAccess ||
    accountTemplates ||
    accountServiceLevel === 'templates' ||
    accountServiceLevel === 'packaging' ||
    accountServiceLevel === 'brokering' ||
    hasTemplatesBundlePurchase
      ? [...TEMPLATE_TYPES]
      : TEMPLATE_TYPES.filter(
          (templateType) => purchasedTemplateTypes.has(templateType) || grantedTemplateTypes.has(templateType),
        );
  const canAccessTemplates = availableTemplates.length > 0;
  const canAccessComprehensive = true;

  let role: ServiceAccess['role'] = 'basic';
  if (isAdmin) {
    role = 'admin';
  } else if (hasFullService) {
    role = 'full_service';
  } else if (hasComprehensiveOnlyPurchase) {
    role = 'comprehensive_only';
  }

  return {
    availableTemplates,
    isAuthenticated: true,
    isAdmin,
    hasLoanPackaging,
    hasLoanBrokering,
    hasComprehensiveOnlyPurchase,
    hasPaidComprehensiveAccess,
    canAccessLoanPackaging,
    canAccessTemplates,
    canAccessComprehensive,
    role,
  };
}
