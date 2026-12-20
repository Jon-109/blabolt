'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BadgeDollarSign,
  BarChart3,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Info,
  Landmark,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/app/(components)/ui/tooltip';
import {
  BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY,
  BORROWER_READINESS_STORAGE_KEY,
  calculateBorrowerReadiness,
  mergeBorrowerReadinessInputs,
  type BorrowerReadinessInput,
  type BorrowerReadinessResult,
  type SbaInterest,
} from '@/lib/borrower-readiness';
import { LOAN_PURPOSE_OPTIONS, normalizeLoanPurpose } from '@/lib/loan-packaging/constants';
import { trackCalculatorResult } from '@/lib/analytics';
import { formatCurrencyInput as formatSharedCurrencyInput, sanitizeCurrencyInput } from '@/lib/currency-input';
import type { LoanJourneyPhase } from './LoanJourneyPhaseNav';

type StoredReadinessDraft = {
  input?: BorrowerReadinessInput;
  result?: BorrowerReadinessResult;
  updatedAt?: string;
  source?: string;
};

type ReadinessProfile = {
  input?: BorrowerReadinessInput;
  result?: BorrowerReadinessResult;
  updatedAt?: string | null;
};

type FormState = {
  firstName: string;
  businessName: string;
  loanPurpose: string;
  loanAmount: string;
  monthlyNetIncome: string;
  currentMonthlyDebtService: string;
  creditScore: number;
  creditScoreKnown: boolean;
  yearsInBusiness: string;
  sbaInterest: SbaInterest | '';
  skipped: boolean;
};

const EMPTY_FORM: FormState = {
  firstName: '',
  businessName: '',
  loanPurpose: '',
  loanAmount: '',
  monthlyNetIncome: '',
  currentMonthlyDebtService: '',
  creditScore: 680,
  creditScoreKnown: false,
  yearsInBusiness: '',
  sbaInterest: '',
  skipped: false,
};

function parseNumber(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, '').trim();
  if (!cleaned) return null;
  const normalized = Number(cleaned);
  return Number.isFinite(normalized) ? normalized : null;
}

function currencyValue(value: string, allowNegative = false): string {
  const sanitized = sanitizeCurrencyInput(value, { allowNegative, max: 10_000_000 });
  const formatted = formatSharedCurrencyInput(sanitized, { allowNegative });
  if (!formatted) return allowNegative && value.trim().startsWith('-') ? '-$' : '';
  return `${formatted.startsWith('-') ? '-' : ''}$${formatted.replace(/^-/, '')}`;
}

function plainNumberValue(value: string): string {
  return sanitizeCurrencyInput(value, { max: 200 });
}

