export type PartnerLoanFacilityType =
  | 'term_loan'
  | 'line_of_credit'
  | 'sba_7a'
  | 'sba_504'
  | 'equipment'
  | 'commercial_real_estate'
  | 'business_acquisition'
  | 'credit_card'
  | 'other';

export type PartnerLoanStatus =
  | 'proposed'
  | 'application'
  | 'underwriting'
  | 'approved'
  | 'closing'
  | 'active'
  | 'watch'
  | 'renewed'
  | 'paid_off'
  | 'declined'
  | 'charged_off';

export type PartnerClientLoan = {
  id: string;
  clientAccountId: string;
  facilityType: PartnerLoanFacilityType;
  status: PartnerLoanStatus;
  loanName: string | null;
  lenderName: string | null;
  originalAmount: number | null;
  currentBalance: number | null;
  interestRate: number | null;
  paymentAmount: number | null;
  paymentFrequency: string;
  openedOn: string | null;
  maturityDate: string | null;
  closedOn: string | null;
  collateral: string | null;
  guarantors: string | null;
  covenants: string | null;
  notes: string | null;
  externalReference: string | null;
};

export type FinancialPeriodConfig = {
  annualYears: 1 | 2 | 3;
  includeYtd: boolean;
};

export type FinancialPeriodInput = {
  periodKind: 'annual' | 'ytd';
  periodYear: number;
  revenue: number | null;
  costOfGoodsSold: number | null;
  operatingExpenses: number | null;
  depreciation: number | null;
  amortization: number | null;
  interestExpense: number | null;
  ownerCompensation: number | null;
  netIncome: number | null;
  annualDebtService: number | null;
  ebitda: number | null;
  dscr: number | null;
};

export type RequirementOverride = {
  required?: boolean;
  hidden?: boolean;
  displayName?: string;
  description?: string;
};

export type WorkspaceSettings = {
  enabledTemplateTypes: string[];
  cashFlowRequired: boolean;
  loanPackagingEnabled: boolean;
  coverLetterEnabled: boolean;
  borrowerCanUpload: boolean;
  partnerCanAssistTemplates: boolean;
  documentRequirementOverrides: Record<string, RequirementOverride>;
  financialPeriodConfig: FinancialPeriodConfig;
  portalMessage: string | null;
  internalNotes: string | null;
};

export const DEFAULT_TEMPLATE_TYPES = [
  'balance_sheet',
  'income_statement',
  'personal_debt_summary',
  'personal_financial_statement',
  'business_debt_summary',
] as const;

export function normalizeFinancialPeriodConfig(value: unknown, now = new Date()): FinancialPeriodConfig {
  void now;
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const annualYearsRaw = Number(raw.annualYears ?? 3);
  const annualYears = annualYearsRaw <= 1 ? 1 : annualYearsRaw === 2 ? 2 : 3;
  return {
    annualYears,
    includeYtd: raw.includeYtd !== false,
  };
}

export function defaultWorkspaceSettings(): WorkspaceSettings {
  return {
    enabledTemplateTypes: [...DEFAULT_TEMPLATE_TYPES],
    cashFlowRequired: true,
    loanPackagingEnabled: true,
    coverLetterEnabled: true,
    borrowerCanUpload: true,
    partnerCanAssistTemplates: true,
    documentRequirementOverrides: {},
    financialPeriodConfig: { annualYears: 3, includeYtd: true },
    portalMessage: null,
    internalNotes: null,
  };
}

export function buildFinancialPeriodPlan(config: FinancialPeriodConfig, now = new Date()): Array<{ periodKind: 'annual' | 'ytd'; periodYear: number; label: string }> {
  const currentYear = now.getFullYear();
  const periods: Array<{ periodKind: 'annual' | 'ytd'; periodYear: number; label: string }> = [];
  if (config.includeYtd) {
    periods.push({ periodKind: 'ytd', periodYear: currentYear, label: `${currentYear} YTD` });
  }
  for (let offset = 1; offset <= config.annualYears; offset += 1) {
    const year = currentYear - offset;
    periods.push({ periodKind: 'annual', periodYear: year, label: String(year) });
  }
  return periods;
}

