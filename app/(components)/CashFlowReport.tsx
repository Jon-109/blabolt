import React from 'react';
import { InfoIcon } from 'lucide-react';
import CashFlowBusinessDebtSummaryTemplate from '@/app/(components)/cash-flow/CashFlowBusinessDebtSummaryTemplate';
import { calculateFinancialSummary, formatLoanTermLabel } from '@/lib/financial/calculations';
import { calculateDscrBenchmarkMath, DSCR_BENCHMARK, DSCR_GAUGE_MAX, getDscrBand } from '@/lib/financial/dscr';

// --- Type Definitions ---

export interface LoanInfo {
  businessName?: string;
  loanPurpose?: string;
  desiredAmount?: number;
  estimatedPayment?: number;
  loanTerm?: number | string;
  interestRate?: number; // Changed to number only to match formatPercentage
  downPaymentPercent?: number; // Assuming it exists, as used later
  downPaymentAmount?: number; // Assuming it exists, as used later
  annualizedLoan?: number; // Assuming it exists, as used later
  proposedLoanAmount?: number; // Assuming it exists, as used later
}

export interface FinancialYearData {
  revenue?: number;
  cogs?: number;
  grossProfit?: number;
  operatingExpenses?: number;
  netIncome?: number; // Renamed from operatingIncome
  nonRecurringIncome?: number;
  nonRecurringExpenses?: number;
  depreciation?: number;
  amortization?: number;
  interestExpense?: number; // Often part of OpEx but sometimes separate
  interest?: number; // Added interest
  taxes?: number; // Added taxes
  ebitda?: number; // Often calculated, but might be input
  adjustedEbitda?: number; // New field
  ytdMonth?: string; // For YTD columns, the month number as a string
}

export interface DebtDetail {
  id?: string; // Unique identifier for the debt entry
  category: string; // e.g., 'REAL_ESTATE', 'CREDIT_CARD'
  lenderName?: string;
  debtType?: string; // e.g., 'Mortgage', 'Visa'
  monthlyPayment?: number | string;
  interestRate?: number; // Changed to number only for arithmetic
  outstandingBalance?: number | string;
  originalLoanAmount?: number | string; // Or Credit Limit for CC/LOC
  creditLimit?: number; // Added for credit cards/lines of credit
  notes?: string;
  description?: string;
}

// A wrapper for each year's financials, matching the mapped structure
export interface FinancialYearWrapped {
  input: object;
  summary: FinancialYearData;
  ytdMonth?: string;
}

export interface Financials {
  [key: string]: FinancialYearWrapped | undefined;
}


export interface DscrYearData {
  noi?: number;
  debtService?: number; // Represents ANNUAL Existing Debt Payment from Debt Summary
  annualizedLoanPayment?: number; // Represents ANNUAL New Loan Payment from Loan Info
  totalDebtService?: number; // Combined total debt service
  dscr?: number; // Calculated DSCR
}

export interface DscrResults {
  [key: string]: DscrYearData | undefined; // e.g., '2024', '2025', '2026YTD'
}

export interface CashFlowReportProps {
  loanInfo?: LoanInfo;
  financials?: Financials;
  dscr?: DscrResults;
  debts?: DebtDetail[] | { entries: DebtDetail[] } | null;
}

// --- Type Guard for debts.entries ---
function hasDebtEntries(obj: unknown): obj is { entries: DebtDetail[] } {
  return Boolean(obj) && typeof obj === 'object' && Array.isArray((obj as { entries?: unknown }).entries);
}

// --- Default Values --- 

const defaultLoanInfo: LoanInfo = {
  businessName: '',
  loanPurpose: '',
  desiredAmount: 0,
  loanTerm: 0,
  interestRate: 0,
  downPaymentPercent: 0,
  estimatedPayment: 0,
  downPaymentAmount: 0,
  annualizedLoan: 0,
  proposedLoanAmount: 0,
};

// --- Helper Functions --- 

export const formatCurrency = (value: number | null | undefined, digits: number = 0): string => {
  return `$${(value ?? 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

export const formatPercentage = (value: number | null | undefined, digits: number = 1): string => { 
  // Assuming value is 0-1 for percentage, adjust if it's 0-100
  return `${((value ?? 0) * 100).toFixed(digits)}%`; 
};

const formatRatioDollarAmount = (value: number): string => {
  return `$${value.toFixed(2)}`;
};

const toReportNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const ReportDscrGauge: React.FC<{ value: number }> = ({ value }) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const status = getDscrBand(safeValue).quickStatus;
  const pointerPosition = Math.max(0, Math.min((safeValue / DSCR_GAUGE_MAX) * 100, 100));
  const benchmarkPosition = (DSCR_BENCHMARK / DSCR_GAUGE_MAX) * 100;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">DSCR Score</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className={`text-5xl font-black tracking-[-0.05em] ${status.valueClassName}`}>
              {safeValue.toFixed(2)}
            </div>
            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${status.badgeClassName}`}>
              {status.label}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <div className="relative pt-8">
          <div className="h-4 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
            <div className="h-full w-full bg-[linear-gradient(90deg,#ef4444_0%,#f59e0b_50%,#10b981_100%)]" />
          </div>
          <div
            className="absolute top-1 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${benchmarkPosition}%` }}
          >
            <div className="rounded-full bg-slate-900 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
              {DSCR_BENCHMARK.toFixed(2)}x
            </div>
            <div className="mt-1 h-5 w-px bg-slate-900" />
          </div>
          <div
            className="absolute top-5 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${pointerPosition}%` }}
          >
            <div className={`flex h-8 w-8 items-center justify-center rounded-full border-4 border-white shadow-lg ${status.panelClassName}`}>
              <div className={`h-2.5 w-2.5 rounded-full ${status.valueClassName.replace('text', 'bg')}`} />
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
          <span>0.00</span>
          <span>1.00</span>
          <span>{DSCR_BENCHMARK.toFixed(2)} Standard</span>
          <span>{DSCR_GAUGE_MAX.toFixed(2)}+</span>
        </div>
      </div>
    </div>
  );
};