function formatCurrency(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDscr(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}x`;
}

function applyInputToForm(input: BorrowerReadinessInput | undefined): FormState {
  if (!input) return EMPTY_FORM;
  return {
    firstName: input.firstName ?? '',
    businessName: input.businessName ?? '',
    loanPurpose: normalizeLoanPurpose(input.loanPurpose) ?? input.loanPurpose ?? '',
    loanAmount: input.loanAmount != null ? `$${formatSharedCurrencyInput(String(input.loanAmount))}` : '',
    monthlyNetIncome: input.monthlyNetIncome != null ? `${input.monthlyNetIncome < 0 ? '-' : ''}$${formatSharedCurrencyInput(String(Math.abs(input.monthlyNetIncome)))}` : '',
    currentMonthlyDebtService: input.currentMonthlyDebtService != null ? `$${formatSharedCurrencyInput(String(input.currentMonthlyDebtService))}` : '',
    creditScore: input.creditScore ?? 680,
    creditScoreKnown: input.creditScoreKnown !== false && input.creditScore != null,
    yearsInBusiness: input.yearsInBusiness != null ? String(input.yearsInBusiness) : '',
    sbaInterest: input.sbaInterest ?? '',
    skipped: input.skipped === true,
  };
}

function sameFormState(left: FormState, right: FormState): boolean {
  return left.firstName === right.firstName &&
    left.businessName === right.businessName &&
    left.loanPurpose === right.loanPurpose &&
    left.loanAmount === right.loanAmount &&
    left.monthlyNetIncome === right.monthlyNetIncome &&
    left.currentMonthlyDebtService === right.currentMonthlyDebtService &&
    left.creditScore === right.creditScore &&
    left.creditScoreKnown === right.creditScoreKnown &&
    left.yearsInBusiness === right.yearsInBusiness &&
    left.sbaInterest === right.sbaInterest &&
    left.skipped === right.skipped;
}

function readStoredDraft(): StoredReadinessDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
    return raw ? JSON.parse(raw) as StoredReadinessDraft : null;
  } catch {
    return null;
  }
}

type ContinuitySnapshot = {
  loanPurpose?: string | null;
  loanAmount?: number | null;
  monthlyNetIncome?: number | null;
  currentMonthlyDebtService?: number | null;
  currentMonthlyDebtBreakdown?: BorrowerReadinessInput['currentMonthlyDebtBreakdown'];
  termMonths?: number | null;
  interestRatePct?: number | null;
  downPaymentPct?: number | null;
  validatedDscr?: number | null;
  validatedEbitda?: number | null;
};

function continuitySnapshotFromInput(input: BorrowerReadinessInput): ContinuitySnapshot | null {
  const hasContinuityValues = [
    input.currentMonthlyDebtBreakdown ? 1 : null,
    input.termMonths,
    input.interestRatePct,
    input.downPaymentPct,
    input.validatedDscr,
    input.validatedEbitda,
  ].some((value) => value != null);

  if (!hasContinuityValues) return null;

  return {
    loanPurpose: input.loanPurpose ?? null,
    loanAmount: input.loanAmount ?? null,
    monthlyNetIncome: input.monthlyNetIncome ?? null,
    currentMonthlyDebtService: input.currentMonthlyDebtService ?? null,
    currentMonthlyDebtBreakdown: input.currentMonthlyDebtBreakdown ?? null,
    termMonths: input.termMonths ?? null,
    interestRatePct: input.interestRatePct ?? null,
    downPaymentPct: input.downPaymentPct ?? null,
    validatedDscr: input.validatedDscr ?? null,
    validatedEbitda: input.validatedEbitda ?? null,
  };
}

function sameNullableNumber(left: number | null | undefined, right: number | null | undefined) {
  if (left == null || right == null) return left == null && right == null;
  return Math.abs(left - right) < 0.005;
}

function continuitySnapshotMatches(snapshot: ContinuitySnapshot, input: BorrowerReadinessInput) {
  return snapshot.loanPurpose === (input.loanPurpose ?? null) &&
    sameNullableNumber(snapshot.loanAmount, input.loanAmount) &&
    sameNullableNumber(snapshot.monthlyNetIncome, input.monthlyNetIncome) &&
    sameNullableNumber(snapshot.currentMonthlyDebtService, input.currentMonthlyDebtService);
}

function writeStoredDraft(input: BorrowerReadinessInput, result: BorrowerReadinessResult, source = 'readiness-workspace') {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    BORROWER_READINESS_STORAGE_KEY,
    JSON.stringify({
      input,
      result,
      source,
      updatedAt: new Date().toISOString(),
    }),
  );
}

function FieldLabel({ label, help, htmlFor }: { label: string; help: string; htmlFor?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {htmlFor ? <label htmlFor={htmlFor} className="text-sm font-bold text-slate-800">{label}</label> : <span className="text-sm font-bold text-slate-800">{label}</span>}
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="More information about this field" className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-cyan-300 hover:text-cyan-800">
            <Info className="h-3 w-3" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[280px] border-slate-200 bg-slate-950 p-3 text-xs leading-5 text-white shadow-xl">
          {help}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function ResultPill({ result }: { result: BorrowerReadinessResult }) {
  const classes = {
    incomplete: 'border-slate-200 bg-slate-100 text-slate-700',
    not_ready: 'border-rose-200 bg-rose-50 text-rose-700',
    needs_work: 'border-orange-200 bg-orange-50 text-orange-700',
    borderline: 'border-amber-200 bg-amber-50 text-amber-800',
    ready: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    strong_ready: 'border-teal-200 bg-teal-50 text-teal-700',
  }[result.band];

  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-black ${classes}`}>{result.label}</span>;
}

type Props = {
  accessToken?: string | null;
  isAuthenticated: boolean;
  onResultChange?: (input: BorrowerReadinessInput, result: BorrowerReadinessResult) => void;
  onSaved?: (profile: ReadinessProfile | null) => void;
  onPhaseRequest?: (phase: LoanJourneyPhase) => void;
};

