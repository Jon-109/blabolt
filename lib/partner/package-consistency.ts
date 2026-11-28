import { normalizeFinancialsPayload } from '@/lib/financial/calculations';

export type PackageConsistencySeverity = 'info' | 'warning' | 'urgent';

export type PackageConsistencyCheck = {
  id: string;
  severity: PackageConsistencySeverity;
  title: string;
  body: string;
  recommendation: string;
};

const consistencySeverityRank: Record<PackageConsistencySeverity, number> = { urgent: 0, warning: 1, info: 2 };

export function prioritizePackageConsistencyChecks(checks: PackageConsistencyCheck[]): PackageConsistencyCheck[] {
  return [...checks].sort((left, right) => consistencySeverityRank[left.severity] - consistencySeverityRank[right.severity]);
}

type AnyRow = Record<string, unknown>;

type FinancialPeriodLike = {
  periodKind?: unknown;
  periodYear?: unknown;
  revenue?: unknown;
  reviewStatus?: unknown;
};

export type PackageConsistencyInput = {
  loanAmount?: unknown;
  applicationAnnualRevenue?: unknown;
  coverLetterInputs?: unknown;
  cashFlowAnalysis?: {
    desiredAmount?: unknown;
    financials?: unknown;
    debts?: unknown;
  } | null;
  financialPeriods?: FinancialPeriodLike[];
  portfolioAnnualDebtService?: unknown;
};

function numericValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/[$,\s]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function positiveNumber(value: unknown): number | null {
  const parsed = numericValue(value);
  return parsed != null && parsed > 0 ? parsed : null;
}

function asRecord(value: unknown): AnyRow {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as AnyRow : {};
}

