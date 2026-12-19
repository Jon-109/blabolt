'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import {
  ArrowLeft,
  ArrowRight,
  BadgeDollarSign,
  BarChart3,
  Check,
  CheckCircle2,
  FileText,
  Info,
  Landmark,
  LineChart,
  LockKeyhole,
  Mail,
  Save,
  Scale,
  X,
} from 'lucide-react';

import BusinessDebtsStep, { type BusinessDebtsStepHandle, type Debt, type DebtCategory } from '@/app/(components)/BusinessDebtsStep';
import CashFlowReport, { type DscrResults, type Financials } from '@/app/(components)/CashFlowReport';
import DscrEmailCapture from '@/app/(components)/cash-flow/DscrEmailCapture';
import DscrQuickCalculator from '@/app/(components)/cash-flow/DscrQuickCalculator';
import type { FinancialsPayload, FullFinancialData } from '@/app/(components)/FinancialsStep';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/app/(components)/ui/select';
import { supabase } from '@/supabase/helpers/client';
import {
  buildDebtMetrics,
  calculateDscrResults,
  calculateFinancialSummary,
  normalizeFinancialsPayload,
  parseCurrencyLike,
} from '@/lib/financial/calculations';
import { calculateMonthlyLoanPayment, getDscrBand, loanPurposes } from '@/lib/financial/dscr';
import { BORROWER_READINESS_STORAGE_KEY, calculateBorrowerReadiness, getCalculatorLoanPurposeKey, type BorrowerReadinessInput } from '@/lib/borrower-readiness';
import { normalizeLoanPurpose } from '@/lib/loan-packaging/constants';

const STORAGE_KEY = 'bank-level-cash-flow-draft-v1';
const YEARS = ['2024', '2025', '2026YTD'] as const;
type YearKey = (typeof YEARS)[number];
type AnalysisMode = 'quick' | 'bank';
type BankTab = 'financials' | 'debts' | 'adjustments';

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
  const digits = value.replace(/[^\d]/g, '');
  return digits ? `$${Number(digits).toLocaleString('en-US')}` : '';
};

const formatMoney = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;

const latestFullMonth = () => String(Math.max(1, new Date().getMonth())).padStart(2, '0');

function CurrencyInput({ value, onChange, id, invalid = false }: { value: string; onChange: (value: string) => void; id: string; invalid?: boolean }) {
  return (
    <input
      id={id}
      value={formatCurrencyInput(value)}
      onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ''))}
      inputMode="numeric"
      placeholder="$0"
      className={`h-11 w-full rounded-xl border bg-white px-3 font-mono text-sm text-slate-900 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 ${invalid ? 'border-rose-400' : 'border-slate-300'}`}
    />
  );
}

