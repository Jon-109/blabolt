import { describe, expect, it } from 'vitest';
import {
  calculateAdjustedEBITDA,
  calculateEBITDA,
  calculateNetIncome,
  buildAnnualizedLoanPayments,
  calculateDscrForYear,
  normalizeFinancialsPayload,
  selectPreferredCashFlowAnalysis,
  selectValidatedEbitda,
} from '@/lib/financial/calculations';
import { calculateDscrBenchmarkMath, calculateMonthlyLoanPayment, getDscrBand } from '@/lib/financial/dscr';

describe('cash-flow financial calculations', () => {
  it('calculates reported net income and lender adjusted EBITDA without double-counting dedicated expense fields', () => {
    const input = {
      revenue: '100',
      cogs: '20',
      operatingExpenses: '30',
      otherIncome: '2',
      interestIncome: '1',
      nonRecurringIncome: '10',
      nonRecurringExpenses: '8',
      depreciation: '5',
      amortization: '2',
      interest: '3',
      taxes: '4',
    };

    expect(calculateNetIncome(input)).toBe(41);
    expect(calculateEBITDA(input)).toBe(55);
    expect(calculateAdjustedEBITDA(input)).toBe(53);
  });

  it('keeps one-time items out of normalized recurring cash-flow earning power', () => {
    const input = {
      revenue: '1000',
      cogs: '400',
      operatingExpenses: '300',
      nonRecurringIncome: '100',
      nonRecurringExpenses: '40',
      depreciation: '50',
      amortization: '10',
      interest: '20',
      taxes: '30',
    };

    expect(calculateAdjustedEBITDA(input)).toBe(300);
  });
});



describe('validated EBITDA selection', () => {
  it('annualizes YTD EBITDA using the selected month and preserves cents', () => {
    const financials = normalizeFinancialsPayload({
      year2026YTD: {
        ytdMonth: '03',
        input: { revenue: '1000.01' },
      },
    });

    expect(selectValidatedEbitda(financials)).toBe(4000.04);
  });

  it('falls back to the newest complete year when YTD is empty', () => {
    const financials = normalizeFinancialsPayload({
      year2024: { input: { revenue: '4000' } },
      year2025: { input: { revenue: '5000.25' } },
    });

    expect(selectValidatedEbitda(financials)).toBe(5000.25);
  });
});

describe('cash-flow analysis selection', () => {
  it('skips a newer empty draft when an older row contains the validated analysis', () => {
    const emptyDraft = {
      id: 'empty-draft',
      financials: {},
      debts: [],
      dscr: {},
    };
    const validatedAnalysis = {
      id: 'validated-analysis',
      financials: {
        year2026YTD: { input: { revenue: '1000' } },
      },
      debts: { entries: [], reportGenerated: true },
      dscr: { '2026YTD': 1.21 },
    };

    expect(selectPreferredCashFlowAnalysis([emptyDraft, validatedAnalysis])?.id).toBe('validated-analysis');
  });

  it('keeps the newest row when it contains meaningful revised financial data', () => {
    const revisedDraft = {
      id: 'revised-draft',
      financials: {
        year2025: { input: { revenue: '1200' } },
      },
      debts: { entries: [] },
      dscr: {},
    };
    const olderAnalysis = {
      id: 'older-analysis',
      financials: {
        year2025: { input: { revenue: '1000' } },
      },
      debts: { entries: [], reportGenerated: true },
      dscr: { '2025': 1.3 },
    };

    expect(selectPreferredCashFlowAnalysis([revisedDraft, olderAnalysis])?.id).toBe('revised-draft');
  });

  it('falls back to the latest row when no row has financial, debt, or DSCR data yet', () => {
    const rows = [
      { id: 'newest-empty', financials: {}, debts: [], dscr: {} },
      { id: 'oldest-empty', financials: {}, debts: [], dscr: {} },
    ];

    expect(selectPreferredCashFlowAnalysis(rows)?.id).toBe('newest-empty');
  });
});

describe('DSCR banding and benchmark math', () => {
  it('assigns exact boundary values to the intended bands', () => {
    expect(getDscrBand(0.99).id).toBe('needs-improvement');
    expect(getDscrBand(1).id).toBe('very-tight');
    expect(getDscrBand(1.1).id).toBe('borderline');
    expect(getDscrBand(1.25).id).toBe('solid-start');
    expect(getDscrBand(1.4).id).toBe('strong-position');
    expect(getDscrBand(1.75).id).toBe('excellent-cushion');
    expect(getDscrBand(Number.NaN).id).toBe('needs-improvement');
  });


  it('amortizes zero-interest loans instead of treating the payment as zero', () => {
    expect(calculateMonthlyLoanPayment(12_000, 0, 12, false)).toBe(1_000);
    expect(calculateMonthlyLoanPayment(12_000, 0, 12, true)).toBe(0);
  });


  it('preserves zero and negative cash-flow coverage instead of hiding it', () => {
    expect(calculateDscrForYear({ adjustedEbitda: 0 }, 5_000, 5_000)).toBe(0);
    expect(calculateDscrForYear({ adjustedEbitda: -2_000 }, 5_000, 5_000)).toBe(-0.2);
    expect(calculateDscrForYear({ adjustedEbitda: 10_000 }, 0, 0)).toBeNull();
  });

  it('calculates the two alternative levers needed to reach benchmark', () => {
    const result = calculateDscrBenchmarkMath(10_000, 10_000);

    expect(result.targetDebtServiceAtBenchmark).toBe(8_000);
    expect(result.debtServiceReductionNeeded).toBe(2_000);
    expect(result.cashFlowIncreaseNeeded).toBe(2_500);
    expect(result.cashFlowSurplusAfterDebt).toBe(0);
    expect(result.additionalDebtServiceCapacity).toBe(0);
  });

  it('calculates surplus debt-service capacity above benchmark', () => {
    const result = calculateDscrBenchmarkMath(15_000, 10_000);

    expect(result.targetDebtServiceAtBenchmark).toBe(12_000);
    expect(result.debtServiceReductionNeeded).toBe(0);
    expect(result.cashFlowIncreaseNeeded).toBe(0);
    expect(result.cashFlowSurplusAfterDebt).toBe(5_000);
    expect(result.additionalDebtServiceCapacity).toBe(2_000);
  });
});

describe('pro forma debt-service timing', () => {
  it('applies the proposed annual payment to every pro forma year and prorates YTD', () => {
    expect(buildAnnualizedLoanPayments(12_000, '03')).toEqual({
      '2024': 12_000,
      '2025': 12_000,
      '2026YTD': 3_000,
    });
  });
});
