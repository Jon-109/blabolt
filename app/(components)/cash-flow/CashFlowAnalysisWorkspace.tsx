'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import {
  ArrowRight,
  BadgeDollarSign,
  FileText,
  Landmark,
  LineChart,
  Mail,
  X,
} from 'lucide-react';

import BusinessDebtsStep, { type BusinessDebtsStepHandle, type Debt, type DebtCategory } from '@/app/(components)/BusinessDebtsStep';
import CashFlowReport, { type DscrResults, type Financials } from '@/app/(components)/CashFlowReport';
import DscrEmailCapture from '@/app/(components)/cash-flow/DscrEmailCapture';
import DscrQuickCalculator from '@/app/(components)/cash-flow/DscrQuickCalculator';
import RepaymentGuidance from './RepaymentGuidance';
import type { FinancialsPayload, FullFinancialData } from '@/app/(components)/FinancialsStep';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/app/(components)/ui/select';
import { supabase } from '@/supabase/helpers/client';
import {
  buildDebtMetrics,
  calculateDscrResults,
  calculateFinancialSummary,
  normalizeFinancialsPayload,
  parseCurrencyLike,
  getYtdMonthNumber,
  selectValidatedEbitda,
} from '@/lib/financial/calculations';
import { buildCashFlowSummary, type CashFlowSummary } from '@/lib/financial/letter-summary';
import { calculateMonthlyLoanPayment, getDscrBand, loanPurposes } from '@/lib/financial/dscr';
import { BORROWER_READINESS_STORAGE_KEY, calculateBorrowerReadiness, getCalculatorLoanPurposeKey, type BorrowerReadinessInput } from '@/lib/borrower-readiness';
import { normalizeLoanPurpose } from '@/lib/loan-packaging/constants';
import { formatCurrencyInput as formatSharedCurrencyInput, sanitizeCurrencyInput } from '@/lib/currency-input';

const STORAGE_KEY = 'bank-level-cash-flow-draft-v1';
const ANALYSIS_MODE_STORAGE_KEY = 'bla-cash-flow-analysis-mode-v1';
const YEARS = ['2024', '2025', '2026YTD'] as const;
type YearKey = (typeof YEARS)[number];
type AnalysisMode = 'quick' | 'bank';

export interface CashFlowWorkspacePrefill {
  id: string;
  debtScheduleVersion?: string | null;
  status?: string | null;
  loan_purpose?: string | null;
  desired_amount?: number | string | null;
  financials?: unknown;
  debts?: unknown;
  term?: string | null;
  interest_rate?: number | string | null;
  down_payment293?: string | null;
  updated_at?: string | null;
}

const yearLabels: Record<YearKey, string> = {
  '2024': '2024',
  '2025': '2025',
  '2026YTD': '2026 year to date',
};

const monthOptions = [
  ['01', 'January'], ['02', 'February'], ['03', 'March'], ['04', 'April'],
  ['05', 'May'], ['06', 'June'], ['07', 'July'], ['08', 'August'],
  ['09', 'September'], ['10', 'October'], ['11', 'November'], ['12', 'December'],
];

const coreFields: Array<{ key: keyof FullFinancialData; label: string; description: string; source: string }> = [
  { key: 'revenue', label: 'Revenue', description: 'Total sales or income before expenses.', source: 'Income statement, profit and loss statement, tax return, or gross receipts.' },
  { key: 'cogs', label: 'Cost of goods sold', description: 'Direct costs required to produce your product or deliver your service.', source: 'Income statement or tax return, often labeled COGS or cost of sales.' },
  { key: 'operatingExpenses', label: 'Operating expenses', description: 'Regular overhead such as payroll, rent, insurance, utilities, marketing, and software. Do not include depreciation, amortization, interest, income taxes, or one-time items here.', source: 'Income statement below gross profit, or tax-return deductions.' },
  { key: 'otherIncome', label: 'Other recurring income', description: 'Normal, repeatable business income outside primary sales.', source: 'Income statement under other income. Do not include one-time items here.' },
  { key: 'interestIncome', label: 'Interest income', description: 'Interest earned on deposits, investments, or loans to others.', source: 'Income statement or tax return, usually labeled interest income.' },
  { key: 'depreciation', label: 'Depreciation', description: 'Non-cash expense for equipment, vehicles, buildings, and other tangible assets.', source: 'Income statement, tax return, depreciation schedule, or accountant-prepared statements.' },
  { key: 'amortization', label: 'Amortization', description: 'Non-cash expense for intangible assets or capitalized costs.', source: 'Income statement, tax return, or supporting schedules.' },
  { key: 'interest', label: 'Interest expense', description: 'Interest paid on business loans, credit lines, and other financing.', source: 'Income statement or tax return, usually labeled interest expense.' },
  { key: 'taxes', label: 'Income taxes', description: 'Business income-tax expense for the period.', source: 'Income statement, tax return, or accountant-prepared financials.' },
];

const adjustmentFields: Array<{ key: 'nonRecurringIncome' | 'nonRecurringExpenses'; label: string; description: string; examples: string; effect: string }> = [
  {
    key: 'nonRecurringIncome',
    label: 'Non-Recurring Income',
    description: 'Income included in reported net income that did not come from normal, repeatable operations. Because the income may not happen again, it can make historical earnings look stronger than the cash flow available for future loan payments.',
    examples: 'Examples: insurance proceeds, grants, gains from selling equipment, forgiven debt, or a legal settlement.',
    effect: 'The analysis removes accepted one-time income when estimating the cash flow the business may produce again.',
  },
  {
    key: 'nonRecurringExpenses',
    label: 'Non-Recurring Expenses',
    description: 'Unusual costs included in reported net income that are not part of normal operations and are not expected to continue. These costs can make historical earnings look weaker than the business may perform going forward.',
    examples: 'Examples: disaster cleanup, a one-time legal settlement, relocation, major isolated repairs, or restructuring costs.',
    effect: 'The analysis may add a supportable one-time expense back when estimating normal cash flow. The lender makes the final decision on whether to accept it.',
  },
];

const blankYear = (): FullFinancialData => ({
  revenue: '',
  cogs: '',
  operatingExpenses: '',
  otherIncome: '',
  interestIncome: '',
  nonRecurringIncome: '',
  nonRecurringExpenses: '',
  depreciation: '',
  amortization: '',
  interest: '',
  taxes: '',
});

const blankFinancials = (): Record<YearKey, FullFinancialData> => ({
  '2024': blankYear(),
  '2025': blankYear(),
  '2026YTD': blankYear(),
});

const blankNoDebtCategories = (): Record<DebtCategory, boolean> => ({
  REAL_ESTATE: false,
  VEHICLE_EQUIPMENT: false,
  CREDIT_CARD: false,
  LINE_OF_CREDIT: false,
  OTHER: false,
});

const formatCurrencyInput = (value: string) => {
  const formatted = formatSharedCurrencyInput(value);
  return formatted ? `$${formatted}` : '';
};

const formatMoney = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;

const latestFullMonth = () => String(Math.max(1, new Date().getMonth())).padStart(2, '0');

function CurrencyInput({ value, onChange, id, invalid = false, max, ariaLabel }: { value: string; onChange: (value: string) => void; id: string; invalid?: boolean; max?: number; ariaLabel?: string }) {
  return (
    <input
      id={id}
      value={formatCurrencyInput(value)}
      onChange={(event) => onChange(sanitizeCurrencyInput(event.target.value, { max }))}
      inputMode="decimal"
      placeholder="$0"
      className={`h-10 w-full rounded-xl border bg-white px-3 font-mono text-sm text-slate-900 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 ${invalid ? 'border-rose-400' : 'border-slate-300'}`}
      aria-label={ariaLabel}
    />
  );
}

function DerivedDownPaymentInput({ calculatedAmount, onChange, id }: { calculatedAmount: number; onChange: (value: string) => void; id: string }) {
  const [focused, setFocused] = useState(false);
  const [draftValue, setDraftValue] = useState(calculatedAmount > 0 ? String(calculatedAmount) : '');

  useEffect(() => {
    if (!focused) {
      setDraftValue(calculatedAmount > 0 ? String(calculatedAmount) : '');
    }
  }, [calculatedAmount, focused]);

  return (
    <input
      id={id}
      value={formatCurrencyInput(draftValue)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setDraftValue(calculatedAmount > 0 ? String(calculatedAmount) : '');
      }}
      onChange={(event) => {
        const sanitized = sanitizeCurrencyInput(event.target.value, { max: 10_000_000 });
        setDraftValue(sanitized);
        onChange(sanitized);
      }}
      inputMode="decimal"
      placeholder="$0"
      className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
    />
  );
}

