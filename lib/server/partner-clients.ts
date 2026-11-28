import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { buildPackagingProgress, filterApplicableRequirements } from '@/lib/admin/client-dashboard';
import { resolveApplicableLoanPurposes } from '@/lib/loan-packaging/requirement-resolution';
import { deriveClientPortfolioInsight } from '@/lib/partner/portfolio';
import type { PartnerDocumentRequestStatus } from '@/lib/partner/document-requests';
import {
  applyRequirementOverride,
  buildFinancialPeriodPlan,
  deriveAnnualizedDebtService,
  deriveFileReadinessScore,
  type BorrowerFileReadiness,
  type PartnerLoanStatus,
} from '@/lib/partner/portfolio-os';
import { deriveMissingEvidence } from '@/lib/partner/missing-evidence';
import { derivePackageConsistencyChecks } from '@/lib/partner/package-consistency';
import { mapWorkspaceSettings } from '@/lib/server/partner-portfolio';

export type PartnerClientSummary = {
  clientAccountId: string;
  userId: string | null;
  email: string;
  fullName: string;
  businessName: string;
  serviceLevel: string;
  hasSignedUp: boolean;
  invitationPending: boolean;
  workspaceConnected: boolean;
  dscr: number | null;
  packageStatus: string | null;
  packageProgressPct: number | null;
  lastActivityAt: string | null;
  waitingRequestCount: number;
  submittedRequestCount: number;
  overdueRequestCount: number;
  isStale: boolean;
  nextAction: string;
  missingEvidenceCount: number;
  missingEvidenceUrgentCount: number;
  missingEvidenceTop: string | null;
  consistencyIssueCount: number;
  consistencyUrgentCount: number;
  consistencyTop: string | null;
  readiness: BorrowerFileReadiness;
};

type AnyRow = Record<string, unknown>;

function coerceNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function extractCurrentDscr(dscr: unknown): number | null {
  if (!dscr || typeof dscr !== 'object' || Array.isArray(dscr)) return null;
  const record = dscr as Record<string, unknown>;
  return (
    coerceNumber(record['2026YTD']) ??
    coerceNumber(record['2025']) ??
    coerceNumber(record['2024']) ??
    coerceNumber(record.current) ??
    null
  );
}

function hasStructuredFinancialData(row: AnyRow): boolean {
  return [
    'revenue',
    'cost_of_goods_sold',
    'operating_expenses',
    'net_income',
    'ebitda',
    'adjusted_ebitda',
  ].some((key) => coerceNumber(row[key]) != null);
}