function ModeSelector({ mode, onChange }: { mode: AnalysisMode; onChange: (mode: AnalysisMode) => void }) {
  return (
    <div className="grid gap-3 rounded-[1.5rem] border border-slate-200 bg-slate-100 p-2 sm:grid-cols-2" role="tablist" aria-label="Choose cash-flow analysis depth">
      <button type="button" role="tab" aria-selected={mode === 'quick'} onClick={() => onChange('quick')} className={`relative rounded-2xl border p-4 text-left transition ${mode === 'quick' ? 'border-cyan-700 bg-white shadow-[0_14px_30px_-24px_rgba(8,145,178,0.8)] ring-2 ring-cyan-700/10' : 'border-transparent bg-transparent hover:bg-white/70'}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800"><LineChart className="h-5 w-5" /></span><p className="text-base font-black text-slate-950">Quick DSCR check</p></div>
          {mode === 'quick' ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-cyan-100 px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-cyan-900"><Check className="h-3 w-3" />Selected</span> : null}
        </div>
        <p className="mt-2 text-sm leading-5 text-slate-600">A fast, high-level estimate for exploring a potential loan request.</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-bold text-slate-600"><span className="rounded-full bg-slate-100 px-2 py-1">About 60 seconds</span><span className="rounded-full bg-slate-100 px-2 py-1">Current income + debt</span><span className="rounded-full bg-slate-100 px-2 py-1">High-level DSCR</span></div>
      </button>
      <button type="button" role="tab" aria-selected={mode === 'bank'} onClick={() => onChange('bank')} className={`relative rounded-2xl border p-4 text-left transition ${mode === 'bank' ? 'border-[#0b3345] bg-[#0b3345] text-white shadow-[0_18px_38px_-26px_rgba(8,51,69,0.85)] ring-2 ring-cyan-700/10' : 'border-transparent bg-transparent hover:bg-white/70'}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${mode === 'bank' ? 'bg-white/10 text-amber-300' : 'bg-cyan-50 text-cyan-800'}`}><Landmark className="h-5 w-5" /></span><p className={`text-base font-black ${mode === 'bank' ? 'text-white' : 'text-slate-950'}`}>Bank-level cash-flow analysis</p></div>
          <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] ${mode === 'bank' ? 'bg-emerald-300 text-emerald-950' : 'bg-emerald-100 text-emerald-900'}`}>{mode === 'bank' ? 'Selected' : 'Most complete'}</span>
        </div>
        <p className={`mt-2 text-sm leading-5 ${mode === 'bank' ? 'text-slate-200' : 'text-slate-600'}`}>A deeper review for preparing a real request and seeing what a lender may evaluate.</p>
        <div className={`mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-bold ${mode === 'bank' ? 'text-cyan-50' : 'text-slate-600'}`}><span className={`rounded-full px-2 py-1 ${mode === 'bank' ? 'bg-white/10' : 'bg-slate-100'}`}>2 years + YTD</span><span className={`rounded-full px-2 py-1 ${mode === 'bank' ? 'bg-white/10' : 'bg-slate-100'}`}>Debt summary included</span><span className={`rounded-full px-2 py-1 ${mode === 'bank' ? 'bg-white/10' : 'bg-slate-100'}`}>PDF-ready report</span></div>
      </button>
    </div>
  );
}

