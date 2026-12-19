import type { User } from '@supabase/supabase-js';
import { isTemplateType, TEMPLATE_TYPES } from '@/lib/stripe/catalog';
import type { TemplateType } from '@/lib/templates/types';
import {
  type AnyRow,
  buildPackagingProgress,
  computeTemplateProgress,
  deriveAccessFlags,
  filterApplicableRequirements,
  formatRequirementDisplayName,
  getGrantedTemplateTypes,
  normalizeDscrSnapshot,
} from '@/lib/admin/client-dashboard';
import { resolveApplicableLoanPurposes } from '@/lib/loan-packaging/requirement-resolution';
import { isDocumentExcludedFromPackage } from '@/lib/loan-packaging/document-state';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { findClientAccountByIdOrUserId } from '@/lib/server/client-account-lookup';
import { applyRequirementOverride, mergeWorkspaceSettings } from '@/lib/partner/portfolio-os';

export type CustomerDashboardService = {
  key: 'comprehensive' | 'templates' | 'packaging' | 'brokering';
  title: string;
  description: string;
  href: string;
  status: string;
  progressPct: number;
  nextStep: string;
  enabled: boolean;
  accent: 'blue' | 'emerald' | 'amber' | 'purple';
  upgradeHref: string | null;
  upgradeLabel: string | null;
};

export type CustomerDashboardPayload = {
  client: {
    id: string;
    clientAccountId: string | null;
    userId: string | null;
    fullName: string;
    businessName: string;
    email: string;
    portalMessage: string | null;
    portalEnabled: boolean;
    aiExtractionEnabled: boolean;
  };
  isAdminPreview: boolean;
  services: CustomerDashboardService[];
  templates: Array<{ type: TemplateType; label: string; href: string; isAvailable: boolean; isStarted: boolean; isComplete: boolean }>;
  summary: {
    dscr: number | null;
    dscrYear: string | null;
    latestReportId: string | null;
    packageProgressPct: number | null;
    templateProgressPct: number;
    nextRequiredDocuments: Array<{ requirementKey: string; displayName: string; description: string }>;
  };
};