// Simple function to get year data safely
// Type signature remains compatible as it works on the passed object (e.g., financials or dscr)
const getYearData = <T extends FinancialYearData | DscrYearData>(data: { [key: string]: T | undefined } | null | undefined, year: string): T | null => {
    return data?.[year] ?? null;
};

// Function to calculate derived financial values
const calculateFinancials = (yearData: FinancialYearData | null): FinancialYearData | null => {
    if (!yearData) return null;
    const summary = calculateFinancialSummary(yearData);

    return {
        ...yearData,
        ...summary,
    };
};

// --- Helper to determine if a year was skipped (all values zero or undefined) ---
const isYearSkipped = (yearData: FinancialYearData | null | undefined) => {
  if (!yearData) return true;
  // Only check numeric fields that matter for reporting
  const keys = [
    'revenue', 'cogs', 'grossProfit', 'operatingExpenses', 'netIncome',
    'nonRecurringIncome', 'nonRecurringExpenses', 'depreciation', 'amortization', 'ebitda', 'interest', 'taxes'
  ];
  return keys.every(key => {
    const val = yearData[key as keyof FinancialYearData];
    return val === undefined || val === null || Number(val) === 0;
  });
};

// --- Component --- 

const CashFlowReport: React.FC<CashFlowReportProps> = ({ loanInfo, financials, dscr, debts }) => {


  // Safely access top-level props, using defaultLoanInfo
  const safeLoanInfo = { ...defaultLoanInfo, ...(loanInfo || {}) };
  // Remove ytdLabel from fallback, only use years and debts
  const safeFinancials: Financials = financials || {};
  const safeDscr = dscr || {};
  // Defensive: handle debts as array or object with entries[]
  const safeDebtsRaw = Array.isArray(debts)
    ? debts
    : hasDebtEntries(debts)
      ? debts.entries
      : [];

  // --- FIX: Map originalLoanAmount to creditLimit for CREDIT_CARD and LINE_OF_CREDIT ---
  const safeDebts: DebtDetail[] = safeDebtsRaw.map((debt) => {
    if (debt.category === 'CREDIT_CARD' || debt.category === 'LINE_OF_CREDIT') {
      return {
        ...debt,
        creditLimit: Number(debt.originalLoanAmount) || 0,
      };
    }
    return debt;
  });

  // Robust YTD column header logic
  const ytdKey = '2026YTD' as const;
  // Only index into the flat financials object, which is type-safe
  const ytdMonthRaw = safeFinancials?.[ytdKey]?.ytdMonth;
  let ytdMonthName = '';
  let ytdMonthNumber = 0;
  let ytdColumnHeader = '2026 YTD';
  if (ytdMonthRaw) {
    const monthNum = parseInt(ytdMonthRaw, 10);
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    if (!isNaN(monthNum) && monthNum >= 1 && monthNum <= 12) {
      ytdMonthNumber = monthNum;
      ytdMonthName = monthNames[monthNum - 1] ?? '';
      ytdColumnHeader = `2026 YTD - ${ytdMonthName}`;
    } else {
      const namedMonthIndex = monthNames.findIndex((month) => month.toLowerCase() === String(ytdMonthRaw).trim().toLowerCase());
      ytdMonthNumber = namedMonthIndex >= 0 ? namedMonthIndex + 1 : 0;
      // If user entered a string month (e.g., "March"), use it directly
      ytdColumnHeader = `2026 YTD - ${ytdMonthRaw}`;
    }
  }

  const financialYears = safeFinancials;

  // Get calculated financials for each year using safeFinancialsYears
  const financials2024 = calculateFinancials(getYearData<FinancialYearWrapped>(financialYears, '2024')?.summary ?? null); 
  const financials2025 = calculateFinancials(getYearData<FinancialYearWrapped>(financialYears, '2025')?.summary ?? null); 
  const financials2026 = calculateFinancials(getYearData<FinancialYearWrapped>(financialYears, ytdKey)?.summary ?? null); 

  // Get DSCR data for each year (DSCR structure not changed, uses safeDscr directly)
  const dscr2024 = getYearData<DscrYearData>(safeDscr, '2024'); 
  const dscr2025 = getYearData<DscrYearData>(safeDscr, '2025'); 
  const dscr2026 = getYearData<DscrYearData>(safeDscr, ytdKey); 

  // --- Determine which columns to show ---
  const show2024 = !isYearSkipped(financials2024);
  const show2025 = !isYearSkipped(financials2025);
  const show2026 = !isYearSkipped(financials2026);

  // Helper to get summary object for each year
  const getSummary = (year: string) => financialYears?.[year]?.summary ?? null;


  

  const renderDSCRCell = (dscrValue: number | undefined | null, paddingClass: string = 'p-1') => {
    if (dscrValue == null || !Number.isFinite(dscrValue)) {
      return <td className={`border border-slate-200 ${paddingClass} text-center font-semibold tabular-nums bg-slate-100 text-slate-500`}>N/A</td>;
    }
    const value = dscrValue;
    const isSufficient = value >= DSCR_BENCHMARK;
    const textColor = isSufficient ? 'text-emerald-950' : 'text-rose-950';
    const bgColor = isSufficient ? 'bg-emerald-200' : 'bg-rose-200';
    const formattedDSCR = value.toFixed(2);
    return <td className={`border border-slate-200 ${paddingClass} text-center font-semibold tabular-nums ${bgColor} ${textColor}`}>{formattedDSCR}</td>;
  };

  // --- Extract summary debt fields if present ---
  type DebtSummaryFields = {
    annualDebtService?: Record<string, number>;
    annualDebtServices?: Record<string, number>;
    annualizedLoanPayments?: Record<string, number>;
  };
  const debtSummaryObj = (debts && !Array.isArray(debts) && typeof debts === 'object')
    ? debts as DebtSummaryFields
    : {};
  const annualDebtService = debtSummaryObj.annualDebtService || debtSummaryObj.annualDebtServices || {};
  const storedAnnualizedLoanPayments = debtSummaryObj.annualizedLoanPayments || {};
  const proposedAnnualLoanPayment = toReportNumber(safeLoanInfo.annualizedLoan);
  const annualizedLoanPayments: Record<string, number> = {
    '2024': proposedAnnualLoanPayment || toReportNumber(storedAnnualizedLoanPayments['2024']),
    '2025': proposedAnnualLoanPayment || toReportNumber(storedAnnualizedLoanPayments['2025']),
    [ytdKey]: proposedAnnualLoanPayment > 0 && ytdMonthNumber > 0
      ? (proposedAnnualLoanPayment * ytdMonthNumber) / 12
      : toReportNumber(storedAnnualizedLoanPayments[ytdKey]),
  };

  type ReportYearKey = '2024' | '2025' | '2026YTD';
  const financialsByYear: Record<ReportYearKey, FinancialYearData | null> = {
    '2024': financials2024,
    '2025': financials2025,
    '2026YTD': financials2026,
  };
  const dscrInputByYear: Record<ReportYearKey, DscrYearData | null> = {
    '2024': dscr2024,
    '2025': dscr2025,
    '2026YTD': dscr2026,
  };
  const shownByYear: Record<ReportYearKey, boolean> = {
    '2024': show2024,
    '2025': show2025,
    '2026YTD': show2026,
  };
  const getExistingDebtService = (year: ReportYearKey) => annualDebtService[year] ?? dscrInputByYear[year]?.debtService ?? 0;
  const getTotalDebtService = (year: ReportYearKey) => getExistingDebtService(year) + (annualizedLoanPayments[year] ?? 0);
  const calculateProFormaDscr = (year: ReportYearKey): number | null => {
    const denominator = getTotalDebtService(year);
    if (denominator <= 0) return null;
    return (financialsByYear[year]?.adjustedEbitda ?? 0) / denominator;
  };
  const dscrByYear: Record<ReportYearKey, number | null> = {
    '2024': calculateProFormaDscr('2024'),
    '2025': calculateProFormaDscr('2025'),
    '2026YTD': calculateProFormaDscr('2026YTD'),
  };
  const latestFullYearWithDscr: ReportYearKey | null =
    shownByYear['2025'] && dscrByYear['2025'] != null ? '2025'
      : shownByYear['2024'] && dscrByYear['2024'] != null ? '2024'
        : null;
  const latestFullYearDscr = latestFullYearWithDscr ? dscrByYear[latestFullYearWithDscr] : null;
  const ytdDscrForPrimary = shownByYear['2026YTD'] ? dscrByYear['2026YTD'] : null;
  const primaryDscrYear: ReportYearKey | null =
    latestFullYearWithDscr && ytdDscrForPrimary != null && latestFullYearDscr != null && ytdDscrForPrimary < latestFullYearDscr - 0.1
      ? '2026YTD'
      : latestFullYearWithDscr ?? (ytdDscrForPrimary != null ? '2026YTD' : null);
  const primaryDscr = primaryDscrYear ? dscrByYear[primaryDscrYear] : null;
  const primaryNumerator = primaryDscrYear ? financialsByYear[primaryDscrYear]?.adjustedEbitda ?? 0 : 0;
  const primaryDenominator = primaryDscrYear ? getTotalDebtService(primaryDscrYear) : 0;
  const primaryBenchmarkMath = calculateDscrBenchmarkMath(primaryNumerator, primaryDenominator);
  const currentFinancedAmount = toReportNumber(safeLoanInfo.proposedLoanAmount) || toReportNumber(safeLoanInfo.desiredAmount);
  const currentLoanPaymentForPrimaryPeriod = primaryDscrYear ? toReportNumber(annualizedLoanPayments[primaryDscrYear]) : proposedAnnualLoanPayment;
  const benchmarkNewLoanPaymentCapacity = primaryDscrYear
    ? Math.max(primaryBenchmarkMath.targetDebtServiceAtBenchmark - getExistingDebtService(primaryDscrYear), 0)
    : 0;
  const benchmarkLoanAmountEstimate = currentFinancedAmount > 0 && currentLoanPaymentForPrimaryPeriod > 0
    ? Math.max(0, Math.round(currentFinancedAmount * (benchmarkNewLoanPaymentCapacity / currentLoanPaymentForPrimaryPeriod)))
    : 0;
  const primaryYearLabel = primaryDscrYear === '2026YTD' ? ytdColumnHeader : primaryDscrYear ?? 'selected period';
  const fullYearDscr = dscrByYear['2025'] ?? dscrByYear['2024'];
  const ytdDscr = dscrByYear['2026YTD'];
  const trendMessage = fullYearDscr != null && ytdDscr != null
    ? ytdDscr >= fullYearDscr + 0.15
      ? `Improving: ${ytdColumnHeader} DSCR is ${ytdDscr.toFixed(2)}x versus ${fullYearDscr.toFixed(2)}x in the latest full-year comparison.`
      : ytdDscr <= fullYearDscr - 0.15
        ? `Declining: ${ytdColumnHeader} DSCR is ${ytdDscr.toFixed(2)}x versus ${fullYearDscr.toFixed(2)}x in the latest full-year comparison. Lenders may weight the weaker recent trend heavily.`
        : `Consistent: ${ytdColumnHeader} DSCR is ${ytdDscr.toFixed(2)}x versus ${fullYearDscr.toFixed(2)}x in the latest full-year comparison.`
    : '';
  const purposeSpecificReportNote = safeLoanInfo.loanPurpose === 'Debt Refinance / Consolidation'
    ? 'Refinance caution: if this loan pays off existing debts, this report may be conservative because those current payments are still included. Model only post-close remaining debt before relying on the result.'
    : safeLoanInfo.loanPurpose === 'Business Acquisition'
      ? "Acquisition caution: the relevant cash flow is normally the target business's verified post-close cash flow, not the buyer's current business alone."
      : safeLoanInfo.loanPurpose === 'Business Expansion / New Location'
        ? 'Expansion caution: historical cash flow does not prove expansion projections. Lenders will expect a supported budget, realistic ramp-up, and post-close liquidity.'
        : '';

  const primaryBand = primaryDscr != null ? getDscrBand(primaryDscr) : null;
  const debtNeededPerDollarEarned = primaryDscr != null && primaryDscr > 0 ? 1 / primaryDscr : null;
  const debtLeftoverPerDollarEarned = primaryDscr != null && primaryDscr > 0 ? Math.max(1 - (1 / primaryDscr), 0) : null;
  const primaryDollarTranslation = primaryDscr == null
    ? ''
    : primaryDscr <= 0
      ? 'Adjusted EBITDA is zero or negative in this period, so the business is not showing positive cash flow available to support the modeled debt load.'
      : debtNeededPerDollarEarned == null
        ? ''
        : primaryDscr < 1
      ? `For every $1.00 of adjusted EBITDA, about ${formatRatioDollarAmount(debtNeededPerDollarEarned)} is needed for debt payments. The modeled debt load is running ahead of the cash flow supporting it.`
      : `For every $1.00 of adjusted EBITDA, about ${formatRatioDollarAmount(debtNeededPerDollarEarned)} goes toward debt payments, leaving about ${formatRatioDollarAmount(debtLeftoverPerDollarEarned ?? 0)} after debt.`;
  const benchmarkActionMessage = primaryDscr == null
    ? ''
    : primaryDscr < DSCR_BENCHMARK
      ? `To reach ${DSCR_BENCHMARK.toFixed(2)}x in this period, either reduce debt service in this period by about ${formatCurrency(primaryBenchmarkMath.debtServiceReductionNeeded)} or document about ${formatCurrency(primaryBenchmarkMath.cashFlowIncreaseNeeded)} more cash flow in this period. These are alternatives, not additive.`
      : `At ${DSCR_BENCHMARK.toFixed(2)}x, the model shows about ${formatCurrency(primaryBenchmarkMath.additionalDebtServiceCapacity)} of debt-service capacity beyond the current payments in this period. Treat that as a sizing ceiling, not a recommendation to borrow more.`;

  const loanPurposeDetailItems = [
    {
      label: 'Loan Purpose',
      value: safeLoanInfo.loanPurpose || 'Not provided',
    },
    {
      label: 'Estimated Term',
      value: formatLoanTermLabel(safeLoanInfo.loanTerm),
      valueClassName: 'tabular-nums',
    },
    {
      label: 'Estimated Interest Rate',
      value: formatPercentage(safeLoanInfo.interestRate ?? 0, 2),
      valueClassName: 'tabular-nums',
    },
    {
      label: 'Down Payment %',
      value: formatPercentage((safeLoanInfo.downPaymentPercent ?? 0) / 100, 2),
      valueClassName: 'tabular-nums',
    },
    {
      label: 'Estimated Monthly Payment',
      value: formatCurrency(safeLoanInfo.estimatedPayment ?? 0),
      valueClassName: 'tabular-nums',
    },
    {
      label: 'Down Payment Amount',
      value: formatCurrency(safeLoanInfo.downPaymentAmount ?? 0),
      valueClassName: 'tabular-nums',
    },
    {
      label: 'Annualized Loan Payment',
      value: formatCurrency(safeLoanInfo.annualizedLoan ?? 0),
      valueClassName: 'tabular-nums',
    },
    {
      label: 'Proposed Loan Amount',
      value: formatCurrency(safeLoanInfo.proposedLoanAmount ?? safeLoanInfo.desiredAmount ?? 0),
      valueClassName: 'tabular-nums',
    },
  ];

  // --- Component Rendering ---

  return (
    <div
      id="cash-flow-report-root"
      className="pt-0 pb-4 px-3 bg-white rounded-2xl border border-slate-200 shadow-[0_28px_60px_-36px_rgba(15,23,42,0.35)] max-w-4xl mx-auto print:mt-0 print:pt-0 print:pb-0 print:px-3 print:rounded-none print:border-0 print:shadow-none"
    >
      <div className="report-first-page print:overflow-hidden">
        <div className="report-first-page-fit">
          {/* --- Report Header --- */}
          <header className="mt-0 mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white print:mt-0 print:mb-3 print:rounded-none">
            <div className="h-1 bg-gradient-to-r from-slate-950 via-slate-800 to-blue-900" />
            <div className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)] print:grid-cols-[minmax(0,1.35fr)_minmax(280px,1fr)] print:px-4 print:py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">
                  Lender-Ready Credit Review
                </p>
                <h1 className="mt-1.5 text-[1.85rem] font-semibold tracking-[-0.04em] text-slate-950 print:text-[25px]">
                  Comprehensive Cash Flow Analysis
                </h1>
                <p className="mt-2 max-w-2xl text-[13px] leading-5 text-slate-600 print:mt-1.5 print:text-[12px] print:leading-4">
                  Structured for professional underwriting review with a clear summary of the borrower, requested financing, and baseline loan assumptions.
                </p>
              </div>

              <div className="grid gap-2 self-start rounded-xl border border-slate-200 bg-slate-50/90 p-3 print:gap-2 print:rounded-none print:border-slate-300 print:bg-slate-50 print:p-2.5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Prepared For</p>
                  <p className="mt-0.5 text-[15px] font-semibold tracking-[-0.02em] text-slate-950 print:text-[13px]">
                    {safeLoanInfo.businessName || 'Business borrower'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2 print:gap-2 print:pt-2">
                  <div>
                    <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Requested Amount</p>
                    <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-slate-950 print:text-[12px]">
                      {formatCurrency(safeLoanInfo.proposedLoanAmount ?? safeLoanInfo.desiredAmount ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Primary Purpose</p>
                    <p className="mt-0.5 text-[13px] font-medium text-slate-700 print:text-[12px]">
                      {safeLoanInfo.loanPurpose || 'Not provided'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </header>

          {/* --- Loan Purpose Section --- */}
          <section className="mb-3 print:mb-2">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 print:rounded-none print:border-slate-300 print:px-3 print:py-2.5">
              <div className="mb-2.5 flex items-end justify-between gap-4 border-b border-slate-200 pb-2 print:mb-2 print:pb-1.5">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Financing Structure</p>
                  <h3 className="mt-0.5 text-lg font-semibold tracking-[-0.03em] text-slate-950">Loan Purpose &amp; Details</h3>
                </div>
                <p className="max-w-sm text-right text-[11px] leading-4 text-slate-500 print:max-w-[14rem] print:text-[10.5px]">
                  Snapshot of the request and assumptions used in this analysis.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm print:gap-x-6 print:gap-y-0.5">
                {loanPurposeDetailItems.map((item, index) => (
                  <div
                    key={item.label}
                    className={`flex items-center justify-between gap-4 border-b border-slate-200/80 py-1 print:py-0.5 ${
                      index >= loanPurposeDetailItems.length - 2 ? 'border-b-0' : ''
                    }`}
                  >
                    <p className="text-[12.5px] font-medium leading-4 text-slate-700">
                      {item.label}
                    </p>
                    <p className={`text-right text-[13px] font-semibold leading-4 text-slate-950 print:text-[12px] print:leading-4 ${item.valueClassName ?? ''}`}>
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* --- Business Cash Flow Section --- */}
          <section className="mb-2 print:mb-1">
            <h3 className="mb-2 border-b border-slate-200 pb-1 text-lg font-semibold tracking-[-0.03em] text-slate-950">Business Cash Flow &amp; DSCR</h3>
            <table className="w-full table-fixed border-collapse border border-slate-200 text-sm text-slate-900">
              <colgroup>
                <col className="w-[30%]" />
                {show2024 && <col className="w-[23.3%]" />}
                {show2025 && <col className="w-[23.3%]" />}
                {show2026 && <col className="w-[23.3%]" />}
              </colgroup>
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="border border-slate-300 p-0.5 text-left text-[12px] font-semibold uppercase tracking-[0.16em]">Metric</th>
                  {show2024 && <th className="border border-slate-300 p-0.5 text-center text-[12px] font-semibold uppercase tracking-[0.14em]">2024</th>}
                  {show2025 && <th className="border border-slate-300 p-0.5 text-center text-[12px] font-semibold uppercase tracking-[0.14em]">2025</th>}
                  {show2026 && <th className="border border-slate-300 p-0.5 text-center text-[12px] font-semibold uppercase tracking-[0.14em]">{ytdColumnHeader}</th>}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-emerald-100">
                  {/* Changed label to Adjusted EBITDA */}
                  <td className="border border-slate-200 p-1 text-center font-medium text-slate-700">Adjusted EBITDA</td>
                  {show2024 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(financials2024?.adjustedEbitda ?? 0)}</td>}
                  {show2025 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(financials2025?.adjustedEbitda ?? 0)}</td>}
                  {show2026 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(financials2026?.adjustedEbitda ?? 0)}</td>}
                </tr>
                <tr className="bg-orange-100">
                  <td className="border border-slate-200 p-1 text-center font-medium text-slate-700">Existing Debt Service (-)</td>
                  {show2024 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(annualDebtService['2024'] ?? dscr2024?.debtService ?? 0)}</td>}
                  {show2025 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(annualDebtService['2025'] ?? dscr2025?.debtService ?? 0)}</td>}
                  {show2026 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(annualDebtService[ytdKey] ?? dscr2026?.debtService ?? 0)}</td>}
                </tr>
                <tr className="bg-orange-200/80">
                  <td className="border border-slate-200 p-1 text-center font-medium text-slate-700">Pro Forma New Loan Payment (-)</td>
                  {show2024 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(annualizedLoanPayments['2024'] ?? 0)}</td>}
                  {show2025 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(annualizedLoanPayments['2025'] ?? 0)}</td>}
                  {show2026 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(annualizedLoanPayments[ytdKey] ?? 0)}</td>}
                </tr>
                <tr className="bg-amber-200 font-semibold">
                  <td className="border border-slate-200 p-1 text-center text-slate-900">Total Debt Service</td>
                  {show2024 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-950">{formatCurrency((annualDebtService['2024'] ?? dscr2024?.debtService ?? 0) + (annualizedLoanPayments['2024'] ?? 0))}</td>}
                  {show2025 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-950">{formatCurrency((annualDebtService['2025'] ?? dscr2025?.debtService ?? 0) + (annualizedLoanPayments['2025'] ?? 0))}</td>}
                  {show2026 && <td className="border border-slate-200 p-1 text-center font-semibold tabular-nums text-slate-950">{formatCurrency((annualDebtService[ytdKey] ?? dscr2026?.debtService ?? 0) + (annualizedLoanPayments[ytdKey] ?? 0))}</td>}
                </tr>
                <tr className="bg-blue-900 font-bold text-white">
                  <td className="border border-slate-300 p-1 text-center text-white">Pro Forma Business DSCR</td>
                  {show2024 && renderDSCRCell(dscrByYear['2024'], 'p-1')}
                  {show2025 && renderDSCRCell(dscrByYear['2025'], 'p-1')}
                  {show2026 && renderDSCRCell(dscrByYear['2026YTD'], 'p-1')}
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-center text-[13px] font-medium text-slate-600">
              Common Benchmark: At Least {DSCR_BENCHMARK.toFixed(2)}x. Full-year columns use annual amounts; the YTD column uses elapsed-month amounts for both cash flow and debt service.
            </p>
          </section>

          {/* --- Understanding Your Pro Forma Debt Service Coverage Ratio (DSCR) --- */}
          <section className="mb-2 print:mb-1">
            <h3 className="text-lg font-semibold border-b pb-1 mb-1">Understanding Your Pro Forma DSCR — {primaryYearLabel}</h3>
            <div className="bg-white rounded-xl p-3 md:p-4 flex flex-col md:flex-row print:flex-row gap-4 items-stretch">
              {/* Gauge and Score */}
              <div className="md:w-1/3 print:w-1/3 flex flex-col items-center justify-start self-start mb-6 md:mb-0">
                {primaryDscr != null ? (
                  <>
                    <ReportDscrGauge value={primaryDscr} />
                    <div className="mt-2 flex w-full flex-col items-center">
                      <div className="w-full border-l-4 border-blue-400 bg-blue-50 p-2">
                        <span className="mb-1 block text-sm font-semibold text-blue-900">How We Calculated Your Score:</span>
                        <span className="block text-sm text-blue-900">
                          <span className="font-bold">DSCR = Adjusted EBITDA ÷ Total Debt Service</span><br/>
                          <span className="mt-1 block">
                            {formatCurrency(primaryNumerator)}
                            <span className="mx-2 font-bold text-blue-700">÷</span>
                            {formatCurrency(primaryDenominator)}
                            <span className="mx-2 font-bold text-blue-700">=</span>
                            <span className="font-bold text-blue-900">{primaryDscr.toFixed(2)}</span>
                          </span>
                        </span>
                      </div>
                    </div>
                    {currentFinancedAmount > 0 && currentLoanPaymentForPrimaryPeriod > 0 && (
                      <div className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Benchmark Sizing Estimate</p>
                            <p className="mt-1 whitespace-nowrap text-[11px] leading-4 text-slate-600">
                              {primaryDscr >= DSCR_BENCHMARK
                                ? `Estimated max financed amount at ${DSCR_BENCHMARK.toFixed(2)}x`
                                : `Estimated right-sized financed amount at ${DSCR_BENCHMARK.toFixed(2)}x`}
                            </p>
                          </div>
                          <div className={`text-right text-lg font-bold tracking-[-0.03em] tabular-nums ${
                            primaryDscr >= DSCR_BENCHMARK ? 'text-emerald-700' : 'text-amber-700'
                          }`}>
                            {formatCurrency(benchmarkLoanAmountEstimate)}
                          </div>
                        </div>
                        <p className="mt-2 border-t border-slate-200 pt-2 text-[11px] leading-4 text-slate-600">
                          This estimate assumes the amount scales proportionally at the same rate, term, and payment structure. It is sizing math, not an approval range or a recommendation to borrow more.
                        </p>
                      </div>
                    )}
                    {trendMessage && (
                      <div className="mt-2 w-full rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-left text-[11px] leading-4 text-cyan-950">
                        <span className="font-semibold">Trend check:</span> {trendMessage}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="block text-sm text-blue-900">DSCR calculation data is not available because total debt service is missing or zero.</span>
                )}
              </div>

              {/* Explanation and Calculation */}
              <div className="md:w-2/3 print:w-2/3 flex flex-col">
                {primaryDscr != null && primaryBand ? (
                  <>
                    <p className="mb-2 text-xs leading-snug text-slate-600 md:text-sm">
                      <span className="font-semibold text-slate-900">Your pro forma Debt Service Coverage Ratio (DSCR)</span>{' '}
                      tests whether each period&apos;s adjusted EBITDA can support existing debt payments plus the proposed new loan payment.{' '}
                      {primaryDollarTranslation}{' '}
                      <span className="font-semibold text-slate-900">Many lenders use {DSCR_BENCHMARK.toFixed(2)}x as a benchmark,</span>{' '}
                      but policy varies by lender, industry, collateral, and loan structure.
                    </p>
                    <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                      <p className="font-semibold text-slate-950">Exact coverage math for {primaryYearLabel}</p>
                      <p className="mt-1">{benchmarkActionMessage}</p>
                      <p className="mt-2 text-xs leading-5 text-slate-600">
                        Important limitation: adjusted EBITDA is not free cash flow. It does not automatically reserve for capital expenditures, cash taxes, working-capital needs, owner compensation or distributions, or future growth costs. Lenders may deduct those items and may apply their own global cash-flow rules.
                      </p>
                    </div>
                    {purposeSpecificReportNote && (
                      <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">
                        <span className="font-semibold">Purpose-specific caution:</span> {purposeSpecificReportNote}
                      </div>
                    )}
                    <div className={`${primaryBand.report.containerClassName} mb-4 rounded p-4 text-sm`}>
                      <div className="mb-1 flex items-center">
                        <span className={`font-semibold ${primaryBand.report.accentTextClassName}`}>
                          {primaryBand.report.heading}
                        </span>
                      </div>
                      <div className="mb-1">{primaryBand.report.lead}</div>
                      <div className="mb-2">{primaryBand.report.lenderPerspective}</div>
                      <ul className="mb-2 list-disc pl-5">
                        {primaryBand.report.bullets.map((bullet) => (
                          <li key={bullet}>{bullet}</li>
                        ))}
                      </ul>
                      <div className={`font-semibold ${primaryBand.report.accentTextClassName}`}>{primaryBand.report.bottomLine}</div>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      </div>
      {/* --- Income Breakdown Section --- */}
      <section className="mb-8">
        <div className="w-full">
          <div className="mb-2 mt-1 flex items-end justify-between gap-4 border-b border-slate-300 pb-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Operating Performance</p>
              <h2 className="mt-0.5 text-[1.75rem] font-semibold tracking-[-0.04em] text-slate-950">Income Breakdown</h2>
            </div>
            <p className="max-w-sm text-right text-[11px] leading-4 text-slate-500">
              Revenue, expenses, and EBITDA bridge used in the underwriting view.
            </p>
          </div>
          <table className="w-full table-fixed border-collapse border border-slate-200 text-sm text-slate-900">
            <colgroup>
              <col className="w-[30%]" />
              {show2024 && <col className="w-[23.3%]" />}
              {show2025 && <col className="w-[23.3%]" />}
              {show2026 && <col className="w-[23.3%]" />}
            </colgroup>
            <thead>
              <tr className="bg-emerald-100 text-slate-700">
                <th className="border border-slate-200 p-2 text-left text-[12px] font-semibold uppercase tracking-[0.14em]"></th>
                {show2024 && <th className="border border-slate-200 p-2 text-center text-[12px] font-semibold uppercase tracking-[0.14em]">2024</th>}
                {show2025 && <th className="border border-slate-200 p-2 text-center text-[12px] font-semibold uppercase tracking-[0.14em]">2025</th>}
                {show2026 && <th className="border border-slate-200 p-2 text-center text-[12px] font-semibold uppercase tracking-[0.14em]">{ytdColumnHeader}</th>}
              </tr>
            </thead>
            <tbody>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Revenue (Sales)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.revenue ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.revenue ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.revenue ?? 0)}</td>}
            </tr>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Cost of Goods Sold (-)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.cogs ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.cogs ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.cogs ?? 0)}</td>}
            </tr>
            <tr className="bg-slate-50 font-semibold">
              <td className="border border-slate-200 p-2 text-left text-slate-900">Gross Profit</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-950">{formatCurrency(getSummary('2024')?.grossProfit ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-950">{formatCurrency(getSummary('2025')?.grossProfit ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-950">{formatCurrency(getSummary(ytdKey)?.grossProfit ?? 0)}</td>}
            </tr>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Operating Expenses (-)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.operatingExpenses ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.operatingExpenses ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.operatingExpenses ?? 0)}</td>}
            </tr>
            <tr className="bg-slate-50 font-semibold">
              <td className="border border-slate-200 p-2 text-left text-slate-900">Net Income</td>
              {show2024 && (
                <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-950">
                  {formatCurrency(getSummary('2024')?.netIncome ?? 0)}
                </td>
              )}
              {show2025 && (
                <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-950">
                  {formatCurrency(getSummary('2025')?.netIncome ?? 0)}
                </td>
              )}
              {show2026 && (
                <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-950">
                  {formatCurrency(getSummary(ytdKey)?.netIncome ?? 0)}
                </td>
              )}
            </tr>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Interest (+)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.interest ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.interest ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.interest ?? 0)}</td>}
            </tr>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Taxes (+)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.taxes ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.taxes ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.taxes ?? 0)}</td>}
            </tr>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Depreciation (+)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.depreciation ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.depreciation ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.depreciation ?? 0)}</td>}
            </tr>
            <tr>
              <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Amortization (+)</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.amortization ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.amortization ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.amortization ?? 0)}</td>}
            </tr>
            <tr className="bg-emerald-100 font-bold">
              <td className="border border-slate-200 p-2 text-left text-slate-950">EBITDA</td>
              {show2024 && <td className="border border-slate-200 p-2 text-center font-bold tabular-nums text-slate-950">{formatCurrency(getSummary('2024')?.ebitda ?? 0)}</td>}
              {show2025 && <td className="border border-slate-200 p-2 text-center font-bold tabular-nums text-slate-950">{formatCurrency(getSummary('2025')?.ebitda ?? 0)}</td>}
              {show2026 && <td className="border border-slate-200 p-2 text-center font-bold tabular-nums text-slate-950">{formatCurrency(getSummary(ytdKey)?.ebitda ?? 0)}</td>}
            </tr>
            <tr>
  <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Non-Recurring Income (-)</td>
  {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.nonRecurringIncome ?? 0)}</td>}
  {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.nonRecurringIncome ?? 0)}</td>}
  {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.nonRecurringIncome ?? 0)}</td>}
