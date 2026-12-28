import { completionPercent, countFields } from './section-progress';
import type { BusinessDebtSummaryData, PersonalDebtSummaryData } from './types';

type Debt = (BusinessDebtSummaryData | PersonalDebtSummaryData)['debts'][number];

export function debtSummaryProgress<Id extends string>(
  categoryIds: readonly Id[],
  debts: Debt[],
  name: string,
  asOfDate: string,
  selectedCounts: Partial<Record<Id, number>>,
  otherChecks: boolean[],
) {
  const info = countFields([Boolean(name?.trim()), Boolean(asOfDate)]);
  const categories = categoryIds.map((id) => {
    const rows = (debts ?? []).filter((debt) => (debt.category ?? 'other_debt') === id);
    const count = selectedCounts[id];
    const checks = id === 'other_debt' ? [...otherChecks] : [count !== undefined];
    for (const row of rows) {
      checks.push(
        Boolean(row.creditor?.trim()),
        Number.isFinite(row.currentBalance) && (row.currentBalance ?? -1) >= 0,
        Number.isFinite(row.monthlyPayment) && (row.monthlyPayment ?? -1) >= 0,
      );
      if (id === 'credit_cards' || id === 'line_of_credit') checks.push((row.creditLimit ?? 0) > 0);
    }
    if (count !== undefined && count !== rows.length) checks.push(false);
    return { id, ...countFields(checks) };
  });
  return { categories, info, percent: completionPercent([info, ...categories]) };
}