function positiveOrZero(value: number | null): number {
  return value != null && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function calculateFinancialMetrics(input: FinancialPeriodInput): Pick<FinancialPeriodInput, 'ebitda' | 'dscr'> {
  const netIncome = input.netIncome ?? (
    input.revenue != null || input.costOfGoodsSold != null || input.operatingExpenses != null
      ? positiveOrZero(input.revenue) - positiveOrZero(input.costOfGoodsSold) - positiveOrZero(input.operatingExpenses)
      : null
  );
  const ebitda = input.ebitda ?? (netIncome != null
    ? netIncome + positiveOrZero(input.depreciation) + positiveOrZero(input.amortization) + positiveOrZero(input.interestExpense)
    : null);
  const debtService = input.annualDebtService;
  const dscr = input.dscr ?? (ebitda != null && debtService != null && debtService > 0 ? ebitda / debtService : null);

  return {
    ebitda: ebitda != null && Number.isFinite(ebitda) ? Math.round(ebitda * 100) / 100 : null,
    dscr: dscr != null && Number.isFinite(dscr) ? Math.round(dscr * 1000) / 1000 : null,
  };
}

export function deriveLoanPortfolioMetrics(loans: PartnerClientLoan[], now = new Date()) {
  const activeStatuses = new Set<PartnerLoanStatus>(['active', 'watch', 'renewed', 'closing', 'approved']);
  const pipelineStatuses = new Set<PartnerLoanStatus>(['proposed', 'application', 'underwriting']);
  const activeLoans = loans.filter((loan) => activeStatuses.has(loan.status));
  const pipelineLoans = loans.filter((loan) => pipelineStatuses.has(loan.status));
  const maturityHorizon = new Date(now);
  maturityHorizon.setDate(maturityHorizon.getDate() + 180);
  const maturingSoon = activeLoans.filter((loan) => {
    if (!loan.maturityDate) return false;
    const maturity = new Date(`${loan.maturityDate}T12:00:00`);
    return maturity >= now && maturity <= maturityHorizon;
  });
  const totalExposure = activeLoans.reduce((sum, loan) => sum + positiveOrZero(loan.currentBalance ?? loan.originalAmount), 0);
  const weightedRateNumerator = activeLoans.reduce((sum, loan) => {
    const balance = positiveOrZero(loan.currentBalance ?? loan.originalAmount);
    return sum + balance * positiveOrZero(loan.interestRate);
  }, 0);

  return {
    activeLoanCount: activeLoans.length,
    pipelineLoanCount: pipelineLoans.length,
    historicalLoanCount: loans.length - activeLoans.length - pipelineLoans.length,
    totalExposure: Math.round(totalExposure * 100) / 100,
    weightedAverageRate: totalExposure > 0 ? Math.round((weightedRateNumerator / totalExposure) * 100) / 100 : null,
    maturingSoonCount: maturingSoon.length,
    watchCount: activeLoans.filter((loan) => loan.status === 'watch').length,
    nextMaturityDate: maturingSoon.map((loan) => loan.maturityDate).filter(Boolean).sort()[0] ?? null,
  };
}

export function mergeWorkspaceSettings(row?: Partial<WorkspaceSettings> | null): WorkspaceSettings {
  const defaults = defaultWorkspaceSettings();
  if (!row) return defaults;
  return {
    ...defaults,
    ...row,
    enabledTemplateTypes: Array.isArray(row.enabledTemplateTypes) && row.enabledTemplateTypes.length > 0
      ? row.enabledTemplateTypes.filter((key) => (DEFAULT_TEMPLATE_TYPES as readonly string[]).includes(key))
      : defaults.enabledTemplateTypes,
    documentRequirementOverrides: row.documentRequirementOverrides && typeof row.documentRequirementOverrides === 'object'
      ? row.documentRequirementOverrides
      : {},
    financialPeriodConfig: normalizeFinancialPeriodConfig(row.financialPeriodConfig),
  };
}

export function applyRequirementOverride<T extends { requirement_key?: unknown; display_name?: unknown; description?: unknown; required?: unknown }>(
  requirement: T,
  overrides: Record<string, RequirementOverride>,
): (T & { required: boolean; hidden?: boolean }) | null {
  const key = String(requirement.requirement_key ?? '');
  const override = overrides[key];
  if (!override) {
    return { ...requirement, required: requirement.required !== false };
  }
  if (override.hidden) return null;
  return {
    ...requirement,
    display_name: override.displayName?.trim() || requirement.display_name,
    description: override.description?.trim() || requirement.description,
    required: override.required ?? requirement.required !== false,
  };
}

export function deriveRuleBasedInsights(args: {
  clientName: string;
  dscr: number | null;
  packageProgressPct: number | null;
  overdueRequestCount: number;
  waitingRequestCount: number;
  maturingSoonCount: number;
  missingFinancialPeriods: number;
}) {
  const insights: Array<{ type: string; severity: 'info' | 'positive' | 'warning' | 'urgent'; title: string; body: string; recommendation: string; dedupeKey: string }> = [];

  if (args.overdueRequestCount > 0) {
    insights.push({
      type: 'document_followup',
      severity: 'urgent',
      title: `${args.clientName} has overdue evidence`,
      body: `${args.overdueRequestCount} requested item${args.overdueRequestCount === 1 ? ' is' : 's are'} past due.`,
      recommendation: 'Send a targeted reminder and confirm whether the borrower is blocked or no longer pursuing financing.',
      dedupeKey: 'overdue-evidence',
    });
  }

  if (args.dscr != null && args.dscr < 1.2) {
    insights.push({
      type: 'financial_analysis',
      severity: 'warning',
      title: 'DSCR is below a common lender comfort range',
      body: `Current calculated DSCR is ${args.dscr.toFixed(2)}x.`,
      recommendation: 'Review add-backs such as depreciation, amortization, interest, one-time expenses, rent adjustments, and owner compensation before concluding repayment capacity is weak.',
      dedupeKey: 'low-dscr',
    });
  }

  if (args.missingFinancialPeriods > 0) {
    insights.push({
      type: 'data_quality',
      severity: 'info',
      title: 'Financial history is incomplete',
      body: `${args.missingFinancialPeriods} configured reporting period${args.missingFinancialPeriods === 1 ? ' is' : 's are'} missing structured financial data.`,
      recommendation: 'Ask for the missing tax returns or income statements, or enter known figures in the assisted financials table.',
      dedupeKey: 'missing-financial-periods',
    });
  }

  if (args.maturingSoonCount > 0) {
    insights.push({
      type: 'loan_risk',
      severity: 'warning',
      title: 'Upcoming loan maturity',
      body: `${args.maturingSoonCount} active facilit${args.maturingSoonCount === 1 ? 'y matures' : 'ies mature'} within 180 days.`,
      recommendation: 'Start renewal or refinance preparation early and collect updated financials before the lender review window.',
      dedupeKey: 'upcoming-maturity',
    });
  }

  if ((args.packageProgressPct ?? 0) >= 90 && args.waitingRequestCount === 0) {
    insights.push({
      type: 'next_action',
      severity: 'positive',
      title: 'Package appears close to lender-ready',
      body: 'Most required evidence is complete and no borrower requests are waiting.',
      recommendation: 'Review the cover letter, cash-flow presentation, and final package export before sharing with a lender.',
      dedupeKey: 'lender-ready',
    });
  }

  return insights;
}