</tr>
<tr>
  <td className="border border-slate-200 p-2 text-left font-medium text-slate-700">Non-Recurring Expenses (+)</td>
  {show2024 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2024')?.nonRecurringExpenses ?? 0)}</td>}
  {show2025 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary('2025')?.nonRecurringExpenses ?? 0)}</td>}
  {show2026 && <td className="border border-slate-200 p-2 text-center font-semibold tabular-nums text-slate-900">{formatCurrency(getSummary(ytdKey)?.nonRecurringExpenses ?? 0)}</td>}
</tr>
<tr className="bg-emerald-200 font-bold">
  <td className="border border-slate-200 p-2 text-slate-950">
    <div className="flex items-center gap-2">
    Adjusted EBITDA
      <InfoIcon className="inline-block h-4 w-4 text-emerald-700" />
    </div>
  </td>
  {show2024 && (
    <td className="border border-slate-200 p-2 text-center font-bold tabular-nums text-slate-950">
      {formatCurrency((getSummary('2024')?.ebitda ?? 0)
        - (getSummary('2024')?.nonRecurringIncome ?? 0)
        + (getSummary('2024')?.nonRecurringExpenses ?? 0))}
    </td>
  )}
  {show2025 && (
    <td className="border border-slate-200 p-2 text-center font-bold tabular-nums text-slate-950">
      {formatCurrency((getSummary('2025')?.ebitda ?? 0)
        - (getSummary('2025')?.nonRecurringIncome ?? 0)
        + (getSummary('2025')?.nonRecurringExpenses ?? 0))}
    </td>
  )}
  {show2026 && (
    <td className="border border-slate-200 p-2 text-center font-bold tabular-nums text-slate-950">
      {formatCurrency((getSummary(ytdKey)?.ebitda ?? 0)
        - (getSummary(ytdKey)?.nonRecurringIncome ?? 0)
        + (getSummary(ytdKey)?.nonRecurringExpenses ?? 0))}
    </td>
  )}
