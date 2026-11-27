import type { FinancialPeriodInput } from '@/lib/partner/portfolio-os';

export function numberInput(value: number | null | undefined): string {
  return value == null ? '' : String(Math.round(value * 100) / 100);
}


export function mergeExtractedCashFlowInput(
  existingInput: Record<string, unknown>,
  input: FinancialPeriodInput,
  priorAiValues: Record<string, unknown>,
) {
  const extractedValues: Record<string, number | null | undefined> = {
    revenue: input.revenue,
    cogs: input.costOfGoodsSold,
    operatingExpenses: input.operatingExpenses,
    otherIncome: input.otherIncome,
    interestIncome: input.interestIncome,
    nonRecurringIncome: input.nonRecurringIncome,
    nonRecurringExpenses: input.nonRecurringExpenses,
    depreciation: input.depreciation,
    amortization: input.amortization,
    interest: input.interestExpense,
    taxes: input.taxes,
  };
  const merged = { ...existingInput };
  const aiValues: Record<string, string | null> = {};
  for (const [field, value] of Object.entries(extractedValues)) {
    const existing = typeof merged[field] === 'string' ? String(merged[field]).trim() : '';
    const nextValue = numberInput(value);
    const hadPriorAiValue = Object.prototype.hasOwnProperty.call(priorAiValues, field);
    const priorAiValue = priorAiValues[field] == null ? '' : String(priorAiValues[field]).trim();
    const stillAiManaged = hadPriorAiValue && existing === priorAiValue;
    const blankNeverAiManaged = !existing && !hadPriorAiValue;
    if (blankNeverAiManaged || stillAiManaged) {
      merged[field] = nextValue;
      aiValues[field] = value == null ? null : nextValue;
    }
  }
  return { merged, aiValues };
}
