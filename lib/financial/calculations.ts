import type { Debt } from '@/app/(components)/BusinessDebtsStep';
import type {
  FinancialsPayload,
  FullFinancialData,
  NumericFinancialData,
} from '@/app/(components)/FinancialsStep';

export const CASH_FLOW_YEARS = ['2024', '2025', '2026YTD'] as const;
export type CashFlowYear = (typeof CASH_FLOW_YEARS)[number];

const MONTH_MAP: Record<string, number> = {
  January: 1,
  February: 2,
  March: 3,
  April: 4,
  May: 5,
  June: 6,
  July: 7,
  August: 8,
  September: 9,
  October: 10,
  November: 11,
  December: 12,
};

const FINANCIAL_FIELDS: Array<keyof FullFinancialData> = [
  'revenue',
  'cogs',
  'operatingExpenses',
  'otherIncome',
  'interestIncome',
  'nonRecurringIncome',
  'nonRecurringExpenses',
  'depreciation',
  'amortization',
  'interest',
  'taxes',
];

export type DebtSummary = {
  monthlyDebtService: number;
  annualDebtService: number;
  totalCreditBalance: number;
  totalCreditLimit: number;
  creditUtilizationRate: number | null;
  categoryTotals: Record<string, {
    totalMonthlyPayment: number;
    totalOriginalLoanAmount: number;
    totalOutstandingBalance: number;
  }>;
  totalDebtService: Record<CashFlowYear, number>;
};

export type CashFlowDebtMetrics = {
  debtSummary: DebtSummary;
  annualDebtServices: Record<CashFlowYear, number>;
  annualizedLoanPayments: Record<CashFlowYear, number>;
  totalDebtService: Record<CashFlowYear, number>;
};

export type CashFlowDscrResults = Record<CashFlowYear, number | null>;

export function parseCurrencyLike(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value !== 'string') {
    return 0;
  }

  const normalized = value.replace(/[$,%\s,]/g, '');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getYtdMonthNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(12, Math.trunc(value)));
  }

  if (typeof value !== 'string') {
    return 0;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return 0;
  }

  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Math.min(12, Number.parseInt(trimmed, 10)));
  }

  return MONTH_MAP[trimmed] ?? 0;
}

export function parseStoredTermMonths(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.trunc(value));
  }

  if (typeof value !== 'string') {
    return 0;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return 0;
  }

  const numeric = Number.parseFloat(trimmed.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 0;
  }

  if (/year/i.test(trimmed)) {
    return Math.round(numeric * 12);
  }

  return Math.round(numeric);
}

export function formatTermForStorage(value: unknown): string | null {
  const months = parseStoredTermMonths(value);
  if (!months) {
    return null;
  }

  return String(months);
}

export function formatLoanTermLabel(value: unknown): string {
  const months = parseStoredTermMonths(value);
  if (!months) {
    return 'N/A';
  }

  if (months % 12 === 0) {
    const years = months / 12;
    return `${years} ${years === 1 ? 'Year' : 'Years'}`;
  }

  return `${months} Months`;
}

function toStringValue(value: unknown): string {
  if (value == null) {
    return '';
  }

  return String(value);
}

export function normalizeFullFinancialInput(raw: Partial<FullFinancialData> | undefined | null): FullFinancialData {
  return {
    revenue: toStringValue(raw?.revenue),
    cogs: toStringValue(raw?.cogs),
    operatingExpenses: toStringValue(raw?.operatingExpenses),
    otherIncome: toStringValue(raw?.otherIncome),
    interestIncome: toStringValue(raw?.interestIncome),
    nonRecurringIncome: toStringValue(raw?.nonRecurringIncome),
    nonRecurringExpenses: toStringValue(raw?.nonRecurringExpenses),
    depreciation: toStringValue(raw?.depreciation),
    amortization: toStringValue(raw?.amortization),
    interest: toStringValue(raw?.interest),
    taxes: toStringValue(raw?.taxes),
  };
}

// Stage 1: Calculate Operating Income (GAAP-compliant)
export function calculateOperatingIncome(
  raw: Partial<FullFinancialData> | Partial<NumericFinancialData> | undefined | null,
): number {
  const revenue = parseCurrencyLike(raw?.revenue);
  const cogs = parseCurrencyLike(raw?.cogs);
  const operatingExpenses = parseCurrencyLike(raw?.operatingExpenses);
  
  return revenue - cogs - operatingExpenses;
}

