import { describe, expect, it } from 'vitest';
import { derivePackageConsistencyChecks, summarizePackageConsistencyChecks } from '@/lib/partner/package-consistency';

function cashFlowFinancials(revenue2025: number, revenue2024 = 800000) {
  return {
    year2024: { input: { revenue: String(revenue2024) } },
    year2025: { input: { revenue: String(revenue2025) } },
    year2026YTD: { input: {} },
  };
}

describe('package consistency checks', () => {
  it('flags use-of-funds totals that do not reconcile to the current request', () => {
    const checks = derivePackageConsistencyChecks({
      loanAmount: 250000,
      coverLetterInputs: {
        loanAmount: 250000,
        useOfFundsBreakdown: [
          { description: 'Equipment', amount: 150000 },
          { description: 'Working capital', amount: 50000 },
        ],
      },
    });

    expect(checks.map((check) => check.id)).toEqual(['use-of-funds-total']);
    expect(checks[0]!.severity).toBe('urgent');
    expect(checks[0]!.body).toContain('$200,000');
    expect(checks[0]!.body).toContain('$250,000');
  });

  it('does not flag immaterial rounding differences', () => {
    const checks = derivePackageConsistencyChecks({
      loanAmount: 250000,
      coverLetterInputs: {
        loanAmount: 250100,
        useOfFundsBreakdown: [{ description: 'Equipment', amount: 250100 }],
      },
      cashFlowAnalysis: { desiredAmount: 250050, financials: null },
    });

    expect(checks).toEqual([]);
  });

  it('prioritizes urgent consistency conflicts ahead of warnings', () => {
    const checks = derivePackageConsistencyChecks({
      loanAmount: 100000,
      coverLetterInputs: { loanAmount: 98000 },
      cashFlowAnalysis: { desiredAmount: 90000 },
    });

    expect(checks.map((check) => check.id)).toEqual(['cash-flow-desired-amount', 'cover-letter-loan-amount']);
    expect(checks.map((check) => check.severity)).toEqual(['urgent', 'warning']);
  });

  it('flags stale cover-letter loan amount and revenue snapshots', () => {
    const checks = derivePackageConsistencyChecks({
      loanAmount: 300000,
      applicationAnnualRevenue: 1200000,
      coverLetterInputs: { loanAmount: 250000, annualRevenue: 900000 },
    });

    expect(checks.map((check) => check.id)).toEqual(['cover-letter-loan-amount', 'cover-letter-annual-revenue']);
  });

  it('compares application, cash-flow, and structured financial revenue', () => {
    const checks = derivePackageConsistencyChecks({
      loanAmount: 300000,
      applicationAnnualRevenue: 1500000,
      cashFlowAnalysis: {
        desiredAmount: 300000,
        financials: cashFlowFinancials(1000000),
      },
      financialPeriods: [
        { periodKind: 'annual', periodYear: 2025, revenue: 950000, reviewStatus: 'approved' },
        { periodKind: 'annual', periodYear: 2024, revenue: 810000, reviewStatus: 'approved' },
      ],
    });

    expect(checks.map((check) => check.id)).toEqual([
      'application-cash-flow-revenue',
      'application-financial-period-revenue',
    ]);
  });

  it('flags same-year revenue conflicts between structured financials and cash flow', () => {
    const checks = derivePackageConsistencyChecks({
      cashFlowAnalysis: { financials: cashFlowFinancials(1000000) },
      financialPeriods: [{ periodKind: 'annual', periodYear: 2025, revenue: 700000, reviewStatus: 'pending_review' }],
    });

    expect(checks.map((check) => check.id)).toEqual(['period-cash-flow-revenue-2025']);
  });

  it('flags cash-flow debt service that conflicts with recorded active facilities', () => {
    const checks = derivePackageConsistencyChecks({
      portfolioAnnualDebtService: 60000,
      cashFlowAnalysis: {
        financials: cashFlowFinancials(1000000),
        debts: { annualDebtServices: { '2026YTD': 24000, '2025': 24000 } },
      },
    });

    expect(checks.map((check) => check.id)).toEqual(['portfolio-cash-flow-debt-service']);
    expect(checks[0]!.body).toContain('$60,000');
    expect(checks[0]!.body).toContain('$24,000');
  });

  it('does not treat an untouched zero-debt cash-flow draft as evidence of conflict', () => {
    const checks = derivePackageConsistencyChecks({
      portfolioAnnualDebtService: 60000,
      cashFlowAnalysis: {
        financials: cashFlowFinancials(1000000),
        debts: { entries: [], noDebtCategories: {}, annualDebtServices: { '2026YTD': 0 } },
      },
    });

    expect(checks).toEqual([]);
  });

  it('ignores rejected extraction periods and empty cash-flow years', () => {
    const checks = derivePackageConsistencyChecks({
      applicationAnnualRevenue: 1000000,
      cashFlowAnalysis: { financials: { year2025: { input: {} } } },
      financialPeriods: [{ periodKind: 'annual', periodYear: 2025, revenue: 500000, reviewStatus: 'rejected' }],
    });

    expect(checks).toEqual([]);
    expect(summarizePackageConsistencyChecks(checks)).toEqual({ total: 0, urgent: 0, warning: 0, info: 0 });
  });
});
