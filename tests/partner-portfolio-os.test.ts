import { describe, expect, it } from 'vitest';
import {
  applyRequirementOverride,
  buildCrossDocumentConsistencyFinding,
  buildFinancialPeriodPlan,
  calculateFinancialMetrics,
  compareExtractedFinancialValues,
  deriveCrossPeriodAnalysisFindings,
  deriveFileReadinessScore,
  deriveLoanPortfolioMetrics,
  deriveRuleBasedInsights,
  mergeWorkspaceSettings,
  type PartnerClientLoan,
} from '@/lib/partner/portfolio-os';

function loan(overrides: Partial<PartnerClientLoan>): PartnerClientLoan {
  return {
    id: 'loan',
    clientAccountId: 'client',
    facilityType: 'term_loan',
    status: 'active',
    loanName: null,
    lenderName: null,
    originalAmount: null,
    currentBalance: null,
    interestRate: null,
    paymentAmount: null,
    paymentFrequency: 'monthly',
    openedOn: null,
    maturityDate: null,
    closedOn: null,
    collateral: null,
    guarantors: null,
    covenants: null,
    notes: null,
    externalReference: null,
    ...overrides,
  };
}

describe('partner portfolio operating system derivations', () => {
  it('builds previous three annual periods plus current YTD by default', () => {
    expect(buildFinancialPeriodPlan({ annualYears: 3, includeYtd: true }, new Date('2026-05-10T12:00:00Z'))).toEqual([
      { periodKind: 'ytd', periodYear: 2026, label: '2026 YTD' },
      { periodKind: 'annual', periodYear: 2025, label: '2025' },
      { periodKind: 'annual', periodYear: 2024, label: '2024' },
      { periodKind: 'annual', periodYear: 2023, label: '2023' },
    ]);
  });

  it('supports startup-style one-year plus YTD configuration', () => {
    expect(buildFinancialPeriodPlan({ annualYears: 1, includeYtd: true }, new Date('2026-05-10T12:00:00Z'))).toHaveLength(2);
    expect(buildFinancialPeriodPlan({ annualYears: 2, includeYtd: false }, new Date('2026-05-10T12:00:00Z'))).toHaveLength(2);
  });

  it('derives EBITDA and DSCR with common lender add-backs', () => {
    expect(calculateFinancialMetrics({
      periodKind: 'annual',
      periodYear: 2025,
      revenue: 1000000,
      costOfGoodsSold: 400000,
      operatingExpenses: 450000,
      depreciation: 20000,
      amortization: 5000,
      interestExpense: 15000,
      ownerCompensation: null,
      netIncome: null,
      annualDebtService: 120000,
      ebitda: null,
      dscr: null,
    })).toEqual({ ebitda: 150000, adjustedEbitda: 150000, dscr: 1.25 });
  });

  it('includes taxes and non-recurring normalization in lender EBITDA', () => {
    expect(calculateFinancialMetrics({
      periodKind: 'annual',
      periodYear: 2025,
      revenue: 1000000,
      costOfGoodsSold: 400000,
      operatingExpenses: 450000,
      taxes: 30000,
      nonRecurringExpenses: 10000,
      nonRecurringIncome: 5000,
      depreciation: 20000,
      amortization: 5000,
      interestExpense: 15000,
      ownerCompensation: null,
      netIncome: null,
      annualDebtService: null,
      ebitda: null,
      dscr: null,
    }).adjustedEbitda).toBe(150000);
  });

  it('prorates annual debt service when calculating DSCR for a YTD period', () => {
    expect(calculateFinancialMetrics({
      periodKind: 'ytd',
      periodYear: 2026,
      periodEndDate: '2026-06-30',
      revenue: null,
      costOfGoodsSold: null,
      operatingExpenses: null,
      depreciation: null,
      amortization: null,
      interestExpense: null,
      ownerCompensation: null,
      netIncome: 60000,
      annualDebtService: 120000,
      ebitda: null,
      dscr: null,
    }).dscr).toBe(1);
  });

  it('separates reported EBITDA from lender adjusted EBITDA and uses adjusted EBITDA for DSCR', () => {
    expect(calculateFinancialMetrics({
      periodKind: 'annual',
      periodYear: 2025,
      revenue: null,
      costOfGoodsSold: null,
      operatingExpenses: null,
      nonRecurringExpenses: 40000,
      nonRecurringIncome: 10000,
      depreciation: 5000,
      amortization: 2000,
      interestExpense: 3000,
      taxes: 4000,
      ownerCompensation: null,
      netIncome: 100000,
      annualDebtService: 100000,
      ebitda: null,
      dscr: null,
    })).toEqual({ ebitda: 114000, adjustedEbitda: 144000, dscr: 1.44 });
  });

  it('summarizes active exposure, pipeline, watch items, and upcoming maturities', () => {
    const metrics = deriveLoanPortfolioMetrics([
      loan({ id: 'a', currentBalance: 100000, interestRate: 8, maturityDate: '2026-08-01' }),
      loan({ id: 'b', facilityType: 'line_of_credit', currentBalance: 50000, interestRate: 10, status: 'watch' }),
      loan({ id: 'c', status: 'underwriting', originalAmount: 250000 }),
      loan({ id: 'd', status: 'paid_off', originalAmount: 75000 }),
    ], new Date('2026-05-10T12:00:00Z'));

    expect(metrics.activeLoanCount).toBe(2);
    expect(metrics.pipelineLoanCount).toBe(1);
    expect(metrics.historicalLoanCount).toBe(1);
    expect(metrics.totalExposure).toBe(150000);
    expect(metrics.weightedAverageRate).toBe(8.67);
    expect(metrics.maturingSoonCount).toBe(1);
    expect(metrics.watchCount).toBe(1);
  });

  it('hides and relabels requirements through partner overrides', () => {
    const requirement = { requirement_key: 'balance_sheet', display_name: 'Balance Sheet', description: 'Original', required: true };
    expect(applyRequirementOverride(requirement, { balance_sheet: { hidden: true } })).toBeNull();
    expect(applyRequirementOverride(requirement, { balance_sheet: { required: false, displayName: 'Current BS' } })).toMatchObject({
      display_name: 'Current BS',
      required: false,
    });
  });

  it('generates conservative operational recommendations without making credit decisions', () => {
    const insights = deriveRuleBasedInsights({
      clientName: 'Acme',
      dscr: 1.05,
      packageProgressPct: 45,
      overdueRequestCount: 2,
      waitingRequestCount: 3,
      maturingSoonCount: 1,
      missingFinancialPeriods: 2,
    });

    expect(insights.map((insight) => insight.dedupeKey)).toEqual(expect.arrayContaining(['overdue-evidence', 'low-dscr', 'missing-financial-periods', 'upcoming-maturity']));
    expect(insights.every((insight) => insight.recommendation.length > 20)).toBe(true);
  });

  it('merges invalid workspace settings into safe defaults', () => {
    const settings = mergeWorkspaceSettings({
      enabledTemplateTypes: ['income_statement', 'invalid'],
      financialPeriodConfig: { annualYears: 99, includeYtd: false } as never,
    });
    expect(settings.enabledTemplateTypes).toEqual(['income_statement']);
    expect(settings.financialPeriodConfig).toEqual({ annualYears: 3, includeYtd: false });
  });
});