// Stage 1: Calculate Net Income (GAAP-compliant)
export function calculateNetIncome(
  raw: Partial<FullFinancialData> | Partial<NumericFinancialData> | undefined | null,
): number {
  const operatingIncome = calculateOperatingIncome(raw);
  const otherIncome = parseCurrencyLike(raw?.otherIncome);
  const interestIncome = parseCurrencyLike(raw?.interestIncome);
  const nonRecurringIncome = parseCurrencyLike(raw?.nonRecurringIncome);
  const nonRecurringExpenses = parseCurrencyLike(raw?.nonRecurringExpenses);
  const depreciation = parseCurrencyLike(raw?.depreciation);
  const amortization = parseCurrencyLike(raw?.amortization);
  const interestExpense = parseCurrencyLike(raw?.interest);
  const taxes = parseCurrencyLike(raw?.taxes);

  return operatingIncome
    + otherIncome
    + interestIncome
    + nonRecurringIncome
    - nonRecurringExpenses
    - depreciation
    - amortization
    - interestExpense
    - taxes;
}

// Stage 2: Calculate EBITDA from Net Income
export function calculateEBITDA(
  raw: Partial<FullFinancialData> | Partial<NumericFinancialData> | undefined | null,
): number {
  const netIncome = calculateNetIncome(raw);
  const interestExpense = parseCurrencyLike(raw?.interest);
  const taxes = parseCurrencyLike(raw?.taxes);
  const depreciation = parseCurrencyLike(raw?.depreciation);
  const amortization = parseCurrencyLike(raw?.amortization);
  
  return netIncome + interestExpense + taxes + depreciation + amortization;
}

// Stage 3: Calculate Adjusted EBITDA (lender analysis)
export function calculateAdjustedEBITDA(
  raw: Partial<FullFinancialData> | Partial<NumericFinancialData> | undefined | null,
): number {
  const ebitda = calculateEBITDA(raw);
  const nonRecurringExpenses = parseCurrencyLike(raw?.nonRecurringExpenses);
  const nonRecurringIncome = parseCurrencyLike(raw?.nonRecurringIncome);
  
  return ebitda + nonRecurringExpenses - nonRecurringIncome;
}

// Legacy function for backward compatibility - now uses the new pure functions
export function calculateFinancialSummary(
  raw: Partial<FullFinancialData> | Partial<NumericFinancialData> | undefined | null,
): NumericFinancialData {
  const revenue = parseCurrencyLike(raw?.revenue);
  const cogs = parseCurrencyLike(raw?.cogs);
  const operatingExpenses = parseCurrencyLike(raw?.operatingExpenses);
  const otherIncome = parseCurrencyLike(raw?.otherIncome);
  const interestIncome = parseCurrencyLike(raw?.interestIncome);
  const nonRecurringIncome = parseCurrencyLike(raw?.nonRecurringIncome);
  const nonRecurringExpenses = parseCurrencyLike(raw?.nonRecurringExpenses);
  const depreciation = parseCurrencyLike(raw?.depreciation);
  const amortization = parseCurrencyLike(raw?.amortization);
  const interest = parseCurrencyLike(raw?.interest);
  const taxes = parseCurrencyLike(raw?.taxes);

  const grossProfit = revenue - cogs;
  const operatingIncome = calculateOperatingIncome(raw);
  const netIncome = calculateNetIncome(raw);
  const ebitda = calculateEBITDA(raw);
  const adjustedEbitda = calculateAdjustedEBITDA(raw);

  return {
    revenue,
    cogs,
    operatingExpenses,
    otherIncome,
    interestIncome,
    nonRecurringIncome,
    nonRecurringExpenses,
    depreciation,
    amortization,
    interest,
    taxes,
    expenses: operatingExpenses,
    netIncome,
    ebitda,
    grossProfit,
    operatingIncome,
    adjustedEbitda,
  };
}

function hasAnyFinancialInput(input: FullFinancialData): boolean {
  return FINANCIAL_FIELDS.some((field) => input[field].trim() !== '');
}

type StoredFinancialYear = Record<string, unknown>;

