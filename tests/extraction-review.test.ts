import { describe, expect, it } from 'vitest';
import { deriveExtractionReviewDetails } from '@/lib/partner/extraction-review';

describe('extraction review details', () => {
  it('maps raw extracted snake-case fields against stored financial period values', () => {
    const details = deriveExtractionReviewDetails({
      revenue: 1000000,
      costOfGoodsSold: 400000,
      operatingExpenses: 450000,
      depreciation: 20000,
      amortization: 5000,
      interestExpense: 15000,
      taxes: 30000,
      netIncome: 100000,
      ebitda: 170000,
      adjustedEbitda: 180000,
      data: {
        revenue: 1000000,
        cost_of_goods_sold: 400000,
        operating_expenses: 450000,
        depreciation: 20000,
        amortization: 5000,
        interest_expense: 15000,
        taxes: 30000,
        net_income: 100000,
      },
    });

    expect(details.fields).toHaveLength(8);
    expect(details.fields.every((field) => field.status === 'matches')).toBe(true);
    expect(details.changedFieldCount).toBe(0);
    expect(details.reconciliation).toMatchObject({ netIncome: 100000, ebitda: 170000, adjustedEbitda: 180000 });
  });

  it('flags material differences and missing values separately', () => {
    const details = deriveExtractionReviewDetails({
      revenue: 1000000,
      ownerCompensation: 50000,
      data: {
        revenue: 900000,
        owner_compensation: null,
        notes: 'Owner compensation was not separately stated.',
      },
    });

    expect(details.fields.find((field) => field.key === 'revenue')).toMatchObject({ status: 'differs', extractedValue: 900000, currentValue: 1000000 });
    expect(details.fields.find((field) => field.key === 'ownerCompensation')?.status).toBe('missing_in_extraction');
    expect(details.notes).toContain('not separately stated');
  });
});
