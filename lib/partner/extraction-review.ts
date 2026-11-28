type AnyRow = Record<string, unknown>;

export type ExtractionFieldReviewStatus = 'matches' | 'differs' | 'missing_in_extraction' | 'missing_in_current';

export type ExtractionFieldReview = {
  key: string;
  label: string;
  extractedValue: number | null;
  currentValue: number | null;
  status: ExtractionFieldReviewStatus;
  difference: number | null;
};

export type ExtractionReviewDetails = {
  fields: ExtractionFieldReview[];
  changedFieldCount: number;
  notes: string | null;
  reconciliation: {
    netIncome: number | null;
    depreciation: number | null;
    amortization: number | null;
    interestExpense: number | null;
    taxes: number | null;
    ebitda: number | null;
    nonRecurringExpenses: number | null;
    nonRecurringIncome: number | null;
    adjustedEbitda: number | null;
    annualDebtService: number | null;
    dscr: number | null;
  };
};

const FIELD_MAP: Array<{ key: string; rawKey: string; label: string }> = [
  { key: 'revenue', rawKey: 'revenue', label: 'Revenue' },
  { key: 'costOfGoodsSold', rawKey: 'cost_of_goods_sold', label: 'Cost of goods sold' },
  { key: 'operatingExpenses', rawKey: 'operating_expenses', label: 'Operating expenses' },
  { key: 'otherIncome', rawKey: 'other_income', label: 'Other income' },
  { key: 'interestIncome', rawKey: 'interest_income', label: 'Interest income' },
  { key: 'nonRecurringIncome', rawKey: 'non_recurring_income', label: 'Non-recurring income' },
  { key: 'nonRecurringExpenses', rawKey: 'non_recurring_expenses', label: 'Non-recurring expenses' },
  { key: 'taxes', rawKey: 'taxes', label: 'Income taxes' },
  { key: 'rentExpense', rawKey: 'rent_expense', label: 'Rent expense' },
  { key: 'payrollExpense', rawKey: 'payroll_expense', label: 'Payroll expense' },
  { key: 'depreciation', rawKey: 'depreciation', label: 'Depreciation' },
  { key: 'amortization', rawKey: 'amortization', label: 'Amortization' },
  { key: 'interestExpense', rawKey: 'interest_expense', label: 'Interest expense' },
  { key: 'ownerCompensation', rawKey: 'owner_compensation', label: 'Owner compensation' },
  { key: 'netIncome', rawKey: 'net_income', label: 'Net income' },
];

function numericValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/[$,\s]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function valuesMatch(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(500, Math.max(Math.abs(left), Math.abs(right)) * 0.02);
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = numericValue(value);
    if (parsed != null) return parsed;
  }
  return null;
}

export function deriveExtractionReviewDetails(period: AnyRow): ExtractionReviewDetails {
  const raw = period.data && typeof period.data === 'object' && !Array.isArray(period.data)
    ? period.data as AnyRow
    : {};
  const fields = FIELD_MAP.flatMap((config) => {
    const extractedValue = numericValue(raw[config.rawKey]);
    const currentValue = numericValue(period[config.key]);
    if (extractedValue == null && currentValue == null) return [];
    let status: ExtractionFieldReviewStatus = 'matches';
    if (extractedValue == null) status = 'missing_in_extraction';
    else if (currentValue == null) status = 'missing_in_current';
    else if (!valuesMatch(extractedValue, currentValue)) status = 'differs';
    return [{
      key: config.key,
      label: config.label,
      extractedValue,
      currentValue,
      status,
      difference: extractedValue != null && currentValue != null ? Math.round(Math.abs(extractedValue - currentValue) * 100) / 100 : null,
    }];
  });

  return {
    fields,
    changedFieldCount: fields.filter((field) => field.status !== 'matches').length,
    notes: typeof raw.notes === 'string' && raw.notes.trim()
      ? raw.notes
      : typeof period.notes === 'string' && period.notes.trim()
        ? period.notes
        : null,
    reconciliation: {
      netIncome: firstNumber(period.netIncome, raw.net_income),
      depreciation: firstNumber(period.depreciation, raw.depreciation),
      amortization: firstNumber(period.amortization, raw.amortization),
      interestExpense: firstNumber(period.interestExpense, raw.interest_expense),
      taxes: firstNumber(period.taxes, raw.taxes),
      ebitda: firstNumber(period.ebitda),
      nonRecurringExpenses: firstNumber(period.nonRecurringExpenses, raw.non_recurring_expenses),
      nonRecurringIncome: firstNumber(period.nonRecurringIncome, raw.non_recurring_income),
      adjustedEbitda: firstNumber(period.adjustedEbitda, period.adjusted_ebitda, period.ebitda),
      annualDebtService: firstNumber(period.annualDebtService, period.annual_debt_service),
      dscr: firstNumber(period.dscr),
    },
  };
}