function ModeSelector({ mode, onChange }: { mode: AnalysisMode; onChange: (mode: AnalysisMode) => void }) {
  const options = [
    {
      id: 'quick' as const,
      title: 'Quick Check',
      description: 'Fast directional answer for exploring a request.',
      badges: ['60 seconds', 'Income + debt'],
      selectedLabel: 'Selected',
      icon: LineChart,
    },
    {
      id: 'bank' as const,
      title: 'Bank-Level Analysis',
      description: 'Multi-period financials, debts, EBITDA, DSCR, and report.',
      badges: ['2 years + YTD', 'PDF-ready'],
      selectedLabel: 'Selected',
      icon: Landmark,
    },
  ];

  return (
    <div className="grid gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:grid-cols-2" role="tablist" aria-label="Choose cash-flow analysis depth">
      {options.map((option) => {
        const Icon = option.icon;
        const selected = mode === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.id)}
            title={option.description}
            className={`flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-center transition ${selected ? 'border-[#0b3345] bg-[#0b3345] text-white shadow-sm' : 'border-transparent bg-white/70 text-slate-950 hover:bg-white'}`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-amber-300' : 'text-cyan-800'}`} />
            <span className={`truncate text-sm font-black ${selected ? 'text-white' : 'text-slate-950'}`}>{option.title}</span>
          </button>
        );
      })}
    </div>
  );

}