describe('AI extraction review derivations', () => {
  it('annualizes active facility payments and ignores historical facilities', async () => {
    const { deriveAnnualizedDebtService } = await import('@/lib/partner/portfolio-os');
    expect(deriveAnnualizedDebtService([
      loan({ status: 'active', paymentAmount: 2500, paymentFrequency: 'monthly' }),
      loan({ status: 'watch', paymentAmount: 1000, paymentFrequency: 'quarterly' }),
      loan({ status: 'paid_off', paymentAmount: 5000, paymentFrequency: 'monthly' }),
    ])).toBe(34000);
    expect(deriveAnnualizedDebtService([loan({ status: 'active', paymentAmount: null })])).toBeNull();
  });

  it('flags low confidence, missing add-backs, reconciliation, and coverage risk conservatively', async () => {
    const { deriveExtractionReviewFindings } = await import('@/lib/partner/portfolio-os');
    const findings = deriveExtractionReviewFindings({
      periodKind: 'annual',
      periodYear: 2025,
      revenue: 1000000,
      costOfGoodsSold: 500000,
      operatingExpenses: 300000,
      depreciation: null,
      amortization: null,
      interestExpense: null,
      ownerCompensation: null,
      netIncome: 10000,
      annualDebtService: 120000,
      ebitda: 10000,
      dscr: 0.083,
    }, 0.62, 120000);
    expect(findings.map((finding) => finding.dedupeKey)).toEqual(expect.arrayContaining([
      'financial-extraction:annual:2025:low-confidence',
      'financial-extraction:annual:2025:missing-addbacks',
      'financial-extraction:annual:2025:owner-compensation',
      'financial-extraction:annual:2025:reconciliation',
      'financial-extraction:annual:2025:coverage',
    ]));
    expect(findings.every((finding) => finding.recommendation.length > 40)).toBe(true);
  });
});


