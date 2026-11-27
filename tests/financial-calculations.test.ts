import { describe, expect, it } from 'vitest';
import {
  calculateAdjustedEBITDA,
  calculateEBITDA,
  calculateNetIncome,
} from '@/lib/financial/calculations';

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