</tr>
          </tbody>
      </table>
    </div>
  </section>

      {/* --- Net Income, EBITDA, & Adjusted EBITDA: Why They Matter for Your Loan --- */}
      <section className="mb-6 print:mb-3">
        <div className="bg-gradient-to-br from-blue-50 to-green-50 border-l-4 border-blue-400 rounded-xl p-4 md:p-6 flex flex-col gap-3 print:p-3 print:gap-2">
          <div className="flex items-center mb-2 print:mb-1">
            <InfoIcon className="w-5 h-5 text-blue-600 mr-2" />
            <h4 className="text-lg md:text-xl font-bold text-blue-900 leading-tight">
              Net Income, EBITDA, & Adjusted EBITDA: Why They Matter for Your Loan
            </h4>
          </div>
          <div className="flex flex-col md:flex-row print:flex-row gap-3 mt-2 print:gap-2">
            {/* Net Income Box */}
            <div className="flex-1 bg-white border-l-4 border-blue-400 rounded-xl shadow p-3 flex flex-col items-start print:p-2 print:rounded print:shadow-none">
              <div className="flex items-center mb-1 print:mb-0.5">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-blue-100 text-blue-600 mr-2">
                  <svg width="18" height="18" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" d="M4 12h16M4 12l4-4m-4 4l4 4"/></svg>
                </span>
                <span className="text-sm font-bold text-blue-900 leading-tight">Net Income</span>
              </div>
              <div className="text-gray-700 text-sm md:text-base leading-snug">
                Accounting profit after operating costs, interest, taxes, depreciation, and amortization. It is not the same as cash available for debt because principal payments, capital expenditures, working capital, and owner distributions are not deducted.
              </div>
            </div>
            {/* EBITDA Box */}
            <div className="flex-1 bg-white border-l-4 border-green-400 rounded-xl shadow p-3 flex flex-col items-start print:p-2 print:rounded print:shadow-none">
              <div className="flex items-center mb-1 print:mb-0.5">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-green-100 text-green-600 mr-2">
                  <svg width="18" height="18" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2"/><path stroke="currentColor" strokeWidth="2" d="M8 12h8"/></svg>
                </span>
                <span className="text-sm font-bold text-green-900 leading-tight">EBITDA</span>
              </div>
              <div className="text-gray-700 text-sm md:text-base leading-snug">
                Earnings before interest, taxes, depreciation, and amortization. It is a proxy for operating earning power, not literal free cash flow.
              </div>
            </div>
            {/* Adjusted EBITDA Box */}
            <div className="flex-1 bg-white border-l-4 border-yellow-400 rounded-xl shadow p-3 flex flex-col items-start print:p-2 print:rounded print:shadow-none">
              <div className="flex items-center mb-1 print:mb-0.5">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-yellow-100 text-yellow-600 mr-2">
                  <svg width="18" height="18" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" d="M12 6v6l4 2"/></svg>
                </span>
                <span className="text-sm font-bold text-yellow-900 leading-tight">Adjusted EBITDA</span>
              </div>
              <div className="text-gray-700 text-sm md:text-base leading-snug">
                Starts with EBITDA, then removes one-time income and adds back one-time expenses. Lenders use it to estimate recurring earning power, but they decide which adjustments are acceptable.
              </div>
            </div>
          </div>
          <p className="text-sm md:text-base text-blue-900 font-semibold leading-snug mt-2 print:mt-0">
            <span className="font-bold">Why do lenders care about these metrics?</span> They are trying to estimate whether recurring business performance can repay debt. Adjusted EBITDA is the starting point used in this report, not final proof of free cash flow or approval.
          </p>
        </div>
      </section>
      <div className="page-break" />
      {/* --- Business Debt Summary --- */}
      <section className="mb-8 print:mb-0">
        <CashFlowBusinessDebtSummaryTemplate
          debts={safeDebts}
          businessName={safeLoanInfo.businessName}
        />
      </section>
    </div>
  );
};

export default CashFlowReport;