export function normalizeFinancialsPayload(rawFinancials: unknown): FinancialsPayload {
  let source: Record<string, unknown> = {};
  if (typeof rawFinancials === 'string') {
    try {
      source = JSON.parse(rawFinancials) as Record<string, unknown>;
    } catch {
      source = {};
    }
  } else if (rawFinancials && typeof rawFinancials === 'object') {
    source = rawFinancials as Record<string, unknown>;
  }

  const normalizeYear = (
    rawYear: StoredFinancialYear | undefined,
    fallbackYear: StoredFinancialYear | undefined,
  ) => {
    const candidate = rawYear ?? fallbackYear ?? {};
    const input = normalizeFullFinancialInput((candidate.input ?? candidate) as Partial<FullFinancialData>);
    const summarySource =
      hasAnyFinancialInput(input)
        ? input
        : (candidate.summary ?? {}) as Partial<NumericFinancialData>;

    return {
      input,
      summary: calculateFinancialSummary(summarySource),
      ...(candidate.skip != null ? { skip: Boolean(candidate.skip) } : {}),
      ...(candidate.ytdMonth != null ? { ytdMonth: toStringValue(candidate.ytdMonth) } : {}),
      ...(candidate.aiExtraction && typeof candidate.aiExtraction === 'object' && !Array.isArray(candidate.aiExtraction)
        ? { aiExtraction: candidate.aiExtraction as Record<string, unknown> }
        : {}),
    };
  };

  const asStoredYear = (value: unknown): StoredFinancialYear | undefined => (
    value && typeof value === 'object' && !Array.isArray(value) ? value as StoredFinancialYear : undefined
  );

  return {
    year2024: normalizeYear(asStoredYear(source.year2024), asStoredYear(source.year2023)),
    year2025: normalizeYear(asStoredYear(source.year2025), asStoredYear(source.year2024)),
    year2026YTD: normalizeYear(asStoredYear(source.year2026YTD), asStoredYear(source.year2025YTD)),
  };
}

function roundCurrencyValue(value: number): number {
  return Math.round(value * 100) / 100;
}

export function selectValidatedEbitda(financials: FinancialsPayload): number | null {
  const ytdMonths = getYtdMonthNumber(financials.year2026YTD.ytdMonth);
  if (hasAnyFinancialInput(financials.year2026YTD.input) && ytdMonths > 0) {
    return roundCurrencyValue((financials.year2026YTD.summary.ebitda / ytdMonths) * 12);
  }
  if (hasAnyFinancialInput(financials.year2025.input)) {
    return roundCurrencyValue(financials.year2025.summary.ebitda);
  }
  if (hasAnyFinancialInput(financials.year2024.input)) {
    return roundCurrencyValue(financials.year2024.summary.ebitda);
  }
  return null;
}

type CashFlowAnalysisSelectionRow = {
  financials?: unknown;
  debts?: unknown;
  dscr?: unknown;
};

function containsNumericValue(value: unknown, depth = 0): boolean {
  if (depth > 5 || value == null) return false;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return value.trim() !== '' && Number.isFinite(Number(value));
  if (Array.isArray(value)) return value.some((entry) => containsNumericValue(entry, depth + 1));
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((entry) => containsNumericValue(entry, depth + 1));
  }
  return false;
}

export function hasMeaningfulCashFlowAnalysisData(row: CashFlowAnalysisSelectionRow | null | undefined): boolean {
  if (!row) return false;

  const financials = normalizeFinancialsPayload(row.financials);
  if (
    hasAnyFinancialInput(financials.year2024.input) ||
    hasAnyFinancialInput(financials.year2025.input) ||
    hasAnyFinancialInput(financials.year2026YTD.input)
  ) {
    return true;
  }

  const debts = row.debts;
  if (Array.isArray(debts) && debts.length > 0) return true;
  if (debts && typeof debts === 'object' && !Array.isArray(debts)) {
    const debtRecord = debts as Record<string, unknown>;
    if (debtRecord.reportGenerated === true) return true;
    if (Array.isArray(debtRecord.entries) && debtRecord.entries.length > 0) return true;
    const noDebtCategories = debtRecord.noDebtCategories;
    if (
      noDebtCategories &&
      typeof noDebtCategories === 'object' &&
      !Array.isArray(noDebtCategories) &&
      Object.values(noDebtCategories as Record<string, unknown>).some(Boolean)
    ) {
      return true;
    }
  }

  return containsNumericValue(row.dscr);
}

export function selectPreferredCashFlowAnalysis<T extends CashFlowAnalysisSelectionRow>(rows: T[] | null | undefined): T | null {
  if (!rows?.length) return null;
  return rows.find((row) => hasMeaningfulCashFlowAnalysisData(row)) ?? rows[0] ?? null;
}

