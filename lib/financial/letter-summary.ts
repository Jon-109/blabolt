import { normalizeDscrSnapshot, type AnyRow } from '@/lib/admin/client-dashboard';
import { CASH_FLOW_YEARS, getYtdMonthNumber, normalizeFinancialsPayload, parseCurrencyLike } from './calculations';

type CashFlowSummaryYear = {
  label: string;
  revenue: number | null;
  netIncome: number | null;
  ebitda: number | null;
  adjustedEbitda: number | null;
  debtService: number | null;
  dscr: number | null;
};

export type CashFlowSummary = {
  id: string;
  updatedAt: string | null;
  years: CashFlowSummaryYear[];
};

export function buildCashFlowSummary(cashFlowAnalysis: AnyRow | null): CashFlowSummary | null {
  if (!cashFlowAnalysis?.id) {
    return null;
  }

  const financials = normalizeFinancialsPayload(cashFlowAnalysis.financials);
  const dscrSnapshot = normalizeDscrSnapshot(cashFlowAnalysis.dscr ?? null);
  const debts = cashFlowAnalysis.debts && typeof cashFlowAnalysis.debts === 'object'
    ? cashFlowAnalysis.debts as AnyRow
    : {};
  if (debts.reportGenerated === false) return null;
  const totalDebtService = debts.totalDebtService && typeof debts.totalDebtService === 'object'
    ? debts.totalDebtService as Record<string, unknown>
    : debts.annualDebtService && typeof debts.annualDebtService === 'object'
      ? debts.annualDebtService as Record<string, unknown>
      : {};

  const years = CASH_FLOW_YEARS.map((yearKey) => {
    const financialKey = yearKey === '2026YTD' ? 'year2026YTD' : `year${yearKey}`;
    const yearPayload = financials[financialKey as keyof typeof financials];
    const summary = yearPayload.summary;
    const hasFinancialInput = Object.values(yearPayload.input ?? {}).some(
      (value) => value !== '' && value !== null && value !== undefined,
    );
    const ytdMonths = yearKey === '2026YTD' ? getYtdMonthNumber(financials.year2026YTD.ytdMonth) : 0;
    const debtService = parseCurrencyLike(totalDebtService[yearKey]);

    return {
      label: yearKey === '2026YTD' ? `2026 YTD${ytdMonths ? ` (${ytdMonths} mo)` : ''}` : yearKey,
      revenue: hasFinancialInput ? summary.revenue : null,
      netIncome: hasFinancialInput ? summary.netIncome : null,
      ebitda: hasFinancialInput ? summary.ebitda : null,
      adjustedEbitda: hasFinancialInput ? summary.adjustedEbitda : null,
      debtService: debtService || null,
      dscr: hasFinancialInput ? dscrSnapshot.values[yearKey] ?? null : null,
    };
  }).filter((year) => year.ebitda != null);

  return years.length > 0
    ? {
        id: String(cashFlowAnalysis.id),
        updatedAt: typeof cashFlowAnalysis.updated_at === 'string' ? cashFlowAnalysis.updated_at : null,
        years,
      }
    : null;
}