describe('cash-flow extraction merge safety', () => {
  it('preserves borrower/manual edits while allowing unchanged AI values to refresh', async () => {
    const { mergeExtractedCashFlowInput } = await import('@/lib/partner/extraction-merge');
    const input = {
      periodKind: 'annual' as const,
      periodYear: 2025,
      revenue: 120000,
      costOfGoodsSold: 50000,
      operatingExpenses: 40000,
      depreciation: 5000,
      amortization: null,
      interestExpense: 3000,
      ownerCompensation: null,
      netIncome: 30000,
      annualDebtService: null,
      ebitda: null,
      dscr: null,
    };
    const first = mergeExtractedCashFlowInput({}, input, {});
    expect(first.merged.revenue).toBe('120000');
    expect(first.aiValues.revenue).toBe('120000');

    const manuallyEdited = { ...first.merged, revenue: '125000' };
    const second = mergeExtractedCashFlowInput(manuallyEdited, { ...input, revenue: 130000 }, first.aiValues);
    expect(second.merged.revenue).toBe('125000');
    expect(second.aiValues.revenue).toBeUndefined();
    expect(second.merged.cogs).toBe('50000');

    const untouched = mergeExtractedCashFlowInput(first.merged, { ...input, revenue: 130000 }, first.aiValues);
    expect(untouched.merged.revenue).toBe('130000');
    expect(untouched.aiValues.revenue).toBe('130000');

    const intentionallyCleared = { ...first.merged, revenue: '' };
    const cleared = mergeExtractedCashFlowInput(intentionallyCleared, { ...input, revenue: 130000 }, first.aiValues);
    expect(cleared.merged.revenue).toBe('');
    expect(cleared.aiValues.revenue).toBeUndefined();

    const clearedByNewExtraction = mergeExtractedCashFlowInput(first.merged, { ...input, revenue: null }, first.aiValues);
    expect(clearedByNewExtraction.merged.revenue).toBe('');
    expect(clearedByNewExtraction.aiValues.revenue).toBeNull();
  });
});



describe('cross-document extraction consistency', () => {
  const incoming = {
    periodKind: 'annual' as const,
    periodYear: 2025,
    revenue: 1000000,
    costOfGoodsSold: 400000,
    operatingExpenses: 450000,
    depreciation: 20000,
    amortization: 5000,
    interestExpense: 15000,
    ownerCompensation: null,
    netIncome: 100000,
    annualDebtService: null,
    ebitda: null,
    dscr: null,
  };

  it('flags materially different values for the same financial period', () => {
    const conflicts = compareExtractedFinancialValues({
      revenue: 940000,
      cost_of_goods_sold: 395000,
      operating_expenses: 455000,
      depreciation: 20000,
      amortization: 5000,
      interest_expense: 15000,
      net_income: 70000,
    }, incoming);
    expect(conflicts.map((conflict) => conflict.field)).toEqual(['revenue', 'netIncome']);
  });

  it('ignores immaterial rounding differences and missing values', () => {
    expect(compareExtractedFinancialValues({
      revenue: 1005000,
      net_income: null,
    }, incoming)).toEqual([]);
  });

  it('builds a review finding with a stable dedupe key', () => {
    const conflicts = compareExtractedFinancialValues({ revenue: 900000 }, incoming);
    const finding = buildCrossDocumentConsistencyFinding({ periodKind: 'annual', periodYear: 2025 }, conflicts);
    expect(finding?.dedupeKey).toBe('financial-extraction:annual:2025:cross-document-conflict');
    expect(finding?.severity).toBe('warning');
    expect(finding?.body).toContain('revenue');
  });

  it('flags material cross-period revenue changes for banker verification', () => {
    const findings = deriveCrossPeriodAnalysisFindings(incoming, [{ ...incoming, periodYear: 2024, revenue: 500000 }]);
    expect(findings.some((finding) => finding.dedupeKey.endsWith(':revenue-change'))).toBe(true);
  });
});