export default function BorrowerReadinessPanel({
  accessToken = null,
  isAuthenticated,
  onResultChange,
  onSaved,
  onPhaseRequest,
}: Props) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const hydratedRef = useRef(false);
  const continuitySnapshotRef = useRef<ContinuitySnapshot | null>(null);
  const onSavedRef = useRef(onSaved);
  const onResultChangeRef = useRef(onResultChange);

  useEffect(() => {
    onSavedRef.current = onSaved;
    onResultChangeRef.current = onResultChange;
  }, [onSaved, onResultChange]);

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const draft = readStoredDraft();
      let inputToUse = draft?.input ?? null;
      const initialForm = applyInputToForm(inputToUse ?? undefined);
      if (!cancelled && inputToUse) {
        continuitySnapshotRef.current = continuitySnapshotFromInput(inputToUse);
        setForm(initialForm);
      }

      if (isAuthenticated && accessToken) {
        try {
          const response = await fetch('/api/borrower-readiness', {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const payload = await response.json().catch(() => null);
          const profile = payload?.profile as (ReadinessProfile & { updatedAt?: string | null }) | undefined;
          if (!cancelled && profile?.input) {
            const draftTime = draft?.updatedAt ? Date.parse(draft.updatedAt) : 0;
            const profileTime = profile.updatedAt ? Date.parse(profile.updatedAt) : 0;
            inputToUse = !draft?.input || profileTime >= draftTime
              ? profile.input
              : mergeBorrowerReadinessInputs(profile.input, draft.input);
            continuitySnapshotRef.current = continuitySnapshotFromInput(inputToUse);
            const hydratedForm = applyInputToForm(inputToUse);
            setForm((current) => sameFormState(current, initialForm) ? hydratedForm : current);
            onSavedRef.current?.(profile);
          }

        } catch {
          // The form still works from local state if the profile cannot load.
        }
      }

      if (!cancelled) {
        hydratedRef.current = true;
        setHydrated(true);
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthenticated]);

  const input = useMemo<BorrowerReadinessInput>(() => {
    const baseInput: BorrowerReadinessInput = {
      firstName: form.firstName.trim() || null,
      businessName: form.businessName.trim() || null,
      loanPurpose: form.loanPurpose || null,
      loanAmount: parseNumber(form.loanAmount),
      monthlyNetIncome: parseNumber(form.monthlyNetIncome),
      currentMonthlyDebtService: parseNumber(form.currentMonthlyDebtService),
      creditScore: form.creditScoreKnown ? form.creditScore : null,
      creditScoreKnown: form.creditScoreKnown,
      yearsInBusiness: parseNumber(form.yearsInBusiness),
      sbaInterest: form.sbaInterest || null,
      skipped: form.skipped,
    };
    const continuitySnapshot = continuitySnapshotRef.current;

    if (!continuitySnapshot || !continuitySnapshotMatches(continuitySnapshot, baseInput)) {
      return baseInput;
    }

    return {
      ...baseInput,
      currentMonthlyDebtBreakdown: continuitySnapshot.currentMonthlyDebtBreakdown ?? null,
      termMonths: continuitySnapshot.termMonths ?? null,
      interestRatePct: continuitySnapshot.interestRatePct ?? null,
      downPaymentPct: continuitySnapshot.downPaymentPct ?? null,
      validatedDscr: continuitySnapshot.validatedDscr ?? null,
      validatedEbitda: continuitySnapshot.validatedEbitda ?? null,
    };
  }, [form]);

  const result = useMemo(() => calculateBorrowerReadiness(input), [input]);

  useEffect(() => {
    if (!hydrated) return;
    writeStoredDraft(input, result);
    onResultChangeRef.current?.(input, result);
  }, [hydrated, input, result]);

  const missingRequired = useMemo(() => {
    const missing: string[] = [];
    if (!input.loanPurpose) missing.push('loan purpose');
    if (!input.loanAmount || input.loanAmount <= 0) missing.push('loan amount');
    if (input.monthlyNetIncome == null) missing.push('monthly cash flow');
    if (input.currentMonthlyDebtService == null) missing.push('current monthly debt payments');
    if (form.creditScoreKnown && !input.creditScore) missing.push('credit score estimate');
    if (input.yearsInBusiness == null) missing.push('years in business');
    if (!input.sbaInterest) missing.push('SBA interest');
    return missing;
  }, [form.creditScoreKnown, input]);

  const saveReadiness = useCallback(async () => {
    setSaveMessage(null);
    setSaveError(null);

    if (!input.skipped && missingRequired.length > 0) {
      setShowValidation(true);
      setSaveError(`Add ${missingRequired.slice(0, 3).join(', ')}${missingRequired.length > 3 ? ', and the remaining details' : ''} before saving.`);
      return;
    }

    writeStoredDraft(input, result);

    if (!isAuthenticated || !accessToken) {
      window.localStorage.setItem(BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY, 'true');
      router.push(`/login?redirectTo=${encodeURIComponent('/loan-packaging?phase=prequalify')}`);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/borrower-readiness', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error ? String(payload.error) : 'Failed to save readiness profile');
      }
      setSaveMessage('Readiness saved. Your package workspace will use these details going forward.');
      onSavedRef.current?.(payload?.profile ?? null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save readiness profile');
    } finally {
      setSaving(false);
    }
  }, [accessToken, input, isAuthenticated, missingRequired, result, router]);

  const recommendedPhase: LoanJourneyPhase = result.recommendedAction === 'validate_cash_flow' || result.recommendedAction === 'repair_structure'
    ? 'validate'
    : 'documents';

  const trackRecommendationContinue = useCallback(() => {
    trackCalculatorResult({
      page_template: 'loan_packaging_workspace',
      placement: 'prequalify',
      interaction_name: 'borrower_readiness_recommendation_continue',
      loan_purpose: input.loanPurpose ?? undefined,
      loan_amount: input.loanAmount ?? undefined,
      monthly_income: input.monthlyNetIncome ?? undefined,
      monthly_debt_service: input.currentMonthlyDebtService ?? undefined,
      dscr_value: result.dscr ?? undefined,
      recommended_action: result.recommendedAction,
      readiness_score: result.score,
      readiness_band: result.band,
      completeness_pct: result.completenessPct,
    });
  }, [input, result]);

  const trackPrequalificationSkip = useCallback(() => {
    trackCalculatorResult({
      page_template: 'loan_packaging_workspace',
      placement: 'prequalify',
      interaction_name: 'borrower_prequalification_skip',
      loan_purpose: input.loanPurpose ?? undefined,
      loan_amount: input.loanAmount ?? undefined,
      monthly_income: input.monthlyNetIncome ?? undefined,
      monthly_debt_service: input.currentMonthlyDebtService ?? undefined,
      dscr_value: result.dscr ?? undefined,
      recommended_action: result.recommendedAction,
      readiness_score: result.score,
      readiness_band: result.band,
      completeness_pct: result.completenessPct,
    });
  }, [input, result]);

  const skipPrequalification = useCallback(() => {
    trackPrequalificationSkip();
    const skippedInput = { ...input, skipped: true };
    const skippedResult = calculateBorrowerReadiness(skippedInput);
    writeStoredDraft(skippedInput, skippedResult);
    onResultChangeRef.current?.(skippedInput, skippedResult);
    setForm((current) => ({ ...current, skipped: true }));
    onPhaseRequest?.('documents');
  }, [input, onPhaseRequest, trackPrequalificationSkip]);

  const scoreTone = result.band === 'not_ready'
    ? 'text-rose-600'
    : result.band === 'needs_work'
      ? 'text-orange-600'
      : result.band === 'borderline'
        ? 'text-amber-600'
        : result.band === 'ready' || result.band === 'strong_ready'
          ? 'text-emerald-600'
          : 'text-slate-600';

  return (
    <TooltipProvider delayDuration={100}>
      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-800">Step 1 · Free pre-qualification</p>
              <h2 className="mt-1.5 text-xl font-black tracking-tight text-slate-950 sm:text-2xl">Tell us what you are trying to finance.</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                This is a plain-English starting point, not a loan application. There is no credit pull. We use cash flow, self-reported credit, and operating history to point you toward the safest next step.
              </p>
            </div>
            <span className="hidden rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800 sm:inline-flex">Free</span>
          </div>

          <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-black text-slate-700 marker:hidden">
              <Info className="h-4 w-4 shrink-0 text-cyan-800" />
              How this relates to the Five Cs of credit
            </summary>
            <p className="mt-2 text-xs leading-5 text-slate-600">
              Lenders often describe the <span className="font-bold text-slate-800">Five Cs of credit</span>: character, capacity, capital, collateral, and conditions. This first check uses self-reported credit as a proxy for <span className="font-bold text-slate-800">character</span> and cash-flow coverage for <span className="font-bold text-slate-800">capacity</span>. The package workflow then helps document the rest in plain English.
            </p>
          </details>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-sm font-bold text-slate-800">Your first name</span>
              <input maxLength={100} value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" placeholder="Alex" />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-bold text-slate-800">Business name</span>
              <input maxLength={200} value={form.businessName} onChange={(event) => setForm((current) => ({ ...current, businessName: event.target.value }))} className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" placeholder="Acme Services LLC" />
            </label>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="readiness-loan-purpose" label="What is the loan for?" help="Choose the closest use of funds. This affects the estimated payment assumptions, document checklist, and whether the request is simple or complex." />
              <select id="readiness-loan-purpose" value={form.loanPurpose} onChange={(event) => setForm((current) => ({ ...current, loanPurpose: event.target.value }))} className={`h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 ${showValidation && !form.loanPurpose ? 'border-rose-400' : 'border-slate-300'}`}>
                <option value="">Choose the closest option</option>
                {LOAN_PURPOSE_OPTIONS.map((purpose) => <option key={purpose} value={purpose}>{purpose}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="readiness-loan-amount" label="How much do you need?" help="Enter the total project cost or funding need before any down payment. You can change this later as you test what payment the business can support." />
              <input id="readiness-loan-amount" inputMode="decimal" value={form.loanAmount} onChange={(event) => setForm((current) => ({ ...current, loanAmount: currencyValue(event.target.value) }))} className={`h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 ${showValidation && !parseNumber(form.loanAmount) ? 'border-rose-400' : 'border-slate-300'}`} placeholder="$250,000" />
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="readiness-monthly-cash-flow" label="Monthly cash flow before loan payments" help="A simple starting estimate: average monthly business income after normal operating expenses, but before loan or debt payments. Enter a negative number if expenses currently exceed income. The full analysis can refine this later." />
              <input id="readiness-monthly-cash-flow" inputMode="decimal" value={form.monthlyNetIncome} onChange={(event) => setForm((current) => ({ ...current, monthlyNetIncome: currencyValue(event.target.value, true) }))} className={`h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 ${showValidation && input.monthlyNetIncome == null ? 'border-rose-400' : 'border-slate-300'}`} placeholder="$18,000" />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="readiness-current-debt" label="Current monthly business debt payments" help="Add the monthly payments for existing business loans, credit lines, equipment debt, vehicles, credit cards used for business, and other recurring debt. Enter $0 if none." />
              <input id="readiness-current-debt" inputMode="decimal" value={form.currentMonthlyDebtService} onChange={(event) => setForm((current) => ({ ...current, currentMonthlyDebtService: currencyValue(event.target.value) }))} className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100" placeholder="$3,000" />
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <FieldLabel htmlFor="readiness-credit-score" label="Estimated personal credit score" help="This is self-reported only. BLA does not pull your credit here. Lenders use credit history as part of the broader 'character' test, while cash-flow coverage relates to 'capacity.'" />
              <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
                <input type="checkbox" checked={!form.creditScoreKnown} onChange={(event) => setForm((current) => ({ ...current, creditScoreKnown: !event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-cyan-700" />
                I do not know my score
              </label>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_110px] sm:items-center">
              <input
                id="readiness-credit-score"
                type="range"
                min={300}
                max={850}
                step={5}
                value={form.creditScore}
                disabled={!form.creditScoreKnown}
                onChange={(event) => setForm((current) => ({ ...current, creditScore: Number(event.target.value), creditScoreKnown: true }))}
                className="h-2 w-full accent-cyan-700 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Estimated personal credit score"
              />
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-center">
                <p className="text-xl font-black text-slate-950">{form.creditScoreKnown ? form.creditScore : '—'}</p>
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">{form.creditScoreKnown ? result.creditLabel : 'Unknown'}</p>
              </div>
            </div>
            <div className="mt-2 flex justify-between text-[10px] font-bold text-slate-500"><span>300-500 · difficult</span><span>640 · possible floor</span><span>680 · stronger</span><span>740+ · excellent</span></div>
            <p className="mt-3 text-xs leading-5 text-slate-600">
              Do not know your score? Checking your own credit through consumer or soft-pull channels does not hurt it. Many banks and card issuers show a free score, and the CFPB explains safe free options.
              <a href="https://www.consumerfinance.gov/ask-cfpb/do-i-have-to-pay-for-my-credit-score-en-1265/" target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-1 font-black text-cyan-800 underline decoration-cyan-300 underline-offset-4 hover:text-cyan-950">
                CFPB credit-score guide <ExternalLink className="h-3 w-3" />
              </a>
            </p>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="readiness-years-in-business" label="Years in business" help="Many traditional lenders prefer at least two years of operating history, though the right structure and compensating factors can matter." />
              <input id="readiness-years-in-business" inputMode="decimal" value={form.yearsInBusiness} onChange={(event) => setForm((current) => ({ ...current, yearsInBusiness: plainNumberValue(event.target.value) }))} className={`h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100 ${showValidation && input.yearsInBusiness == null ? 'border-rose-400' : 'border-slate-300'}`} placeholder="3" />
            </div>
            <div className="space-y-1.5">
              <FieldLabel label="Interested in SBA 7(a)?" help="An SBA 7(a) loan is still made by a bank or participating lender. The SBA guarantees part of the lender's risk, which can allow longer terms or broader uses for qualified borrowers." />
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['yes', 'Yes'],
                  ['no', 'No'],
                  ['not_sure', 'Not sure'],
                ] as Array<[SbaInterest, string]>).map(([value, label]) => (
                  <button key={value} type="button" onClick={() => setForm((current) => ({ ...current, sbaInterest: value }))} className={`min-h-11 rounded-xl border px-2 text-sm font-black transition ${form.sbaInterest === value ? 'border-cyan-700 bg-cyan-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-cyan-300'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {saveError ? <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{saveError}</div> : null}
          {saveMessage ? <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{saveMessage}</div> : null}

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => void saveReadiness()} disabled={saving || !hydrated} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-black text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isAuthenticated ? 'Save My Readiness' : 'Create Free Workspace + Save'}
            </button>
            <button type="button" onClick={() => { trackRecommendationContinue(); onPhaseRequest?.(recommendedPhase); }} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-cyan-700 bg-cyan-50 px-5 text-sm font-black text-cyan-900 transition hover:bg-cyan-100">
              {result.recommendedAction === 'validate_cash_flow' || result.recommendedAction === 'repair_structure' ? 'Validate My Cash Flow' : 'Preview My Loan Package'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={skipPrequalification} className="text-xs font-bold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-slate-800">
              I already know I qualify — skip to the package preview
            </button>
            {form.skipped ? (
              <button type="button" onClick={() => setForm((current) => ({ ...current, skipped: false }))} className="text-xs font-bold text-cyan-800 underline decoration-cyan-300 underline-offset-4 hover:text-cyan-950">
                Resume the readiness check
              </button>
            ) : null}
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">Readiness estimate</p>
                <div className="mt-2 flex items-end gap-2"><p className={`text-4xl font-black ${scoreTone}`}>{form.skipped ? '—' : result.score}</p><p className="pb-2 text-sm font-bold text-slate-500">/100</p></div>
              </div>
              <ResultPill result={result} />
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">{form.skipped ? 'You chose to skip the guided pre-qualification. The package preview is available, but the readiness score and recommendation stay directional until cash flow and credit are validated.' : result.summary}</p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-bold text-slate-500">Cash flow</p><p className="mt-1 text-xl font-black text-slate-950">{result.scoreBreakdown.cashFlow}<span className="text-xs text-slate-400">/55</span></p></div>
              <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-bold text-slate-500">Credit</p><p className="mt-1 text-xl font-black text-slate-950">{result.scoreBreakdown.credit}<span className="text-xs text-slate-400">/35</span></p></div>
              <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-bold text-slate-500">History</p><p className="mt-1 text-xl font-black text-slate-950">{result.scoreBreakdown.timeInBusiness}<span className="text-xs text-slate-400">/10</span></p></div>
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500">Transparent educational score: cash-flow coverage is worth up to 55 points, credit up to 35, and operating history up to 10. Missing information receives no points. It is not a credit decision or approval prediction.</p>
            {!form.creditScoreKnown && !form.skipped ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <p className="text-sm font-black text-amber-950">Credit is still a major lender factor.</p>
                    <p className="mt-1 text-xs leading-5 text-amber-900">
                      Your score currently receives 0 of the 35 credit points because the credit input is unknown. That does <span className="font-bold">not</span> mean lenders will ignore credit — they will still evaluate it later. It only means this readiness estimate is incomplete until you add a self-reported score. Checking your own credit through consumer or soft-pull channels does not hurt your credit.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                      <a href="https://www.consumerfinance.gov/ask-cfpb/do-i-have-to-pay-for-my-credit-score-en-1265/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-black text-amber-950 underline decoration-amber-300 underline-offset-4 hover:text-amber-800">
                        Find a free score safely <ExternalLink className="h-3 w-3" />
                      </a>
                      <a href="https://www.annualcreditreport.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-black text-amber-950 underline decoration-amber-300 underline-offset-4 hover:text-amber-800">
                        Review free credit reports <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><BarChart3 className="h-5 w-5 text-cyan-800" /><p className="mt-2 text-xs font-bold text-slate-500">Estimated DSCR</p><p className="mt-1 text-2xl font-black text-slate-950">{formatDscr(result.dscr)}</p><p className="mt-1 text-[11px] leading-4 text-slate-500">Cash flow compared with total modeled debt payments.</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><BadgeDollarSign className="h-5 w-5 text-cyan-800" /><p className="mt-2 text-xs font-bold text-slate-500">Estimated new payment</p><p className="mt-1 text-2xl font-black text-slate-950">{formatCurrency(result.estimatedMonthlyPayment)}</p><p className="mt-1 text-[11px] leading-4 text-slate-500">Directional payment using typical purpose-based assumptions.</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><CreditCard className="h-5 w-5 text-cyan-800" /><p className="mt-2 text-xs font-bold text-slate-500">Credit input</p><p className="mt-1 text-lg font-black text-slate-950">{form.creditScoreKnown ? form.creditScore : 'Unknown'}</p><p className="mt-1 text-[11px] leading-4 text-slate-500">{result.creditLabel} · self-reported</p></div>
          </div>

          <div className="rounded-[1.5rem] border border-cyan-200 bg-cyan-50/70 p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-800 text-white"><Sparkles className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-black text-cyan-950">Recommended next step: {result.recommendedPathLabel}</p>
                <ul className="mt-2 space-y-1.5 text-sm leading-6 text-cyan-950/85">
                  {result.nextSteps.map((step) => <li key={step} className="flex gap-2"><ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0" />{step}</li>)}
                </ul>
              </div>
            </div>
          </div>

          {result.sbaFitNote ? (
            <div className="rounded-[1.5rem] border border-amber-200 bg-amber-50 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white"><Landmark className="h-5 w-5" /></span>
                <div>
                  <p className="text-sm font-black text-amber-950">SBA 7(a) may be relevant</p>
                  <p className="mt-1 text-sm leading-6 text-amber-900">{result.sbaFitNote}</p>
                  <Link href="/sba-7a-loans" className="mt-2 inline-flex items-center gap-1.5 text-xs font-black text-amber-950 underline decoration-amber-300 underline-offset-4 hover:text-amber-800">
                    Learn how SBA 7(a) works <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="flex items-center gap-2 text-sm font-black text-emerald-950"><ShieldCheck className="h-4 w-4" />Potential strengths</p>
              <ul className="mt-2 space-y-1 text-xs leading-5 text-emerald-900">{result.strengths.length ? result.strengths.map((item) => <li key={item}>• {item}</li>) : <li>• Complete the inputs to identify strengths.</li>}</ul>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="flex items-center gap-2 text-sm font-black text-amber-950"><AlertTriangle className="h-4 w-4" />Things to watch</p>
              <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-900">{result.concerns.length ? result.concerns.map((item) => <li key={item}>• {item}</li>) : <li>• No major concerns identified from these inputs.</li>}</ul>
            </div>
          </div>
        </section>
      </div>
    </TooltipProvider>
  );
}
