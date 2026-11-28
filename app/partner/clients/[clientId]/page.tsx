import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createClient } from '@/supabase/helpers/server';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { loadPartnerClientWorkspace, type AnyRow } from '@/lib/server/partner-portfolio';
import {
  applyRequirementOverride,
  buildFinancialPeriodPlan,
  deriveAnnualizedDebtService,
  deriveFileReadinessScore,
  deriveLoanPortfolioMetrics,
} from '@/lib/partner/portfolio-os';
import { buildPackagingProgress, filterApplicableRequirements } from '@/lib/admin/client-dashboard';
import { resolveApplicableLoanPurposes } from '@/lib/loan-packaging/requirement-resolution';
import { listCoverLetterVersions } from '@/lib/server/cover-letter-versions';
import { derivePackageConsistencyChecks } from '@/lib/partner/package-consistency';
import { deriveMissingEvidence } from '@/lib/partner/missing-evidence';
import { PartnerClientWorkspace } from './PartnerClientWorkspace';

export const dynamic = 'force-dynamic';

type PageProps = { params: Promise<{ clientId: string }> };

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function currentDscr(value: unknown): number | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return numberOrNull(row['2026YTD']) ?? numberOrNull(row.current) ?? numberOrNull(row['2025']) ?? null;
}

function hasStructuredFinancialData(row: AnyRow): boolean {
  return [
    row.revenue,
    row.costOfGoodsSold,
    row.operatingExpenses,
    row.netIncome,
    row.ebitda,
    row.adjustedEbitda,
  ].some((value) => numberOrNull(value) != null);
}

function latestIso(values: Array<unknown>): string | null {
  return values
    .filter((value): value is string => typeof value === 'string' && Number.isFinite(new Date(value).getTime()))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;
}