describe('cash-flow extraction metadata persistence', () => {
  it('preserves AI extraction ownership metadata through financial payload normalization', async () => {
    const { normalizeFinancialsPayload } = await import('@/lib/financial/calculations');
    const normalized = normalizeFinancialsPayload({
      year2025: {
        input: { revenue: '120000' },
        aiExtraction: {
          values: { revenue: '120000' },
          syncedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    });
    expect((normalized.year2025 as { aiExtraction?: { values?: Record<string, string> } }).aiExtraction?.values?.revenue).toBe('120000');
  });
});

describe('borrower file readiness scoring', () => {
  const now = new Date('2026-05-10T12:00:00Z');

  it('scores a complete connected file as ready for review with explainable strengths', () => {
    const readiness = deriveFileReadinessScore({
      workspaceConnected: true,
      packageProgressPct: 95,
      packageStatus: 'in_progress',
      dscr: 1.42,
      configuredFinancialPeriods: 3,
      completedFinancialPeriods: 3,
      waitingRequestCount: 0,
      submittedRequestCount: 0,
      overdueRequestCount: 0,
      aiReviewCount: 0,
      lastActivityAt: '2026-05-09T12:00:00Z',
    }, now);

    expect(readiness.score).toBe(98);
    expect(readiness.band).toBe('ready_for_review');
    expect(readiness.componentScores).toEqual({
      evidenceCompleteness: 38,
      financialCoverage: 25,
      workflowHealth: 20,
      engagement: 15,
    });
    expect(readiness.strengths).toEqual(expect.arrayContaining([
      'Loan package is 95% complete',
      'Configured financial periods are complete',
      'No overdue evidence requests',
    ]));
  });

  it('penalizes missing evidence, incomplete financials, unresolved reviews, and stale work separately', () => {
    const readiness = deriveFileReadinessScore({
      workspaceConnected: true,
      packageProgressPct: 45,
      packageStatus: 'in_progress',
      dscr: 1.05,
      configuredFinancialPeriods: 3,
      completedFinancialPeriods: 1,
      waitingRequestCount: 2,
      submittedRequestCount: 1,
      overdueRequestCount: 1,
      aiReviewCount: 1,
      lastActivityAt: '2026-05-08T12:00:00Z',
    }, now);

    expect(readiness.score).toBe(58);
    expect(readiness.band).toBe('developing');
    expect(readiness.componentScores).toEqual({
      evidenceCompleteness: 18,
      financialCoverage: 15,
      workflowHealth: 10,
      engagement: 15,
    });
    expect(readiness.blockers).toEqual(expect.arrayContaining([
      'Loan package is 45% complete',
      '2 configured financial periods are missing structured data',
      '1 evidence request is overdue',
      '1 AI extraction review is unresolved',
    ]));
  });

  it('feeds package-consistency conflicts into workflow health and explainable blockers', () => {
    const readiness = deriveFileReadinessScore({
      workspaceConnected: true,
      packageProgressPct: 45,
      packageStatus: 'in_progress',
      dscr: 1.05,
      configuredFinancialPeriods: 3,
      completedFinancialPeriods: 1,
      waitingRequestCount: 2,
      submittedRequestCount: 1,
      overdueRequestCount: 1,
      aiReviewCount: 1,
      consistencyIssueCount: 2,
      consistencyUrgentCount: 1,
      lastActivityAt: '2026-05-08T12:00:00Z',
    }, now);

    expect(readiness.score).toBe(53);
    expect(readiness.componentScores.workflowHealth).toBe(5);
    expect(readiness.blockers).toEqual(expect.arrayContaining([
      '1 urgent package consistency conflict is unresolved',
      '1 package consistency warning is unresolved',
    ]));
  });

  it('does not let absence of workflow friction make an untouched file look ready', () => {
    const readiness = deriveFileReadinessScore({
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
      lastActivityAt: null,
    }, now);

    expect(readiness.score).toBe(0);
    expect(readiness.band).toBe('not_started');
    expect(readiness.componentScores.workflowHealth).toBe(0);
    expect(readiness.blockers).toContain('Borrower invitation is still pending acceptance');
  });

  it('normalizes disabled packaging and optional cash-flow components instead of inflating the score', () => {
    const readiness = deriveFileReadinessScore({
      workspaceConnected: true,
      packagingEnabled: false,
      cashFlowRequired: false,
      packageProgressPct: null,
      packageStatus: null,
      dscr: null,
      configuredFinancialPeriods: 3,
      completedFinancialPeriods: 3,
      waitingRequestCount: 0,
      submittedRequestCount: 0,
      overdueRequestCount: 0,
      lastActivityAt: '2026-05-09T12:00:00Z',
    }, now);

    expect(readiness.componentMaxScores).toEqual({
      evidenceCompleteness: 0,
      financialCoverage: 15,
      workflowHealth: 20,
      engagement: 15,
    });
    expect(readiness.score).toBe(100);
    expect(readiness.band).toBe('ready_for_review');
  });
});
