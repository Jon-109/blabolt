import { describe, expect, it } from 'vitest';
import { calculateBorrowerReadiness, getPurposeAssumptions, mergeBorrowerReadinessInputs } from '@/lib/borrower-readiness';

describe('calculateBorrowerReadiness', () => {
  it('recommends packaging for a strong straightforward request', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      monthlyNetIncome: 18000,
      currentMonthlyDebtService: 3000,
      creditScore: 730,
      yearsInBusiness: 5,
      sbaInterest: 'no',
    });

    expect(result.dscr).toBeGreaterThan(1.4);
    expect(['ready', 'strong_ready']).toContain(result.band);
    expect(result.recommendedAction).toBe('loan_packaging');
    expect(result.scoreBreakdown.cashFlow).toBeGreaterThan(40);
  });

  it('derives operating history from the business start month when available', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      monthlyNetIncome: 18000,
      currentMonthlyDebtService: 3000,
      creditScore: 730,
      yearsInBusiness: 0,
      businessStartDate: '2000-01',
      sbaInterest: 'no',
    });

    expect(result.scoreBreakdown.timeInBusiness).toBe(10);
  });

  it('recommends repair when cash flow does not cover debt', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Working Capital',
      loanAmount: 200000,
      monthlyNetIncome: 5000,
      currentMonthlyDebtService: 4000,
      creditScore: 710,
      yearsInBusiness: 4,
      sbaInterest: 'no',
    });

    expect(result.dscr).toBeLessThan(1);
    expect(result.band).toBe('not_ready');
    expect(result.recommendedAction).toBe('repair_structure');
  });

  it('handles negative cash flow as a valid but not-ready DSCR result', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Working Capital',
      loanAmount: 100000,
      monthlyNetIncome: -2500,
      currentMonthlyDebtService: 1000,
      creditScore: 720,
      yearsInBusiness: 4,
      sbaInterest: 'no',
    });

    expect(result.dscr).toBeLessThan(0);
    expect(result.band).toBe('not_ready');
    expect(result.recommendedAction).toBe('repair_structure');
  });

  it('treats weak credit as a material readiness constraint', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Working Capital',
      loanAmount: 75000,
      monthlyNetIncome: 20000,
      currentMonthlyDebtService: 1000,
      creditScore: 560,
      yearsInBusiness: 6,
      sbaInterest: 'no',
    });

    expect(result.band).toBe('not_ready');
    expect(result.concerns.join(' ')).toContain('credit');
  });

  it('routes complex SBA or acquisition requests toward brokering when otherwise ready', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Business Acquisition',
      loanAmount: 900000,
      monthlyNetIncome: 55000,
      currentMonthlyDebtService: 4000,
      creditScore: 760,
      yearsInBusiness: 7,
      sbaInterest: 'yes',
    });

    expect(['ready', 'strong_ready']).toContain(result.band);
    expect(result.recommendedAction).toBe('loan_brokering');
    expect(result.sbaFitNote).toContain('SBA 7(a)');
  });

  it('does not treat unknown credit as ready even when cash flow is strong', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      monthlyNetIncome: 18000,
      currentMonthlyDebtService: 3000,
      creditScore: null,
      creditScoreKnown: false,
      yearsInBusiness: 5,
      sbaInterest: 'no',
    });

    expect(result.band).toBe('borderline');
    expect(result.recommendedAction).toBe('validate_cash_flow');
    expect(result.completenessPct).toBe(100);
    expect(result.concerns.join(' ')).toContain('Credit is still unknown');
  });

  it('keeps fair-but-gray-zone credit in validate-first territory', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      monthlyNetIncome: 18000,
      currentMonthlyDebtService: 3000,
      creditScore: 660,
      yearsInBusiness: 5,
      sbaInterest: 'no',
    });

    expect(result.band).toBe('borderline');
    expect(result.recommendedAction).toBe('validate_cash_flow');
  });

  it('explains missing cash-flow validation without calling the request weak', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      creditScore: 730,
      yearsInBusiness: 5,
      sbaInterest: 'no',
    });

    expect(result.band).toBe('borderline');
    expect(result.recommendedAction).toBe('validate_cash_flow');
    expect(result.label).toBe('Ready for cash-flow validation');
    expect(result.summary).toContain('has not been validated yet');
  });

  it('treats an explicit pre-qualification skip as a deliberate path forward', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      skipped: true,
    });

    expect(result.band).toBe('ready');
    expect(result.recommendedAction).toBe('loan_packaging');
  });

  it('uses validated DSCR when available', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Working Capital',
      loanAmount: 100000,
      monthlyNetIncome: 10000,
      currentMonthlyDebtService: 9000,
      creditScore: 700,
      yearsInBusiness: 3,
      validatedDscr: 1.42,
    });

    expect(result.dscr).toBe(1.42);
  });

  it('does not present SBA 7(a) as relevant above the standard maximum', () => {
    const result = calculateBorrowerReadiness({
      loanPurpose: 'Working Capital',
      loanAmount: 6000000,
      monthlyNetIncome: 180000,
      currentMonthlyDebtService: 10000,
      creditScore: 760,
      yearsInBusiness: 8,
      sbaInterest: 'yes',
    });

    expect(result.sbaFitNote).toBeNull();
  });
});

describe('getPurposeAssumptions', () => {
  it('maps packaging loan purposes to calculator assumptions', () => {
    expect(getPurposeAssumptions('Commercial Real Estate Purchase').termMonths).toBe(120);
    expect(getPurposeAssumptions('Revolving Line of Credit').interestOnly).toBe(true);
  });
});

describe('mergeBorrowerReadinessInputs', () => {
  it('lets newer partial local inputs override without erasing existing profile details', () => {
    const merged = mergeBorrowerReadinessInputs(
      {
        firstName: 'Jordan',
        businessName: 'Summit Services LLC',
        creditScore: 730,
        yearsInBusiness: 5,
        sbaInterest: 'no',
      },
      {
        loanPurpose: 'Equipment Purchase',
        loanAmount: 150000,
        monthlyNetIncome: 18000,
        currentMonthlyDebtService: 3000,
      },
    );

    expect(merged).toMatchObject({
      firstName: 'Jordan',
      businessName: 'Summit Services LLC',
      creditScore: 730,
      yearsInBusiness: 5,
      sbaInterest: 'no',
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
      monthlyNetIncome: 18000,
      currentMonthlyDebtService: 3000,
    });
  });
});
