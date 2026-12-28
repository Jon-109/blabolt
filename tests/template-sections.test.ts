import { describe, expect, it } from 'vitest';
import { getBalanceSheetProgress } from '@/lib/templates/balance-sheet-progress';
import { getBusinessDebtSummaryProgress } from '@/lib/templates/business-debt-summary-progress';
import { getIncomeStatementProgress } from '@/lib/templates/income-statement-progress';
import { getPersonalDebtSummaryProgress } from '@/lib/templates/personal-debt-summary-progress';
import { getPersonalFinancialStatementProgress } from '@/lib/templates/personal-financial-statement-progress';
import type { BalanceSheetData, IncomeStatementData, PersonalFinancialStatementData } from '@/lib/templates/types';

describe('template section counts', () => {
  it('counts zero but not a cleared amount, and keeps review separate', () => {
    const income = getIncomeStatementProgress({
      revenue: { grossSales: 0, serviceRevenue: 600, otherRevenue: undefined },
    } as IncomeStatementData);
    expect(income.sections[1]).toEqual({ answered: 2, total: 3 });
    expect(income.sections.at(-1)).toEqual({ answered: 0, total: 1 });
    const balance = getBalanceSheetProgress({
      assets: { inventory: 0, investments: 500 },
    } as BalanceSheetData);
    expect(balance.sections.find(({ id }) => id === 'current_assets')?.answered).toBe(1);
    expect(balance.sections.find(({ id }) => id === 'noncurrent_assets')?.answered).toBe(1);
  });

  it('distinguishes no accounts, unanswered questions and an incomplete revolving account', () => {
    const progress = getBusinessDebtSummaryProgress({
      asOfDate: '2026-01-01',
      businessInfo: { name: 'Example' },
      debts: [{ category: 'credit_cards', creditor: 'Bank', originalAmount: 0, currentBalance: 0 }],
      uiState: { selectedCounts: { credit_cards: 1, term_loans: 0 } },
    });
    expect(progress.categories).toEqual(expect.arrayContaining([
      { id: 'credit_cards', answered: 3, total: 5 },
      { id: 'term_loans', answered: 1, total: 1 },
      { id: 'vehicle_equipment', answered: 0, total: 1 },
      { id: 'other_debt', answered: 0, total: 4 },
    ]));
  });

  it('requires an explicit answer to each personal debt question', () => {
    const progress = getPersonalDebtSummaryProgress({
      asOfDate: '2026-01-01',
      personalInfo: { name: 'Example' },
      debts: [],
      uiState: { otherDebtSelections: { taxDebt: false }, customOtherDebtDecision: 'no' },
    });
    expect(progress.categories.at(-1)).toEqual({ id: 'other_debt', answered: 2, total: 5 });
  });

  it('counts conditional collateral, property and vehicle choices, and signature separately', () => {
    const draft = {
      liabilityDetails: { hasPersonalLoans: 'yes', personalLoans: [{ loanType: 'auto', isSecured: 'yes' }] },
      eSignature: { attested: true, fullName: ' ' },
    } as unknown as PersonalFinancialStatementData;
    const before = getPersonalFinancialStatementProgress(draft);
    const after = getPersonalFinancialStatementProgress({
      ...draft,
      progressState: { realEstateCountChosen: true, vehicleCountChosen: true },
      liabilityDetails: { hasPersonalLoans: 'yes', personalLoans: [{ loanType: 'heloc' }] },
    } as PersonalFinancialStatementData);
    expect(after.sections[1]!.answered - before.sections[1]!.answered).toBe(2);
    expect(before.sections[2]!.total - after.sections[2]!.total).toBe(2);
    expect(after.sections.at(-1)).toEqual({ answered: 1, total: 2 });
  });
});
