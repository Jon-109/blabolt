import { describe, expect, it } from 'vitest';
import {
  applyRequirementOverride,
  buildFinancialPeriodPlan,
  calculateFinancialMetrics,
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
    })).toEqual({ ebitda: 190000, dscr: 1.583 });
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
