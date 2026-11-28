'use client';

import { Fragment, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Bot,
  ChevronRight,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { partnerAuthedFetch, readApiError } from '../../partner-fetch';
import {
  buildFinancialPeriodPlan,
  defaultWorkspaceSettings,
  type BorrowerFileReadiness,
  type FinancialPeriodConfig,
  type PartnerClientLoan,
  type WorkspaceSettings,
} from '@/lib/partner/portfolio-os';
import {
  coverLetterReviewStatusLabel,
  deriveCoverLetterReviewSummary,
  type CoverLetterVersion,
} from '@/lib/loan-packaging/cover-letter-versions';
import type { PackageConsistencyCheck } from '@/lib/partner/package-consistency';
import type { EvidenceGap } from '@/lib/partner/missing-evidence';
import { deriveExtractionReviewDetails, type ExtractionReviewDetails } from '@/lib/partner/extraction-review';

type AnyRow = Record<string, unknown>;
type Metrics = {
  loanMetrics: ReturnType<typeof import('@/lib/partner/portfolio-os').deriveLoanPortfolioMetrics>;
  dscr: number | null;
  waitingCount: number;
  submittedCount: number;
  overdueCount: number;
  readiness: BorrowerFileReadiness;
};

const tabs = [
  ['overview', 'Overview'],
  ['loans', 'Loans & Facilities'],
  ['financials', 'Financials'],
  ['documents', 'Document Control'],
  ['access', 'Templates & Access'],
  ['copilot', 'AI Copilot'],
] as const;

type TabKey = (typeof tabs)[number][0];

function money(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return 'N/A';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function pct(value: number | null | undefined) {
  return value == null ? 'N/A' : `${value.toFixed(2)}%`;
}

function dscr(value: number | null | undefined) {
  return value == null ? 'N/A' : `${value.toFixed(2)}x`;
}

function date(value: string | null | undefined) {
  if (!value) return 'N/A';
  const parsed = new Date(value.includes('T') ? value : `${value}T12:00:00`);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A';
}

function numericValue(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function text(value: unknown, fallback = 'N/A') {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

function titleCase(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function extractionStatusMeta(status: string) {
  if (status === 'differs') return { label: 'Differs', className: 'bg-amber-100 text-amber-800' };
  if (status === 'missing_in_extraction') return { label: 'Not extracted', className: 'bg-slate-100 text-slate-700' };
  if (status === 'missing_in_current') return { label: 'Not stored', className: 'bg-rose-100 text-rose-800' };
  return { label: 'Matches', className: 'bg-emerald-100 text-emerald-800' };
}

function ExtractionDetailPanel({ details, row }: { details: ExtractionReviewDetails; row: AnyRow }) {
  const reconciliation = details.reconciliation;
  const consistency = row.extractionConsistency && typeof row.extractionConsistency === 'object' && !Array.isArray(row.extractionConsistency)
    ? row.extractionConsistency as AnyRow
    : {};
  const conflicts = Array.isArray(consistency.conflicts) ? consistency.conflicts as AnyRow[] : [];
  const reconRow = (label: string, value: number | null, strong = false) => (
    <div className={`flex items-center justify-between gap-3 py-1.5 text-sm ${strong ? 'border-t border-slate-200 pt-2 font-black text-slate-950' : 'text-slate-600'}`}><span>{label}</span><span className="font-bold">{money(value)}</span></div>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
      <div className="overflow-hidden rounded-2xl border border-slate-200">
        <div className="bg-slate-50 px-4 py-3"><h3 className="font-black text-slate-950">Extracted inputs vs stored values</h3><p className="mt-1 text-xs text-slate-500">Materiality uses the same tolerance as cross-document conflict detection: the greater of $500 or 2%.</p></div>
        <table className="w-full text-left text-sm">
          <thead className="bg-white text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">Field</th><th className="px-4 py-2">Extracted</th><th className="px-4 py-2">Stored</th><th className="px-4 py-2">Status</th></tr></thead>
          <tbody>
            {details.fields.map((field) => {
              const meta = extractionStatusMeta(field.status);
              return (
                <tr key={field.key} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-semibold text-slate-700">{field.label}</td>
                  <td className="px-4 py-2">{money(field.extractedValue)}</td>
                  <td className="px-4 py-2">{money(field.currentValue)}</td>
                  <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-black ${meta.className}`} title={field.difference != null ? `Difference: ${money(field.difference)}` : undefined}>{meta.label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 p-4">
          <h3 className="font-black text-slate-950">Lender EBITDA reconciliation</h3>
          <div className="mt-2 divide-y divide-slate-100">
            {reconRow('Reported net income', reconciliation.netIncome)}
            {reconRow('Add back depreciation', reconciliation.depreciation)}
            {reconRow('Add back amortization', reconciliation.amortization)}
            {reconRow('Add back interest expense', reconciliation.interestExpense)}
            {reconRow('Add back income taxes', reconciliation.taxes)}
            {reconRow('EBITDA', reconciliation.ebitda, true)}
            {reconRow('Add back non-recurring expenses', reconciliation.nonRecurringExpenses)}
            {reconRow('Subtract non-recurring income', reconciliation.nonRecurringIncome)}
            {reconRow('Adjusted EBITDA', reconciliation.adjustedEbitda, true)}
            {reconRow('Annual debt service', reconciliation.annualDebtService)}
          </div>
          <p className="mt-2 text-sm font-black text-slate-950">Implied DSCR: {dscr(reconciliation.dscr)}</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">Owner compensation, rent, payroll, and other normalization items are shown for reviewer context; they are not automatically added back unless represented in the non-recurring/add-back fields above.</p>
        </div>
        {conflicts.length ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
            <h3 className="font-black text-rose-950">Cross-document conflicts</h3>
            <div className="mt-2 space-y-2 text-xs leading-5 text-rose-900">
              {conflicts.slice(0, 6).map((conflict, index) => <p key={`${String(conflict.field ?? index)}`}><span className="font-black">{text(conflict.label, 'Field')}:</span> {money(numericValue(conflict.existingValue))} vs {money(numericValue(conflict.incomingValue))}</p>)}
            </div>
          </div>
        ) : null}
        {details.notes ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><p className="font-black">Extraction notes</p><p className="mt-1 whitespace-pre-wrap">{details.notes}</p></div> : null}
      </div>
    </div>
  );
}

function blankLoanForm() {
  return {
    facilityType: 'term_loan',
    status: 'active',
    loanName: '',
    lenderName: '',
    originalAmount: '',
    currentBalance: '',
    interestRate: '',
    paymentAmount: '',
    paymentFrequency: 'monthly',
    openedOn: '',
    maturityDate: '',
    collateral: '',
    notes: '',
  };
}

const financialRows = [
  ['revenue', 'Revenue'],
  ['costOfGoodsSold', 'Cost of goods sold'],
  ['operatingExpenses', 'Operating expenses (excl. D&A, interest, taxes, one-time)'],
  ['otherIncome', 'Other income'],
  ['interestIncome', 'Interest income'],
  ['nonRecurringIncome', 'Non-recurring income'],
  ['nonRecurringExpenses', 'Non-recurring expenses'],
  ['taxes', 'Income taxes'],
  ['rentExpense', 'Rent expense'],
  ['payrollExpense', 'Payroll expense'],
  ['depreciation', 'Depreciation'],
  ['amortization', 'Amortization'],
  ['interestExpense', 'Interest expense'],
  ['ownerCompensation', 'Owner compensation'],
  ['netIncome', 'Net income'],
  ['annualDebtService', 'Annual debt service'],
] as const;

type FinancialDraft = Record<string, Record<string, string>>;

function periodKey(kind: string, year: number) {
  return `${kind}:${year}`;
}

export function PartnerClientWorkspace({
  organizationId,
  organizationReadOnly,
  client,
  settings: initialSettings,
  initialLoans,
  initialFinancialPeriods,
  initialInsights,
  requirements,
  documentRequests,
  metrics,
  loanRequest,
  initialCoverLetterVersions,
  packageConsistencyChecks,
  packageConsistencyHasInputs,
  missingEvidence,
  readinessSnapshots,
}: {
  organizationId: string;
  organizationReadOnly: boolean;
  client: AnyRow;
  settings: WorkspaceSettings;
  initialLoans: PartnerClientLoan[];
  initialFinancialPeriods: AnyRow[];
  initialInsights: AnyRow[];
  requirements: AnyRow[];
  documentRequests: AnyRow[];
  metrics: Metrics;
  loanRequest: AnyRow | null;
  initialCoverLetterVersions: CoverLetterVersion[];
  packageConsistencyChecks: PackageConsistencyCheck[];
  packageConsistencyHasInputs: boolean;
  missingEvidence: EvidenceGap[];
  readinessSnapshots: AnyRow[];
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [settings, setSettings] = useState<WorkspaceSettings>(initialSettings ?? defaultWorkspaceSettings());
  const [loans, setLoans] = useState(initialLoans);
  const [financialPeriods, setFinancialPeriods] = useState(initialFinancialPeriods);
  const [insights, setInsights] = useState(initialInsights);
  const [currentLoanRequest, setCurrentLoanRequest] = useState<AnyRow | null>(loanRequest);
  const [coverLetterVersions, setCoverLetterVersions] = useState<CoverLetterVersion[]>(initialCoverLetterVersions ?? []);
  const [coverLetterReviewNotes, setCoverLetterReviewNotes] = useState('');
  const [assistedLoanForm, setAssistedLoanForm] = useState({
    businessName: String(loanRequest?.business_name ?? client.business_name ?? ''),
    loanPurpose: String(loanRequest?.loan_purpose ?? ''),
    loanAmount: loanRequest?.loan_amount == null ? '' : String(loanRequest.loan_amount),
    annualRevenue: loanRequest?.annual_revenue == null ? '' : String(loanRequest.annual_revenue),
    yearsInBusiness: loanRequest?.years_in_business == null ? '' : String(loanRequest.years_in_business),
    strengths: String(loanRequest?.strengths ?? ''),
    businessDescription: String(loanRequest?.business_description ?? ''),
  });
  const [loanForm, setLoanForm] = useState(blankLoanForm());
  const [showLoanForm, setShowLoanForm] = useState(false);
  const [showFinancialModal, setShowFinancialModal] = useState(false);
  const [expandedExtractionKey, setExpandedExtractionKey] = useState<string | null>(null);
  const [overwriteManualPeriods, setOverwriteManualPeriods] = useState(false);
  const [financialDraft, setFinancialDraft] = useState<FinancialDraft>({});
  const [copilotQuestion, setCopilotQuestion] = useState('What should I focus on for this client this week?');
  const [copilotAnswer, setCopilotAnswer] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clientName = text(client.business_name, text(client.full_name, text(client.email, 'Client')));
  const periodPlan = useMemo(() => buildFinancialPeriodPlan(settings.financialPeriodConfig), [settings.financialPeriodConfig]);
  const coverLetterReview = useMemo(() => deriveCoverLetterReviewSummary(coverLetterVersions), [coverLetterVersions]);
  const readinessTrend = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const priorSnapshot = readinessSnapshots.find((snapshot) => typeof snapshot.snapshotDate === 'string' && snapshot.snapshotDate < today && numericValue(snapshot.score) != null)
      ?? readinessSnapshots.find((snapshot) => numericValue(snapshot.score) != null)
      ?? null;
    const priorScore = numericValue(priorSnapshot?.score);
    return priorScore == null ? null : {
      delta: metrics.readiness.score - priorScore,
      snapshotDate: typeof priorSnapshot?.snapshotDate === 'string' ? priorSnapshot.snapshotDate : null,
    };
  }, [metrics.readiness.score, readinessSnapshots]);
  const activeLoans = loans.filter((loan) => ['active', 'watch', 'approved', 'closing', 'renewed'].includes(loan.status));
  const pipelineLoans = loans.filter((loan) => ['proposed', 'application', 'underwriting'].includes(loan.status));
  const historicalLoans = loans.filter((loan) => !activeLoans.includes(loan) && !pipelineLoans.includes(loan));

  const api = async (path: string, init: RequestInit = {}) => {
    const response = await partnerAuthedFetch(path, init);
    if (!response.ok) throw await readApiError(response, 'Partner workspace request failed');
    return response.json().catch(() => ({}));
  };

  const saveSettings = async (patch: Partial<WorkspaceSettings>) => {
    setBusy('settings');
    setError(null);
    try {
      const body: Record<string, unknown> = { organizationId, ...patch };
      const json = await api(`/api/partner/clients/${client.id}/workspace`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      if (json.settings) setSettings(json.settings as WorkspaceSettings);
      setNotice('Workspace settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setBusy(null);
    }
  };

  const reviewCoverLetter = async (action: 'approve' | 'request_changes') => {
    if (action === 'request_changes' && !coverLetterReviewNotes.trim()) {
      setError('Add review notes so the borrower knows what to change.');
      return;
    }

    setBusy('cover-letter-review');
    setError(null);
    setNotice(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/cover-letter-review`, {
        method: 'POST',
        body: JSON.stringify({
          organizationId,
          action,
          reviewNotes: coverLetterReviewNotes.trim() || null,
        }),
      });
      const reviewedVersion = json.coverLetterVersion as CoverLetterVersion | undefined;
      if (reviewedVersion?.id) {
        setCoverLetterVersions((current) => [reviewedVersion, ...current.filter((version) => version.id !== reviewedVersion.id)]
          .sort((left, right) => right.versionNumber - left.versionNumber));
      }
      if (typeof json.coverLetterStatus === 'string') {
        setCurrentLoanRequest((current) => current ? { ...current, cover_letter_status: json.coverLetterStatus } : current);
      }
      setCoverLetterReviewNotes('');
      setNotice(action === 'approve' ? 'Cover letter approved and saved as the package-ready PDF.' : 'Cover letter returned to the borrower with review notes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review cover letter');
    } finally {
      setBusy(null);
    }
  };

  const createLoan = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('loan');
    setError(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/loans`, {
        method: 'POST',
        body: JSON.stringify({
          organizationId,
          facilityType: loanForm.facilityType,
          status: loanForm.status,
          loanName: loanForm.loanName || null,
          lenderName: loanForm.lenderName || null,
          originalAmount: loanForm.originalAmount || null,
          currentBalance: loanForm.currentBalance || null,
          interestRate: loanForm.interestRate || null,
          paymentAmount: loanForm.paymentAmount || null,
          paymentFrequency: loanForm.paymentFrequency,
          openedOn: loanForm.openedOn || null,
          maturityDate: loanForm.maturityDate || null,
          collateral: loanForm.collateral || null,
          notes: loanForm.notes || null,
        }),
      });
      if (json.loan) {
        const row = json.loan as AnyRow;
        setLoans((current) => [{
          id: String(row.id),
          clientAccountId: String(row.client_account_id),
          facilityType: String(row.facility_type) as PartnerClientLoan['facilityType'],
          status: String(row.status) as PartnerClientLoan['status'],
          loanName: row.loan_name as string | null,
          lenderName: row.lender_name as string | null,
          originalAmount: row.original_amount == null ? null : Number(row.original_amount),
          currentBalance: row.current_balance == null ? null : Number(row.current_balance),
          interestRate: row.interest_rate == null ? null : Number(row.interest_rate),
          paymentAmount: row.payment_amount == null ? null : Number(row.payment_amount),
          paymentFrequency: String(row.payment_frequency ?? 'monthly'),
          openedOn: row.opened_on as string | null,
          maturityDate: row.maturity_date as string | null,
          closedOn: row.closed_on as string | null,
          collateral: row.collateral as string | null,
          guarantors: row.guarantors as string | null,
          covenants: row.covenants as string | null,
          notes: row.notes as string | null,
          externalReference: row.external_reference as string | null,
        }, ...current]);
      }
      setLoanForm(blankLoanForm());
      setShowLoanForm(false);
      setNotice('Loan facility added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add loan');
    } finally {
      setBusy(null);
    }
  };

  const updateLoanStatus = async (loanId: string, status: string) => {
    setBusy(`loan-${loanId}`);
    setError(null);
    try {
      await api(`/api/partner/clients/${client.id}/loans/${loanId}`, {
        method: 'PATCH',
        body: JSON.stringify({ organizationId, status }),
      });
      setLoans((current) => current.map((loan) => loan.id === loanId ? { ...loan, status: status as PartnerClientLoan['status'] } : loan));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update loan');
    } finally {
      setBusy(null);
    }
  };

  const deleteLoan = async (loanId: string) => {
    if (!window.confirm('Remove this facility from the portfolio record?')) return;
    setBusy(`loan-${loanId}`);
    setError(null);
    try {
      await api(`/api/partner/clients/${client.id}/loans/${loanId}?organizationId=${organizationId}`, { method: 'DELETE' });
      setLoans((current) => current.filter((loan) => loan.id !== loanId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove loan');
    } finally {
      setBusy(null);
    }
  };

  const openFinancialModal = () => {
    const draft: FinancialDraft = {};
    for (const period of periodPlan) {
      const key = periodKey(period.periodKind, period.periodYear);
      const existing = financialPeriods.find((row) => String(row.periodKind ?? row.period_kind) === period.periodKind && Number(row.periodYear ?? row.period_year) === period.periodYear);
      draft[key] = {};
      for (const [field] of financialRows) {
        const snake = field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
        const value = existing?.[field] ?? existing?.[snake];
        draft[key][field] = value == null ? '' : String(value);
      }
    }
    setFinancialDraft(draft);
    setShowFinancialModal(true);
  };

  const openSourceDocument = async (documentId: string) => {
    setBusy(`source-${documentId}`);
    setError(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/documents/${documentId}?organizationId=${organizationId}`);
      if (json.signedUrl) window.open(String(json.signedUrl), '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open source document');
    } finally {
      setBusy(null);
    }
  };

  const runAiExtraction = async () => {
    setBusy('extract');
    setError(null);
    setNotice(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/financials/extract`, {
        method: 'POST',
        body: JSON.stringify({ organizationId, limit: 4, overwriteManual: overwriteManualPeriods }),
      });
      const extractedCount = Array.isArray(json.extracted) ? json.extracted.length : 0;
      const extractionErrors = Array.isArray(json.errors) ? json.errors.filter(Boolean) : [];
      const refreshed = await api(`/api/partner/clients/${client.id}/financials?organizationId=${organizationId}`);
      setFinancialPeriods((refreshed.periods ?? []) as AnyRow[]);
      setNotice(extractedCount > 0 ? `AI extraction completed for ${extractedCount} document${extractedCount === 1 ? '' : 's'}. Review values before relying on them.` : 'AI extraction finished, but no periods were saved.');
      if (extractionErrors.length) setError(extractionErrors.join(' '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI extraction failed');
    } finally {
      setBusy(null);
    }
  };

  const reviewExtraction = async (row: AnyRow, action: 'approve' | 'needs_review') => {
    setBusy(`review-${String(row.periodKind)}-${String(row.periodYear)}`);
    setError(null);
    setNotice(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/financials/review`, {
        method: 'POST',
        body: JSON.stringify({
          organizationId,
          periodKind: row.periodKind,
          periodYear: Number(row.periodYear),
          action,
        }),
      });
      setFinancialPeriods((json.periods ?? []) as AnyRow[]);
      setNotice(action === 'approve' ? 'Extraction approved and review warnings resolved for that period.' : 'Extraction flagged for additional review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update extraction review');
    } finally {
      setBusy(null);
    }
  };

  const saveFinancials = async () => {
    setBusy('financials');
    setError(null);
    try {
      const periods = periodPlan.map((period) => {
        const values = financialDraft[periodKey(period.periodKind, period.periodYear)] ?? {};
        const numberValue = (field: string) => values[field]?.trim() ? Number(values[field]) : null;
        return {
          periodKind: period.periodKind,
          periodYear: period.periodYear,
          revenue: numberValue('revenue'),
          costOfGoodsSold: numberValue('costOfGoodsSold'),
          operatingExpenses: numberValue('operatingExpenses'),
          otherIncome: numberValue('otherIncome'),
          interestIncome: numberValue('interestIncome'),
          nonRecurringIncome: numberValue('nonRecurringIncome'),
          nonRecurringExpenses: numberValue('nonRecurringExpenses'),
          taxes: numberValue('taxes'),
          rentExpense: numberValue('rentExpense'),
          payrollExpense: numberValue('payrollExpense'),
          depreciation: numberValue('depreciation'),
          amortization: numberValue('amortization'),
          interestExpense: numberValue('interestExpense'),
          ownerCompensation: numberValue('ownerCompensation'),
          netIncome: numberValue('netIncome'),
          annualDebtService: numberValue('annualDebtService'),
        };
      });
      const json = await api(`/api/partner/clients/${client.id}/financials`, {
        method: 'PUT',
        body: JSON.stringify({ organizationId, periods }),
      });
      setFinancialPeriods((json.periods ?? []) as AnyRow[]);
      setShowFinancialModal(false);
      setNotice('Financial periods saved. EBITDA and DSCR were recalculated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save financials');
    } finally {
      setBusy(null);
    }
  };

  const saveAssistedLoanRequest = async () => {
    setBusy('assisted-loan');
    setError(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/loan-request`, {
        method: 'PATCH',
        body: JSON.stringify({
          organizationId,
          businessName: assistedLoanForm.businessName || null,
          loanPurpose: assistedLoanForm.loanPurpose || null,
          loanAmount: assistedLoanForm.loanAmount || null,
          annualRevenue: assistedLoanForm.annualRevenue || null,
          yearsInBusiness: assistedLoanForm.yearsInBusiness || null,
          strengths: assistedLoanForm.strengths || null,
          businessDescription: assistedLoanForm.businessDescription || null,
        }),
      });
      if (json.loanRequest) setCurrentLoanRequest(json.loanRequest as AnyRow);
      setNotice('Partner-assisted loan request details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save assisted loan request');
    } finally {
      setBusy(null);
    }
  };

  const askCopilot = async () => {
    setBusy('copilot');
    setError(null);
    try {
      const json = await api(`/api/partner/clients/${client.id}/assistant`, {
        method: 'POST',
        body: JSON.stringify({ organizationId, question: copilotQuestion, refreshInsights: true }),
      });
      setCopilotAnswer(String(json.message ?? ''));
      setInsights((json.insights ?? []) as AnyRow[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Copilot could not respond');
    } finally {
      setBusy(null);
    }
  };

  const updateOverride = (requirementKey: string, patch: Record<string, unknown>) => {
    setSettings((current) => ({
      ...current,
      documentRequirementOverrides: {
        ...current.documentRequirementOverrides,
        [requirementKey]: {
          ...(current.documentRequirementOverrides[requirementKey] ?? {}),
          ...patch,
        },
      },
    }));
  };

  const inputClass = 'h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
  const labelClass = 'block text-xs font-bold uppercase tracking-wide text-slate-500';

  return (
    <div className="mt-4">
      <section className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm">
        <div className="bg-[linear-gradient(135deg,#0f172a,#1d4ed8)] px-5 py-6 text-white sm:px-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-200">Client workspace</p>
              <h1 className="mt-1 text-3xl font-black tracking-tight">{clientName}</h1>
              <p className="mt-1 text-sm text-blue-100">
                {text(client.full_name, 'No contact name')} · {text(client.email)} · {text(client.service_level, 'none')} access
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/customer-dashboard?clientId=${client.id}`} className="rounded-xl bg-white/12 px-4 py-2 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20">
                Preview borrower portal
              </Link>
              {loanRequest?.id ? (
                <Link href="/loan-packaging" className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-blue-800 transition hover:bg-blue-50">
                  Open packaging workspace
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6">
          <div className="rounded-2xl bg-blue-50 p-4"><p className="text-xs font-bold text-blue-700">File readiness</p><p className="mt-1 text-2xl font-black text-blue-950">{metrics.readiness.score}</p><p className="text-xs font-bold text-blue-800">{metrics.readiness.label}</p></div>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-500">Active exposure</p><p className="mt-1 text-2xl font-black">{money(metrics.loanMetrics.totalExposure)}</p></div>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-500">DSCR</p><p className="mt-1 text-2xl font-black">{dscr(metrics.dscr)}</p></div>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-500">Evidence waiting</p><p className="mt-1 text-2xl font-black">{metrics.waitingCount}</p></div>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-500">Needs review</p><p className="mt-1 text-2xl font-black">{metrics.submittedCount}</p></div>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-500">Pipeline loans</p><p className="mt-1 text-2xl font-black">{metrics.loanMetrics.pipelineLoanCount}</p></div>
        </div>
      </section>

      {organizationReadOnly ? <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">This organization is currently read-only because billing is not active.</div> : null}
      {error ? <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div> : null}
      {notice ? <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</div> : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="h-fit rounded-3xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-4">
          <div className="flex overflow-x-auto lg:block">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" onClick={() => setActiveTab(key)} className={`flex min-w-max items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-bold transition lg:w-full ${activeTab === key ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'}`}>
                {label}<ChevronRight className="h-4 w-4" />
              </button>
            ))}
          </div>
        </aside>

        <section className="min-w-0">
          {activeTab === 'overview' ? (
            <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-xl font-black">Operating snapshot</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs font-bold text-slate-500">Active facilities</p><p className="mt-1 text-lg font-black">{metrics.loanMetrics.activeLoanCount}</p><p className="text-sm text-slate-500">{metrics.loanMetrics.watchCount} on watch · {metrics.loanMetrics.maturingSoonCount} maturing soon</p></div>
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs font-bold text-slate-500">Weighted average rate</p><p className="mt-1 text-lg font-black">{pct(metrics.loanMetrics.weightedAverageRate)}</p><p className="text-sm text-slate-500">Across active recorded balances</p></div>
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs font-bold text-slate-500">Loan request</p><p className="mt-1 text-lg font-black">{text(currentLoanRequest?.status, 'Not started')}</p><p className="text-sm text-slate-500">{text(currentLoanRequest?.loan_purpose, 'Purpose not set')} · {money(numericValue(currentLoanRequest?.loan_amount))}</p></div>
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs font-bold text-slate-500">Cover letter</p><p className="mt-1 text-lg font-black">{coverLetterReview.latest ? coverLetterReviewStatusLabel(coverLetterReview.latest.reviewStatus) : text(currentLoanRequest?.cover_letter_status)}</p><p className="text-sm text-slate-500">{settings.coverLetterEnabled ? (settings.coverLetterReviewRequired ? 'Partner review required' : 'Enabled for borrower workspace') : 'Disabled'}</p></div>
                </div>
                <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><h3 className="font-black">Partner-assisted loan request</h3><p className="mt-1 text-xs text-slate-600">Prefill the borrower’s packaging and cover-letter source data without making them start from a blank form.</p></div>
                    <button type="button" disabled={organizationReadOnly || !settings.partnerCanAssistTemplates || busy === 'assisted-loan'} onClick={() => void saveAssistedLoanRequest()} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === 'assisted-loan' ? 'Saving…' : 'Save assisted inputs'}</button>
                  </div>
                  {!settings.partnerCanAssistTemplates ? <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Partner-assisted borrower data entry is disabled in Templates &amp; Access for this workspace.</p> : null}
                  <fieldset disabled={organizationReadOnly || !settings.partnerCanAssistTemplates} className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    <label><span className={labelClass}>Business name</span><input className={inputClass} value={assistedLoanForm.businessName} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, businessName: e.target.value })} /></label>
                    <label><span className={labelClass}>Loan purpose</span><input className={inputClass} value={assistedLoanForm.loanPurpose} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, loanPurpose: e.target.value })} placeholder="Working capital, acquisition, refinance…" /></label>
                    <label><span className={labelClass}>Requested amount</span><input className={inputClass} inputMode="decimal" value={assistedLoanForm.loanAmount} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, loanAmount: e.target.value })} /></label>
                    <label><span className={labelClass}>Annual revenue</span><input className={inputClass} inputMode="decimal" value={assistedLoanForm.annualRevenue} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, annualRevenue: e.target.value })} /></label>
                    <label><span className={labelClass}>Years in business</span><input className={inputClass} inputMode="decimal" value={assistedLoanForm.yearsInBusiness} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, yearsInBusiness: e.target.value })} /></label>
                    <label><span className={labelClass}>Key strengths</span><input className={inputClass} value={assistedLoanForm.strengths} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, strengths: e.target.value })} /></label>
                    <label className="md:col-span-2 xl:col-span-3"><span className={labelClass}>Business description</span><textarea rows={3} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" value={assistedLoanForm.businessDescription} onChange={(e) => setAssistedLoanForm({ ...assistedLoanForm, businessDescription: e.target.value })} /></label>
                  </fieldset>
                </div>
                <h3 className="mt-6 font-black">Open document workflow</h3>
                <div className="mt-3 space-y-2">
                  {documentRequests.slice(0, 6).map((request) => (
                    <div key={String(request.id)} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                      <div><p className="font-bold">{text(request.title)}</p><p className="text-xs text-slate-500">Due {date(typeof request.due_date === 'string' ? request.due_date : null)} · {text(request.priority)} priority</p></div>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-700 shadow-sm">{text(request.status)}</span>
                    </div>
                  ))}
                  {documentRequests.length === 0 ? <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">No active document requests yet.</p> : null}
                </div>
              </div>
              <div className="space-y-5">
                <div className={`rounded-3xl border p-5 shadow-sm ${coverLetterReview.isPendingPartnerReview ? 'border-blue-200 bg-blue-50/70' : 'border-slate-200 bg-white'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div><h2 className="text-xl font-black">Cover letter review</h2><p className="mt-1 text-sm text-slate-600">Versioned lender narrative approval before packaging.</p></div>
                    {coverLetterReview.latest ? <span className={`rounded-full px-3 py-1 text-xs font-black ${coverLetterReview.latest.reviewStatus === 'approved' ? 'bg-emerald-100 text-emerald-800' : coverLetterReview.latest.reviewStatus === 'in_review' ? 'bg-blue-100 text-blue-800' : coverLetterReview.latest.reviewStatus === 'changes_requested' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>{coverLetterReviewStatusLabel(coverLetterReview.latest.reviewStatus)}</span> : null}
                  </div>
                  {!currentLoanRequest?.id ? <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">No active loan packaging request yet.</p> : null}
                  {currentLoanRequest?.id && !coverLetterReview.latest ? <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">No cover-letter version has been created yet.</p> : null}
                  {coverLetterReview.latest ? (
                    <div className="mt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-500"><span>Version {coverLetterReview.latest.versionNumber} · created {date(coverLetterReview.latest.createdAt)}</span><span>{coverLetterReview.latest.submittedAt ? `Submitted ${date(coverLetterReview.latest.submittedAt)}` : 'Not submitted'}</span></div>
                      <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 font-sans text-xs leading-5 text-slate-700">{coverLetterReview.latest.content}</pre>
                      {coverLetterReview.latest.reviewNotes && coverLetterReview.latest.reviewStatus !== 'in_review' ? <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs leading-5 text-amber-900"><p className="font-black">Latest review notes</p><p className="mt-1 whitespace-pre-wrap">{coverLetterReview.latest.reviewNotes}</p></div> : null}
                      {coverLetterReview.latest.reviewStatus === 'in_review' ? (
                        <div className="mt-4 space-y-3">
                          <label className="block"><span className="text-xs font-bold uppercase tracking-wide text-slate-500">Review notes</span><textarea rows={3} value={coverLetterReviewNotes} disabled={organizationReadOnly || busy === 'cover-letter-review'} onChange={(event) => setCoverLetterReviewNotes(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Required when requesting changes; optional when approving." /></label>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={organizationReadOnly || busy === 'cover-letter-review'} onClick={() => void reviewCoverLetter('approve')} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === 'cover-letter-review' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Approve & save PDF</button>
                            <button type="button" disabled={organizationReadOnly || busy === 'cover-letter-review' || !coverLetterReviewNotes.trim()} onClick={() => void reviewCoverLetter('request_changes')} className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-800 disabled:opacity-50">Request changes</button>
                          </div>
                        </div>
                      ) : null}
                      {coverLetterVersions.length > 1 ? (
                        <details className="mt-4 rounded-2xl bg-slate-50 p-3 text-sm">
                          <summary className="cursor-pointer font-bold text-slate-700">Prior versions ({coverLetterVersions.length - 1})</summary>
                          <div className="mt-3 space-y-2">
                            {coverLetterVersions.slice(1, 4).map((version) => (
                              <details key={version.id} className="rounded-xl bg-white px-3 py-2 shadow-sm">
                                <summary className="cursor-pointer text-xs font-bold text-slate-700">Version {version.versionNumber} · {coverLetterReviewStatusLabel(version.reviewStatus)} · {date(version.createdAt)}</summary>
                                {version.reviewNotes ? <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs leading-5 text-amber-900">{version.reviewNotes}</p> : null}
                                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs leading-5 text-slate-700">{version.content}</pre>
                              </details>
                            ))}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div><h2 className="text-xl font-black">File readiness</h2><p className="mt-1 text-sm text-slate-600">Evidence completeness, financial coverage, workflow health, and engagement.</p></div>
                    <div className="text-right"><p className="text-3xl font-black">{metrics.readiness.score}</p><p className="text-xs font-bold text-blue-800">{metrics.readiness.label}</p></div>
                  </div>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${metrics.readiness.score >= 85 ? 'bg-emerald-600' : metrics.readiness.score >= 65 ? 'bg-blue-600' : metrics.readiness.score >= 40 ? 'bg-amber-500' : 'bg-slate-400'}`} style={{ width: `${metrics.readiness.score}%` }} /></div>
                  {readinessTrend ? <p className={`mt-2 text-xs font-black ${readinessTrend.delta > 0 ? 'text-emerald-700' : readinessTrend.delta < 0 ? 'text-rose-700' : 'text-slate-500'}`}>{readinessTrend.delta > 0 ? '+' : ''}{readinessTrend.delta} pts vs prior daily snapshot{readinessTrend.snapshotDate ? ` (${readinessTrend.snapshotDate})` : ''}</p> : <p className="mt-2 text-xs font-semibold text-slate-500">Daily readiness snapshots will appear here after the first scheduled capture.</p>}
                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-xl bg-slate-50 p-3"><p className="font-bold text-slate-500">Evidence</p><p className="mt-1 text-lg font-black">{metrics.readiness.componentMaxScores.evidenceCompleteness ? `${metrics.readiness.componentScores.evidenceCompleteness}/${metrics.readiness.componentMaxScores.evidenceCompleteness}` : 'N/A'}</p></div>
                    <div className="rounded-xl bg-slate-50 p-3"><p className="font-bold text-slate-500">Financials</p><p className="mt-1 text-lg font-black">{metrics.readiness.componentMaxScores.financialCoverage ? `${metrics.readiness.componentScores.financialCoverage}/${metrics.readiness.componentMaxScores.financialCoverage}` : 'N/A'}</p></div>
                    <div className="rounded-xl bg-slate-50 p-3"><p className="font-bold text-slate-500">Workflow</p><p className="mt-1 text-lg font-black">{metrics.readiness.componentScores.workflowHealth}/{metrics.readiness.componentMaxScores.workflowHealth}</p></div>
                    <div className="rounded-xl bg-slate-50 p-3"><p className="font-bold text-slate-500">Engagement</p><p className="mt-1 text-lg font-black">{metrics.readiness.componentScores.engagement}/{metrics.readiness.componentMaxScores.engagement}</p></div>
                  </div>
                  {metrics.readiness.blockers.length ? <div className="mt-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Primary blockers</p><ul className="mt-2 space-y-1.5 text-sm text-slate-700">{metrics.readiness.blockers.slice(0, 4).map((blocker) => <li key={blocker} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />{blocker}</li>)}</ul></div> : null}
                  <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold leading-5 text-slate-600">Operational file-readiness heuristic only. It does not represent a credit decision, approval likelihood, or lender requirement.</p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-black">Missing evidence</h2><p className="mt-1 text-sm text-slate-600">Concrete gaps blocking a lender-ready file.</p></div><span className={`rounded-full px-3 py-1 text-xs font-black ${missingEvidence.some((gap) => gap.severity === 'urgent') ? 'bg-rose-100 text-rose-800' : missingEvidence.length ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{missingEvidence.length ? `${missingEvidence.length} open` : 'Clear'}</span></div>
                  <div className="mt-4 space-y-3">{missingEvidence.slice(0, 6).map((gap) => <div key={gap.id} className={`rounded-2xl border p-3.5 ${gap.severity === 'urgent' ? 'border-rose-200 bg-rose-50' : gap.severity === 'warning' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}><p className="text-sm font-bold text-slate-950">{gap.title}</p><p className="mt-1 text-sm leading-5 text-slate-700">{gap.recommendation}</p></div>)}{missingEvidence.length === 0 ? <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">No missing evidence detected from the current workflow state.</p> : null}</div>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div><h2 className="text-xl font-black">Package consistency</h2><p className="mt-1 text-sm text-slate-600">Cross-checks between the loan request, cover letter, cash-flow analysis, and structured financials.</p></div>
                    <span className={`rounded-full px-3 py-1 text-xs font-black ${packageConsistencyChecks.some((check) => check.severity === 'urgent') ? 'bg-rose-100 text-rose-800' : packageConsistencyChecks.length ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{packageConsistencyChecks.length ? `${packageConsistencyChecks.length} issue${packageConsistencyChecks.length === 1 ? '' : 's'}` : packageConsistencyHasInputs ? 'No issues' : 'Not enough data'}</span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {packageConsistencyChecks.slice(0, 5).map((check) => (
                      <div key={check.id} className={`rounded-2xl border p-4 ${check.severity === 'urgent' ? 'border-rose-200 bg-rose-50' : check.severity === 'warning' ? 'border-amber-200 bg-amber-50' : 'border-blue-200 bg-blue-50'}`}>
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-bold text-slate-950">{check.title}</p>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black uppercase tracking-wide ${check.severity === 'urgent' ? 'bg-rose-100 text-rose-800' : check.severity === 'warning' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>{check.severity}</span>
                        </div>
                        <p className="mt-1 text-sm leading-6 text-slate-700">{check.body}</p>
                        <p className="mt-2 text-sm font-semibold leading-6 text-slate-900">{check.recommendation}</p>
                      </div>
                    ))}
                    {packageConsistencyChecks.length === 0 && packageConsistencyHasInputs ? <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold leading-6 text-emerald-900">No material inconsistencies detected across the saved package artifacts.</p> : null}
                    {packageConsistencyChecks.length === 0 && !packageConsistencyHasInputs ? <p className="rounded-2xl bg-slate-50 p-4 text-sm font-semibold leading-6 text-slate-600">Consistency checks will appear once a loan request, cash-flow analysis, or structured financial period is saved.</p> : null}
                  </div>
                  <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold leading-5 text-slate-600">Deterministic consistency checks only. Differences may be legitimate projections, period mismatches, or stale drafts; verify source documents before treating them as errors.</p>
                </div>
                <div className="rounded-3xl border border-blue-100 bg-blue-50/60 p-5 shadow-sm">
                  <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-blue-700" /><h2 className="text-xl font-black">Priority intelligence</h2></div>
                  <div className="mt-4 space-y-3">
                    {insights.slice(0, 5).map((insight) => (
                      <div key={String(insight.id)} className="rounded-2xl bg-white p-4 shadow-sm">
                        <p className="font-bold text-slate-950">{text(insight.title)}</p>
                        <p className="mt-1 text-sm leading-6 text-slate-600">{text(insight.body)}</p>
                        {insight.recommendation ? <p className="mt-2 text-sm font-semibold text-blue-800">{text(insight.recommendation)}</p> : null}
                      </div>
                    ))}
                    {insights.length === 0 ? <p className="rounded-2xl bg-white p-4 text-sm text-slate-600">No active insights yet. Ask Copilot for a weekly focus review to refresh rule-based recommendations.</p> : null}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === 'loans' ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-xl font-black">Loans & facilities</h2><p className="mt-1 text-sm text-slate-600">Track current loans, lines of credit, maturities, pipeline, and prior history.</p></div>
                <button type="button" disabled={organizationReadOnly} onClick={() => setShowLoanForm((open) => !open)} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Plus className="h-4 w-4" /> Add facility</button>
              </div>

              {showLoanForm ? (
                <form onSubmit={createLoan} className="mt-5 grid gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 md:grid-cols-4">
                  <label><span className={labelClass}>Type</span><select className={inputClass} value={loanForm.facilityType} onChange={(e) => setLoanForm({ ...loanForm, facilityType: e.target.value })}>{['term_loan','line_of_credit','sba_7a','sba_504','equipment','commercial_real_estate','business_acquisition','credit_card','other'].map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select></label>
                  <label><span className={labelClass}>Status</span><select className={inputClass} value={loanForm.status} onChange={(e) => setLoanForm({ ...loanForm, status: e.target.value })}>{['proposed','application','underwriting','approved','closing','active','watch','renewed','paid_off','declined','charged_off'].map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select></label>
                  <label><span className={labelClass}>Loan name</span><input className={inputClass} value={loanForm.loanName} onChange={(e) => setLoanForm({ ...loanForm, loanName: e.target.value })} placeholder="Warehouse refinance" /></label>
                  <label><span className={labelClass}>Lender</span><input className={inputClass} value={loanForm.lenderName} onChange={(e) => setLoanForm({ ...loanForm, lenderName: e.target.value })} /></label>
                  <label><span className={labelClass}>Original amount</span><input className={inputClass} inputMode="decimal" value={loanForm.originalAmount} onChange={(e) => setLoanForm({ ...loanForm, originalAmount: e.target.value })} /></label>
                  <label><span className={labelClass}>Current balance</span><input className={inputClass} inputMode="decimal" value={loanForm.currentBalance} onChange={(e) => setLoanForm({ ...loanForm, currentBalance: e.target.value })} /></label>
                  <label><span className={labelClass}>Rate %</span><input className={inputClass} inputMode="decimal" value={loanForm.interestRate} onChange={(e) => setLoanForm({ ...loanForm, interestRate: e.target.value })} /></label>
                  <label><span className={labelClass}>Payment</span><input className={inputClass} inputMode="decimal" value={loanForm.paymentAmount} onChange={(e) => setLoanForm({ ...loanForm, paymentAmount: e.target.value })} /></label>
                  <label><span className={labelClass}>Opened</span><input type="date" className={inputClass} value={loanForm.openedOn} onChange={(e) => setLoanForm({ ...loanForm, openedOn: e.target.value })} /></label>
                  <label><span className={labelClass}>Maturity</span><input type="date" className={inputClass} value={loanForm.maturityDate} onChange={(e) => setLoanForm({ ...loanForm, maturityDate: e.target.value })} /></label>
                  <label className="md:col-span-2"><span className={labelClass}>Collateral</span><input className={inputClass} value={loanForm.collateral} onChange={(e) => setLoanForm({ ...loanForm, collateral: e.target.value })} /></label>
                  <div className="md:col-span-4"><button disabled={busy === 'loan'} className="rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy === 'loan' ? 'Saving…' : 'Save facility'}</button></div>
                </form>
              ) : null}

              {[['Active / closing', activeLoans], ['Pipeline', pipelineLoans], ['History', historicalLoans]].map(([label, rows]) => (
                <div key={String(label)} className="mt-6">
                  <h3 className="font-black text-slate-900">{String(label)}</h3>
                  <div className="mt-2 overflow-x-auto rounded-2xl border border-slate-200">
                    <table className="w-full min-w-[860px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Facility</th><th className="px-3 py-2">Balance</th><th className="px-3 py-2">Rate</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">Maturity</th><th className="px-3 py-2">Status</th><th className="px-3 py-2" /></tr></thead>
                      <tbody>
                        {(rows as PartnerClientLoan[]).map((loan) => (
                          <tr key={loan.id} className="border-t border-slate-100">
                            <td className="px-3 py-3"><p className="font-bold">{loan.loanName || titleCase(loan.facilityType)}</p><p className="text-xs text-slate-500">{loan.lenderName || 'Lender not set'} · {titleCase(loan.facilityType)}</p></td>
                            <td className="px-3 py-3 font-bold">{money(loan.currentBalance ?? loan.originalAmount)}</td>
                            <td className="px-3 py-3">{pct(loan.interestRate)}</td>
                            <td className="px-3 py-3">{money(loan.paymentAmount)}</td>
                            <td className="px-3 py-3">{date(loan.maturityDate)}</td>
                            <td className="px-3 py-3"><select value={loan.status} disabled={organizationReadOnly || busy === `loan-${loan.id}`} onChange={(e) => void updateLoanStatus(loan.id, e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold">{['proposed','application','underwriting','approved','closing','active','watch','renewed','paid_off','declined','charged_off'].map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</select></td>
                            <td className="px-3 py-3 text-right"><button type="button" disabled={organizationReadOnly} onClick={() => void deleteLoan(loan.id)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button></td>
                          </tr>
                        ))}
                        {(rows as PartnerClientLoan[]).length === 0 ? <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No facilities in this group.</td></tr> : null}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {activeTab === 'financials' ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-xl font-black">Assisted financials</h2><p className="mt-1 text-sm text-slate-600">Enter or verify the financial periods needed for cash-flow analysis. EBITDA, adjusted EBITDA, and DSCR are derived automatically; YTD DSCR uses prorated debt service.</p></div>
                <div className="flex gap-2"><button type="button" disabled={organizationReadOnly || busy === 'extract'} onClick={() => void runAiExtraction()} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === 'extract' ? 'Extracting…' : 'Run AI extraction'}</button><button type="button" disabled={organizationReadOnly} onClick={openFinancialModal} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Open fast entry table</button></div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-slate-50 p-4 text-sm">
                <span className="font-bold">Period configuration:</span>
                <select value={settings.financialPeriodConfig.annualYears} disabled={organizationReadOnly} onChange={(e) => void saveSettings({ financialPeriodConfig: { ...settings.financialPeriodConfig, annualYears: Number(e.target.value) as FinancialPeriodConfig['annualYears'] } })} className="rounded-lg border border-slate-300 px-2 py-1 font-semibold"><option value={1}>1 year</option><option value={2}>2 years</option><option value={3}>3 years</option></select>
                <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={settings.financialPeriodConfig.includeYtd} disabled={organizationReadOnly} onChange={(e) => void saveSettings({ financialPeriodConfig: { ...settings.financialPeriodConfig, includeYtd: e.target.checked } })} /> Include YTD</label>
                <label className="flex items-center gap-2 font-semibold" title="Automatic borrower-upload extraction never overwrites manual periods; this only applies when you intentionally run extraction here."><input type="checkbox" checked={overwriteManualPeriods} disabled={organizationReadOnly} onChange={(e) => setOverwriteManualPeriods(e.target.checked)} /> Allow manual extraction run to replace manual periods</label>
              </div>
              {!settings.aiExtractionEnabled ? <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold leading-5 text-slate-700"><span>AI extraction is opt-in for this client. Enable it before uploaded financial documents are scanned.</span><button type="button" disabled={organizationReadOnly || busy === 'settings'} onClick={() => { if (window.confirm('Confirm that you are authorized to enable AI processing for this client\'s uploaded financial documents. Borrowers will see an in-product disclosure.')) void saveSettings({ aiExtractionEnabled: true }); }} className="rounded-lg bg-slate-950 px-3 py-1.5 font-black text-white disabled:opacity-50">Enable AI extraction</button></div> : null}
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold leading-5 text-amber-900">AI-extracted figures are lender-review aids, not verified accounting data. Always compare them to the source tax return or statement before relying on EBITDA or DSCR.</p>
              <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Period</th><th className="px-3 py-2">Revenue</th><th className="px-3 py-2">Net income</th><th className="px-3 py-2">EBITDA</th><th className="px-3 py-2">Adjusted EBITDA</th><th className="px-3 py-2">Debt service</th><th className="px-3 py-2">DSCR</th><th className="px-3 py-2">Source / confidence</th></tr></thead>
                  <tbody>
                    {periodPlan.map((period) => {
                      const row = financialPeriods.find((candidate) => String(candidate.periodKind) === period.periodKind && Number(candidate.periodYear) === period.periodYear);
                      const reviewStatus = typeof row?.reviewStatus === 'string' ? String(row.reviewStatus) : row?.source === 'ai_extraction' ? 'pending_review' : 'not_required';
                      const consistency = row?.extractionConsistency && typeof row.extractionConsistency === 'object' ? row.extractionConsistency as AnyRow : null;
                      const conflictCount = Array.isArray(consistency?.conflicts) ? consistency.conflicts.length : 0;
                      const reviewBusy = busy === `review-${String(row?.periodKind)}-${String(row?.periodYear)}`;
                      const extractionDetails = row?.source === 'ai_extraction' ? deriveExtractionReviewDetails(row) : null;
                      const extractionKey = `${period.periodKind}:${period.periodYear}`;
                      const extractionExpanded = expandedExtractionKey === extractionKey;
                      return (
                        <Fragment key={period.label}>
                        <tr className="border-t border-slate-100">
                          <td className="px-3 py-3 font-bold">{period.label}</td>
                          <td className="px-3 py-3">{money(numericValue(row?.revenue))}</td>
                          <td className="px-3 py-3">{money(numericValue(row?.netIncome))}</td>
                          <td className="px-3 py-3">{money(numericValue(row?.ebitda))}</td>
                          <td className="px-3 py-3 font-bold">{money(numericValue(row?.adjustedEbitda ?? row?.adjusted_ebitda ?? row?.ebitda))}</td>
                          <td className="px-3 py-3">{money(numericValue(row?.annualDebtService))}</td>
                          <td className="px-3 py-3 font-black">{dscr(numericValue(row?.dscr))}</td>
                          <td className="px-3 py-3 text-xs text-slate-500">
                            <div>{text(row?.source, 'missing')}</div>
                            {row?.source === 'ai_extraction' ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {numericValue(row.confidence) != null ? <span className={`inline-flex rounded-full px-2 py-0.5 font-black ${Number(row.confidence) < 0.75 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{Math.round(Number(row.confidence) * 100)}% confidence</span> : null}
                                <span className={`inline-flex rounded-full px-2 py-0.5 font-black ${reviewStatus === 'approved' ? 'bg-emerald-100 text-emerald-800' : reviewStatus === 'needs_review' || reviewStatus === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>{titleCase(reviewStatus)}</span>
                                {conflictCount > 0 ? <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 font-black text-rose-800">{conflictCount} conflicts</span> : null}
                              </div>
                            ) : null}
                            {row?.sourceDocumentId ? <button type="button" onClick={() => void openSourceDocument(String(row.sourceDocumentId))} className="mt-1 block font-black text-blue-700 underline decoration-blue-300 underline-offset-2">Review source document</button> : null}
                            {extractionDetails ? <button type="button" onClick={() => setExpandedExtractionKey((current) => current === extractionKey ? null : extractionKey)} className="mt-1 block font-black text-blue-700 underline decoration-blue-300 underline-offset-2">{extractionExpanded ? 'Hide extraction detail' : 'Review extraction detail'}</button> : null}
                            {row?.source === 'ai_extraction' && reviewStatus !== 'approved' ? (
                              <div className="mt-2 flex gap-2">
                                <button type="button" disabled={organizationReadOnly || reviewBusy} onClick={() => void reviewExtraction(row, 'approve')} className="rounded-lg bg-emerald-700 px-2 py-1 font-black text-white disabled:opacity-50">{reviewBusy ? 'Saving…' : 'Approve'}</button>
                                <button type="button" disabled={organizationReadOnly || reviewBusy} onClick={() => void reviewExtraction(row, 'needs_review')} className="rounded-lg border border-amber-300 bg-white px-2 py-1 font-black text-amber-800 disabled:opacity-50">Flag</button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                        {extractionExpanded && extractionDetails && row ? (
                          <tr className="border-t border-blue-100 bg-blue-50/40">
                            <td colSpan={8} className="px-4 py-4">
                              <ExtractionDetailPanel details={extractionDetails} row={row} />
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {activeTab === 'documents' ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">Document control</h2><p className="mt-1 text-sm text-slate-600">Choose which standard checklist items are required, optional, or hidden for this client. Custom labels help match your bank’s language.</p></div><button type="button" disabled={organizationReadOnly || busy === 'settings'} onClick={() => void saveSettings({ documentRequirementOverrides: settings.documentRequirementOverrides })} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Save document controls</button></div>
              <div className="mt-4 space-y-3">
                {requirements.map((requirement) => {
                  const key = String(requirement.requirement_key ?? '');
                  const override = settings.documentRequirementOverrides[key] ?? {};
                  const hidden = override.hidden === true;
                  return (
                    <div key={key} className={`rounded-2xl border p-4 ${hidden ? 'border-slate-200 bg-slate-50 opacity-70' : 'border-slate-200 bg-white'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1"><p className="font-bold">{text(requirement.display_name)}</p><p className="mt-1 text-sm text-slate-500">{text(requirement.description, '')}</p></div>
                        <div className="flex flex-wrap gap-4 text-sm font-semibold">
                          <label className="flex items-center gap-2"><input type="checkbox" checked={override.required ?? requirement.required !== false} disabled={organizationReadOnly || hidden} onChange={(e) => updateOverride(key, { required: e.target.checked })} /> Required</label>
                          <label className="flex items-center gap-2"><input type="checkbox" checked={hidden} disabled={organizationReadOnly} onChange={(e) => updateOverride(key, { hidden: e.target.checked })} /> Hidden</label>
                        </div>
                      </div>
                      <div className="mt-3 grid gap-2 md:grid-cols-2">
                        <input className={inputClass} placeholder="Custom label" value={override.displayName ?? ''} disabled={organizationReadOnly} onChange={(e) => updateOverride(key, { displayName: e.target.value })} />
                        <input className={inputClass} placeholder="Custom borrower instructions" value={override.description ?? ''} disabled={organizationReadOnly} onChange={(e) => updateOverride(key, { description: e.target.value })} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {activeTab === 'access' ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-black">Templates & borrower access</h2>
              <p className="mt-1 text-sm text-slate-600">Control what this borrower sees and what your team can assist with.</p>
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {([
                  ['cashFlowRequired', 'Cash-flow analysis required', 'Borrower should complete or have verified cash-flow data.'],
                  ['loanPackagingEnabled', 'Loan packaging workspace', 'Show the document checklist and package workflow.'],
                  ['coverLetterEnabled', 'Cover letter generator', 'Allow the lender narrative/cover letter workflow.'],
                  ['coverLetterReviewRequired', 'Require cover-letter review', 'Borrower must submit the lender letter for partner approval before it becomes package-ready.'],
                  ['borrowerCanUpload', 'Borrower can upload evidence', 'Turn off only when your team is collecting evidence outside the portal.'],
                  ['partnerCanAssistTemplates', 'Banker-assisted template entry', 'Allow your team to pre-fill template/financial data for the borrower.'],
                  ['aiExtractionEnabled', 'AI document extraction', 'Opt in to secure server-side extraction. Uploaded PDF, DOCX, XLSX, CSV, TXT, PNG, or JPEG contents are sent to the configured AI provider with storage disabled, then converted into structured financial periods.'],
                ] as const).map(([key, label, description]) => (
                  <label key={key} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-4">
                    <input type="checkbox" className="mt-1" checked={Boolean(settings[key as keyof WorkspaceSettings])} disabled={organizationReadOnly} onChange={(e) => setSettings((current) => ({ ...current, [key]: e.target.checked }))} />
                    <span><span className="block font-bold">{label}</span><span className="mt-1 block text-sm text-slate-500">{description}</span></span>
                  </label>
                ))}
              </div>
              <h3 className="mt-6 font-black">Enabled templates</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {['balance_sheet','income_statement','personal_debt_summary','personal_financial_statement','business_debt_summary'].map((template) => (
                  <label key={template} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"><input type="checkbox" checked={settings.enabledTemplateTypes.includes(template)} disabled={organizationReadOnly} onChange={(e) => setSettings((current) => ({ ...current, enabledTemplateTypes: e.target.checked ? [...current.enabledTemplateTypes, template] : current.enabledTemplateTypes.filter((item) => item !== template) }))} />{titleCase(template)}</label>
                ))}
              </div>
              <label className="mt-5 block"><span className={labelClass}>Borrower portal message</span><textarea value={settings.portalMessage ?? ''} disabled={organizationReadOnly} onChange={(e) => setSettings((current) => ({ ...current, portalMessage: e.target.value }))} rows={3} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Optional instructions shown to this borrower" /></label>
              <label className="mt-3 block"><span className={labelClass}>Internal banker notes</span><textarea value={settings.internalNotes ?? ''} disabled={organizationReadOnly} onChange={(e) => setSettings((current) => ({ ...current, internalNotes: e.target.value }))} rows={3} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Private notes visible only to your organization" /></label>
              <button type="button" disabled={organizationReadOnly || busy === 'settings'} onClick={() => void saveSettings(settings)} className="mt-4 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy === 'settings' ? 'Saving…' : 'Save access settings'}</button>
            </div>
          ) : null}

          {activeTab === 'copilot' ? (
            <div className="grid gap-5 xl:grid-cols-[.85fr_1.15fr]">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2"><Bot className="h-6 w-6 text-blue-700" /><h2 className="text-xl font-black">Partner Copilot</h2></div>
                <p className="mt-2 text-sm leading-6 text-slate-600">Copilot uses curated structured workspace data, portfolio records, document workflow state, and document metadata, not unrelated client data or raw private file contents.</p>
                <textarea value={copilotQuestion} onChange={(e) => setCopilotQuestion(e.target.value)} rows={5} className="mt-4 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm" />
                <button type="button" onClick={() => void askCopilot()} disabled={busy === 'copilot'} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === 'copilot' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Analyze client</button>
                {copilotAnswer ? <div className="mt-4 whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{copilotAnswer}</div> : null}
              </div>
              <div className="rounded-3xl border border-blue-100 bg-blue-50/60 p-5 shadow-sm">
                <h2 className="text-xl font-black">Active recommendations</h2>
                <div className="mt-4 space-y-3">
                  {insights.map((insight) => <div key={String(insight.id)} className="rounded-2xl bg-white p-4 shadow-sm"><p className="font-bold">{text(insight.title)}</p><p className="mt-1 text-sm text-slate-600">{text(insight.body)}</p><p className="mt-2 text-sm font-semibold text-blue-800">{text(insight.recommendation, '')}</p></div>)}
                  {insights.length === 0 ? <p className="rounded-2xl bg-white p-4 text-sm text-slate-600">No active recommendations yet.</p> : null}
                </div>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {showFinancialModal ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6">
          <div className="mx-auto max-w-6xl rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><div><h2 className="text-xl font-black">Fast financial entry</h2><p className="text-sm text-slate-500">Previous years plus YTD, customized for this client.</p></div><button type="button" onClick={() => setShowFinancialModal(false)} className="rounded-xl p-2 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
            <div className="overflow-x-auto p-5">
              <table className="w-full min-w-[850px] text-sm">
                <thead><tr><th className="sticky left-0 bg-white px-2 py-2 text-left text-xs uppercase text-slate-500">Line item</th>{periodPlan.map((period) => <th key={period.label} className="px-2 py-2 text-left font-black">{period.label}</th>)}</tr></thead>
                <tbody>
                  {financialRows.map(([field, label]) => (
                    <tr key={field} className="border-t border-slate-100"><td className="sticky left-0 bg-white px-2 py-2 font-bold text-slate-700">{label}</td>{periodPlan.map((period) => { const key = periodKey(period.periodKind, period.periodYear); return <td key={key} className="px-2 py-1"><input inputMode="decimal" value={financialDraft[key]?.[field] ?? ''} onChange={(e) => setFinancialDraft((current) => ({ ...current, [key]: { ...(current[key] ?? {}), [field]: e.target.value } }))} className="h-9 w-32 rounded-lg border border-slate-300 px-2 text-right" placeholder="0" /></td>; })}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4"><button type="button" onClick={() => setShowFinancialModal(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold">Cancel</button><button type="button" onClick={() => void saveFinancials()} disabled={busy === 'financials'} className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === 'financials' ? 'Saving…' : 'Save financials'}</button></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