function money(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function amountDifference(left: number, right: number): number {
  return Math.round(Math.abs(left - right) * 100) / 100;
}

function amountsDiffer(left: number, right: number): boolean {
  return amountDifference(left, right) > Math.max(500, Math.max(Math.abs(left), Math.abs(right)) * 0.01);
}

function financialValuesDiffer(left: number, right: number): boolean {
  return amountDifference(left, right) > Math.max(10000, Math.max(Math.abs(left), Math.abs(right)) * 0.1);
}

function differenceSeverity(left: number, right: number, urgentMultiplier: number): PackageConsistencySeverity {
  const base = Math.max(Math.abs(left), Math.abs(right));
  return amountDifference(left, right) > Math.max(2500, base * urgentMultiplier) ? 'urgent' : 'warning';
}

function pushAmountCheck(checks: PackageConsistencyCheck[], args: {
  id: string;
  left: number | null;
  right: number | null;
  title: string;
  leftLabel: string;
  rightLabel: string;
  recommendation: string;
}) {
  if (args.left == null || args.right == null || !amountsDiffer(args.left, args.right)) return;
  checks.push({
    id: args.id,
    severity: differenceSeverity(args.left, args.right, 0.05),
    title: args.title,
    body: `${args.leftLabel} is ${money(args.left)}, while ${args.rightLabel} is ${money(args.right)}.`,
    recommendation: args.recommendation,
  });
}

function pushFinancialCheck(checks: PackageConsistencyCheck[], args: {
  id: string;
  left: number | null;
  right: number | null;
  title: string;
  leftLabel: string;
  rightLabel: string;
  recommendation: string;
}) {
  if (args.left == null || args.right == null || !financialValuesDiffer(args.left, args.right)) return;
  checks.push({
    id: args.id,
    severity: differenceSeverity(args.left, args.right, 0.25),
    title: args.title,
    body: `${args.leftLabel} is ${money(args.left)}, while ${args.rightLabel} is ${money(args.right)}.`,
    recommendation: args.recommendation,
  });
}

function extractUseOfFundsEntries(inputs: AnyRow): Array<{ description: string; amount: number }> {
  if (!Array.isArray(inputs.useOfFundsBreakdown)) return [];
  return inputs.useOfFundsBreakdown.flatMap((entry) => {
    const row = asRecord(entry);
    const amount = positiveNumber(row.amount);
    const description = typeof row.description === 'string' ? row.description.trim() : '';
    return amount != null && description ? [{ description, amount }] : [];
  });
}

function financialInputHasValues(input: unknown): boolean {
  return Object.values(asRecord(input)).some((value) => typeof value === 'string' && value.trim().length > 0);
}

function rawFinancialRecord(financials: unknown): AnyRow {
  if (typeof financials === 'string') {
    try {
      return asRecord(JSON.parse(financials));
    } catch {
      return {};
    }
  }
  return asRecord(financials);
}

function financialYearHasData(input: unknown, summary: unknown): boolean {
  if (financialInputHasValues(input)) return true;
  return Object.values(asRecord(summary)).some((value) => {
    const parsed = numericValue(value);
    return parsed != null && parsed !== 0;
  });
}

function cashFlowAnnualRevenueRows(financials: unknown): Array<{ year: number; revenue: number | null; netIncome: number | null }> {
  const source = rawFinancialRecord(financials);
  const normalized = normalizeFinancialsPayload(financials);
  return [
    { year: 2024, key: 'year2024', payload: normalized.year2024 },
    { year: 2025, key: 'year2025', payload: normalized.year2025 },
  ].flatMap(({ year, key, payload }) => {
    if (!(key in source) || !financialYearHasData(payload.input, payload.summary)) return [];
    return [{
      year,
      revenue: numericValue(payload.summary.revenue),
      netIncome: numericValue(payload.summary.netIncome),
    }];
  });
}

function cashFlowDebtServiceByYear(debts: unknown): Record<string, number> {
  const row = asRecord(debts);
  const annualDebtServices = asRecord(row.annualDebtServices ?? row.annualDebtService);
  return Object.fromEntries(
    Object.entries(annualDebtServices).flatMap(([year, value]) => {
      const parsed = numericValue(value);
      return parsed != null && parsed >= 0 ? [[year, parsed]] : [];
    }),
  );
}

function debtServiceValuesDiffer(left: number, right: number): boolean {
  return amountDifference(left, right) > Math.max(1200, Math.max(Math.abs(left), Math.abs(right)) * 0.1);
}

function cashFlowDebtServiceHasEvidence(debts: unknown, debtServiceByYear: Record<string, number>): boolean {
  const row = asRecord(debts);
  if (Array.isArray(row.entries) && row.entries.length > 0) return true;
  if (Object.values(asRecord(row.noDebtCategories)).some(Boolean)) return true;
  return Object.values(debtServiceByYear).some((value) => value > 0);
}

function annualFinancialPeriods(periods: FinancialPeriodLike[] | undefined): Array<{ year: number; revenue: number | null; reviewStatus: string }> {
  return (periods ?? []).flatMap((period) => {
    const kind = typeof period.periodKind === 'string' ? period.periodKind : 'annual';
    const year = numericValue(period.periodYear);
    const reviewStatus = typeof period.reviewStatus === 'string' ? period.reviewStatus : 'not_required';
    if (kind !== 'annual' || year == null || reviewStatus === 'rejected') return [];
    return [{
      year: Math.trunc(year),
      revenue: numericValue(period.revenue),
      reviewStatus,
    }];
  });
}

export function derivePackageConsistencyChecks(input: PackageConsistencyInput): PackageConsistencyCheck[] {
  const checks: PackageConsistencyCheck[] = [];
  const loanAmount = positiveNumber(input.loanAmount);
  const applicationAnnualRevenue = positiveNumber(input.applicationAnnualRevenue);
  const coverLetterInputs = asRecord(input.coverLetterInputs);
  const cashFlowAnalysis = input.cashFlowAnalysis ?? null;
  const cashFlowDesiredAmount = positiveNumber(cashFlowAnalysis?.desiredAmount);
  const cashFlowYears = cashFlowAnnualRevenueRows(cashFlowAnalysis?.financials);
  const cashFlowDebtService = cashFlowDebtServiceByYear(cashFlowAnalysis?.debts);
  const latestCashFlowYear = [...cashFlowYears].sort((left, right) => right.year - left.year)[0] ?? null;
  const annualPeriods = annualFinancialPeriods(input.financialPeriods);
  const latestPeriod = annualPeriods
    .filter((period) => period.revenue != null)
    .sort((left, right) => right.year - left.year)[0] ?? null;

  const useOfFunds = extractUseOfFundsEntries(coverLetterInputs);
  if (useOfFunds.length > 0 && loanAmount != null) {
    const useOfFundsTotal = useOfFunds.reduce((sum, entry) => sum + entry.amount, 0);
    pushAmountCheck(checks, {
      id: 'use-of-funds-total',
      left: useOfFundsTotal,
      right: loanAmount,
      title: 'Use of funds does not reconcile to the request',
      leftLabel: 'The itemized cover-letter use-of-funds total',
      rightLabel: 'the current loan request amount',
      recommendation: 'Update the use-of-funds breakdown or the requested amount so the sources-and-uses story reconciles before partner or lender review.',
    });
  }

  pushAmountCheck(checks, {
    id: 'cover-letter-loan-amount',
    left: positiveNumber(coverLetterInputs.loanAmount),
    right: loanAmount,
    title: 'Cover letter may use a stale loan amount',
    leftLabel: 'The amount saved in the cover-letter inputs',
    rightLabel: 'the current loan request amount',
    recommendation: 'Regenerate or revise the cover letter after confirming the current request amount.',
  });

  pushAmountCheck(checks, {
    id: 'cash-flow-desired-amount',
    left: cashFlowDesiredAmount,
    right: loanAmount,
    title: 'Cash-flow analysis and loan request amounts differ',
    leftLabel: 'The desired amount in the cash-flow analysis',
    rightLabel: 'the current loan request amount',
    recommendation: 'Confirm which amount is current, then update the analysis or package narrative so lenders see one consistent request.',
  });

  pushFinancialCheck(checks, {
    id: 'cover-letter-annual-revenue',
    left: positiveNumber(coverLetterInputs.annualRevenue),
    right: applicationAnnualRevenue,
    title: 'Cover letter may use stale annual revenue',
    leftLabel: 'Annual revenue saved in the cover-letter inputs',
    rightLabel: 'annual revenue on the loan request',
    recommendation: 'Regenerate or revise the cover letter after confirming the borrower’s current annual-revenue figure.',
  });

  const portfolioAnnualDebtService = numericValue(input.portfolioAnnualDebtService);
  const currentCashFlowDebtServiceYear = cashFlowDebtService['2026YTD'] != null
    ? '2026YTD'
    : latestCashFlowYear != null && cashFlowDebtService[String(latestCashFlowYear.year)] != null
      ? String(latestCashFlowYear.year)
      : null;
  const currentCashFlowDebtService = currentCashFlowDebtServiceYear != null ? cashFlowDebtService[currentCashFlowDebtServiceYear] ?? null : null;
  if (portfolioAnnualDebtService != null && currentCashFlowDebtService != null && cashFlowDebtServiceHasEvidence(cashFlowAnalysis?.debts, cashFlowDebtService) && debtServiceValuesDiffer(portfolioAnnualDebtService, currentCashFlowDebtService)) {
    checks.push({
      id: 'portfolio-cash-flow-debt-service',
      severity: differenceSeverity(portfolioAnnualDebtService, currentCashFlowDebtService, 0.25),
      title: 'Recorded facility payments differ from cash-flow debt service',
      body: `Active facility payments in the partner portfolio annualize to ${money(portfolioAnnualDebtService)}, while the cash-flow analysis uses ${money(currentCashFlowDebtService)}${currentCashFlowDebtServiceYear === '2026YTD' ? ' of annualized current debt service' : ` for ${currentCashFlowDebtServiceYear}`}.`,
      recommendation: 'Reconcile missing or outdated facilities, payment frequencies, and borrower-entered debt before relying on DSCR or coverage calculations.',
    });
  }

  if (latestCashFlowYear?.revenue != null) {
    pushFinancialCheck(checks, {
      id: 'application-cash-flow-revenue',
      left: applicationAnnualRevenue,
      right: latestCashFlowYear.revenue,
      title: 'Application revenue differs from cash-flow analysis',
      leftLabel: 'Annual revenue on the loan request',
      rightLabel: `${latestCashFlowYear.year} revenue in the cash-flow analysis`,
      recommendation: 'Determine whether the application uses a projection, a different period, or a typo; document the explanation or correct one source.',
    });
  }

  if (latestPeriod?.revenue != null) {
    pushFinancialCheck(checks, {
      id: 'application-financial-period-revenue',
      left: applicationAnnualRevenue,
      right: latestPeriod.revenue,
      title: 'Application revenue differs from structured financials',
      leftLabel: 'Annual revenue on the loan request',
      rightLabel: `${latestPeriod.year} revenue in structured financial periods`,
      recommendation: 'Verify the statement period and whether the application figure is a projection or run-rate before lender review.',
    });
  }

  for (const period of annualPeriods) {
    if (period.revenue == null) continue;
    const cashFlowYear = cashFlowYears.find((year) => year.year === period.year);
    if (!cashFlowYear || cashFlowYear.revenue == null) continue;
    pushFinancialCheck(checks, {
      id: `period-cash-flow-revenue-${period.year}`,
      left: period.revenue,
      right: cashFlowYear.revenue,
      title: `Structured financials and cash-flow revenue differ for ${period.year}`,
      leftLabel: `${period.year} revenue in structured financial periods`,
      rightLabel: `${period.year} revenue in the cash-flow analysis`,
      recommendation: 'Compare the source statement and cash-flow workbook entries for the same period, then correct the non-authoritative figure.',
    });
  }

  return prioritizePackageConsistencyChecks(checks);
}

export function summarizePackageConsistencyChecks(checks: PackageConsistencyCheck[]) {
  return {
    total: checks.length,
    urgent: checks.filter((check) => check.severity === 'urgent').length,
    warning: checks.filter((check) => check.severity === 'warning').length,
    info: checks.filter((check) => check.severity === 'info').length,
  };
}