export async function listPartnerClients(organizationId: string): Promise<PartnerClientSummary[]> {
  const admin = getSupabaseAdmin();

  const { data: clientRows } = await admin
    .from('client_accounts')
    .select('id,user_id,email,full_name,business_name,service_level,last_activity_at,updated_at')
    .eq('organization_id', organizationId)
    .order('updated_at', { ascending: false })
    .limit(200);

  const clients = (clientRows ?? []) as AnyRow[];
  const userIds = clients.map((row) => String(row.user_id ?? '')).filter(Boolean);

  const cashFlowByUser = new Map<string, AnyRow>();
  const loanRequestByUser = new Map<string, AnyRow>();

  if (userIds.length > 0) {
    const [cashFlowResult, loanRequestResult] = await Promise.all([
      admin
        .from('cash_flow_analyses')
        .select('user_id,dscr,status,desired_amount,financials,debts,updated_at')
        .in('user_id', userIds)
        .order('updated_at', { ascending: false })
        .limit(500),
      admin
        .from('loan_requests')
        .select('id,user_id,status,service_type,loan_purpose,loan_amount,annual_revenue,cover_letter_status,cover_letter_inputs,updated_at')
        .in('user_id', userIds)
        .in('status', ['draft', 'in_progress', 'submitted', 'completed'])
        .order('updated_at', { ascending: false })
        .limit(200),
    ]);

    for (const row of (cashFlowResult.data ?? []) as AnyRow[]) {
      const userId = String(row.user_id ?? '');
      if (userId && !cashFlowByUser.has(userId)) {
        cashFlowByUser.set(userId, row);
      }
    }
    for (const row of (loanRequestResult.data ?? []) as AnyRow[]) {
      const userId = String(row.user_id ?? '');
      if (userId && !loanRequestByUser.has(userId)) {
        loanRequestByUser.set(userId, row);
      }
    }
  }

  const { data: pendingInvitationRows } = await admin
    .from('client_invitations')
    .select('client_account_id,email,created_at,expires_at')
    .eq('organization_id', organizationId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(200);

  const pendingInvitations = (pendingInvitationRows ?? []) as AnyRow[];
  const existingClientIds = new Set(clients.map((row) => String(row.id ?? '')));
  const pendingInvitationClientIds = new Set(
    pendingInvitations.map((row) => String(row.client_account_id ?? '')).filter(Boolean),
  );
  const pendingClientIds = pendingInvitations
    .map((row) => String(row.client_account_id ?? ''))
    .filter((id) => id && !existingClientIds.has(id));
  const pendingAccountsById = new Map<string, AnyRow>();
  if (pendingClientIds.length > 0) {
    const { data: pendingAccountRows } = await admin
      .from('client_accounts')
      .select('id,email,updated_at')
      .in('id', pendingClientIds)
      .limit(200);
    for (const row of (pendingAccountRows ?? []) as AnyRow[]) {
      pendingAccountsById.set(String(row.id ?? ''), row);
    }
  }

  const clientIds = clients.map((row) => String(row.id ?? '')).filter(Boolean);
  const requestsByClient = new Map<string, Array<{ status: PartnerDocumentRequestStatus; dueDate: string | null }>>();
  const latestRequestActivityByClient = new Map<string, string>();
  if (clientIds.length > 0) {
    const { data: requestRows } = await admin
      .from('partner_document_requests')
      .select('client_account_id,status,due_date,updated_at')
      .in('client_account_id', clientIds)
      .neq('status', 'cancelled')
      .limit(1000);

    for (const requestRow of (requestRows ?? []) as AnyRow[]) {
      const clientAccountId = String(requestRow.client_account_id ?? '');
      if (!clientAccountId) continue;
      const list = requestsByClient.get(clientAccountId) ?? [];
      list.push({
        status: requestRow.status as PartnerDocumentRequestStatus,
        dueDate: typeof requestRow.due_date === 'string' ? requestRow.due_date : null,
      });
      requestsByClient.set(clientAccountId, list);
      const updatedAt = typeof requestRow.updated_at === 'string' ? requestRow.updated_at : null;
      const currentLatest = latestRequestActivityByClient.get(clientAccountId);
      if (updatedAt && (!currentLatest || new Date(updatedAt).getTime() > new Date(currentLatest).getTime())) {
        latestRequestActivityByClient.set(clientAccountId, updatedAt);
      }
    }
  }

  const workspaceSettingsByClient = new Map<string, ReturnType<typeof mapWorkspaceSettings>>();
  const financialPeriodRowsByClient = new Map<string, AnyRow[]>();
  const portfolioLoanRowsByClient = new Map<string, AnyRow[]>();
  if (clientIds.length > 0) {
    const [workspaceSettingsResult, financialPeriodsResult, portfolioLoansResult] = await Promise.all([
      admin
        .from('partner_client_workspace_settings')
        .select('*')
        .eq('organization_id', organizationId)
        .in('client_account_id', clientIds)
        .limit(500),
      admin
        .from('partner_client_financial_periods')
        .select('client_account_id,period_kind,period_year,revenue,cost_of_goods_sold,operating_expenses,net_income,ebitda,adjusted_ebitda,dscr,source,review_status')
        .eq('organization_id', organizationId)
        .in('client_account_id', clientIds)
        .order('period_year', { ascending: false })
        .limit(2000),
      admin
        .from('partner_client_loans')
        .select('client_account_id,status,payment_amount,payment_frequency')
        .eq('organization_id', organizationId)
        .in('client_account_id', clientIds)
        .limit(2000),
    ]);

    for (const row of (workspaceSettingsResult.data ?? []) as AnyRow[]) {
      const clientAccountId = String(row.client_account_id ?? '');
      if (clientAccountId) workspaceSettingsByClient.set(clientAccountId, mapWorkspaceSettings(row));
    }
    for (const row of (financialPeriodsResult.data ?? []) as AnyRow[]) {
      const clientAccountId = String(row.client_account_id ?? '');
      if (!clientAccountId) continue;
      financialPeriodRowsByClient.set(clientAccountId, [...(financialPeriodRowsByClient.get(clientAccountId) ?? []), row]);
    }
    for (const row of (portfolioLoansResult.data ?? []) as AnyRow[]) {
      const clientAccountId = String(row.client_account_id ?? '');
      if (!clientAccountId) continue;
      portfolioLoanRowsByClient.set(clientAccountId, [...(portfolioLoanRowsByClient.get(clientAccountId) ?? []), row]);
    }
  }

  const latestLoanRequests = clients
    .map((row) => {
      const userId = row.user_id ? String(row.user_id) : null;
      return userId ? loanRequestByUser.get(userId) : undefined;
    })
    .filter((row): row is AnyRow => Boolean(row));
  const loanRequestIds = Array.from(new Set(latestLoanRequests.map((row) => String(row.id ?? '')).filter(Boolean)));
  let allRequirementRows: AnyRow[] = [];
  const documentsByLoanRequest = new Map<string, AnyRow[]>();
  if (loanRequestIds.length > 0) {
    const [requirementsResult, documentsResult] = await Promise.all([
      admin
        .from('document_requirements')
        .select('*')
        .eq('is_active', true)
        .limit(500),
      admin
        .from('loan_request_documents')
        .select('*')
        .in('loan_request_id', loanRequestIds)
        .limit(5000),
    ]);
    allRequirementRows = (requirementsResult.data ?? []) as AnyRow[];
    for (const row of (documentsResult.data ?? []) as AnyRow[]) {
      const loanRequestId = String(row.loan_request_id ?? '');
      if (!loanRequestId) continue;
      documentsByLoanRequest.set(loanRequestId, [...(documentsByLoanRequest.get(loanRequestId) ?? []), row]);
    }
  }

  const connectedClients = clients.map((row) => {
    const userId = row.user_id ? String(row.user_id) : null;
    const cashFlow = userId ? cashFlowByUser.get(userId) : undefined;
    const loanRequest = userId ? loanRequestByUser.get(userId) : undefined;
    const clientAccountId = String(row.id);
    const baseLastActivityAt = (row.last_activity_at as string | null) ?? (row.updated_at as string | null) ?? null;
    const requestActivityAt = latestRequestActivityByClient.get(clientAccountId) ?? null;
    const lastActivityAt = baseLastActivityAt && requestActivityAt
      ? (new Date(requestActivityAt).getTime() > new Date(baseLastActivityAt).getTime() ? requestActivityAt : baseLastActivityAt)
      : requestActivityAt ?? baseLastActivityAt;
    const insight = deriveClientPortfolioInsight({
      requests: requestsByClient.get(clientAccountId) ?? [],
      lastActivityAt,
    });
    const settings = workspaceSettingsByClient.get(clientAccountId) ?? mapWorkspaceSettings(null);
    const financialPeriodRows = financialPeriodRowsByClient.get(clientAccountId) ?? [];
    const financialPeriodPlan = buildFinancialPeriodPlan(settings.financialPeriodConfig);
    const completedFinancialPeriods = financialPeriodPlan.filter((period) => financialPeriodRows.some((periodRow) => (
      String(periodRow.period_kind ?? '') === period.periodKind
      && Number(periodRow.period_year ?? 0) === period.periodYear
      && hasStructuredFinancialData(periodRow)
    ))).length;
    const aiReviewCount = financialPeriodRows.filter((periodRow) => (
      String(periodRow.source ?? '') === 'ai_extraction'
      && ['pending_review', 'needs_review', 'rejected'].includes(String(periodRow.review_status ?? ''))
    )).length;
    const cashFlowDscr = cashFlow ? extractCurrentDscr(cashFlow.dscr) : null;
    const financialPeriodDscr = financialPeriodRows
      .map((periodRow) => coerceNumber(periodRow.dscr))
      .find((value) => value != null) ?? null;
    const effectiveDscr = financialPeriodDscr ?? cashFlowDscr;

    let packageProgressPct: number | null = null;
    let packageNextRequirementName: string | null = null;
    if (loanRequest?.id) {
      const applicableRequirements = filterApplicableRequirements(
        allRequirementRows,
        typeof loanRequest.service_type === 'string' ? loanRequest.service_type : 'loan_packaging',
        typeof loanRequest.loan_purpose === 'string' ? loanRequest.loan_purpose : null,
        resolveApplicableLoanPurposes(loanRequest as AnyRow).slice(1),
      )
        .map((requirement) => applyRequirementOverride(requirement, settings.documentRequirementOverrides))
        .filter(Boolean) as AnyRow[];
      const visibleRequirements = settings.coverLetterEnabled
        ? applicableRequirements
        : applicableRequirements.filter((requirement) => String(requirement.requirement_key ?? '') !== 'cover_letter');
      const packageProgress = buildPackagingProgress(
        visibleRequirements,
        documentsByLoanRequest.get(String(loanRequest.id)) ?? [],
      );
      packageProgressPct = packageProgress.percentage;
      packageNextRequirementName = packageProgress.nextRequirement?.displayName ?? null;
    }

    const workspaceConnected = Boolean(userId);
    const invitationPending = pendingInvitationClientIds.has(clientAccountId);
    const portfolioAnnualDebtService = deriveAnnualizedDebtService(
      (portfolioLoanRowsByClient.get(clientAccountId) ?? []).map((loanRow) => ({
        status: String(loanRow.status ?? 'active') as PartnerLoanStatus,
        paymentAmount: coerceNumber(loanRow.payment_amount),
        paymentFrequency: String(loanRow.payment_frequency ?? 'monthly'),
      })),
    );
    const packageConsistencyChecks = derivePackageConsistencyChecks({
      loanAmount: loanRequest?.loan_amount,
      applicationAnnualRevenue: loanRequest?.annual_revenue,
      coverLetterInputs: loanRequest?.cover_letter_inputs,
      cashFlowAnalysis: cashFlow
        ? {
            desiredAmount: cashFlow.desired_amount,
            financials: cashFlow.financials,
            debts: cashFlow.debts,
          }
        : null,
      financialPeriods: financialPeriodRows.map((periodRow) => ({
        periodKind: periodRow.period_kind,
        periodYear: periodRow.period_year,
        revenue: periodRow.revenue,
        reviewStatus: periodRow.review_status,
      })),
      portfolioAnnualDebtService,
    });
    const consistencyUrgentCount = packageConsistencyChecks.filter((check) => check.severity === 'urgent').length;
    const packageConsistencyHasInputs = Boolean(loanRequest?.id || cashFlow || financialPeriodRows.length);

    const readiness = deriveFileReadinessScore({
      workspaceConnected,
      invitationPending,
      packagingEnabled: settings.loanPackagingEnabled,
      packageProgressPct,
      packageStatus: loanRequest ? String(loanRequest.status ?? '') : null,
      cashFlowRequired: settings.cashFlowRequired,
      dscr: effectiveDscr,
      configuredFinancialPeriods: financialPeriodPlan.length,
      completedFinancialPeriods,
      waitingRequestCount: insight.waitingRequestCount,
      submittedRequestCount: insight.submittedRequestCount,
      overdueRequestCount: insight.overdueRequestCount,
      aiReviewCount,
      consistencyIssueCount: packageConsistencyHasInputs ? packageConsistencyChecks.length : undefined,
      consistencyUrgentCount: packageConsistencyHasInputs ? consistencyUrgentCount : undefined,
      lastActivityAt,
    });

    const missingEvidence = deriveMissingEvidence({
      workspaceConnected,
      packagingEnabled: settings.loanPackagingEnabled,
      coverLetterEnabled: settings.coverLetterEnabled,
      packageStatus: loanRequest ? String(loanRequest.status ?? '') : null,
      packageProgressPct,
      nextRequirementName: packageNextRequirementName,
      missingFinancialPeriods: financialPeriodPlan.length - completedFinancialPeriods,
      cashFlowRequired: settings.cashFlowRequired,
      dscr: effectiveDscr,
      overdueRequestCount: insight.overdueRequestCount,
      waitingRequestCount: insight.waitingRequestCount,
      submittedRequestCount: insight.submittedRequestCount,
      coverLetterStatus: loanRequest ? String(loanRequest.cover_letter_status ?? '') : null,
    });

    return {
      clientAccountId,
      userId,
      email: String(row.email ?? ''),
      fullName: String(row.full_name ?? ''),
      businessName: String(row.business_name ?? ''),
      serviceLevel: String(row.service_level ?? 'none'),
      hasSignedUp: Boolean(userId),
      invitationPending,
      workspaceConnected,
      dscr: effectiveDscr,
      packageStatus: loanRequest ? String(loanRequest.status ?? '') : null,
      packageProgressPct,
      lastActivityAt,
      waitingRequestCount: insight.waitingRequestCount,
      submittedRequestCount: insight.submittedRequestCount,
      overdueRequestCount: insight.overdueRequestCount,
      isStale: insight.isStale,
      nextAction: insight.nextAction,
      missingEvidenceCount: missingEvidence.length,
      missingEvidenceUrgentCount: missingEvidence.filter((gap) => gap.severity === 'urgent').length,
      missingEvidenceTop: missingEvidence[0]?.title ?? null,
      consistencyIssueCount: packageConsistencyChecks.length,
      consistencyUrgentCount,
      consistencyTop: packageConsistencyChecks[0]?.title ?? null,
      readiness,
    };
  });

  const pendingClients = pendingInvitations.flatMap((invitation) => {
    const clientAccountId = String(invitation.client_account_id ?? '');
    if (!clientAccountId || existingClientIds.has(clientAccountId)) return [];
    const account = pendingAccountsById.get(clientAccountId);
    if (!account) return [];
    return [{
      clientAccountId,
      userId: null,
      email: String(account.email ?? invitation.email ?? ''),
      fullName: '',
      businessName: '',
      serviceLevel: 'none',
      hasSignedUp: false,
      invitationPending: true,
      workspaceConnected: false,
      dscr: null,
      packageStatus: null,
      packageProgressPct: null,
      lastActivityAt: typeof invitation.created_at === 'string' ? invitation.created_at : null,
      waitingRequestCount: 0,
      submittedRequestCount: 0,
      overdueRequestCount: 0,
      isStale: false,
      nextAction: 'Awaiting secure invitation acceptance',
      missingEvidenceCount: 1,
      missingEvidenceUrgentCount: 1,
      missingEvidenceTop: 'Borrower workspace is not connected',
      consistencyIssueCount: 0,
      consistencyUrgentCount: 0,
      consistencyTop: null,
      readiness: deriveFileReadinessScore({
        workspaceConnected: false,
        invitationPending: true,
        packageProgressPct: null,
        packageStatus: null,
        dscr: null,
        configuredFinancialPeriods: 3,
        completedFinancialPeriods: 0,
        waitingRequestCount: 0,
        submittedRequestCount: 0,
        overdueRequestCount: 0,
        lastActivityAt: typeof invitation.created_at === 'string' ? invitation.created_at : null,
      }),
    }];
  });

  return [...connectedClients, ...pendingClients];
}