export default async function PartnerClientPage({ params }: PageProps) {
  const { clientId } = await params;
  const supabase = createClient(cookies());
  const { data } = await supabase.auth.getUser();
  const user = data.user ?? null;
  if (!user) redirect(`/login?redirectTo=${encodeURIComponent(`/partner/clients/${clientId}`)}`);

  const access = await resolvePartnerAccessForUser(user);
  if (!access.primaryOrganization) redirect('/partner');
  const organization = access.primaryOrganization;

  const workspace = await loadPartnerClientWorkspace(organization.id, clientId).catch(() => null);
  if (!workspace) redirect('/partner');

  const admin = getSupabaseAdmin();
  const borrowerUserId = typeof workspace.client.user_id === 'string' ? workspace.client.user_id : null;
  const [requestsResult, cashFlowResult, loanRequestResult, requirementsResult, insightsResult] = await Promise.all([
    admin
      .from('partner_document_requests')
      .select('id,status,due_date,title,priority,updated_at')
      .eq('organization_id', organization.id)
      .eq('client_account_id', clientId)
      .neq('status', 'cancelled')
      .order('updated_at', { ascending: false })
      .limit(100),
    borrowerUserId
      ? admin.from('cash_flow_analyses').select('id,dscr,status,desired_amount,financials,debts,updated_at').eq('user_id', borrowerUserId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    borrowerUserId
      ? admin.from('loan_requests').select('id,status,service_type,loan_purpose,loan_amount,annual_revenue,cover_letter_status,cover_letter_inputs,updated_at').eq('user_id', borrowerUserId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('document_requirements')
      .select('requirement_key,service_type,loan_purpose,is_active,display_name,description,required,category,sort_order,template_key')
      .in('service_type', ['loan_packaging', 'loan_brokering'])
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .limit(200),
    admin
      .from('partner_ai_insights')
      .select('*')
      .eq('organization_id', organization.id)
      .eq('client_account_id', clientId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const documentRequests = (requestsResult.data ?? []) as AnyRow[];
  const today = new Date().toISOString().slice(0, 10);
  const waitingCount = documentRequests.filter((row) => ['open', 'in_progress', 'rejected'].includes(String(row.status))).length;
  const submittedCount = documentRequests.filter((row) => String(row.status) === 'submitted').length;
  const overdueCount = documentRequests.filter((row) => typeof row.due_date === 'string' && row.due_date < today && ['open', 'in_progress', 'rejected'].includes(String(row.status))).length;
  const cashFlowDscr = currentDscr((cashFlowResult.data as AnyRow | null)?.dscr ?? null);
  const latestFinancialDscr = workspace.financialPeriods.find((period) => period.dscr != null)?.dscr ?? null;
  const effectiveDscr = latestFinancialDscr ?? cashFlowDscr;
  const loanRequest = (loanRequestResult.data as AnyRow | null) ?? null;
  const coverLetterVersions = loanRequest?.id
    ? await listCoverLetterVersions(admin, String(loanRequest.id), 10)
    : [];
  const { data: readinessSnapshotRows } = await admin
    .from('partner_client_readiness_snapshots')
    .select('snapshot_date,score,band,missing_evidence_count,missing_evidence_urgent_count,consistency_issue_count,consistency_urgent_count,created_at')
    .eq('organization_id', organization.id)
    .eq('client_account_id', clientId)
    .order('snapshot_date', { ascending: false })
    .limit(8);
  const readinessSnapshots = ((readinessSnapshotRows ?? []) as AnyRow[]).map((row) => ({
    snapshotDate: typeof row.snapshot_date === 'string' ? row.snapshot_date : null,
    score: numberOrNull(row.score),
    band: typeof row.band === 'string' ? row.band : null,
    missingEvidenceCount: numberOrNull(row.missing_evidence_count),
    missingEvidenceUrgentCount: numberOrNull(row.missing_evidence_urgent_count),
    consistencyIssueCount: numberOrNull(row.consistency_issue_count),
    consistencyUrgentCount: numberOrNull(row.consistency_urgent_count),
    createdAt: typeof row.created_at === 'string' ? row.created_at : null,
  }));

  let packageProgressPct: number | null = null;
  let packageNextRequirementName: string | null = null;
  if (loanRequest?.id && borrowerUserId) {
    const { data: packageDocumentRows } = await admin
      .from('loan_request_documents')
      .select('*')
      .eq('loan_request_id', String(loanRequest.id))
      .eq('user_id', borrowerUserId)
      .limit(500);
    const applicableRequirements = filterApplicableRequirements(
      (requirementsResult.data ?? []) as AnyRow[],
      typeof loanRequest.service_type === 'string' ? loanRequest.service_type : 'loan_packaging',
      typeof loanRequest.loan_purpose === 'string' ? loanRequest.loan_purpose : null,
      resolveApplicableLoanPurposes(loanRequest as AnyRow).slice(1),
    )
      .map((requirement) => applyRequirementOverride(requirement, workspace.settings.documentRequirementOverrides))
      .filter(Boolean) as AnyRow[];
    const visibleRequirements = workspace.settings.coverLetterEnabled
      ? applicableRequirements
      : applicableRequirements.filter((requirement) => String(requirement.requirement_key ?? '') !== 'cover_letter');
    const packageProgress = buildPackagingProgress(visibleRequirements, (packageDocumentRows ?? []) as AnyRow[]);
    packageProgressPct = packageProgress.percentage;
    packageNextRequirementName = packageProgress.nextRequirement?.displayName ?? null;
  }

  const financialPeriodPlan = buildFinancialPeriodPlan(workspace.settings.financialPeriodConfig);
  const completedFinancialPeriods = financialPeriodPlan.filter((period) => workspace.financialPeriods.some((periodRow) => (
    String(periodRow.periodKind ?? '') === period.periodKind
    && Number(periodRow.periodYear ?? 0) === period.periodYear
    && hasStructuredFinancialData(periodRow)
  ))).length;
  const aiReviewCount = workspace.financialPeriods.filter((periodRow) => (
    String(periodRow.source ?? '') === 'ai_extraction'
    && ['pending_review', 'needs_review', 'rejected'].includes(String(periodRow.reviewStatus ?? ''))
  )).length;
  const lastActivityAt = latestIso([
    workspace.client.last_activity_at,
    workspace.client.updated_at,
    documentRequests[0]?.updated_at,
    (cashFlowResult.data as AnyRow | null)?.updated_at,
    loanRequest?.updated_at,
  ]);
  const packageConsistencyHasInputs = Boolean(loanRequest?.id || (cashFlowResult.data as AnyRow | null)?.id || workspace.financialPeriods.length);
  const packageConsistencyChecks = derivePackageConsistencyChecks({
    loanAmount: loanRequest?.loan_amount,
    applicationAnnualRevenue: loanRequest?.annual_revenue,
    coverLetterInputs: loanRequest?.cover_letter_inputs,
    cashFlowAnalysis: cashFlowResult.data
      ? {
          desiredAmount: (cashFlowResult.data as AnyRow).desired_amount,
          financials: (cashFlowResult.data as AnyRow).financials,
          debts: (cashFlowResult.data as AnyRow).debts,
        }
      : null,
    financialPeriods: workspace.financialPeriods,
    portfolioAnnualDebtService: deriveAnnualizedDebtService(workspace.loans),
  });
  const packageConsistencyUrgentCount = packageConsistencyChecks.filter((check) => check.severity === 'urgent').length;

  const readiness = deriveFileReadinessScore({
    workspaceConnected: Boolean(borrowerUserId),
    invitationPending: !borrowerUserId,
    packagingEnabled: workspace.settings.loanPackagingEnabled,
    packageProgressPct,
    packageStatus: typeof loanRequest?.status === 'string' ? loanRequest.status : null,
    cashFlowRequired: workspace.settings.cashFlowRequired,
    dscr: effectiveDscr,
    configuredFinancialPeriods: financialPeriodPlan.length,
    completedFinancialPeriods,
    waitingRequestCount: waitingCount,
    submittedRequestCount: submittedCount,
    overdueRequestCount: overdueCount,
    aiReviewCount,
    consistencyIssueCount: packageConsistencyHasInputs ? packageConsistencyChecks.length : undefined,
    consistencyUrgentCount: packageConsistencyHasInputs ? packageConsistencyUrgentCount : undefined,
    lastActivityAt,
  });
  const missingEvidence = deriveMissingEvidence({
    workspaceConnected: Boolean(borrowerUserId),
    packagingEnabled: workspace.settings.loanPackagingEnabled,
    coverLetterEnabled: workspace.settings.coverLetterEnabled,
    packageStatus: typeof loanRequest?.status === 'string' ? loanRequest.status : null,
    packageProgressPct,
    nextRequirementName: packageNextRequirementName,
    missingFinancialPeriods: financialPeriodPlan.length - completedFinancialPeriods,
    cashFlowRequired: workspace.settings.cashFlowRequired,
    dscr: effectiveDscr,
    overdueRequestCount: overdueCount,
    waitingRequestCount: waitingCount,
    submittedRequestCount: submittedCount,
    coverLetterStatus: typeof loanRequest?.cover_letter_status === 'string' ? loanRequest.cover_letter_status : null,
  });

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-4 text-slate-950 sm:px-5 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <Link href="/partner" className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-blue-900">
          <ArrowLeft className="h-4 w-4" /> Back to portfolio
        </Link>
        <PartnerClientWorkspace
          organizationId={organization.id}
          organizationReadOnly={organization.entitlement.accessLevel === 'read_only'}
          client={workspace.client}
          settings={workspace.settings}
          initialLoans={workspace.loans}
          initialFinancialPeriods={workspace.financialPeriods}
          initialInsights={(insightsResult.data ?? []) as AnyRow[]}
          requirements={(requirementsResult.data ?? []) as AnyRow[]}
          documentRequests={documentRequests}
          metrics={{
            loanMetrics: deriveLoanPortfolioMetrics(workspace.loans),
            dscr: effectiveDscr,
            waitingCount,
            submittedCount,
            overdueCount,
            readiness,
          }}
          loanRequest={loanRequest}
          initialCoverLetterVersions={coverLetterVersions}
          packageConsistencyChecks={packageConsistencyChecks}
          packageConsistencyHasInputs={packageConsistencyHasInputs}
          missingEvidence={missingEvidence}
          readinessSnapshots={readinessSnapshots}
        />
      </div>
    </main>
  );
}
