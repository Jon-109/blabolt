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

export type ExtractionReviewStatus = 'not_required' | 'pending_review' | 'approved' | 'rejected' | 'needs_review';

export type FinancialPeriodInput = {
  periodKind: 'annual' | 'ytd';
  periodYear: number;
  periodEndDate?: string | null;
  revenue: number | null;
  costOfGoodsSold: number | null;
  operatingExpenses: number | null;
  otherIncome?: number | null;
  interestIncome?: number | null;
  nonRecurringIncome?: number | null;
  nonRecurringExpenses?: number | null;
  taxes?: number | null;
  depreciation: number | null;
  amortization: number | null;
  interestExpense: number | null;
  ownerCompensation: number | null;
  netIncome: number | null;
  annualDebtService: number | null;
  ebitda: number | null;
  adjustedEbitda?: number | null;
  dscr: number | null;
  reviewStatus?: ExtractionReviewStatus;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  extractionConsistency?: Record<string, unknown> | null;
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
  coverLetterReviewRequired: boolean;
  borrowerCanUpload: boolean;
  partnerCanAssistTemplates: boolean;
  aiExtractionEnabled: boolean;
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
    coverLetterReviewRequired: false,
    borrowerCanUpload: true,
    partnerCanAssistTemplates: true,
    aiExtractionEnabled: false,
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

function positiveOrZero(value: number | null | undefined): number {
  return value != null && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function derivePeriodDebtService(input: Pick<FinancialPeriodInput, 'periodKind' | 'periodYear' | 'periodEndDate' | 'annualDebtService'>, now = new Date()): number | null {
  const annualDebtService = input.annualDebtService;
  if (annualDebtService == null || !Number.isFinite(annualDebtService)) return null;
  if (input.periodKind !== 'ytd') return Math.round(annualDebtService * 100) / 100;

  let elapsedMonths = 0;
  if (typeof input.periodEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.periodEndDate)) {
    elapsedMonths = Number(input.periodEndDate.slice(5, 7));
  } else if (input.periodYear === now.getFullYear()) {
    elapsedMonths = now.getMonth() + 1;
  } else {
    elapsedMonths = 12;
  }
  elapsedMonths = Math.max(1, Math.min(12, Math.trunc(elapsedMonths)));
  return Math.round((annualDebtService * elapsedMonths / 12) * 100) / 100;
}

export function calculateFinancialMetrics(input: FinancialPeriodInput): Pick<FinancialPeriodInput, 'ebitda' | 'adjustedEbitda' | 'dscr'> {
  const netIncome = input.netIncome ?? (
    input.revenue != null || input.costOfGoodsSold != null || input.operatingExpenses != null
      ? positiveOrZero(input.revenue)
        - positiveOrZero(input.costOfGoodsSold)
        - positiveOrZero(input.operatingExpenses)
        + positiveOrZero(input.otherIncome)
        + positiveOrZero(input.interestIncome)
        + positiveOrZero(input.nonRecurringIncome)
        - positiveOrZero(input.nonRecurringExpenses)
        - positiveOrZero(input.depreciation)
        - positiveOrZero(input.amortization)
        - positiveOrZero(input.interestExpense)
        - positiveOrZero(input.taxes)
      : null
  );
  const ebitda = input.ebitda ?? (netIncome != null
    ? netIncome
      + positiveOrZero(input.depreciation)
      + positiveOrZero(input.amortization)
      + positiveOrZero(input.interestExpense)
      + positiveOrZero(input.taxes)
    : null);
  const adjustedEbitda = input.adjustedEbitda ?? (ebitda != null
    ? ebitda
      + positiveOrZero(input.nonRecurringExpenses)
      - positiveOrZero(input.nonRecurringIncome)
    : null);
  const debtService = derivePeriodDebtService(input);
  const dscr = input.dscr ?? (adjustedEbitda != null && debtService != null && debtService > 0 ? adjustedEbitda / debtService : null);

  return {
    ebitda: ebitda != null && Number.isFinite(ebitda) ? Math.round(ebitda * 100) / 100 : null,
    adjustedEbitda: adjustedEbitda != null && Number.isFinite(adjustedEbitda) ? Math.round(adjustedEbitda * 100) / 100 : null,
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


export type ExtractionReviewFinding = {
  type: 'financial_analysis' | 'data_quality' | 'next_action';
  severity: 'info' | 'positive' | 'warning' | 'urgent';
  title: string;
  body: string;
  recommendation: string;
  dedupeKey: string;
};

export function deriveAnnualizedDebtService(loans: Array<Pick<PartnerClientLoan, 'status' | 'paymentAmount' | 'paymentFrequency'>>): number | null {
  const activeStatuses = new Set<PartnerLoanStatus>(['active', 'watch', 'renewed', 'closing', 'approved']);
  const multipliers: Record<string, number> = {
    weekly: 52,
    biweekly: 26,
    monthly: 12,
    quarterly: 4,
    annually: 1,
    interest_only: 12,
    other: 12,
  };
  let foundPayment = false;
  const total = loans.reduce((sum, loan) => {
    if (!activeStatuses.has(loan.status as PartnerLoanStatus)) return sum;
    const payment = positiveOrZero(loan.paymentAmount);
    if (payment <= 0) return sum;
    foundPayment = true;
    return sum + payment * (multipliers[loan.paymentFrequency] ?? 12);
  }, 0);
  return foundPayment ? Math.round(total * 100) / 100 : null;
}

export function deriveExtractionReviewFindings(period: FinancialPeriodInput, confidence: number | null, portfolioDebtService: number | null): ExtractionReviewFinding[] {
  const findings: ExtractionReviewFinding[] = [];
  const label = `${period.periodYear} ${period.periodKind.toUpperCase()}`;
  const prefix = `financial-extraction:${period.periodKind}:${period.periodYear}`;
  const missingAddbacks = [
    period.depreciation == null ? 'depreciation' : null,
    period.amortization == null ? 'amortization' : null,
    period.interestExpense == null ? 'interest expense' : null,
    period.taxes == null ? 'income taxes' : null,
  ].filter(Boolean);

  if (confidence != null && confidence < 0.75) {
    findings.push({
      type: 'data_quality',
      severity: 'warning',
      title: `Low extraction confidence for ${label}`,
      body: `The extraction confidence for this period is ${Math.round(confidence * 100)}%, so some figures may need closer review.`,
      recommendation: 'Open the source document and verify revenue, net income, depreciation, amortization, and interest before using the calculated EBITDA or DSCR in a lender package.',
      dedupeKey: `${prefix}:low-confidence`,
    });
  }

  if (missingAddbacks.length > 0) {
    findings.push({
      type: 'financial_analysis',
      severity: 'info',
      title: `Potential missing add-backs for ${label}`,
      body: `The extracted statement did not clearly identify ${missingAddbacks.join(', ')}.`,
      recommendation: 'Ask the borrower or accountant whether depreciation, amortization, interest, owner compensation, rent adjustments, or one-time expenses should be added back for cash-flow analysis.',
      dedupeKey: `${prefix}:missing-addbacks`,
    });
  }

  if (period.ownerCompensation == null) {
    findings.push({
      type: 'financial_analysis',
      severity: 'info',
      title: `Owner compensation not identified for ${label}`,
      body: 'Owner compensation is often a material normalization or add-back item in small-business cash-flow review.',
      recommendation: 'Ask the borrower whether owner compensation, distributions, or guaranteed payments should be separately normalized in the cash-flow analysis.',
      dedupeKey: `${prefix}:owner-compensation`,
    });
  }

  const computedNetIncome = period.revenue != null || period.costOfGoodsSold != null || period.operatingExpenses != null
    ? positiveOrZero(period.revenue)
      - positiveOrZero(period.costOfGoodsSold)
      - positiveOrZero(period.operatingExpenses)
      + positiveOrZero(period.otherIncome)
      + positiveOrZero(period.interestIncome)
      + positiveOrZero(period.nonRecurringIncome)
      - positiveOrZero(period.nonRecurringExpenses)
      - positiveOrZero(period.depreciation)
      - positiveOrZero(period.amortization)
      - positiveOrZero(period.interestExpense)
      - positiveOrZero(period.taxes)
    : null;
  if (computedNetIncome != null && period.netIncome != null) {
    const tolerance = Math.max(1000, positiveOrZero(period.revenue) * 0.01);
    if (Math.abs(computedNetIncome - period.netIncome) > tolerance) {
      findings.push({
        type: 'data_quality',
        severity: 'warning',
        title: `Statement figures may not reconcile for ${label}`,
        body: `Revenue less cost of goods sold and operating expenses differs materially from extracted net income.`,
        recommendation: 'Verify whether operating expenses were extracted as total expenses or whether taxes, other income, non-recurring items, or cost categories need manual adjustment.',
        dedupeKey: `${prefix}:reconciliation`,
      });
    }
  }

  if (portfolioDebtService == null || portfolioDebtService <= 0) {
    findings.push({
      type: 'next_action',
      severity: 'info',
      title: `Debt service needed for ${label} DSCR`,
      body: 'No annualized payment amount could be derived from the client’s active facilities.',
      recommendation: 'Add current loan payment amounts and frequencies in Loans & Facilities, or enter annual debt service manually in the fast-entry table.',
      dedupeKey: `${prefix}:debt-service`,
    });
  }
  const periodDebtService = derivePeriodDebtService({ ...period, annualDebtService: portfolioDebtService });
  if (portfolioDebtService != null && portfolioDebtService > 0 && periodDebtService != null && periodDebtService > 0 && (period.adjustedEbitda ?? period.ebitda) != null && positiveOrZero(period.adjustedEbitda ?? period.ebitda) / periodDebtService < 1) {
    findings.push({
      type: 'financial_analysis',
      severity: 'urgent',
      title: `Extracted cash flow may not cover debt service for ${label}`,
      body: `Using current facility payments, implied DSCR is approximately ${(positiveOrZero(period.adjustedEbitda ?? period.ebitda) / periodDebtService).toFixed(2)}x.`,
      recommendation: 'Before treating this as a credit concern, verify statement accuracy, missing add-backs, owner compensation, one-time expenses, and whether all facility payments are correctly entered.',
      dedupeKey: `${prefix}:coverage`,
    });
  }

  return findings;
}

export type ExtractedValueConflict = {
  field: string;
  label: string;
  existingValue: number;
  incomingValue: number;
  difference: number;
};

const EXTRACTION_COMPARISON_FIELDS: Array<{ field: keyof FinancialPeriodInput; existingKey: string; label: string }> = [
  { field: 'revenue', existingKey: 'revenue', label: 'revenue' },
  { field: 'costOfGoodsSold', existingKey: 'cost_of_goods_sold', label: 'cost of goods sold' },
  { field: 'operatingExpenses', existingKey: 'operating_expenses', label: 'operating expenses' },
  { field: 'otherIncome', existingKey: 'other_income', label: 'other income' },
  { field: 'interestIncome', existingKey: 'interest_income', label: 'interest income' },
  { field: 'nonRecurringIncome', existingKey: 'non_recurring_income', label: 'non-recurring income' },
  { field: 'nonRecurringExpenses', existingKey: 'non_recurring_expenses', label: 'non-recurring expenses' },
  { field: 'taxes', existingKey: 'taxes', label: 'income taxes' },
  { field: 'depreciation', existingKey: 'depreciation', label: 'depreciation' },
  { field: 'amortization', existingKey: 'amortization', label: 'amortization' },
  { field: 'interestExpense', existingKey: 'interest_expense', label: 'interest expense' },
  { field: 'netIncome', existingKey: 'net_income', label: 'net income' },
];

function numericComparisonValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/[$,\s]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function compareExtractedFinancialValues(existing: Record<string, unknown>, incoming: FinancialPeriodInput): ExtractedValueConflict[] {
  const conflicts: ExtractedValueConflict[] = [];
  for (const config of EXTRACTION_COMPARISON_FIELDS) {
    const existingValue = numericComparisonValue(existing[config.existingKey]);
    const incomingValue = numericComparisonValue(incoming[config.field]);
    if (existingValue == null || incomingValue == null) continue;
    const difference = Math.abs(existingValue - incomingValue);
    const tolerance = Math.max(500, Math.max(Math.abs(existingValue), Math.abs(incomingValue)) * 0.02);
    if (difference > tolerance) {
      conflicts.push({
        field: String(config.field),
        label: config.label,
        existingValue,
        incomingValue,
        difference: Math.round(difference * 100) / 100,
      });
    }
  }
  return conflicts;
}

export function buildCrossDocumentConsistencyFinding(period: Pick<FinancialPeriodInput, 'periodKind' | 'periodYear'>, conflicts: ExtractedValueConflict[]): ExtractionReviewFinding | null {
  if (!conflicts.length) return null;
  const labels = conflicts.slice(0, 4).map((conflict) => conflict.label).join(', ');
  return {
    type: 'data_quality',
    severity: conflicts.length >= 3 ? 'urgent' : 'warning',
    title: `Conflicting extracted values for ${period.periodYear} ${period.periodKind.toUpperCase()}`,
    body: `A different source document produced materially different values for ${labels}${conflicts.length > 4 ? ` and ${conflicts.length - 4} other fields` : ''}.`,
    recommendation: 'Open both source documents, determine which statement period and figures are authoritative, correct the financial period manually if needed, and then approve or reject the extraction review item.',
    dedupeKey: `financial-extraction:${period.periodKind}:${period.periodYear}:cross-document-conflict`,
  };
}

export function deriveCrossPeriodAnalysisFindings(period: FinancialPeriodInput, otherPeriods: FinancialPeriodInput[]): ExtractionReviewFinding[] {
  const findings: ExtractionReviewFinding[] = [];
  const prefix = `financial-extraction:${period.periodKind}:${period.periodYear}`;
  const revenue = positiveOrZero(period.revenue);
  const netIncome = period.netIncome;

  if (revenue > 0 && netIncome != null) {
    const margin = netIncome / revenue;
    if (margin < -0.2) {
      findings.push({
        type: 'financial_analysis',
        severity: 'warning',
        title: `Large loss margin extracted for ${period.periodYear} ${period.periodKind.toUpperCase()}`,
        body: `Extracted net income implies a ${(margin * 100).toFixed(1)}% net margin for the period.`,
        recommendation: 'Verify expense classification, one-time losses, depreciation, taxes, and whether the statement period was read correctly before using the figures in cash-flow analysis.',
        dedupeKey: `${prefix}:loss-margin`,
      });
    }
  }

  if (period.periodKind === 'annual' && revenue > 0) {
    const prior = otherPeriods
      .filter((candidate) => candidate.periodKind === 'annual' && candidate.periodYear !== period.periodYear && positiveOrZero(candidate.revenue) > 0)
      .sort((a, b) => Math.abs(a.periodYear - period.periodYear) - Math.abs(b.periodYear - period.periodYear))[0];
    if (prior) {
      const priorRevenue = positiveOrZero(prior.revenue);
      const change = (revenue - priorRevenue) / priorRevenue;
      if (Math.abs(change) >= 0.5) {
        findings.push({
          type: 'financial_analysis',
          severity: 'info',
          title: `Material revenue change between ${prior.periodYear} and ${period.periodYear}`,
          body: `Extracted revenue changed by approximately ${(change * 100).toFixed(0)}% versus the nearest extracted annual period.`,
          recommendation: 'Confirm whether the change reflects real growth/contraction, a partial-year statement, acquisition/disposition, or an extraction-period mismatch.',
          dedupeKey: `${prefix}:revenue-change`,
        });
      }
    }
  }

  return findings;
}

export type FileReadinessBand = 'not_started' | 'early' | 'developing' | 'nearly_ready' | 'ready_for_review';

export type BorrowerFileReadiness = {
  score: number;
  band: FileReadinessBand;
  label: string;
  componentScores: {
    evidenceCompleteness: number;
    financialCoverage: number;
    workflowHealth: number;
    engagement: number;
  };
  componentMaxScores: {
    evidenceCompleteness: number;
    financialCoverage: number;
    workflowHealth: number;
    engagement: number;
  };
  blockers: string[];
  strengths: string[];
};

function clampScore(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

export function deriveFileReadinessScore(input: {
  workspaceConnected: boolean;
  invitationPending?: boolean;
  packagingEnabled?: boolean;
  packageProgressPct: number | null;
  packageStatus?: string | null;
  cashFlowRequired?: boolean;
  dscr: number | null;
  configuredFinancialPeriods: number;
  completedFinancialPeriods: number;
  waitingRequestCount: number;
  submittedRequestCount: number;
  overdueRequestCount: number;
  aiReviewCount?: number;
  consistencyIssueCount?: number;
  consistencyUrgentCount?: number;
  lastActivityAt: string | null;
}, now = new Date()): BorrowerFileReadiness {
  const packagingEnabled = input.packagingEnabled !== false;
  const cashFlowRequired = input.cashFlowRequired !== false;
  const packageProgressPct = input.packageProgressPct == null || !Number.isFinite(input.packageProgressPct)
    ? null
    : Math.max(0, Math.min(100, input.packageProgressPct));

  const evidenceMaxScore = packagingEnabled ? 40 : 0;
  let evidenceCompleteness = 0;
  if (packagingEnabled && packageProgressPct != null) {
    evidenceCompleteness = evidenceMaxScore * packageProgressPct / 100;
  } else if (packagingEnabled && input.packageStatus) {
    evidenceCompleteness = 6;
  }

  const configuredFinancialPeriods = Math.max(0, Math.trunc(input.configuredFinancialPeriods));
  const completedFinancialPeriods = Math.min(
    configuredFinancialPeriods,
    Math.max(0, Math.trunc(input.completedFinancialPeriods)),
  );
  const periodMaxScore = configuredFinancialPeriods > 0 ? 15 : 0;
  const cashFlowMaxScore = cashFlowRequired ? 10 : 0;
  const financialMaxScore = periodMaxScore + cashFlowMaxScore;
  const periodCoverage = configuredFinancialPeriods > 0 ? completedFinancialPeriods / configuredFinancialPeriods : 0;
  const financialCoverage = periodMaxScore * periodCoverage + (input.dscr != null ? cashFlowMaxScore : 0);

  const overduePenalty = Math.min(10, Math.max(0, input.overdueRequestCount) * 5);
  const waitingPenalty = Math.min(5, Math.max(0, input.waitingRequestCount));
  const submittedPenalty = Math.min(3, Math.max(0, input.submittedRequestCount));
  const aiReviewPenalty = Math.min(4, Math.max(0, input.aiReviewCount ?? 0) * 2);
  const consistencyIssueCount = Math.max(0, Math.trunc(input.consistencyIssueCount ?? 0));
  const consistencyUrgentCount = Math.min(consistencyIssueCount, Math.max(0, Math.trunc(input.consistencyUrgentCount ?? 0)));
  const consistencyPenalty = Math.min(8, consistencyUrgentCount * 3 + Math.max(0, consistencyIssueCount - consistencyUrgentCount) * 2);
  const hasSubstantiveWork = evidenceCompleteness > 0 || financialCoverage > 0;
  const workflowHealth = hasSubstantiveWork
    ? Math.max(0, 20 - overduePenalty - waitingPenalty - submittedPenalty - aiReviewPenalty - consistencyPenalty)
    : 0;

  let activityScore = 0;
  let daysSinceActivity: number | null = null;
  if (input.lastActivityAt) {
    const lastActivity = new Date(input.lastActivityAt);
    if (Number.isFinite(lastActivity.getTime())) {
      daysSinceActivity = Math.max(0, Math.floor((now.getTime() - lastActivity.getTime()) / 86400000));
      activityScore = daysSinceActivity <= 7 ? 8 : daysSinceActivity <= 14 ? 6 : daysSinceActivity <= 30 ? 3 : 0;
    }
  }
  const engagement = input.workspaceConnected ? 7 + activityScore : 0;

  const maxScore = evidenceMaxScore + financialMaxScore + 20 + 15;
  const rawScore = evidenceCompleteness + financialCoverage + workflowHealth + engagement;
  const score = maxScore > 0 ? Math.round(clampScore(rawScore / maxScore * 100, 100)) : 0;
  const noSubstantiveWork = evidenceCompleteness === 0 && financialCoverage === 0;
  const band: FileReadinessBand = noSubstantiveWork
    ? 'not_started'
    : score >= 85
      ? 'ready_for_review'
      : score >= 65
        ? 'nearly_ready'
        : score >= 40
          ? 'developing'
          : score >= 15
            ? 'early'
            : 'not_started';
  const label = {
    not_started: 'Not started',
    early: 'Early stage',
    developing: 'Developing file',
    nearly_ready: 'Nearly ready',
    ready_for_review: 'Ready for review',
  }[band];

  const blockers: string[] = [];
  const strengths: string[] = [];
  if (!input.workspaceConnected) {
    blockers.push(input.invitationPending ? 'Borrower invitation is still pending acceptance' : 'Borrower workspace is not connected');
  }
  if (packagingEnabled) {
    if (!input.packageStatus) {
      blockers.push('Loan package has not been started');
    } else if (packageProgressPct == null) {
      blockers.push('Loan package completion cannot be measured yet');
    } else if (packageProgressPct < 80) {
      blockers.push(`Loan package is ${Math.round(packageProgressPct)}% complete`);
    } else {
      strengths.push(`Loan package is ${Math.round(packageProgressPct)}% complete`);
    }
  }
  const missingFinancialPeriods = configuredFinancialPeriods - completedFinancialPeriods;
  if (missingFinancialPeriods > 0) {
    blockers.push(`${missingFinancialPeriods} configured financial period${missingFinancialPeriods === 1 ? ' is' : 's are'} missing structured data`);
  } else if (configuredFinancialPeriods > 0) {
    strengths.push('Configured financial periods are complete');
  }
  if (cashFlowRequired && input.dscr == null) {
    blockers.push('No current DSCR or cash-flow result is available');
  } else if (input.dscr != null) {
    strengths.push(`Current DSCR is available (${input.dscr.toFixed(2)}x)`);
  }
  if (input.overdueRequestCount > 0) {
    blockers.push(`${input.overdueRequestCount} evidence request${input.overdueRequestCount === 1 ? ' is' : 's are'} overdue`);
  } else {
    strengths.push('No overdue evidence requests');
  }
  if (input.waitingRequestCount > 0) {
    blockers.push(`${input.waitingRequestCount} evidence request${input.waitingRequestCount === 1 ? ' is' : 's are'} waiting on the borrower`);
  }
  if (input.submittedRequestCount > 0) {
    blockers.push(`${input.submittedRequestCount} submitted item${input.submittedRequestCount === 1 ? ' is' : 's are'} awaiting partner review`);
  }
  if ((input.aiReviewCount ?? 0) > 0) {
    blockers.push(`${input.aiReviewCount} AI extraction review${input.aiReviewCount === 1 ? ' is' : 's are'} unresolved`);
  }
  if (consistencyUrgentCount > 0) {
    blockers.push(`${consistencyUrgentCount} urgent package consistency conflict${consistencyUrgentCount === 1 ? ' is' : 's are'} unresolved`);
  }
  const consistencyWarningCount = consistencyIssueCount - consistencyUrgentCount;
  if (consistencyWarningCount > 0) {
    blockers.push(`${consistencyWarningCount} package consistency warning${consistencyWarningCount === 1 ? ' is' : 's are'} unresolved`);
  } else if (input.consistencyIssueCount === 0) {
    strengths.push('No package consistency conflicts detected');
  }
  if (!input.workspaceConnected || daysSinceActivity == null || daysSinceActivity > 14) {
    blockers.push('No recent workspace activity');
  } else if (daysSinceActivity <= 7) {
    strengths.push('Workspace was active in the last 7 days');
  }

  return {
    score,
    band,
    label,
    componentScores: {
      evidenceCompleteness: Math.round(evidenceCompleteness),
      financialCoverage: Math.round(financialCoverage),
      workflowHealth: Math.round(workflowHealth),
      engagement: Math.round(engagement),
    },
    componentMaxScores: {
      evidenceCompleteness: evidenceMaxScore,
      financialCoverage: financialMaxScore,
      workflowHealth: 20,
      engagement: 15,
    },
    blockers,
    strengths,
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