function coerceString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatTemplateTypeLabel(type: string): string {
  if (type === 'personal_financial_statement') {
    return 'SBA Form 413 Personal Financial Statement';
  }

  return type.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

async function resolveDashboardIdentity(args: { user?: Pick<User, 'id' | 'email' | 'user_metadata'> | null; clientId?: string | null }) {
  const admin = getSupabaseAdmin();
  const normalizedEmail = args.user?.email?.toLowerCase() ?? null;

  const clientId = args.clientId ?? null;
  const accountResult = clientId
    ? await findClientAccountByIdOrUserId(admin, clientId)
    : normalizedEmail || args.user?.id
      ? await (async () => {
          if (args.user?.id) {
            const byUserId = await admin
              .from('client_accounts')
              .select('*')
              .eq('user_id', args.user.id)
              .order('updated_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (byUserId.data) return byUserId;
          }
          if (!normalizedEmail) return { data: null };
          return admin
            .from('client_accounts')
            .select('*')
            .eq('email', normalizedEmail)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        })()
      : { data: null };

  const account = (accountResult.data as AnyRow | null) ?? null;
  let user: User | null = null;

  if (args.clientId) {
    const directUser = await admin.auth.admin.getUserById(args.clientId);
    user = directUser.data.user ?? null;
  }

  if (!user && account?.user_id) {
    const accountUser = await admin.auth.admin.getUserById(String(account.user_id));
    user = accountUser.data.user ?? null;
  }

  if (!user && args.user?.id) {
    const sessionUser = await admin.auth.admin.getUserById(args.user.id);
    user = sessionUser.data.user ?? null;
  }

  if (account?.id && user?.id && !account.user_id) {
    await admin.from('client_accounts').update({ user_id: user.id, updated_at: new Date().toISOString() }).eq('id', account.id);
  }

  return { account, user };
}

export async function buildCustomerDashboardPayload(args: {
  user?: Pick<User, 'id' | 'email' | 'user_metadata'> | null;
  clientId?: string | null;
  isAdminPreview?: boolean;
}): Promise<CustomerDashboardPayload | null> {
  const admin = getSupabaseAdmin();
  const { account, user } = await resolveDashboardIdentity(args);

  if (!account && !user) {
    return null;
  }

  const userId = user?.id ?? (typeof account?.user_id === 'string' ? account.user_id : null);
  const email = String(account?.email ?? user?.email ?? '').toLowerCase();

  let workspaceSettings: ReturnType<typeof mergeWorkspaceSettings> | null = null;
  if (account?.organization_id) {
    const { data: workspaceRow } = await admin
      .from('partner_client_workspace_settings')
      .select('*')
      .eq('organization_id', String(account.organization_id))
      .eq('client_account_id', String(account.id))
      .maybeSingle();
    if (workspaceRow) {
      workspaceSettings = mergeWorkspaceSettings({
        enabledTemplateTypes: Array.isArray((workspaceRow as AnyRow).enabled_template_types) ? (workspaceRow as AnyRow).enabled_template_types as string[] : undefined,
        cashFlowRequired: (workspaceRow as AnyRow).cash_flow_required !== false,
        loanPackagingEnabled: (workspaceRow as AnyRow).loan_packaging_enabled !== false,
        coverLetterEnabled: (workspaceRow as AnyRow).cover_letter_enabled !== false,
        borrowerCanUpload: (workspaceRow as AnyRow).borrower_can_upload !== false,
        partnerCanAssistTemplates: (workspaceRow as AnyRow).partner_can_assist_templates !== false,
        aiExtractionEnabled: (workspaceRow as AnyRow).ai_extraction_enabled === true,
        documentRequirementOverrides:
          (workspaceRow as AnyRow).document_requirement_overrides && typeof (workspaceRow as AnyRow).document_requirement_overrides === 'object'
            ? (workspaceRow as AnyRow).document_requirement_overrides as never
            : {},
        financialPeriodConfig: (workspaceRow as AnyRow).financial_period_config as never,
        portalMessage: typeof (workspaceRow as AnyRow).portal_message === 'string' ? (workspaceRow as AnyRow).portal_message as string : null,
        internalNotes: typeof (workspaceRow as AnyRow).internal_notes === 'string' ? (workspaceRow as AnyRow).internal_notes as string : null,
      });
    }
  }

  let latestLoanRequest: AnyRow | null = null;
  let latestCashFlowAnalysis: AnyRow | null = null;
  let templateRows: AnyRow[] = [];
  let purchaseRows: AnyRow[] = [];
  let signedBrokerAgreement = false;
  let documentRows: AnyRow[] = [];
  let requirementRows: AnyRow[] = [];

  if (userId) {
    const [loanRequestResult, cashFlowResult, templatesResult, purchasesResult, brokerAgreementResult] = await Promise.all([
      admin
        .from('loan_requests')
        .select('*')
        .eq('user_id', userId)
        .in('status', ['draft', 'in_progress', 'submitted', 'completed'])
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from('cash_flow_analyses')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from('template_submissions')
        .select('id,user_id,template_type,form_data,pdf_url,updated_at,archived_at,template_slot')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false }),
      admin
        .from('purchases')
        .select('product_type,paid')
        .eq('user_id', userId)
        .eq('paid', true),
      admin
        .from('broker_fee_agreements')
        .select('id,status')
        .eq('user_id', userId)
        .eq('status', 'signed')
        .limit(1)
        .maybeSingle(),
    ]);

    latestLoanRequest = (loanRequestResult.data as AnyRow | null) ?? null;
    latestCashFlowAnalysis = (cashFlowResult.data as AnyRow | null) ?? null;
    templateRows = (templatesResult.data ?? []) as AnyRow[];
    purchaseRows = (purchasesResult.data ?? []) as AnyRow[];
    signedBrokerAgreement = Boolean(brokerAgreementResult.data?.id);

    if (latestLoanRequest?.id) {
      const [documentsResult, requirementsResult] = await Promise.all([
        admin
          .from('loan_request_documents')
          .select('*')
          .eq('loan_request_id', String(latestLoanRequest.id))
          .eq('user_id', userId)
          .order('updated_at', { ascending: false }),
        admin
          .from('document_requirements')
          .select('requirement_key,service_type,loan_purpose,display_name,description,required,sort_order,is_active')
          .eq('is_active', true)
          .limit(500),
      ]);

      documentRows = (documentsResult.data ?? []) as AnyRow[];
      requirementRows = filterApplicableRequirements(
        (requirementsResult.data ?? []) as AnyRow[],
        String(latestLoanRequest.service_type ?? 'loan_packaging'),
        coerceString(latestLoanRequest.loan_purpose),
        resolveApplicableLoanPurposes(latestLoanRequest as AnyRow).slice(1),
      );
      if (workspaceSettings) {
        requirementRows = requirementRows
          .map((requirement) => applyRequirementOverride(requirement, workspaceSettings.documentRequirementOverrides))
          .filter((requirement): requirement is AnyRow & { required: boolean } => Boolean(requirement));
        if (!workspaceSettings.coverLetterEnabled) {
          requirementRows = requirementRows.filter((requirement) => String(requirement.requirement_key ?? '') !== 'cover_letter');
        }
      }
    }
  }

  const purchaseTypes = new Set(purchaseRows.map((row) => String(row.product_type ?? '').trim()).filter(Boolean));
  const access = deriveAccessFlags(account, latestLoanRequest, purchaseTypes, signedBrokerAgreement);
  const dscr = normalizeDscrSnapshot(latestCashFlowAnalysis?.dscr ?? null);
  const templateSummary = computeTemplateProgress(templateRows);
  const packagingProgress = latestLoanRequest ? buildPackagingProgress(requirementRows, documentRows) : null;
  const purchasedTemplateTypes = Array.from(purchaseTypes).filter((type): type is TemplateType => isTemplateType(type));
  const grantedTemplateTypes = getGrantedTemplateTypes(account);
  const hasFullTemplateBundle =
    access.hasLoanPackaging ||
    access.hasLoanBrokering ||
    purchaseTypes.has('templates_bundle') ||
    Boolean(account?.access_templates) ||
    ['templates', 'packaging', 'brokering'].includes(String(account?.service_level ?? ''));
  let availableTemplateTypes = hasFullTemplateBundle
    ? [...TEMPLATE_TYPES]
    : Array.from(new Set<TemplateType>([...purchasedTemplateTypes, ...grantedTemplateTypes]));
  if (workspaceSettings) {
    const partnerEnabled = new Set(workspaceSettings.enabledTemplateTypes);
    availableTemplateTypes = availableTemplateTypes.filter((type) => partnerEnabled.has(type));
  }
  const availableTemplateSet = new Set<TemplateType>(availableTemplateTypes);

  const activeTemplateRows = templateRows.filter((row) => !row.archived_at);
  const templates = TEMPLATE_TYPES.map((type) => {
    const row = activeTemplateRows.find((candidate) => String(candidate.template_type ?? '') === type);
    return {
      type,
      label: formatTemplateTypeLabel(type),
      href: `/templates/${type}`,
      isAvailable: availableTemplateSet.has(type),
      isStarted: Boolean(row),
      isComplete: Boolean(row?.pdf_url) || Boolean(row?.form_data && typeof row.form_data === 'object' && Object.keys(row.form_data as Record<string, unknown>).length > 0),
    };
  });

  const latestReportId = latestCashFlowAnalysis?.status === 'submitted' && latestCashFlowAnalysis?.id
    ? String(latestCashFlowAnalysis.id)
    : null;
  const hasInlineCashFlowReport = Boolean(
    latestCashFlowAnalysis?.debts &&
    typeof latestCashFlowAnalysis.debts === 'object' &&
    !Array.isArray(latestCashFlowAnalysis.debts) &&
    Boolean((latestCashFlowAnalysis.debts as Record<string, unknown>).reportGenerated)
  );
  const documentByRequirement = new Map(documentRows.map((document) => [String(document.requirement_key ?? ''), document]));
  const nextRequiredDocuments = requirementRows
    .filter((requirement) => Boolean(requirement.required))
    .filter((requirement) => {
      const document = documentByRequirement.get(String(requirement.requirement_key ?? ''));
      if (isDocumentExcludedFromPackage(document)) return false;
      return !document || !['uploaded', 'generated', 'approved'].includes(String(document.status ?? ''));
    })
    .slice(0, 4)
    .map((requirement) => ({
      requirementKey: String(requirement.requirement_key ?? ''),
      displayName: formatRequirementDisplayName(String(requirement.requirement_key ?? ''), coerceString(requirement.display_name)),
      description: String(requirement.description ?? ''),
    }));

  const services: CustomerDashboardService[] = [
    {
      key: 'comprehensive',
      title: 'Bank-Level Cash Flow Analysis',
      description: 'Resume your saved analysis, review DSCR, and open your lender-facing report.',
      href: latestReportId ? `/report-preview?id=${encodeURIComponent(latestReportId)}` : '/loan-packaging?phase=validate',
      status: latestReportId || hasInlineCashFlowReport ? 'Report Ready' : latestCashFlowAnalysis ? 'In Progress' : 'Ready to Start',
      progressPct: latestReportId || hasInlineCashFlowReport ? 100 : latestCashFlowAnalysis ? 60 : 0,
      nextStep: latestReportId || hasInlineCashFlowReport ? 'View or download your completed report' : 'Complete your free cash flow analysis',
      enabled: true,
      accent: 'blue',
      upgradeHref: null,
      upgradeLabel: null,
    },
    {
      key: 'templates',
      title: 'Lender-Ready Templates',
      description: 'Fill out lender-ready financial templates with guided inputs, validation, and PDF export.',
      href: '/templates',
      status: access.hasTemplateAccess ? `${templateSummary.progressPct}% Complete` : 'Not Available',
      progressPct: access.hasTemplateAccess ? templateSummary.progressPct : 0,
      nextStep: access.hasTemplateAccess ? templateSummary.nextStep : 'Unlock the template library to start',
      enabled: access.hasTemplateAccess,
      accent: 'emerald',
      upgradeHref: '/services/templates-bundle',
      upgradeLabel: 'Unlock All Templates',
    },
    {
      key: 'packaging',
      title: 'Loan Packaging Workspace',
      description: 'Build a complete lender-ready package: documents, templates, cover letter, and secure lender sharing.',
      href: '/loan-packaging',
      status: access.hasLoanPackaging ? `${packagingProgress?.percentage ?? 0}% Complete` : 'Not Available',
      progressPct: access.hasLoanPackaging ? packagingProgress?.percentage ?? 0 : 0,
      nextStep: packagingProgress?.nextRequirement?.displayName ?? 'Start your loan package',
      enabled: access.hasLoanPackaging,
      accent: 'amber',
      upgradeHref: '/loan-packaging?phase=documents',
      upgradeLabel: 'Preview Loan Packaging',
    },
    {
      key: 'brokering',
      title: 'Loan Brokering',
      description: 'Have Business Lending Advocate match your lender-ready package with lender interest on a success-fee basis.',
      href: signedBrokerAgreement ? '/loan-packaging' : '/loan-brokering/agreement',
      status: access.hasLoanBrokering ? signedBrokerAgreement ? 'Agreement Signed' : 'Agreement Needed' : 'Not Available',
      progressPct: access.hasLoanBrokering ? signedBrokerAgreement ? 40 : 10 : 0,
      nextStep: signedBrokerAgreement ? 'Continue packaging for lender outreach' : 'Review and sign broker agreement',
      enabled: access.hasLoanBrokering,
      accent: 'purple',
      upgradeHref: '/loan-packaging?phase=deliver',
      upgradeLabel: 'Compare Loan Brokering',
    },
  ];

  if (workspaceSettings) {
    for (const service of services) {
      if (service.key === 'packaging' || service.key === 'brokering') {
        service.enabled = service.enabled && workspaceSettings.loanPackagingEnabled;
        if (!workspaceSettings.loanPackagingEnabled) {
          service.status = 'Not Assigned';
          service.nextStep = 'Your partner has not enabled loan packaging for this workspace';
        }
      }
      if (service.key === 'templates' && workspaceSettings.enabledTemplateTypes.length === 0) {
        service.enabled = false;
        service.status = 'Not Assigned';
        service.nextStep = 'No templates are currently assigned';
      }
      if (service.key === 'comprehensive') {
        if (!workspaceSettings.cashFlowRequired) {
          service.status = latestReportId || hasInlineCashFlowReport ? service.status : 'Optional';
          service.nextStep = latestReportId || hasInlineCashFlowReport
            ? service.nextStep
            : 'Optional for this partner workspace. It is available if you want a free cash-flow analysis';
        } else if (!latestReportId && !hasInlineCashFlowReport) {
          service.nextStep = 'Required by your partner. Complete your cash-flow analysis';
        }
      }
    }
  }

  return {
    client: {
      id: userId ?? String(account?.id ?? ''),
      clientAccountId: account?.id ? String(account.id) : null,
      userId,
      fullName: String(account?.full_name ?? user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? ''),
      businessName: String(account?.business_name ?? latestCashFlowAnalysis?.business_name ?? latestLoanRequest?.business_name ?? ''),
      email,
      portalMessage: coerceString(workspaceSettings?.portalMessage) ?? coerceString(account?.portal_message),
      portalEnabled: account?.client_portal_enabled !== false,
      aiExtractionEnabled: workspaceSettings?.aiExtractionEnabled === true,
    },
    isAdminPreview: Boolean(args.isAdminPreview),
    services,
    templates,
    summary: {
      dscr: dscr.currentValue,
      dscrYear: dscr.currentYear,
      latestReportId,
      packageProgressPct: packagingProgress?.percentage ?? null,
      templateProgressPct: templateSummary.progressPct,
      nextRequiredDocuments,
    },
  };
}