function AnalysisMethodChooser({ onChoose }: { onChoose: (mode: AnalysisMode) => void }) {
  const options = [
    {
      id: 'quick' as const,
      icon: LineChart,
      title: 'Quick DSCR Check',
      eyebrow: 'About 60 seconds',
      description: 'Estimate your payment cushion using monthly cash flow, current debts and the proposed loan.',
      bestFor: 'Checking affordability with estimates you trust.',
      caution: 'Lenders will still verify your figures.',
      benefits: ['No documents needed', 'Estimated DSCR', 'Payment cushion'],
    },
    {
      id: 'bank' as const,
      icon: Landmark,
      title: 'Bank-Level Cash-Flow Analysis',
      eyebrow: 'Detailed review',
      description: 'Review recurring cash flow using two years of financials plus year-to-date figures.',
      bestFor: 'Preparing to discuss your loan with a lender.',
      caution: 'Have financial statements and debt details ready.',
      benefits: ['EBITDA + DSCR', 'Debt schedule', 'Addback review'],
    },
  ];

  return (
    <section className="rounded-[1.5rem] border border-cyan-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="cash-flow-method-title">
      <div>
        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-cyan-800">Step 2 · Validate Cash Flow</p>
        <h2 id="cash-flow-method-title" className="mt-1 text-xl font-black tracking-[-0.02em] text-slate-950 sm:text-2xl">Choose how you want to validate the payment.</h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          Pick a quick estimate or a detailed bank-level analysis. This browser saves your choice, and you can switch anytime.
        </p>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <article key={option.id} className="group relative flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-sm transition hover:border-cyan-400 hover:bg-white focus-within:border-cyan-500 sm:p-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-cyan-800 text-white"><Icon className="h-5 w-5" aria-hidden /></span>
                <h3 id={`method-${option.id}`} className="text-lg font-black leading-tight text-slate-950">{option.title}</h3>
                <span className="ml-auto hidden shrink-0 rounded-full bg-cyan-100 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-cyan-900 sm:inline">{option.eyebrow}</span>
              </div>
              <p className="mt-2 text-sm leading-5 text-slate-600">{option.description}</p>
              <div className="mt-2 hidden flex-wrap gap-1.5 sm:flex">
                {option.benefits.map((benefit) => <span key={benefit} className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700">{benefit}</span>)}
              </div>
              <p className="mt-1 text-xs font-semibold text-cyan-800 sm:hidden">{option.eyebrow} &middot; {option.benefits.join(' · ')}</p>
              <div className="mt-auto space-y-1 py-3 text-[13px] leading-4 text-slate-700">
                <p><strong className="text-emerald-800">Best for:</strong> {option.bestFor}</p>
                <p><strong className="text-amber-800">Important:</strong> {option.caution}</p>
              </div>
              <button
                type="button"
                id={`start-${option.id}`}
                aria-labelledby={`start-${option.id} method-${option.id}`}
                onClick={() => onChoose(option.id)}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 self-center rounded-xl bg-cyan-900 px-3 py-2 text-base font-bold text-white shadow-sm transition after:absolute after:inset-0 after:rounded-2xl group-hover:bg-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 sm:max-w-sm"
              >
                Start {option.id === 'quick' ? 'Quick Check' : 'Bank-Level Analysis'} <ArrowRight aria-hidden className="h-5 w-5 transition group-hover:translate-x-0.5" />
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

type ClientEditor = {
  id: string;
  token: string;
  input: BorrowerReadinessInput;
  onSaved: () => void;
};

function FinancialLines({ financials, setFinancialValue, limit }: {
  financials: Record<YearKey, FullFinancialData>;
  setFinancialValue: (year: YearKey, field: keyof FullFinancialData, value: string) => void;
  limit?: number;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[800px] table-fixed border-separate border-spacing-0">
        <colgroup><col /><col className="w-[150px]" /><col className="w-[150px]" /><col className="w-[170px]" /></colgroup>
        <thead><tr className="bg-white text-left text-[11px] font-black uppercase tracking-[0.12em] text-slate-500"><th className="sm:sticky sm:left-0 sm:z-10 border-b border-slate-200 bg-white px-4 py-2.5">Financial line item</th>{YEARS.map((year) => <th key={year} className="border-b border-slate-200 px-3 py-2.5">{yearLabels[year]}</th>)}</tr></thead>
        <tbody>{[...coreFields, ...adjustmentFields].slice(0, limit).map((field) => <tr key={field.key} className="align-top"><td className="sm:sticky sm:left-0 sm:z-10 border-b border-slate-200 bg-white px-4 py-2.5"><p className="text-sm font-black text-slate-900">{field.label}</p><p className="mt-1 text-xs leading-4 text-slate-600">{field.description}</p><p className="mt-1.5 text-xs leading-4 text-slate-500">{'source' in field ? <><strong>Where to find it:</strong> {field.source}</> : `${field.examples} ${field.effect}`}</p></td>{YEARS.map((year) => <td key={year} className="border-b border-slate-200 px-3 py-2.5"><CurrencyInput id={`${year}-${field.key}-${limit ? "sample" : "bank"}`} ariaLabel={`${yearLabels[year]} ${field.label}`} value={financials[year][field.key]} onChange={(value) => setFinancialValue(year, field.key, value)} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function SampleFinancialLines({ data }: { data: unknown }) {
  const [financials, setFinancials] = useState(() => {
    const normalized = normalizeFinancialsPayload(data);
    return { '2024': normalized.year2024.input, '2025': normalized.year2025.input, '2026YTD': normalized.year2026YTD.input };
  });
  return <FinancialLines limit={3} financials={financials} setFinancialValue={(year, field, value) => {
    setFinancials(current => ({ ...current, [year]: { ...current[year], [field]: value } }));
  }} />;
}

function BankLevelAnalysis({
  focusDebts,
  onReportSaved,
  demoInput,
  onDemoDraft,
  onReport,
  clientEditor,
  onContinueToPackage,
  serverAnalysis = null,
  readOnly = false,
}: {
  demoInput?: BorrowerReadinessInput;
  onReport?: (summary: CashFlowSummary | null) => void;
  focusDebts?: boolean;
  onReportSaved?: () => void;
  onDemoDraft?: (draft: CashFlowWorkspacePrefill, result?: BorrowerReadinessInput) => void;
  clientEditor?: ClientEditor;
  onContinueToPackage?: () => void;
  serverAnalysis?: CashFlowWorkspacePrefill | null;
  readOnly?: boolean;
}) {
  const [financials, setFinancials] = useState<Record<YearKey, FullFinancialData>>(blankFinancials);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [noDebtCategories, setNoDebtCategories] = useState<Record<DebtCategory, boolean>>(blankNoDebtCategories);
  const [ytdMonth, setYtdMonth] = useState(latestFullMonth);
  const [loanInfo, setLoanInfo] = useState({ loanPurpose: '', requestedAmount: '', termMonths: '', interestRate: '', downPaymentPercent: '' });
  const [hydrated, setHydrated] = useState(false);
  const [accountReady, setAccountReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [accountSaveStatus, setAccountSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [requestProvided, setRequestProvided] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [reportReady, setReportReady] = useState(false);
  const paymentsRef = useRef<HTMLDivElement>(null);
  const debtSectionRef = useRef<HTMLDivElement>(null);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const debtRef = useRef<BusinessDebtsStepHandle>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const accountSaveTimerRef = useRef<number | null>(null);
  const clientDraftId = useRef(serverAnalysis?.id);
  const isolated = Boolean(demoInput) || readOnly || Boolean(clientEditor);
  const seed = clientEditor?.input ?? demoInput;
  const initializedClient = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let localHasMeaningfulData = false;
    let savedLoanInfoHasData = false;
    let savedDebtEntriesExist = false;
    let localDraftUpdatedAt = 0;

    if (isolated) {
      // Client switches remount the workspace. Checklist refreshes must not reset unsaved debt edits.
      if ((clientEditor || demoInput) && initializedClient.current) return;
      initializedClient.current = true;
      setRequestProvided(Boolean(seed?.loanAmount && seed.loanPurpose));
      if (serverAnalysis) {
        const normalized = normalizeFinancialsPayload(serverAnalysis.financials);
        const storedDebts = serverAnalysis.debts as { entries?: Debt[]; noDebtCategories?: Partial<Record<DebtCategory, boolean>>; reportGenerated?: boolean } | Debt[] | null;
        const debtEntries = Array.isArray(storedDebts) ? storedDebts : storedDebts?.entries ?? [];
        const storedNoDebtCategories = Array.isArray(storedDebts) ? {} : storedDebts?.noDebtCategories ?? {};
        const rawPurpose = seed?.loanPurpose || serverAnalysis.loan_purpose;
        const changed = Boolean((seed?.loanAmount && seed.loanAmount !== Number(serverAnalysis.desired_amount)) ||
          (seed?.loanPurpose && serverAnalysis.loan_purpose && getCalculatorLoanPurposeKey(seed.loanPurpose) !== getCalculatorLoanPurposeKey(serverAnalysis.loan_purpose)));
        const purposeKey = rawPurpose ? getCalculatorLoanPurposeKey(rawPurpose) : null;
        const purpose = purposeKey ? loanPurposes[purposeKey] : null;
        const stringValue = (value: unknown) => value == null || value === '' ? '' : String(value);

        setFinancials({
          '2024': normalized.year2024.input,
          '2025': normalized.year2025.input,
          '2026YTD': normalized.year2026YTD.input,
        });
        setYtdMonth(normalized.year2026YTD.ytdMonth || latestFullMonth());
        setDebts(debtEntries);
        setNoDebtCategories({ ...blankNoDebtCategories(), ...storedNoDebtCategories });
        setLoanInfo({
          loanPurpose: purposeKey ?? '',
          requestedAmount: stringValue(seed?.loanAmount ?? serverAnalysis.desired_amount),
          termMonths: stringValue(seed?.termMonths ?? (changed ? null : serverAnalysis.term)) || String(purpose?.defaultTerm ?? ''),
          interestRate: stringValue(seed?.interestRatePct ?? (changed ? null : serverAnalysis.interest_rate)) || String((purpose?.defaultRate ?? 0) * 100),
          downPaymentPercent: stringValue(seed?.downPaymentPct ?? (changed ? null : serverAnalysis.down_payment293)) || String((purpose?.defaultDownPaymentPct ?? 0) * 100),
        });
        setReportReady(!changed && ((!Array.isArray(storedDebts) ? storedDebts?.reportGenerated : undefined) ?? serverAnalysis.status === 'submitted'));
      } else if (seed) {
        const key = seed.loanPurpose ? getCalculatorLoanPurposeKey(seed.loanPurpose) : null;
        const purpose = key ? loanPurposes[key] : null;
        setLoanInfo({
          loanPurpose: key ?? '', requestedAmount: String(seed.loanAmount ?? ''),
          termMonths: String(seed.termMonths ?? purpose?.defaultTerm ?? ''),
          interestRate: String(seed.interestRatePct ?? (purpose?.defaultRate ?? 0) * 100),
          downPaymentPercent: String(seed.downPaymentPct ?? (purpose?.defaultDownPaymentPct ?? 0) * 100),
        });
      }
      setUserId(null);
      setDraftId(null);
      setAccountReady(true);
      setHydrated(true);
      return () => {
        if (accountSaveTimerRef.current) window.clearTimeout(accountSaveTimerRef.current);
      };
    }

    let readinessInput: BorrowerReadinessInput | null = null;
    let readinessUpdatedAt = 0;
    try {
      const rawReadiness = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
      const saved = rawReadiness ? JSON.parse(rawReadiness) : null;
      readinessInput = saved?.input ?? null;
      readinessUpdatedAt = Date.parse(saved?.updatedAt ?? '') || 0;
    } catch {
      readinessInput = null;
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const saved = JSON.parse(raw);
        localDraftUpdatedAt = typeof saved.updatedAt === 'string' ? Date.parse(saved.updatedAt) || 0 : 0;
        savedLoanInfoHasData = Boolean(saved.loanInfo?.loanPurpose || saved.loanInfo?.requestedAmount);
        savedDebtEntriesExist = Array.isArray(saved.debts) && saved.debts.length > 0;
        localHasMeaningfulData = Boolean(
          savedLoanInfoHasData ||
          savedDebtEntriesExist ||
          Object.values(saved.noDebtCategories ?? {}).some(Boolean) ||
          YEARS.some((year) => Object.values(saved.financials?.[year] ?? {}).some(Boolean))
        );
        if (saved.financials) setFinancials(saved.financials);
        const changedRequest = readinessUpdatedAt > localDraftUpdatedAt && readinessInput?.loanAmount && readinessInput.loanPurpose &&
          (readinessInput.loanAmount !== parseCurrencyLike(saved.loanInfo?.requestedAmount) ||
            getCalculatorLoanPurposeKey(readinessInput.loanPurpose) !== saved.loanInfo?.loanPurpose);
        if (changedRequest) savedLoanInfoHasData = false;
        setReportReady(!changedRequest && saved.reportGenerated === true);
        if (Array.isArray(saved.debts)) setDebts(saved.debts);
        if (saved.noDebtCategories) setNoDebtCategories({ ...blankNoDebtCategories(), ...saved.noDebtCategories });
        if (saved.ytdMonth) setYtdMonth(saved.ytdMonth);
        if (saved.loanInfo && !changedRequest) setLoanInfo((current) => {
          const purpose = saved.loanInfo.loanPurpose ? loanPurposes[saved.loanInfo.loanPurpose as keyof typeof loanPurposes] : null;
          return {
            ...current,
            ...saved.loanInfo,
            downPaymentPercent: saved.loanInfo.downPaymentPercent ?? String((purpose?.defaultDownPaymentPct ?? 0) * 100),
          };
        });
      } catch {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }

    setRequestProvided(Boolean(readinessInput?.loanPurpose && readinessInput.loanAmount));
    if (readinessInput) {
      if (!savedLoanInfoHasData) {
        const calculatorPurposeKey = readinessInput.loanPurpose ? getCalculatorLoanPurposeKey(readinessInput.loanPurpose) : null;
        const purpose = calculatorPurposeKey ? loanPurposes[calculatorPurposeKey] : null;
        setLoanInfo((current) => ({
          ...current,
          loanPurpose: calculatorPurposeKey ?? current.loanPurpose,
          requestedAmount: readinessInput?.loanAmount != null ? String(readinessInput.loanAmount) : current.requestedAmount,
          termMonths: readinessInput?.termMonths != null ? String(readinessInput.termMonths) : current.termMonths || String(purpose?.defaultTerm ?? ''),
          interestRate: readinessInput?.interestRatePct != null ? String(readinessInput.interestRatePct) : current.interestRate || String((purpose?.defaultRate ?? 0) * 100),
          downPaymentPercent: readinessInput?.downPaymentPct != null ? String(readinessInput.downPaymentPct) : current.downPaymentPercent || String((purpose?.defaultDownPaymentPct ?? 0) * 100),
        }));
      }

      if (!savedDebtEntriesExist) {
        const breakdown = readinessInput.currentMonthlyDebtBreakdown;
        const readinessDebtEntries: Debt[] = breakdown ? ([
          ['REAL_ESTATE', breakdown.realEstateDebt, 'Existing real estate debt'],
          ['CREDIT_CARD', breakdown.creditCards, 'Business credit card payments'],
          ['VEHICLE_EQUIPMENT', breakdown.vehicleEquipment, 'Vehicle or equipment debt'],
          ['LINE_OF_CREDIT', breakdown.linesOfCredit, 'Business line of credit payments'],
          ['OTHER', breakdown.otherDebt, 'Other business debt'],
        ] as Array<[DebtCategory, number | null | undefined, string]>)
          .filter(([, payment]) => typeof payment === 'number' && payment > 0)
          .map(([category, payment, description]) => ({
            category,
            description,
            monthlyPayment: String(payment ?? 0),
            originalLoanAmount: '',
            outstandingBalance: '',
            notes: 'Prefilled from the quick DSCR check. Review and update the details before relying on the analysis.',
          })) : [];

        if (readinessDebtEntries.length === 0 && (readinessInput.currentMonthlyDebtService ?? 0) > 0) {
          readinessDebtEntries.push({
            category: 'OTHER',
            description: 'Existing business debt payments',
            monthlyPayment: String(readinessInput.currentMonthlyDebtService ?? 0),
            originalLoanAmount: '',
            outstandingBalance: '',
            notes: 'Prefilled as one combined amount from the pre-qualification step. Break this into the correct debt categories before relying on the analysis.',
          });
        }

        if (readinessDebtEntries.length > 0) {
          setDebts(readinessDebtEntries);
        }
      }
    }
    setHydrated(true);

    const initializeSession = async (session: Session | null) => {
      if (cancelled) return;
      setUserId(session?.user.id ?? null);
      setAccountReady(false);
      setDraftId(null);
      if (!session?.user.id) {
        setAccountReady(true);
        return;
      }

      const { data: draft } = await supabase
        .from('cash_flow_analyses')
        .select('*')
        .eq('user_id', session.user.id)
        .eq('status', 'inprogress')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      if (draft?.id) setDraftId(draft.id);

      const accountDraftUpdatedAt = draft?.updated_at ? Date.parse(String(draft.updated_at)) || 0 : 0;
      const accountDraftIsNewer = localDraftUpdatedAt > 0 && accountDraftUpdatedAt > localDraftUpdatedAt;
      if (draft && (!localHasMeaningfulData || accountDraftIsNewer)) {
        const normalized = normalizeFinancialsPayload(draft.financials);
        const storedDebts = draft.debts as { entries?: Debt[]; noDebtCategories?: Partial<Record<DebtCategory, boolean>>; reportGenerated?: boolean } | Debt[] | null;
        const debtEntries = Array.isArray(storedDebts) ? storedDebts : storedDebts?.entries ?? [];
        const storedNoDebtCategories = Array.isArray(storedDebts) ? {} : storedDebts?.noDebtCategories ?? {};
        const purpose = draft.loan_purpose ? loanPurposes[draft.loan_purpose as keyof typeof loanPurposes] : null;
        setFinancials({
          '2024': normalized.year2024.input,
          '2025': normalized.year2025.input,
          '2026YTD': normalized.year2026YTD.input,
        });
        setYtdMonth(normalized.year2026YTD.ytdMonth || latestFullMonth());
        setDebts(debtEntries);
        setNoDebtCategories({ ...blankNoDebtCategories(), ...storedNoDebtCategories });
        if (!readinessInput?.loanAmount || !readinessInput.loanPurpose) setLoanInfo({
          loanPurpose: draft.loan_purpose ?? '',
          requestedAmount: draft.desired_amount == null ? '' : String(draft.desired_amount),
          termMonths: draft.term ?? String(purpose?.defaultTerm ?? ''),
          interestRate: draft.interest_rate == null ? String((purpose?.defaultRate ?? 0) * 100) : String(draft.interest_rate),
          downPaymentPercent: draft.down_payment293 ?? String((purpose?.defaultDownPaymentPct ?? 0) * 100),
        });
        setReportReady(Boolean(!Array.isArray(storedDebts) && storedDebts?.reportGenerated &&
          (!readinessInput?.loanAmount || (Number(draft.desired_amount) === readinessInput.loanAmount && getCalculatorLoanPurposeKey(draft.loan_purpose) === getCalculatorLoanPurposeKey(readinessInput.loanPurpose)))));
      }
      setAccountReady(true);
    };

    void supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => initializeSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') void initializeSession(session);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
      if (accountSaveTimerRef.current) window.clearTimeout(accountSaveTimerRef.current);
    };
  }, [clientEditor, demoInput, isolated, seed, serverAnalysis]);

  useEffect(() => {
    if (!hydrated || isolated) return;
    const draftData = { financials, debts, noDebtCategories, ytdMonth, loanInfo, reportGenerated: reportReady };
    let existingUpdatedAt: string | null = null;
    let existingDataMatches = false;

    try {
      const existingRaw = window.localStorage.getItem(STORAGE_KEY);
      const existing = existingRaw ? JSON.parse(existingRaw) as Record<string, unknown> & { updatedAt?: unknown } : null;
      existingUpdatedAt = typeof existing?.updatedAt === 'string' ? existing.updatedAt : null;
      const existingData = existing
        ? {
            financials: existing.financials,
            debts: existing.debts,
            noDebtCategories: existing.noDebtCategories,
            ytdMonth: existing.ytdMonth,
            loanInfo: existing.loanInfo,
            reportGenerated: existing.reportGenerated === true,
          }
        : null;
      existingDataMatches = Boolean(existingData) && JSON.stringify(existingData) === JSON.stringify(draftData);
      if (existingDataMatches && existingUpdatedAt) {
        return;
      }
    } catch {
      // If the existing draft cannot be read, replace it with the current valid draft.
    }

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...draftData,
        updatedAt: existingDataMatches && existingUpdatedAt ? existingUpdatedAt : new Date().toISOString(),
      }),
    );
  }, [debts, financials, hydrated, isolated, loanInfo, noDebtCategories, reportReady, ytdMonth]);

  const payload = useMemo<FinancialsPayload>(() => ({
    year2024: { input: financials['2024'], summary: calculateFinancialSummary(financials['2024']) },
    year2025: { input: financials['2025'], summary: calculateFinancialSummary(financials['2025']) },
    year2026YTD: { input: financials['2026YTD'], summary: calculateFinancialSummary(financials['2026YTD']), ytdMonth },
  }), [financials, ytdMonth]);

  const selectedBankPurpose = loanInfo.loanPurpose ? loanPurposes[loanInfo.loanPurpose as keyof typeof loanPurposes] : null;
  const requestedAmount = parseCurrencyLike(loanInfo.requestedAmount);
  const termMonths = Number(loanInfo.termMonths);
  const interestRate = Number(loanInfo.interestRate);
  const isInterestOnly = selectedBankPurpose?.paymentMode === 'interest_only';
  const isLineOfCredit = loanInfo.loanPurpose === 'Line of Credit';
  const downPaymentPercent = isLineOfCredit ? 0 : Math.min(Math.max(Number(loanInfo.downPaymentPercent) || 0, 0), 100);
  const downPaymentAmount = isLineOfCredit ? 0 : Math.min(Math.round(requestedAmount * (downPaymentPercent / 100) * 100) / 100, requestedAmount);
  const financedAmount = isLineOfCredit ? requestedAmount : Math.max(requestedAmount - downPaymentAmount, 0);
  const estimatedMonthlyPayment = financedAmount > 0 && interestRate > 0
    ? Math.round(calculateMonthlyLoanPayment(financedAmount, interestRate / 100, termMonths, isInterestOnly))
    : 0;
  const annualizedLoan = estimatedMonthlyPayment * 12;
  const debtMetrics = useMemo(() => buildDebtMetrics(debts, annualizedLoan, ytdMonth), [annualizedLoan, debts, ytdMonth]);
  const dscrMap = useMemo(() => calculateDscrResults(payload, debtMetrics.annualDebtServices, debtMetrics.annualizedLoanPayments), [debtMetrics, payload]);

  const reportFinancials = useMemo<Financials>(() => ({
    '2024': payload.year2024,
    '2025': payload.year2025,
    '2026YTD': payload.year2026YTD,
  }), [payload]);

  const reportDscr = useMemo<DscrResults>(() => ({
    '2024': {
      noi: payload.year2024.summary.adjustedEbitda,
      debtService: debtMetrics.annualDebtServices['2024'],
      annualizedLoanPayment: debtMetrics.annualizedLoanPayments['2024'],
      totalDebtService: debtMetrics.totalDebtService['2024'],
      dscr: dscrMap['2024'] ?? 0,
    },
    '2025': {
      noi: payload.year2025.summary.adjustedEbitda,
      debtService: debtMetrics.annualDebtServices['2025'],
      annualizedLoanPayment: debtMetrics.annualizedLoanPayments['2025'],
      totalDebtService: debtMetrics.totalDebtService['2025'],
      dscr: dscrMap['2025'] ?? 0,
    },
    '2026YTD': {
      noi: payload.year2026YTD.summary.adjustedEbitda,
      debtService: debtMetrics.annualDebtServices['2026YTD'],
      annualizedLoanPayment: debtMetrics.annualizedLoanPayments['2026YTD'],
      totalDebtService: debtMetrics.totalDebtService['2026YTD'],
      dscr: dscrMap['2026YTD'] ?? 0,
    },
  }), [debtMetrics, dscrMap, payload]);

  useEffect(() => {
    if (!hydrated || !accountReady || !userId) return;
    const hasMeaningfulData = Boolean(
      loanInfo.loanPurpose ||
      loanInfo.requestedAmount ||
      debts.length ||
      Object.values(noDebtCategories).some(Boolean) ||
      YEARS.some((year) => Object.values(financials[year]).some(Boolean))
    );
    if (!hasMeaningfulData) return;
    if (accountSaveTimerRef.current) window.clearTimeout(accountSaveTimerRef.current);
    setAccountSaveStatus('saving');

    accountSaveTimerRef.current = window.setTimeout(async () => {
      const analysisData = {
        user_id: userId,
        business_name: '',
        loan_purpose: loanInfo.loanPurpose || null,
        desired_amount: requestedAmount || null,
        estimated_payment: estimatedMonthlyPayment || null,
        financials: payload,
        debts: {
          entries: debts,
          noDebtCategories,
          reportGenerated: reportReady,
          monthlyDebtService: debtMetrics.debtSummary.monthlyDebtService,
          annualDebtServices: debtMetrics.annualDebtServices,
          totalDebtService: debtMetrics.totalDebtService,
          annualizedLoanPayments: debtMetrics.annualizedLoanPayments,
        },
        dscr: dscrMap,
        down_payment: downPaymentAmount,
        down_payment293: String(downPaymentPercent),
        proposed_loan: financedAmount || null,
        term: termMonths > 0 ? String(termMonths) : null,
        interest_rate: interestRate || null,
        annualized_loan: annualizedLoan || null,
        status: 'inprogress' as const,
        updated_at: new Date().toISOString(),
      };

      let savedId = draftId;
      let saveError = null;
      if (savedId) {
        const { error } = await supabase.from('cash_flow_analyses').update(analysisData).eq('id', savedId).eq('user_id', userId);
        saveError = error;
      } else {
        const { data, error } = await supabase.from('cash_flow_analyses').insert(analysisData).select('id').single();
        saveError = error;
        savedId = data?.id ?? null;
        if (error) {
          const { data: existing } = await supabase
            .from('cash_flow_analyses')
            .select('id')
            .eq('user_id', userId)
            .eq('status', 'inprogress')
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (existing?.id) {
            savedId = existing.id;
            const { error: updateError } = await supabase.from('cash_flow_analyses').update(analysisData).eq('id', existing.id).eq('user_id', userId);
            saveError = updateError;
          }
        }
      }

      if (saveError) {
        console.error('[bank-level-analysis] Account draft save failed:', saveError);
        setAccountSaveStatus('error');
        return;
      }
      if (savedId && savedId !== draftId) setDraftId(savedId);
      setAccountSaveStatus('saved');
      if (reportReady) onReportSaved?.();
    }, reportReady ? 0 : 900);

    return () => {
      if (accountSaveTimerRef.current) window.clearTimeout(accountSaveTimerRef.current);
    };
  }, [accountReady, annualizedLoan, debtMetrics, debts, downPaymentAmount, downPaymentPercent, draftId, dscrMap, estimatedMonthlyPayment, financedAmount, financials, hydrated, interestRate, loanInfo, noDebtCategories, onReportSaved, payload, reportReady, requestedAmount, termMonths, userId]);

  useEffect(() => {
    if (!focusDebts || !hydrated || !accountReady) return;
    const frame = requestAnimationFrame(() => {
      (reportReady ? paymentsRef : debtSectionRef).current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [accountReady, focusDebts, hydrated, reportReady]);

  const missingLoan = !loanInfo.loanPurpose || requestedAmount <= 0 || estimatedMonthlyPayment <= 0 || termMonths < 1 || termMonths > 480 || interestRate <= 0 || interestRate > 100 || !ytdMonth;
  const setFinancialValue = (year: YearKey, field: keyof FullFinancialData, value: string) => {
    setFinancials((current) => ({ ...current, [year]: { ...current[year], [field]: value } }));
    setReportReady(false);
  };

  const handleBankPurposeChange = (value: string) => {
    const purpose = loanPurposes[value as keyof typeof loanPurposes];
    setLoanInfo((current) => ({
      ...current,
      loanPurpose: value,
      termMonths: String(purpose.defaultTerm),
      interestRate: String(purpose.defaultRate * 100),
      downPaymentPercent: String((purpose.defaultDownPaymentPct ?? 0) * 100),
    }));
    setReportReady(false);
  };

  const handleDownPaymentAmountChange = (value: string) => {
    const amount = Math.min(parseCurrencyLike(value), requestedAmount);
    const percent = requestedAmount > 0 ? (amount / requestedAmount) * 100 : 0;
    setLoanInfo((current) => ({ ...current, downPaymentPercent: String(Number(percent.toFixed(6))) }));
    setReportReady(false);
  };

  const termYears = Math.floor(termMonths / 12);
  const remainingTermMonths = termMonths % 12;
  const updateTerm = (years: number, months: number) => {
    const nextTerm = Math.min(Math.max(years * 12 + months, 1), 480);
    setLoanInfo((current) => ({ ...current, termMonths: String(nextTerm) }));
    setReportReady(false);
  };

  const generateReport = () => {
    setShowErrors(true);
    if (missingLoan || !debtRef.current?.validate()) return;
    if (clientEditor) setAccountSaveStatus('idle');
    onReport?.(buildCashFlowSummary({
      id: clientDraftId.current ?? draftId ?? 'local', financials: payload,
      debts: { totalDebtService: debtMetrics.totalDebtService }, dscr: dscrMap,
    }));
    setReportReady(true);
    window.setTimeout(() => reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  const ytdDscr = dscrMap['2026YTD'] ?? 0;
  const ytdMonths = getYtdMonthNumber(ytdMonth) || 1;
  const monthlyCashFlow = payload.year2026YTD.summary.adjustedEbitda / ytdMonths;
  const validatedEbitda = selectValidatedEbitda(payload);
  const totalMonthlyDebt = debtMetrics.debtSummary.monthlyDebtService + estimatedMonthlyPayment;
  const emailDscr = ytdDscr;
  const canEmailResult = Number.isFinite(emailDscr) && Number.isFinite(monthlyCashFlow) && totalMonthlyDebt > 0 && requestedAmount > 0;

  useEffect(() => {
    if (!hydrated || !onDemoDraft) return;
    onDemoDraft({
      id: 'sample', financials: payload, debts: { entries: debts, noDebtCategories, reportGenerated: reportReady },
      loan_purpose: loanInfo.loanPurpose, desired_amount: requestedAmount, term: loanInfo.termMonths,
      interest_rate: loanInfo.interestRate, down_payment293: loanInfo.downPaymentPercent,
    }, reportReady && canEmailResult ? {
      validatedDscr: emailDscr, validatedEbitda, monthlyNetIncome: monthlyCashFlow,
      currentMonthlyDebtService: debtMetrics.debtSummary.monthlyDebtService,
      loanAmount: requestedAmount, loanPurpose: normalizeLoanPurpose(loanInfo.loanPurpose) ?? loanInfo.loanPurpose,
    } : undefined);
  }, [canEmailResult, debtMetrics.debtSummary.monthlyDebtService, debts, emailDscr, hydrated, loanInfo,
    monthlyCashFlow, noDebtCategories, onDemoDraft, payload, reportReady, requestedAmount, validatedEbitda]);

  useEffect(() => {
    if (!reportReady || !canEmailResult || isolated || typeof window === 'undefined') return;

    try {
      const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
      const existing = raw ? ((JSON.parse(raw) as { input?: BorrowerReadinessInput }).input ?? {}) : {};
      const input: BorrowerReadinessInput = {
        ...existing,
        loanPurpose: normalizeLoanPurpose(loanInfo.loanPurpose) ?? loanInfo.loanPurpose ?? existing.loanPurpose ?? null,
        loanAmount: requestedAmount || existing.loanAmount || null,
        monthlyNetIncome: Number.isFinite(monthlyCashFlow) ? Math.round(monthlyCashFlow * 100) / 100 : existing.monthlyNetIncome ?? null,
        currentMonthlyDebtService: debtMetrics.debtSummary.monthlyDebtService,
        termMonths: Number.isFinite(termMonths) && termMonths > 0 ? termMonths : existing.termMonths ?? null,
        interestRatePct: Number.isFinite(interestRate) && interestRate > 0 ? interestRate : existing.interestRatePct ?? null,
        downPaymentPct: Number.isFinite(downPaymentPercent) ? downPaymentPercent : existing.downPaymentPct ?? null,
        validatedDscr: emailDscr,
        validatedEbitda,
      };

      window.localStorage.setItem(
        BORROWER_READINESS_STORAGE_KEY,
        JSON.stringify({
          input,
          result: calculateBorrowerReadiness(input),
          source: 'bank-level-analysis',
          updatedAt: new Date().toISOString(),
        }),
      );
      window.dispatchEvent(new CustomEvent('borrower-readiness-updated'));
    } catch {
      // Readiness continuity is helpful, but it should never block report generation.
    }
  }, [
    canEmailResult,
    debtMetrics.debtSummary.monthlyDebtService,
    downPaymentPercent,
    emailDscr,
    interestRate,
    loanInfo.loanPurpose,
    monthlyCashFlow,
    isolated,
    reportReady,
    requestedAmount,
    termMonths,
    validatedEbitda,
  ]);

  const saveClientAnalysis = async () => {
    if (!clientEditor || readOnly || accountSaveStatus === 'saving') return;
    setAccountSaveStatus('saving');
    const headers = { Authorization: `Bearer ${clientEditor.token}`, 'Content-Type': 'application/json' };
    try {
      if (!clientDraftId.current) {
        const response = await fetch('/api/admin/clients/create-cash-flow-analysis', {
          method: 'POST', headers, body: JSON.stringify({ clientId: clientEditor.id }),
        });
        const data = await response.json();
        if (!response.ok || !data.analysis?.id) throw new Error('Could not start draft');
        clientDraftId.current = data.analysis.id;
      }
      const saved = await fetch(`/api/admin/clients/${encodeURIComponent(clientEditor.id)}`, {
        method: 'PATCH', headers, body: JSON.stringify({ cashFlowAnalysis: {
          id: clientDraftId.current, financials: payload, debts, noDebtCategories, reportGenerated: reportReady,
          loanPurpose: loanInfo.loanPurpose, desiredAmount: requestedAmount, estimatedPayment: estimatedMonthlyPayment,
          term: loanInfo.termMonths, interestRate, annualizedLoan, proposedLoan: financedAmount,
          downPayment: downPaymentAmount, downPayment293: String(downPaymentPercent),
        } }),
      });
      if (!saved.ok) throw new Error('Could not save analysis');
      const readiness = await fetch(`/api/borrower-readiness?adminClientId=${encodeURIComponent(clientEditor.id)}`, {
        method: 'POST', headers, body: JSON.stringify({
          ...clientEditor.input,
          loanPurpose: normalizeLoanPurpose(loanInfo.loanPurpose) || loanInfo.loanPurpose || clientEditor.input.loanPurpose,
          loanAmount: requestedAmount || clientEditor.input.loanAmount, termMonths: termMonths || null,
          interestRatePct: interestRate, downPaymentPct: downPaymentPercent,
          validatedDscr: reportReady ? emailDscr : null, validatedEbitda: reportReady ? validatedEbitda : null,
          ...(reportReady ? {
            monthlyNetIncome: Number(monthlyCashFlow.toFixed(2)),
            currentMonthlyDebtService: debtMetrics.debtSummary.monthlyDebtService,
            currentMonthlyDebtBreakdown: null,
          } : {}),
        }),
      });
      if (!readiness.ok) throw new Error('Could not sync readiness');
      setAccountSaveStatus('saved');
      clientEditor.onSaved();
      return true;
    } catch {
      setAccountSaveStatus('error');
    }
  };

  return (
    <div className="space-y-3" onChangeCapture={clientEditor ? () => setAccountSaveStatus('idle') : undefined}>
      {clientEditor && !readOnly ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cyan-50 p-3 text-sm">
          <p role="status">{accountSaveStatus === 'error' ? 'Could not confirm both saves. Review the values and retry.' : accountSaveStatus === 'saved' ? 'Client analysis saved.' : 'Save client changes before leaving this step.'}</p>
          <button type="button" disabled={accountSaveStatus === 'saving'} onClick={saveClientAnalysis} className="rounded-lg bg-cyan-900 px-3 py-2 font-bold text-white">{accountSaveStatus === 'saving' ? 'Saving...' : 'Save client analysis'}</button>
        </div>
      ) : !isolated && accountSaveStatus === 'error' ? <p role="alert">Could not save to your account. Your changes are still in this browser.</p> : null}
      {reportReady ? (
        <div ref={reportRef} className="grid scroll-mt-24 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] print:block">
          <section className="order-last min-w-0 space-y-3 xl:order-first print:hidden">
            <div className="mx-auto w-full max-w-[1040px] overflow-hidden rounded-2xl border bg-white">
              <div className="flex items-center justify-between gap-2 border-b bg-slate-50 p-3">
                <h3 className="font-bold">Business financials</h3>
                {!readOnly && <button type="button" onClick={() => { setShowErrors(false); setReportReady(false); }} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold text-cyan-900">Edit financials and debts</button>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-[10px] tabular-nums sm:text-xs">
                  <thead className="text-slate-500"><tr><th className="p-2 text-left">Line item</th>{YEARS.map(year => <th key={year} className="p-2">{yearLabels[year]}</th>)}</tr></thead>
                  <tbody className="divide-y">{[...coreFields, ...adjustmentFields].map(field => (
                    <tr key={field.key}><th scope="row" className="p-2 text-left font-medium">{field.label}</th>
                      {YEARS.map(year => <td key={year} className="whitespace-nowrap p-2">{formatCurrencyInput(financials[year][field.key]) || '$0'}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
            <div ref={paymentsRef} className="scroll-mt-40 space-y-2 rounded-2xl border bg-white p-4 text-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold">Monthly payments</h3>
                {focusDebts && !readOnly && <button type="button" className="font-semibold text-blue-800 underline" onClick={() => { setShowErrors(false); setReportReady(false); }}>Edit debts</button>}
              </div>
              {debts.map((debt, index) => <p key={index} className="flex justify-between gap-3"><span className="break-all">{debt.description}</span><span>{formatCurrencyInput(debt.monthlyPayment)}</span></p>)}
              <p className="flex justify-between gap-3"><span>New loan</span>{formatMoney(estimatedMonthlyPayment)}</p>
              <p className="flex justify-between border-t pt-2 font-bold"><span>Total</span>{formatMoney(totalMonthlyDebt)}</p>
            </div>
            <RepaymentGuidance cashFlow={monthlyCashFlow} payments={totalMonthlyDebt} />
          </section>
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 print:hidden">
              <h3 className="font-bold text-emerald-950">Your cash-flow analysis is ready.</h3>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-white"><FileText className="h-4 w-4" />Print or save as PDF</button>
                {!isolated && canEmailResult && <button type="button" onClick={() => setShowEmailModal(true)} className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm font-bold"><Mail className="h-4 w-4" />Email results</button>}
              </div>
            </div>
            <div id="cash-flow-print" className="overflow-x-auto rounded-2xl bg-white print:overflow-visible"><CashFlowReport loanInfo={{ loanPurpose: loanInfo.loanPurpose, desiredAmount: requestedAmount, estimatedPayment: estimatedMonthlyPayment, annualizedLoan, proposedLoanAmount: financedAmount, loanTerm: termMonths, interestRate: interestRate / 100, downPaymentPercent, downPaymentAmount }} financials={reportFinancials} dscr={reportDscr} debts={{ entries: debts }} /></div>
          </div>
        </div>
      ) : (
        <fieldset disabled={readOnly} className="min-w-0 space-y-4">
          {hydrated && !requestProvided && (
          <section className="rounded-[1.5rem] border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
            <div className="flex items-start gap-3"><BadgeDollarSign className="mt-1 h-5 w-5 shrink-0 text-cyan-800" /><div><h3 className="text-lg font-bold">Loan details</h3><p className="text-sm">Enter the amount and purpose so we can estimate your payment.</p></div></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3"><label className="text-xs font-bold text-slate-700" htmlFor="bank-loan-purpose">Loan Purpose</label><Select value={loanInfo.loanPurpose} onValueChange={handleBankPurposeChange}><SelectTrigger id="bank-loan-purpose" className={`mt-1.5 h-auto min-h-12 rounded-xl bg-white px-3 py-2 text-left ${showErrors && !loanInfo.loanPurpose ? 'border-rose-400' : 'border-slate-300'}`}><div className="min-w-0"><span className="block text-sm font-semibold text-slate-950">{selectedBankPurpose?.title ?? 'Choose A Loan Purpose'}</span><span className="mt-0.5 block text-xs leading-4 text-slate-500">{selectedBankPurpose?.description ?? 'Select The Option That Best Describes How The Funds Will Be Used.'}</span></div></SelectTrigger><SelectContent className="max-h-[420px] rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">{Object.entries(loanPurposes).map(([purpose, config]) => <SelectItem key={purpose} value={purpose} className="rounded-xl py-3 pl-9 pr-3 focus:bg-slate-50"><div><span className="block text-sm font-semibold text-slate-950">{config.title}</span><span className="mt-0.5 block text-xs leading-5 text-slate-500">{config.menuSubtitle}</span></div></SelectItem>)}</SelectContent></Select></div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3"><label className="text-xs font-bold text-slate-700">Project / Funding Need<CurrencyInput id="bank-requested-amount" max={10_000_000} value={loanInfo.requestedAmount} onChange={(value) => { setLoanInfo((current) => ({ ...current, requestedAmount: value })); setReportReady(false); }} invalid={showErrors && requestedAmount <= 0} /></label><p className="mt-1.5 text-xs leading-5 text-slate-500">Enter the total project cost or funding need before any down payment or equity injection.</p></div>
            </div>

            {selectedBankPurpose && requestedAmount > 0 ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <label className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Interest Rate</span><span className="relative mt-2 block"><input value={loanInfo.interestRate} onChange={(event) => { const sanitizedRate = sanitizeCurrencyInput(event.target.value, { max: 100 }); setLoanInfo((current) => ({ ...current, interestRate: sanitizedRate })); setReportReady(false); }} inputMode="decimal" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">%</span></span></label>
                <label className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Down Payment Percentage</span>{isLineOfCredit ? <p className="mt-3 text-base font-black text-slate-950">0%</p> : <span className="relative mt-2 block"><input value={loanInfo.downPaymentPercent} onChange={(event) => { const value = sanitizeCurrencyInput(event.target.value, { max: 100 }); setLoanInfo((current) => ({ ...current, downPaymentPercent: value })); setReportReady(false); }} inputMode="decimal" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">%</span></span>}</label>
                <label className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Down Payment Amount</span>{isLineOfCredit ? <p className="mt-3 text-base font-black text-slate-950">$0</p> : <span className="mt-2 block"><DerivedDownPaymentInput id="bank-down-payment-amount" calculatedAmount={downPaymentAmount} onChange={handleDownPaymentAmountChange} /></span>}</label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Term</span><div className="mt-2 grid grid-cols-2 gap-1.5"><label className="text-[10px] font-semibold text-slate-500">Years<input value={termYears} onChange={(event) => updateTerm(Math.min(Math.max(Number(event.target.value.replace(/[^\d]/g, '').slice(0, 2)) || 0, 0), 40), remainingTermMonths)} inputMode="numeric" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600" /></label><label className="text-[10px] font-semibold text-slate-500">Months<select value={remainingTermMonths} onChange={(event) => updateTerm(termYears, Number(event.target.value))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600">{Array.from({ length: 12 }, (_, month) => <option key={month} value={month}>{month}</option>)}</select></label></div></div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-700">Estimated Monthly Payment</span><p className="mt-2 text-xl font-black tracking-[-0.03em] text-emerald-950">{formatMoney(estimatedMonthlyPayment)}</p><p className="mt-1 text-[10px] leading-4 text-emerald-800">Estimated Financed Amount: {formatMoney(financedAmount)}</p></div>
              </div>
            ) : <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-center text-xs font-semibold text-slate-500">Choose A Loan Purpose And Enter A Requested Amount To See The Estimated Terms And Payment.</p>}
          </section>
          )}
          <section className="mx-auto w-full max-w-[1040px] overflow-hidden rounded-2xl border bg-white">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b bg-slate-50 px-4 py-2">
              <div className="min-w-0">
                <h3 className="text-base font-black">Business financials</h3>
              </div>
              <label className="mt-3 block text-xs font-bold text-slate-700 sm:mt-0">2026 YTD through<select value={ytdMonth} onChange={(event) => setYtdMonth(event.target.value)} className="ml-2 h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="">Select month</option>{monthOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <p className="w-full text-sm text-slate-600">Use your 2024 and 2025 income statements and this year’s profit and loss statement. Blank lines count as $0.</p>
            </div>
            <FinancialLines financials={financials} setFinancialValue={setFinancialValue} />
          </section>
          <div ref={debtSectionRef} className="scroll-mt-40">
            {hydrated && accountReady && <BusinessDebtsStep ref={debtRef} initialData={debts} initialNoDebtCategories={noDebtCategories} onNoDebtCategoriesChange={setNoDebtCategories} onFormDataChange={setDebts} showCompletionProgress={false} onNext={() => undefined} onBack={() => undefined} />}
          </div>
        </fieldset>
      )}
      <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border bg-white p-3 pr-20 shadow-lg sm:pr-[17.5rem] print:hidden">
        <p className="text-xs font-semibold text-slate-600">{showErrors && missingLoan ? 'Check your loan amount, purpose and year-to-date month.' : `${loanInfo.loanPurpose || 'New loan'} · ${formatMoney(estimatedMonthlyPayment)}/month`}</p>
        {!reportReady ? (
          <button type="button" disabled={readOnly || !accountReady} onClick={generateReport} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white">Generate My Analysis</button>
        ) : onContinueToPackage ? (
          <button type="button" disabled={accountSaveStatus === 'saving'} onClick={async () => {
            if (clientEditor && accountSaveStatus !== 'saved' && !await saveClientAnalysis()) return;
            onContinueToPackage();
          }} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-60">Continue to Documents</button>
        ) : <Link href="/loan-packaging?phase=documents" className="font-bold underline">Continue to Documents</Link>}
      </div>

      {!isolated && showEmailModal && canEmailResult ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Email analysis results"><div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[1.5rem] bg-white p-2 shadow-2xl"><button type="button" onClick={() => setShowEmailModal(false)} className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm" aria-label="Close email form"><X className="h-4 w-4" /></button><DscrEmailCapture result={{ dscr: emailDscr, dscrBand: getDscrBand(emailDscr).id, loanPurpose: loanInfo.loanPurpose, requestedAmount, monthlyNetIncome: monthlyCashFlow, currentMonthlyDebtService: debtMetrics.debtSummary.monthlyDebtService, proposedMonthlyPayment: estimatedMonthlyPayment, totalMonthlyDebtService: totalMonthlyDebt, interestRatePct: interestRate, termMonths, downPaymentPct: downPaymentPercent, recommendedAction: getDscrBand(emailDscr).nextStep.primaryCtaKind === 'analysis' ? 'analysis' : 'packaging' }} pageTemplate="home" placement="bank_level_report_modal" /></div></div>
      ) : null}
    </div>
  );
}

export default function CashFlowAnalysisWorkspace({
  focusDebts,
  onReportSaved,
  demoInput,
  onDemoDraft,
  onReport,
  clientEditor,
  initialMode = 'quick',
  preferredMode,
  onContinueToPackage,
  requireMethodChoice = false,
  readOnly = false,
  serverAnalysis = null,
  onMethodChoiceResolved,
}: {
  initialMode?: AnalysisMode;
  demoInput?: BorrowerReadinessInput;
  onReport?: (summary: CashFlowSummary | null) => void;
  onDemoDraft?: (draft: CashFlowWorkspacePrefill, result?: BorrowerReadinessInput) => void;
  clientEditor?: ClientEditor;
  preferredMode?: AnalysisMode;
  onContinueToPackage?: () => void;
  requireMethodChoice?: boolean;
  readOnly?: boolean;
  serverAnalysis?: CashFlowWorkspacePrefill | null;
  onMethodChoiceResolved?: (selected: boolean) => void;
  focusDebts?: boolean;
  onReportSaved?: () => void;
} = {}) {
  const [mode, setMode] = useState<AnalysisMode | null>(requireMethodChoice ? null : initialMode);
  const [methodChoiceReady, setMethodChoiceReady] = useState(!requireMethodChoice);

  const chooseMode = useCallback((nextMode: AnalysisMode) => {
    setMode(nextMode);
    if (requireMethodChoice && !readOnly && !demoInput) {
      window.localStorage.setItem(ANALYSIS_MODE_STORAGE_KEY, nextMode);
      const url = new URL(window.location.href);
      url.searchParams.set('analysis', nextMode);
      window.history.replaceState(null, '', url);
    }
  }, [demoInput, readOnly, requireMethodChoice]);

  useEffect(() => {
    if (!requireMethodChoice) return undefined;

    if (demoInput || readOnly || clientEditor) {
      setMode('bank');
      setMethodChoiceReady(true);
      return undefined;
    }

    const params = new URLSearchParams(window.location.search);
    const queryMode = params.get('analysis');
    const storedMode = window.localStorage.getItem(ANALYSIS_MODE_STORAGE_KEY);
    let inferredMode: AnalysisMode | null = null;
    try {
      const bankDraftRaw = window.localStorage.getItem(STORAGE_KEY);
      const bankDraft = bankDraftRaw ? JSON.parse(bankDraftRaw) as { financials?: Record<string, Record<string, string>>; debts?: unknown[]; loanInfo?: Record<string, unknown> } : null;
      const bankDraftHasData = Boolean(
        bankDraft?.loanInfo?.loanPurpose ||
        bankDraft?.loanInfo?.requestedAmount ||
        (Array.isArray(bankDraft?.debts) && bankDraft.debts.length > 0) ||
        Object.values(bankDraft?.financials ?? {}).some((year) => Object.values(year ?? {}).some(Boolean)),
      );
      if (bankDraftHasData) {
        inferredMode = 'bank';
      } else {
        const readinessRaw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
        const readinessInput = readinessRaw ? ((JSON.parse(readinessRaw) as { input?: BorrowerReadinessInput }).input ?? null) : null;
        if (readinessInput?.validatedDscr != null || readinessInput?.monthlyNetIncome != null || readinessInput?.currentMonthlyDebtService != null) {
          inferredMode = 'quick';
        }
      }
    } catch {
      inferredMode = null;
    }
    const persistedMode = focusDebts ? 'bank' : queryMode === 'bank' || queryMode === 'quick'
      ? queryMode
      : storedMode === 'bank' || storedMode === 'quick'
        ? storedMode
        : preferredMode ?? inferredMode ?? null;
    if (persistedMode) {
      setMode(persistedMode);
      if (!focusDebts && (queryMode === 'quick' || queryMode === 'bank')) {
        window.localStorage.setItem(ANALYSIS_MODE_STORAGE_KEY, queryMode);
      }
    }
    setMethodChoiceReady(true);

    const selectMode = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === 'bank' || detail === 'quick') {
        chooseMode(detail);
        document.getElementById('workspace-analysis')?.scrollIntoView({ behavior: 'smooth' });
      }
    };
    window.addEventListener('cashflow:set-mode', selectMode);
    return () => window.removeEventListener('cashflow:set-mode', selectMode);
  }, [chooseMode, clientEditor, demoInput, focusDebts, preferredMode, readOnly, requireMethodChoice]);

  useEffect(() => {
    if (requireMethodChoice) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('analysis') === 'bank') setMode('bank');
    const selectMode = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === 'bank' || detail === 'quick') {
        setMode(detail);
      }
    };
    window.addEventListener('cashflow:set-mode', selectMode);
    return () => window.removeEventListener('cashflow:set-mode', selectMode);
  }, [requireMethodChoice]);

  useEffect(() => {
    if (!requireMethodChoice || !methodChoiceReady) return;
    onMethodChoiceResolved?.(Boolean(mode));
  }, [methodChoiceReady, mode, onMethodChoiceResolved, requireMethodChoice]);

  if (requireMethodChoice && !methodChoiceReady) {
    return <div className="min-h-52 rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm" aria-label="Loading cash-flow validation" />;
  }

  if (requireMethodChoice && !mode) {
    return <AnalysisMethodChooser onChoose={chooseMode} />;
  }

  const activeMode = clientEditor || readOnly ? 'bank' : mode ?? initialMode;

  return (
    <div id={requireMethodChoice ? 'workspace-analysis' : undefined} className="scroll-mt-36 space-y-3">
      <div className="overflow-clip rounded-[1.5rem] border border-slate-200 bg-[#f8faf9] shadow-[0_24px_70px_-45px_rgba(15,23,42,0.35)] sm:rounded-[1.75rem]">
        <div className="border-b border-slate-200 bg-[#0a2231] px-4 py-2.5 text-white sm:px-5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {activeMode === 'quick' ? <LineChart className="h-4 w-4 shrink-0 text-amber-300" /> : <Landmark className="h-4 w-4 shrink-0 text-amber-300" />}
                <p className="text-sm font-extrabold">{activeMode === 'quick' ? 'Test a real loan request now' : 'Can your business afford this loan?'}</p>
              </div>
              <p className="mt-1 text-xs leading-4 text-slate-300">
                {activeMode === 'quick'
                  ? 'Directional answer from high-level income, debt, and payment inputs. Free • No credit pull • No documents.'
                  : 'Enter your business income, expenses and current debts. We’ll compare what’s left with the new monthly payment.'}
              </p>
            </div>
            <div className="shrink-0 lg:w-[430px]">
              <fieldset disabled={readOnly || Boolean(clientEditor)} className="contents" aria-disabled={readOnly || Boolean(clientEditor)}>
                <ModeSelector mode={activeMode} onChange={chooseMode} />
              </fieldset>
            </div>
          </div>
        </div>
        <div className="p-1.5 sm:p-3">{activeMode === 'quick' ? <DscrQuickCalculator demoInput={demoInput} embedded compactMobileLayout analyticsPageTemplate="home" analyticsPlacement="home_embedded_calculator" /> : <BankLevelAnalysis focusDebts={focusDebts} onReportSaved={onReportSaved} onReport={onReport} onDemoDraft={onDemoDraft} demoInput={demoInput} clientEditor={clientEditor} onContinueToPackage={onContinueToPackage} serverAnalysis={serverAnalysis} readOnly={readOnly} />}</div>
      </div>
    </div>
  );
}