export function calculateDebtSummary(debts: Debt[]): DebtSummary {
  const categories = [
    'REAL_ESTATE',
    'VEHICLE_EQUIPMENT',
    'CREDIT_CARD',
    'LINE_OF_CREDIT',
    'OTHER',
  ];
  const categoryTotals: DebtSummary['categoryTotals'] = {};
  let monthlyDebtService = 0;
  let totalCreditBalance = 0;
  let totalCreditLimit = 0;

  for (const category of categories) {
    const filtered = debts.filter((debt) => debt.category === category);
    const totalMonthlyPayment = filtered.reduce(
      (sum, debt) => sum + parseCurrencyLike(debt.monthlyPayment),
      0,
    );
    const totalOriginalLoanAmount = filtered.reduce(
      (sum, debt) => sum + parseCurrencyLike(debt.originalLoanAmount),
      0,
    );
    const totalOutstandingBalance = filtered.reduce(
      (sum, debt) => sum + parseCurrencyLike(debt.outstandingBalance),
      0,
    );

    categoryTotals[category] = {
      totalMonthlyPayment,
      totalOriginalLoanAmount,
      totalOutstandingBalance,
    };
    monthlyDebtService += totalMonthlyPayment;

    if (category === 'CREDIT_CARD' || category === 'LINE_OF_CREDIT') {
      totalCreditBalance += totalOutstandingBalance;
      totalCreditLimit += totalOriginalLoanAmount;
    }
  }

  const annualDebtService = monthlyDebtService * 12;
  const creditUtilizationRate = totalCreditLimit > 0 ? totalCreditBalance / totalCreditLimit : null;

  return {
    monthlyDebtService,
    annualDebtService,
    totalCreditBalance,
    totalCreditLimit,
    creditUtilizationRate,
    categoryTotals,
    totalDebtService: {
      '2024': annualDebtService,
      '2025': annualDebtService,
      '2026YTD': 0,
    },
  };
}

export function buildAnnualizedLoanPayments(
  annualizedLoan: unknown,
  ytdMonth: unknown,
): Record<CashFlowYear, number> {
  const annualizedLoanValue = parseCurrencyLike(annualizedLoan);
  const months = getYtdMonthNumber(ytdMonth);

  return {
    '2024': annualizedLoanValue,
    '2025': annualizedLoanValue,
    '2026YTD': months > 0 ? (annualizedLoanValue * months) / 12 : 0,
  };
}

export function buildDebtMetrics(
  debts: Debt[],
  annualizedLoan: unknown,
  ytdMonth: unknown,
): CashFlowDebtMetrics {
  const debtSummary = calculateDebtSummary(debts);
  const ytdMonths = getYtdMonthNumber(ytdMonth);
  const annualDebtServices: Record<CashFlowYear, number> = {
    '2024': debtSummary.annualDebtService,
    '2025': debtSummary.annualDebtService,
    '2026YTD': ytdMonths > 0 ? debtSummary.monthlyDebtService * ytdMonths : 0,
  };
  const annualizedLoanPayments = buildAnnualizedLoanPayments(annualizedLoan, ytdMonth);
  const totalDebtService: Record<CashFlowYear, number> = {
    '2024': annualDebtServices['2024'] + annualizedLoanPayments['2024'],
    '2025': annualDebtServices['2025'] + annualizedLoanPayments['2025'],
    '2026YTD': annualDebtServices['2026YTD'] + annualizedLoanPayments['2026YTD'],
  };

  return {
    debtSummary: {
      ...debtSummary,
      totalDebtService,
    },
    annualDebtServices,
    annualizedLoanPayments,
    totalDebtService,
  };
}

export function calculateDscrResults(
  financials: FinancialsPayload,
  annualDebtServices: Record<CashFlowYear, number>,
  annualizedLoanPayments: Record<CashFlowYear, number>,
): CashFlowDscrResults {
  return {
    '2024': calculateDscrForYear(financials.year2024?.summary, annualDebtServices['2024'], annualizedLoanPayments['2024']),
    '2025': calculateDscrForYear(financials.year2025?.summary, annualDebtServices['2025'], annualizedLoanPayments['2025']),
    '2026YTD': calculateDscrForYear(financials.year2026YTD?.summary, annualDebtServices['2026YTD'], annualizedLoanPayments['2026YTD']),
  };
}

export function calculateDscrForYear(
  summary: Partial<NumericFinancialData> | undefined,
  annualDebtService: number,
  annualizedLoanPayment: number,
): number | null {
  const denominator = annualDebtService + annualizedLoanPayment;
  const numerator = parseCurrencyLike(summary?.adjustedEbitda);

  if (denominator <= 0) {
    return null;
  }

  return numerator / denominator;
}

export function roundDscrMap(values: CashFlowDscrResults): CashFlowDscrResults {
  return {
    '2024': values['2024'] == null ? null : Math.round(values['2024'] * 100) / 100,
    '2025': values['2025'] == null ? null : Math.round(values['2025'] * 100) / 100,
    '2026YTD': values['2026YTD'] == null ? null : Math.round(values['2026YTD'] * 100) / 100,
  };
}

export function formatCreditUtilizationRate(value: number | null): string | null {
  if (value == null) {
    return null;
  }

  return `${(value * 100).toFixed(1)}%`;
}