function BankLevelAnalysis({ onContinueToPackage }: { onContinueToPackage?: () => void }) {
  const [activeTab, setActiveTab] = useState<BankTab>('financials');
  const [financials, setFinancials] = useState<Record<YearKey, FullFinancialData>>(blankFinancials);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [noDebtCategories, setNoDebtCategories] = useState<Record<DebtCategory, boolean>>(blankNoDebtCategories);
  const [ytdMonth, setYtdMonth] = useState(latestFullMonth);
  const [loanInfo, setLoanInfo] = useState({ loanPurpose: '', requestedAmount: '', termMonths: '', interestRate: '', downPaymentPercent: '' });
  const [hydrated, setHydrated] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [accountReady, setAccountReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [accountSaveStatus, setAccountSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showErrors, setShowErrors] = useState(false);
  const [reportReady, setReportReady] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailPromptPending, setEmailPromptPending] = useState(false);
  const debtRef = useRef<BusinessDebtsStepHandle>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const accountSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let localHasMeaningfulData = false;
    let savedLoanInfoHasData = false;
    let savedDebtEntriesExist = false;
    let localDraftUpdatedAt = 0;
    let readinessInput: BorrowerReadinessInput | null = null;
    try {
      const rawReadiness = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
      readinessInput = rawReadiness ? ((JSON.parse(rawReadiness) as { input?: BorrowerReadinessInput }).input ?? null) : null;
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
        if (Array.isArray(saved.debts)) setDebts(saved.debts);
        if (saved.noDebtCategories) setNoDebtCategories({ ...blankNoDebtCategories(), ...saved.noDebtCategories });
        if (saved.ytdMonth) setYtdMonth(saved.ytdMonth);
        if (saved.loanInfo) setLoanInfo((current) => {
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

    if (readinessInput) {
      if (!savedLoanInfoHasData) {
        const calculatorPurposeKey = readinessInput.loanPurpose ? getCalculatorLoanPurposeKey(readinessInput.loanPurpose) : null;
        const purpose = calculatorPurposeKey ? loanPurposes[calculatorPurposeKey] : null;
        setLoanInfo((current) => ({
          ...current,
          loanPurpose: calculatorPurposeKey ?? current.loanPurpose,
          requestedAmount: readinessInput?.loanAmount != null ? String(Math.round(readinessInput.loanAmount)) : current.requestedAmount,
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
            monthlyPayment: String(Math.round(payment ?? 0)),
            originalLoanAmount: '',
            outstandingBalance: '',
            notes: 'Prefilled from the quick DSCR check. Review and update the details before relying on the analysis.',
          })) : [];

        if (readinessDebtEntries.length === 0 && (readinessInput.currentMonthlyDebtService ?? 0) > 0) {
          readinessDebtEntries.push({
            category: 'OTHER',
            description: 'Existing business debt payments',
            monthlyPayment: String(Math.round(readinessInput.currentMonthlyDebtService ?? 0)),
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
      setIsSignedIn(Boolean(session));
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
        setLoanInfo({
          loanPurpose: draft.loan_purpose ?? '',
          requestedAmount: draft.desired_amount == null ? '' : String(draft.desired_amount),
          termMonths: draft.term ?? String(purpose?.defaultTerm ?? ''),
          interestRate: draft.interest_rate == null ? String((purpose?.defaultRate ?? 0) * 100) : String(draft.interest_rate),
          downPaymentPercent: draft.down_payment293 ?? String((purpose?.defaultDownPaymentPct ?? 0) * 100),
        });
        setReportReady(Boolean(!Array.isArray(storedDebts) && storedDebts?.reportGenerated));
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
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const draftData = { financials, debts, noDebtCategories, ytdMonth, loanInfo };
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
  }, [debts, financials, hydrated, loanInfo, noDebtCategories, ytdMonth]);

  useEffect(() => {
    if (!emailPromptPending) return;
    const timer = window.setTimeout(() => {
      setShowEmailModal(true);
      setEmailPromptPending(false);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [emailPromptPending]);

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
  const downPaymentAmount = isLineOfCredit ? 0 : Math.min(Math.round(requestedAmount * (downPaymentPercent / 100)), requestedAmount);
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
    }, 900);

    return () => {
      if (accountSaveTimerRef.current) window.clearTimeout(accountSaveTimerRef.current);
    };
  }, [accountReady, annualizedLoan, debtMetrics, debts, downPaymentAmount, downPaymentPercent, draftId, dscrMap, estimatedMonthlyPayment, financedAmount, financials, hydrated, interestRate, loanInfo, noDebtCategories, payload, reportReady, requestedAmount, termMonths, userId]);

  const missingAdjustments = adjustmentFields.some(({ key }) => YEARS.some((year) => financials[year][key] === ''));
  const missingLoan = !loanInfo.loanPurpose || requestedAmount <= 0 || estimatedMonthlyPayment <= 0 || termMonths < 1 || termMonths > 480 || interestRate <= 0 || interestRate > 100 || !ytdMonth;
  const debtCategoryIds: DebtCategory[] = ['REAL_ESTATE', 'VEHICLE_EQUIPMENT', 'CREDIT_CARD', 'LINE_OF_CREDIT', 'OTHER'];
  const debtsComplete = debtCategoryIds.every((category) => {
    if (noDebtCategories[category]) return true;
    const entries = debts.filter((debt) => debt.category === category);
    return entries.length > 0 && entries.every((debt) => debt.description.trim() && debt.monthlyPayment.trim());
  });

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
    setLoanInfo((current) => ({ ...current, downPaymentPercent: String(Number(percent.toFixed(2))) }));
    setReportReady(false);
  };

  const termYears = Math.floor(termMonths / 12);
  const remainingTermMonths = termMonths % 12;
  const updateTerm = (years: number, months: number) => {
    const nextTerm = Math.min(Math.max(years * 12 + months, 1), 480);
    setLoanInfo((current) => ({ ...current, termMonths: String(nextTerm) }));
    setReportReady(false);
  };

  const goNext = () => {
    setShowErrors(true);
    if (activeTab === 'financials') {
      setActiveTab('debts');
      setShowErrors(false);
      return;
    }
    if (activeTab === 'debts') {
      if (!debtRef.current?.validate()) return;
      setActiveTab('adjustments');
      setShowErrors(false);
    }
  };

  const selectTab = (nextTab: BankTab) => {
    if (nextTab === activeTab) return;
    if (nextTab === 'financials') {
      setActiveTab(nextTab);
      setShowErrors(false);
      return;
    }
    if (nextTab === 'adjustments' && activeTab === 'debts' && !debtRef.current?.validate()) return;
    if (nextTab === 'adjustments' && !debtsComplete) {
      setActiveTab('debts');
      setShowErrors(false);
      return;
    }
    setActiveTab(nextTab);
    setShowErrors(false);
  };

  const generateReport = () => {
    setShowErrors(true);
    if (missingAdjustments || missingLoan) return;
    setReportReady(true);
    setEmailPromptPending(true);
    window.setTimeout(() => reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  const ytdDscr = dscrMap['2026YTD'] ?? 0;
  const ytdMonths = Number(ytdMonth) || 1;
  const monthlyCashFlow = payload.year2026YTD.summary.adjustedEbitda / ytdMonths;
  const totalMonthlyDebt = debtMetrics.debtSummary.monthlyDebtService + estimatedMonthlyPayment;
  const emailDscr = ytdDscr;
  const canEmailResult = Number.isFinite(emailDscr) && Number.isFinite(monthlyCashFlow) && totalMonthlyDebt > 0 && requestedAmount > 0;

  useEffect(() => {
    if (!reportReady || !canEmailResult || typeof window === 'undefined') return;

    try {
      const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
      const existing = raw ? ((JSON.parse(raw) as { input?: BorrowerReadinessInput }).input ?? {}) : {};
      const input: BorrowerReadinessInput = {
        ...existing,
        loanPurpose: normalizeLoanPurpose(loanInfo.loanPurpose) ?? loanInfo.loanPurpose ?? existing.loanPurpose ?? null,
        loanAmount: requestedAmount || existing.loanAmount || null,
        monthlyNetIncome: Number.isFinite(monthlyCashFlow) ? Math.round(monthlyCashFlow) : existing.monthlyNetIncome ?? null,
        currentMonthlyDebtService: debtMetrics.debtSummary.monthlyDebtService,
        termMonths: Number.isFinite(termMonths) && termMonths > 0 ? termMonths : existing.termMonths ?? null,
        interestRatePct: Number.isFinite(interestRate) && interestRate > 0 ? interestRate : existing.interestRatePct ?? null,
        downPaymentPct: Number.isFinite(downPaymentPercent) ? downPaymentPercent : existing.downPaymentPct ?? null,
        validatedDscr: emailDscr,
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
    reportReady,
    requestedAmount,
    termMonths,
  ]);

  const tabs: Array<{ id: BankTab; number: number; label: string; sublabel: string }> = [
    { id: 'financials', number: 1, label: 'Financials', sublabel: '2 years + year to date' },
    { id: 'debts', number: 2, label: 'Debts', sublabel: 'Enter or confirm each category' },
    { id: 'adjustments', number: 3, label: 'Loan Request + Extras', sublabel: 'Financing + one-time items' },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="flex items-start gap-3"><Save className="mt-0.5 h-5 w-5 shrink-0 text-cyan-800" /><div><p className="text-sm font-black text-slate-950">Start now. No account required.</p><p className="mt-1 text-xs leading-5 text-slate-600">{isSignedIn ? 'Your inputs save automatically to your account so you can resume on another device.' : 'Your inputs save in this browser. Sign in to save them to your account and resume later.'}</p></div></div>
        {!isSignedIn ? <Link href="/login?redirectTo=%2Floan-packaging%3Fphase%3Dvalidate" className="mt-3 inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-cyan-700 bg-white px-4 py-2.5 text-xs font-black text-cyan-900 hover:bg-cyan-100 sm:mt-0"><LockKeyhole className="h-3.5 w-3.5" />Sign In To Save</Link> : <span className={`mt-3 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold sm:mt-0 ${accountSaveStatus === 'error' ? 'bg-rose-100 text-rose-900' : 'bg-emerald-100 text-emerald-900'}`}><CheckCircle2 className="h-4 w-4" />{accountSaveStatus === 'saving' ? 'Saving To Account' : accountSaveStatus === 'error' ? 'Account Save Failed' : accountSaveStatus === 'saved' ? 'Saved To Account' : 'Signed In'}</span>}
      </section>

      <div className="grid gap-2 sm:grid-cols-3" role="tablist" aria-label="Bank-level analysis steps">
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          const complete = tab.id === 'financials' ? activeTab !== 'financials' : tab.id === 'adjustments' ? !missingAdjustments && !missingLoan : debtsComplete;
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={selected} onClick={() => selectTab(tab.id)} className={`flex min-h-16 items-center gap-3 rounded-2xl border p-3 text-left transition ${selected ? 'border-slate-950 bg-slate-950 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-400'}`}>
              <span className={`shrink-0 rounded-lg px-2 py-1.5 text-[10px] font-black uppercase tracking-[0.08em] ${selected ? 'bg-amber-300 text-slate-950' : 'bg-slate-100 text-slate-600'}`}>Step {tab.number}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-black">{tab.label}</span><span className={`mt-0.5 block text-[11px] leading-4 ${selected ? 'text-slate-300' : 'text-slate-500'}`}>{tab.sublabel}</span></span>
              {complete ? <Check className={`h-4 w-4 shrink-0 ${selected ? 'text-emerald-300' : 'text-emerald-600'}`} /> : null}
            </button>
          );
        })}
      </div>

      {activeTab === 'financials' ? (
        <div className="space-y-5">
          <section className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-3"><BarChart3 className="mt-1 h-5 w-5 shrink-0 text-cyan-800" /><div><h3 className="text-xl font-black text-slate-950">Business financials</h3><p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">Use finalized 2024 and 2025 income statements or business tax returns, plus your 2026 year-to-date profit and loss statement. Enter the information you have. Any blank financial line will be treated as $0.</p></div></div>
          </section>

          <section className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4"><div><p className="text-sm font-black text-slate-950">Enter each line for all three periods</p><p className="mt-1 text-xs leading-5 text-slate-600">The guidance at left tells you what belongs in each row and where to find it.</p></div><label className="mt-3 block text-xs font-bold text-slate-700 sm:mt-0">2026 YTD through<select value={ytdMonth} onChange={(event) => setYtdMonth(event.target.value)} className="ml-2 h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="">Select month</option>{monthOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] table-fixed border-separate border-spacing-0">
                <colgroup><col /><col className="w-[150px]" /><col className="w-[150px]" /><col className="w-[170px]" /></colgroup>
                <thead><tr className="bg-white text-left text-[11px] font-black uppercase tracking-[0.12em] text-slate-500"><th className="sticky left-0 z-10 border-b border-slate-200 bg-white px-5 py-4">Financial line item</th>{YEARS.map((year) => <th key={year} className="border-b border-slate-200 px-3 py-4">{yearLabels[year]}</th>)}</tr></thead>
                <tbody>{coreFields.map((field) => <tr key={field.key} className="align-top"><td className="sticky left-0 z-10 border-b border-slate-200 bg-white px-5 py-4"><p className="text-sm font-black text-slate-900">{field.label}</p><p className="mt-1 text-xs leading-5 text-slate-600">{field.description}</p><p className="mt-1.5 text-xs leading-5 text-slate-500"><strong>Where to find it:</strong> {field.source}</p></td>{YEARS.map((year) => <td key={year} className="border-b border-slate-200 px-3 py-4"><CurrencyInput id={`${year}-${field.key}-bank`} value={financials[year][field.key]} onChange={(value) => setFinancialValue(year, field.key, value)} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {activeTab === 'debts' ? <BusinessDebtsStep ref={debtRef} initialData={debts} initialNoDebtCategories={noDebtCategories} onNoDebtCategoriesChange={setNoDebtCategories} onFormDataChange={(value) => { setDebts(value); setReportReady(false); }} showCompletionProgress onNext={() => undefined} onBack={() => undefined} /> : null}

      {activeTab === 'adjustments' ? (
        <div className="space-y-5">
          <section className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-3"><BadgeDollarSign className="mt-1 h-5 w-5 shrink-0 text-cyan-800" /><div><h3 className="text-xl font-black text-slate-950">Loan Request</h3><p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">Choose how the funds will be used and enter the requested amount. We will apply common assumptions for that loan type and estimate the payment automatically. You can adjust every assumption below.</p></div></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3"><label className="text-xs font-bold text-slate-700" htmlFor="bank-loan-purpose">Loan Purpose</label><Select value={loanInfo.loanPurpose} onValueChange={handleBankPurposeChange}><SelectTrigger id="bank-loan-purpose" className={`mt-1.5 h-auto min-h-12 rounded-xl bg-white px-3 py-2 text-left ${showErrors && !loanInfo.loanPurpose ? 'border-rose-400' : 'border-slate-300'}`}><div className="min-w-0"><span className="block text-sm font-semibold text-slate-950">{selectedBankPurpose?.title ?? 'Choose A Loan Purpose'}</span><span className="mt-0.5 block text-xs leading-4 text-slate-500">{selectedBankPurpose?.description ?? 'Select The Option That Best Describes How The Funds Will Be Used.'}</span></div></SelectTrigger><SelectContent className="max-h-[420px] rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">{Object.entries(loanPurposes).map(([purpose, config]) => <SelectItem key={purpose} value={purpose} className="rounded-xl py-3 pl-9 pr-3 focus:bg-slate-50"><div><span className="block text-sm font-semibold text-slate-950">{config.title}</span><span className="mt-0.5 block text-xs leading-5 text-slate-500">{config.menuSubtitle}</span></div></SelectItem>)}</SelectContent></Select></div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3"><label className="text-xs font-bold text-slate-700">Project / Funding Need<CurrencyInput id="bank-requested-amount" value={loanInfo.requestedAmount} onChange={(value) => { setLoanInfo((current) => ({ ...current, requestedAmount: value })); setReportReady(false); }} invalid={showErrors && requestedAmount <= 0} /></label><p className="mt-1.5 text-xs leading-5 text-slate-500">Enter the total project cost or funding need before any down payment or equity injection.</p></div>
            </div>

            {selectedBankPurpose && requestedAmount > 0 ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <label className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Interest Rate</span><span className="relative mt-2 block"><input value={loanInfo.interestRate} onChange={(event) => { setLoanInfo((current) => ({ ...current, interestRate: event.target.value.replace(/[^\d.]/g, '') })); setReportReady(false); }} inputMode="decimal" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">%</span></span></label>
                <label className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Down Payment Percentage</span>{isLineOfCredit ? <p className="mt-3 text-base font-black text-slate-950">0%</p> : <span className="relative mt-2 block"><input value={loanInfo.downPaymentPercent} onChange={(event) => { const value = Math.min(Math.max(Number(event.target.value.replace(/[^\d.]/g, '')) || 0, 0), 100); setLoanInfo((current) => ({ ...current, downPaymentPercent: String(value) })); setReportReady(false); }} inputMode="decimal" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">%</span></span>}</label>
                <label className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Down Payment Amount</span>{isLineOfCredit ? <p className="mt-3 text-base font-black text-slate-950">$0</p> : <span className="mt-2 block"><CurrencyInput id="bank-down-payment-amount" value={String(downPaymentAmount)} onChange={handleDownPaymentAmountChange} /></span>}</label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Term</span><div className="mt-2 grid grid-cols-2 gap-1.5"><label className="text-[10px] font-semibold text-slate-500">Years<input value={termYears} onChange={(event) => updateTerm(Math.min(Math.max(Number(event.target.value) || 0, 0), 40), remainingTermMonths)} inputMode="numeric" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600" /></label><label className="text-[10px] font-semibold text-slate-500">Months<select value={remainingTermMonths} onChange={(event) => updateTerm(termYears, Number(event.target.value))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-bold text-slate-950 outline-none focus:border-cyan-600">{Array.from({ length: 12 }, (_, month) => <option key={month} value={month}>{month}</option>)}</select></label></div></div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><span className="text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-700">Estimated Monthly Payment</span><p className="mt-2 text-xl font-black tracking-[-0.03em] text-emerald-950">{formatMoney(estimatedMonthlyPayment)}</p><p className="mt-1 text-[10px] leading-4 text-emerald-800">Estimated Financed Amount: {formatMoney(financedAmount)}</p></div>
              </div>
            ) : <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-center text-xs font-semibold text-slate-500">Choose A Loan Purpose And Enter A Requested Amount To See The Estimated Terms And Payment.</p>}
          </section>

          <section className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-3"><Scale className="mt-1 h-5 w-5 shrink-0 text-cyan-800" /><div><h3 className="text-xl font-black text-slate-950">One-Time Income And Expenses</h3><p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">Business profit can include money received once or a cost paid once. Tell us about those items so the analysis does not treat unusual activity as something that happens every year. This helps show a more realistic picture of the cash flow the business may normally have available for loan payments.</p></div></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-950"><strong>One-Time Expense:</strong> If a cost truly happened only once, removing it can show how the business normally performs.</div><div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950"><strong>One-Time Income:</strong> If income happened only once, it should not be counted on to repay a future loan.</div></div>
          </section>

          <section className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto"><table className="w-full min-w-[800px] table-fixed border-separate border-spacing-0"><colgroup><col /><col className="w-[150px]" /><col className="w-[150px]" /><col className="w-[170px]" /></colgroup><thead><tr className="bg-slate-50 text-left text-[11px] font-black uppercase tracking-[0.12em] text-slate-500"><th className="sticky left-0 z-10 border-b border-slate-200 bg-slate-50 px-5 py-4">Adjustment</th>{YEARS.map((year) => <th key={year} className="border-b border-slate-200 px-3 py-4">{yearLabels[year]}</th>)}</tr></thead><tbody>{adjustmentFields.map((field) => <tr key={field.key} className="align-top"><td className="sticky left-0 z-10 border-b border-slate-200 bg-white px-5 py-4"><div className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-800" /><div><h4 className="text-sm font-black text-slate-950">{field.label}</h4><p className="mt-1 text-xs leading-5 text-slate-600">{field.description}</p><p className="mt-1 text-xs leading-5 text-slate-500">{field.examples}</p><p className="mt-2 text-xs font-semibold leading-5 text-slate-700">How it affects the analysis: {field.effect}</p></div></div></td>{YEARS.map((year) => <td key={year} className="border-b border-slate-200 px-3 py-4"><CurrencyInput id={`${year}-${field.key}-bank`} value={financials[year][field.key]} onChange={(value) => setFinancialValue(year, field.key, value)} invalid={showErrors && financials[year][field.key] === ''} />{showErrors && financials[year][field.key] === '' ? <p className="mt-1 text-[11px] font-bold text-rose-600">Enter $0 if none.</p> : null}</td>)}</tr>)}</tbody></table></div>
          </section>
        </div>
      ) : null}

      <div className="sticky bottom-3 z-20 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-[0_18px_45px_-24px_rgba(15,23,42,0.55)] backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-slate-500">Your information stays in this browser unless you choose to email a result or sign in.</p>
        <div className="flex gap-2">{activeTab !== 'financials' ? <button type="button" onClick={() => { setActiveTab(activeTab === 'adjustments' ? 'debts' : 'financials'); setShowErrors(false); }} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 hover:bg-slate-50 sm:flex-none"><ArrowLeft className="h-4 w-4" />Back</button> : null}<button type="button" onClick={activeTab === 'adjustments' ? generateReport : goNext} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-black text-white hover:bg-slate-800 sm:flex-none">{activeTab === 'adjustments' ? 'Generate My Analysis' : 'Continue'}<ArrowRight className="h-4 w-4" /></button></div>
      </div>

      {reportReady ? (
        <div ref={reportRef} className="scroll-mt-20 space-y-4">
          <section className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50 p-5 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700" /><h3 className="mt-2 text-xl font-black text-emerald-950">Your bank-level cash-flow analysis is ready.</h3><p className="mx-auto mt-1 max-w-3xl text-sm leading-6 text-emerald-800">Review the lender-style cash flow, DSCR, and business debt summary below. This is an educational estimate; a lender will verify the inputs and apply its own underwriting standards.</p><div className="mt-3 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-black text-white"><FileText className="h-4 w-4" />Print or save as PDF</button>{onContinueToPackage ? <button type="button" onClick={onContinueToPackage} className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-black text-emerald-900"><ArrowRight className="h-4 w-4" />Continue to package preview</button> : <Link href="/loan-packaging?phase=documents" className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-black text-emerald-900"><ArrowRight className="h-4 w-4" />Continue to package preview</Link>}{canEmailResult ? <button type="button" onClick={() => setShowEmailModal(true)} className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-black text-emerald-900"><Mail className="h-4 w-4" />Email results</button> : null}</div></section>
          <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white p-2 shadow-sm sm:p-5"><CashFlowReport loanInfo={{ loanPurpose: loanInfo.loanPurpose, desiredAmount: requestedAmount, estimatedPayment: estimatedMonthlyPayment, annualizedLoan, proposedLoanAmount: financedAmount, loanTerm: termMonths, interestRate: interestRate / 100, downPaymentPercent, downPaymentAmount }} financials={reportFinancials} dscr={reportDscr} debts={{ entries: debts }} /></div>
        </div>
      ) : null}

      {showEmailModal && canEmailResult ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Email analysis results"><div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[1.5rem] bg-white p-2 shadow-2xl"><button type="button" onClick={() => setShowEmailModal(false)} className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm" aria-label="Close email form"><X className="h-4 w-4" /></button><DscrEmailCapture result={{ dscr: emailDscr, dscrBand: getDscrBand(emailDscr).id, loanPurpose: loanInfo.loanPurpose, requestedAmount, monthlyNetIncome: monthlyCashFlow, currentMonthlyDebtService: debtMetrics.debtSummary.monthlyDebtService, proposedMonthlyPayment: estimatedMonthlyPayment, totalMonthlyDebtService: totalMonthlyDebt, interestRatePct: interestRate, termMonths, downPaymentPct: downPaymentPercent, recommendedAction: getDscrBand(emailDscr).nextStep.primaryCtaKind === 'analysis' ? 'analysis' : 'packaging' }} pageTemplate="home" placement="bank_level_report_modal" /></div></div>
      ) : null}
    </div>
  );
}

export default function CashFlowAnalysisWorkspace({ initialMode = 'quick', onContinueToPackage }: { initialMode?: AnalysisMode; onContinueToPackage?: () => void } = {}) {
  const [mode, setMode] = useState<AnalysisMode>(initialMode);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('analysis') === 'bank') setMode('bank');
    const selectMode = (event: Event) => {
      if ((event as CustomEvent<string>).detail === 'bank') setMode('bank');
      if ((event as CustomEvent<string>).detail === 'quick') setMode('quick');
    };
    window.addEventListener('cashflow:set-mode', selectMode);
    return () => window.removeEventListener('cashflow:set-mode', selectMode);
  }, []);

  return (
    <div className="space-y-5">
      <ModeSelector mode={mode} onChange={setMode} />
      <div className="rounded-[1.5rem] border border-slate-200 bg-[#f8faf9] shadow-[0_24px_70px_-45px_rgba(15,23,42,0.35)] sm:rounded-[1.75rem]">
        <div className="border-b border-slate-200 bg-[#0a2231] px-4 py-3 text-white sm:flex sm:items-center sm:justify-between sm:px-5"><div className="flex items-center gap-2">{mode === 'quick' ? <LineChart className="h-4 w-4 text-amber-300" /> : <Landmark className="h-4 w-4 text-amber-300" />}<p className="text-sm font-extrabold">{mode === 'quick' ? 'Test a real loan request now' : 'Build a lender-style repayment analysis'}</p></div><p className="mt-1 text-xs text-slate-300 sm:mt-0">Free • No credit pull • {mode === 'quick' ? 'No documents' : 'No account required'}</p></div>
        <div className="p-1.5 sm:p-3">{mode === 'quick' ? <DscrQuickCalculator embedded compactMobileLayout analyticsPageTemplate="home" analyticsPlacement="home_embedded_calculator" /> : <BankLevelAnalysis onContinueToPackage={onContinueToPackage} />}</div>
      </div>
    </div>
  );
}
