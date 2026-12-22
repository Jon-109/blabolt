"use client";

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeDollarSign,
  Briefcase,
  Building2,
  Calculator,
  CheckCircle2,
  Clock3,
  CreditCard,
  FileText,
  Handshake,
  Info,
  Landmark,
  Package,
  PencilLine,
  RefreshCcw,
  ShieldCheck,
  TrendingUp,
  Truck,
  Wallet,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  calculateDscrBenchmarkMath,
  calculateMonthlyLoanPayment,
  calculatePrincipalFromPaymentCapacity,
  DSCR_BENCHMARK,
  DSCR_GAUGE_MAX,
  getDscrBand,
  loanPurposes,
  type DscrBandDefinition,
  type LoanPurpose,
} from '@/lib/financial/dscr';
import {
  BORROWER_READINESS_STORAGE_KEY,
  calculateBorrowerReadiness,
  getCalculatorLoanPurposeKey,
  type BorrowerReadinessInput,
} from '@/lib/borrower-readiness';
import { normalizeLoanPurpose } from '@/lib/loan-packaging/constants';
import { formatCurrencyDisplay, formatCurrencyInput as formatSharedCurrencyInput, parseCurrencyInputValue, sanitizeCurrencyInput } from '@/lib/currency-input';
import {
  trackCalculatorInteraction,
  trackCalculatorResult,
  trackCtaClick,
} from '@/lib/analytics';
import DscrEmailCapture from '@/app/(components)/cash-flow/DscrEmailCapture';
import { Button } from '@/app/(components)/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/app/(components)/ui/select';
import { useRouter } from 'next/navigation';

export interface DscrFormValues {
  monthlyNetIncome: number;
  realEstateDebt: number;
  creditCards: number;
  vehicleEquipment: number;
  linesOfCredit: number;
  otherDebt: number;
}

interface DscrQuickCalculatorProps {
  demoInput?: BorrowerReadinessInput;
  initialValues?: DscrFormValues;
  onValuesChange?: (values: DscrFormValues) => void;
  embedded?: boolean;
  compactMobileLayout?: boolean;
  analyticsPageTemplate?: string;
  analyticsPlacement?: string;
}

const formatCurrency = (value: number): string => formatCurrencyDisplay(value);

const parseCurrencyInput = (value: string): number => {
  return parseCurrencyInputValue(value) ?? 0;
};

const formatRatioDollarAmount = (value: number): string => {
  return `$${value.toFixed(2)}`;
};

const getMeaningHeadline = (bandId: DscrBandDefinition['id']): string => {
  switch (bandId) {
    case 'needs-improvement':
      return 'The cash flow entered does not cover this payment.';
    case 'very-tight':
      return 'This payment is technically covered, but the cushion is too thin.';
    case 'borderline':
      return 'This request is close, but still below a comfortable lender range.';
    case 'solid-start':
      return 'This payment looks reasonably supportable.';
    case 'strong-position':
      return 'This payment looks comfortably supportable.';
    case 'excellent-cushion':
      return 'This payment looks very comfortably supportable.';
  }
};

const loanPurposeMeta: Record<string, { icon: LucideIcon; eyebrow: string }> = {
  'Working Capital': { icon: Briefcase, eyebrow: 'Operations' },
  'Equipment Purchase': { icon: Wrench, eyebrow: 'Assets' },
  'Vehicle Purchase': { icon: Truck, eyebrow: 'Fleet' },
  'Inventory Purchase': { icon: Package, eyebrow: 'Stock' },
  'Real Estate Acquisition or Development': { icon: Building2, eyebrow: 'Property' },
  'Business Acquisition': { icon: Handshake, eyebrow: 'Expansion' },
  'Unexpected Expenses': { icon: AlertTriangle, eyebrow: 'Emergency' },
  'Line of Credit': { icon: Wallet, eyebrow: 'Flexible' },
  'Debt Refinance / Consolidation': { icon: RefreshCcw, eyebrow: 'Restructure' },
  'Business Expansion / New Location': { icon: Briefcase, eyebrow: 'Growth' },
  'Bridge Financing': { icon: Clock3, eyebrow: 'Short-Term' },
  Other: { icon: Calculator, eyebrow: 'Custom' },
};

const debtFieldMeta: Array<{
  name: keyof Pick<DscrFormValues, 'realEstateDebt' | 'creditCards' | 'vehicleEquipment' | 'linesOfCredit' | 'otherDebt'>;
  label: string;
  shortLabel?: string;
  placeholder: string;
  tooltip: string;
  description: string;
  icon: LucideIcon;
  id: string;
}> = [
  {
    name: 'realEstateDebt',
    label: 'Real Estate Debt',
    shortLabel: 'Real Estate',
    placeholder: 'e.g. 2,000',
    tooltip: 'Enter the total combined required monthly payments for all business real estate loans.',
    description: 'Enter the total combined required monthly payments for all business real estate loans.',
    icon: Landmark,
    id: 'dscr-calc-form-real-estate-debt',
  },
  {
    name: 'creditCards',
    label: 'Credit Cards',
    placeholder: 'e.g. 500',
    tooltip: 'Enter the total combined minimum monthly payments for all business credit cards.',
    description: 'Enter the total combined minimum monthly payments across all business credit cards.',
    icon: CreditCard,
    id: 'dscr-calc-form-credit-cards',
  },
  {
    name: 'vehicleEquipment',
    label: 'Vehicle & Equipment Loans',
    shortLabel: 'Vehicle & Equipment',
    placeholder: 'e.g. 300',
    tooltip: 'Enter the total combined required monthly payments for all vehicle and equipment loans.',
    description: 'Enter the total combined required monthly payments for all vehicle and equipment loans.',
    icon: Truck,
    id: 'dscr-calc-form-vehicle-equipment',
  },
  {
    name: 'linesOfCredit',
    label: 'Lines of Credit',
    shortLabel: 'Credit Lines',
    placeholder: 'e.g. 400',
    tooltip: 'Enter the total combined required monthly payments for all business lines of credit.',
    description: 'Enter the total combined required monthly payments for all business lines of credit.',
    icon: Wallet,
    id: 'dscr-calc-form-lines-of-credit',
  },
  {
    name: 'otherDebt',
    label: 'Other Debt',
    placeholder: 'e.g. 250',
    tooltip: 'Enter the total combined required monthly payments for anything else not listed above.',
    description: 'Enter the total combined required monthly payments for any other debt not listed above.',
    icon: FileText,
    id: 'dscr-calc-form-other-debt',
  },
];

const formHighlights = ['Free estimate', 'Fast to complete', 'Lender-focused'];
const commonTermOptions = [12, 24, 36, 48, 60, 120, 180, 240, 300, 360];

const Tooltip: React.FC<{ text: string }> = ({ text }) => (
  <div className="group relative inline-flex shrink-0">
    <button
      type="button"
      aria-label="More information"
      tabIndex={-1}
      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition-all duration-200 hover:border-slate-300 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300 sm:h-8 sm:w-8"
    >
      <Info className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
    </button>
    <div className="pointer-events-none absolute right-0 top-10 z-10 w-64 rounded-2xl border border-slate-200 bg-slate-950 px-4 py-3 text-sm leading-6 text-slate-100 opacity-0 shadow-2xl transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 translate-y-1">
      {text}
    </div>
  </div>
);

export const DscrGauge: React.FC<{ value: number }> = ({ value }) => {
  const status = getDscrBand(value).quickStatus;
  const pointerPosition = Math.max(0, Math.min((value / DSCR_GAUGE_MAX) * 100, 100));
  const benchmarkPosition = (DSCR_BENCHMARK / DSCR_GAUGE_MAX) * 100;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">DSCR Score</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:mt-3 sm:gap-3">
            <div className={`text-4xl font-black tracking-[-0.05em] sm:text-5xl ${status.valueClassName}`}>{value.toFixed(2)}</div>
            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${status.badgeClassName}`}>{status.label}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 sm:mt-6">
        <div className="relative pt-6 sm:pt-8">
          <div className="h-2.5 overflow-hidden rounded-full border border-slate-200 bg-slate-100 sm:h-4">
            <div className="h-full w-full bg-[linear-gradient(90deg,#ef4444_0%,#f59e0b_50%,#10b981_100%)]" />
          </div>
          <div
            className="absolute top-1 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${benchmarkPosition}%` }}
          >
            <div className="rounded-full bg-slate-900 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-white sm:px-2 sm:py-1 sm:text-[10px] sm:tracking-[0.14em]">
              {DSCR_BENCHMARK.toFixed(2)}x
            </div>
            <div className="mt-1 h-4 w-px bg-slate-900 sm:h-5" />
          </div>
          <div
            className="absolute top-5 flex -translate-x-1/2 flex-col items-center transition-all duration-300"
            style={{ left: `${pointerPosition}%` }}
          >
            <div className={`flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-white shadow-lg sm:h-8 sm:w-8 sm:border-4 ${status.panelClassName}`}>
              <div className={`h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5 ${status.valueClassName.replace('text', 'bg')}`} />
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between text-[9px] font-medium uppercase tracking-[0.08em] text-slate-500 sm:mt-4 sm:text-[11px] sm:tracking-[0.14em]">
          <span>0.00</span>
          <span>1.00</span>
          <span>{DSCR_BENCHMARK.toFixed(2)} Standard</span>
          <span>{DSCR_GAUGE_MAX.toFixed(2)}+</span>
        </div>
      </div>
    </div>
  );
};

type CurrencyEditInputProps = {
  value: number;
  onValueChange: (value: number) => void;
  className: string;
  max?: number;
  ariaLabel: string;
};

const CurrencyEditInput: React.FC<CurrencyEditInputProps> = ({ value, onValueChange, className, max = 10_000_000, ariaLabel }) => {
  const [focused, setFocused] = React.useState(false);
  const [draftValue, setDraftValue] = React.useState(value ? formatSharedCurrencyInput(String(value)) : '');

  React.useEffect(() => {
    if (!focused) {
      setDraftValue(value ? formatSharedCurrencyInput(String(value)) : '');
    }
  }, [focused, value]);

  return (
    <input
      type="text"
      value={draftValue}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setDraftValue(value ? formatSharedCurrencyInput(String(value)) : '');
      }}
      onChange={(event) => {
        const rawValue = sanitizeCurrencyInput(event.target.value, { max });
        setDraftValue(rawValue ? formatSharedCurrencyInput(rawValue) : '');
        onValueChange(parseCurrencyInput(rawValue));
      }}
      className={className}
      inputMode="decimal"
      pattern="[0-9,.]*"
      aria-label={ariaLabel}
    />
  );
};

type DecimalEditInputProps = {
  value: number;
  onValueChange: (value: number) => void;
  className: string;
  max?: number;
  ariaLabel: string;
};

const DecimalEditInput: React.FC<DecimalEditInputProps> = ({ value, onValueChange, className, max = 100, ariaLabel }) => {
  const [focused, setFocused] = React.useState(false);
  const [draftValue, setDraftValue] = React.useState(value ? formatSharedCurrencyInput(String(value), { maxDecimalPlaces: 4 }) : '');

  React.useEffect(() => {
    if (!focused) {
      setDraftValue(value ? formatSharedCurrencyInput(String(value), { maxDecimalPlaces: 4 }) : '');
    }
  }, [focused, value]);

  return (
    <input
      type="text"
      value={draftValue}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setDraftValue(value ? formatSharedCurrencyInput(String(value), { maxDecimalPlaces: 4 }) : '');
      }}
      onChange={(event) => {
        const rawValue = sanitizeCurrencyInput(event.target.value, { max, maxDecimalPlaces: 4 });
        setDraftValue(rawValue ? formatSharedCurrencyInput(rawValue, { maxDecimalPlaces: 4 }) : '');
        onValueChange(parseCurrencyInput(rawValue));
      }}
      className={className}
      inputMode="decimal"
      pattern="[0-9,.]*"
      aria-label={ariaLabel}
    />
  );
};

const InputField: React.FC<{
  label: React.ReactNode;
  name: string;
  placeholder: string;
  tooltip: string;
  description: string;
  errorMessage?: string;
  value: number;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
  id?: string;
  icon: LucideIcon;
  compact?: boolean;
  hideDescriptionOnMobile?: boolean;
  hideTooltipOnMobile?: boolean;
  inlineOnMobile?: boolean | 'stacked';
  optimizeLabelMobile?: boolean;
  tabIndex?: number;
}> = ({
  label,
  name,
  placeholder,
  tooltip,
  description,
  errorMessage,
  value,
  onChange,
  required,
  id,
  icon: Icon,
  compact = false,
  hideDescriptionOnMobile = false,
  hideTooltipOnMobile = false,
  inlineOnMobile = false,
  optimizeLabelMobile = false,
  tabIndex,
}) => {
  const [displayValue, setDisplayValue] = React.useState(value ? value.toLocaleString('en-US') : '');

  React.useEffect(() => {
    setDisplayValue((current) => {
      const currentNumeric = parseCurrencyInputValue(current) ?? 0;
      return currentNumeric === value ? current : value ? formatSharedCurrencyInput(String(value)) : '';
    });
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = sanitizeCurrencyInput(e.target.value, { max: 10_000_000 });
    const numericValue = parseCurrencyInput(rawValue);
    setDisplayValue(rawValue ? formatSharedCurrencyInput(rawValue) : '');
    onChange({
      ...e,
      target: {
        ...e.target,
        name,
        value: numericValue.toString()
      }
    });
  };

  return (
    <div
      className={`transition-all duration-200 ${
        inlineOnMobile
          ? 'sm:rounded-[20px] sm:border sm:border-slate-200 sm:bg-white sm:shadow-[0_14px_45px_-36px_rgba(15,23,42,0.8)] sm:focus-within:-translate-y-0.5 sm:focus-within:border-slate-900 sm:focus-within:shadow-[0_24px_60px_-40px_rgba(15,23,42,0.75)]'
          : 'rounded-[20px] border border-slate-200 bg-white shadow-[0_14px_45px_-36px_rgba(15,23,42,0.8)] focus-within:-translate-y-0.5 focus-within:border-slate-900 focus-within:shadow-[0_24px_60px_-40px_rgba(15,23,42,0.75)]'
      } ${
        compact ? 'p-0 sm:p-2.5' : 'p-0 sm:p-3.5'
      }`}
    >
      {inlineOnMobile && (
        <>
          {inlineOnMobile === 'stacked' ? (
            <div className="sm:hidden">
              <label htmlFor={`${id || name}-mobile`} className="block text-xs font-medium text-slate-600">
                {label}
                {required ? <span className="ml-0.5 text-emerald-600">*</span> : null}
              </label>
              <div className="relative mt-0.5">
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">$</span>
                <input
                  type="text"
                  id={`${id || name}-mobile`}
                  placeholder={placeholder}
                  value={displayValue}
                  onChange={handleChange}
                  required={required}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-5 pr-2 text-sm font-semibold text-slate-900 transition-all placeholder:font-medium placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
                  inputMode="decimal"
                  pattern="[0-9,.]*"
                  tabIndex={tabIndex}
                />
              </div>
              {errorMessage && <p className="mt-1 text-xs font-medium text-rose-600">{errorMessage}</p>}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 sm:hidden">
                <label htmlFor={`${id || name}-mobile`} className="min-w-0 flex-1 text-xs font-medium text-slate-600">
                  {label}
                  {required ? <span className="ml-0.5 text-emerald-600">*</span> : null}
                </label>
                <div className="relative w-36 shrink-0">
                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">$</span>
                  <input
                    type="text"
                    id={`${id || name}-mobile`}
                    placeholder={placeholder}
                    value={displayValue}
                    onChange={handleChange}
                    required={required}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-5 pr-2 text-sm font-semibold text-slate-900 transition-all placeholder:font-medium placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
                    inputMode="decimal"
                    pattern="[0-9,.]*"
                    tabIndex={tabIndex}
                  />
                </div>
              </div>
              {errorMessage && <p className="mt-1 text-xs font-medium text-rose-600 sm:hidden">{errorMessage}</p>}
            </>
          )}
        </>
      )}
      <div className={inlineOnMobile ? 'hidden sm:block' : ''}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 ${
                compact
                  ? optimizeLabelMobile
                    ? 'h-6 w-6 rounded-lg'
                    : 'h-7 w-7'
                  : 'h-9 w-9'
              }`}
            >
              <Icon
                className={
                  compact
                    ? optimizeLabelMobile
                      ? 'h-3 w-3'
                      : 'h-3.5 w-3.5'
                    : 'h-4 w-4'
                }
              />
            </div>
            <label
              htmlFor={id || name}
              className={`min-w-0 text-pretty font-semibold tracking-[0.01em] text-slate-900 ${
                compact
                  ? optimizeLabelMobile
                    ? 'text-[10px] leading-[0.82rem] sm:text-sm sm:leading-5'
                    : 'text-[13px] leading-5 sm:text-sm'
                  : 'text-sm leading-5'
              }`}
            >
              {label}
              {required ? <span className="ml-1 text-emerald-600">*</span> : null}
            </label>
          </div>
          <div className={hideTooltipOnMobile ? 'hidden sm:block' : ''}>
            <Tooltip text={tooltip} />
          </div>
        </div>
        <p className={`mt-1 text-slate-500 ${compact ? 'text-[11px] leading-4 sm:text-xs sm:leading-4.5' : 'text-xs leading-4.5'} ${hideDescriptionOnMobile ? 'hidden sm:block' : ''}`}>
          {description}
        </p>
        <div className="relative">
          <span className={`pointer-events-none absolute top-1/2 -translate-y-1/2 font-semibold text-slate-400 ${compact ? 'left-3 text-sm' : 'left-4 text-base'}`}>$</span>
          <input
            type="text"
            id={id || name}
            name={name}
            placeholder={placeholder}
            value={displayValue}
            onChange={handleChange}
            required={required}
            className={`${compact ? 'mt-1' : 'mt-1.5'} w-full rounded-2xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 shadow-inner shadow-slate-200/40 transition-all duration-200 placeholder:font-medium placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-slate-200 ${
              compact ? 'h-9 pl-7 pr-3 text-sm sm:h-9 sm:pl-8 sm:text-[15px]' : 'h-11 pl-9 pr-4 text-base'
            }`}
            inputMode="decimal"
            pattern="[0-9,.]*"
            tabIndex={tabIndex}
          />
        </div>
        {errorMessage && (
          <p className="mt-2 text-sm font-medium text-rose-600">{errorMessage}</p>
        )}
      </div>
    </div>
  );
};

const DscrQuickCalculator: React.FC<DscrQuickCalculatorProps> = ({
  demoInput,
  initialValues,
  onValuesChange,
  embedded = false,
  compactMobileLayout = false,
  analyticsPageTemplate = 'unknown_page',
  analyticsPlacement = embedded ? 'embedded' : 'standalone',
}) => {
  const [, setError] = React.useState<string>('');
  const router = useRouter();
  const comprehensiveAnalysisPath = '/loan-packaging?phase=validate&analysis=bank';
  
  const [values, setValues] = useState<DscrFormValues>(() => ({
    monthlyNetIncome: 0,
    realEstateDebt: 0,
    creditCards: 0,
    vehicleEquipment: 0,
    linesOfCredit: 0,
    otherDebt: 0,
    ...initialValues
  }));
  const [loanPurpose, setLoanPurpose] = useState<keyof typeof loanPurposes | ''>('');
  const [loanAmount, setLoanAmount] = useState<string>('');
  const [showResults, setShowResults] = useState(false);
  const [validationError, setValidationError] = useState<{ field: string; message: string } | null>(null);
  const [isEditingAssumptions, setIsEditingAssumptions] = useState(false);
  const [isEditingDebtBreakdown, setIsEditingDebtBreakdown] = useState(false);
  const resultsRef = React.useRef<HTMLDivElement | null>(null);
  const lastResultSignatureRef = React.useRef<string | null>(null);
  const readinessHydratedRef = React.useRef(false);

  React.useEffect(() => {
    if (readinessHydratedRef.current) return;
    readinessHydratedRef.current = true;

    try {
      const raw = demoInput ? null : window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
      const readinessInput = demoInput ?? (raw ? ((JSON.parse(raw) as { input?: BorrowerReadinessInput }).input ?? null) : null);
      if (!readinessInput) return;

      if (readinessInput.loanPurpose) {
        setLoanPurpose(getCalculatorLoanPurposeKey(readinessInput.loanPurpose));
      }
      if (readinessInput.loanAmount != null && readinessInput.loanAmount > 0) {
        setLoanAmount(`$${formatSharedCurrencyInput(String(readinessInput.loanAmount))}`);
      }

      const breakdown = readinessInput.currentMonthlyDebtBreakdown;
      const hasBreakdown = Boolean(breakdown && Object.values(breakdown).some((value) => typeof value === 'number' && value > 0));
      const aggregateOtherDebt = !hasBreakdown && (readinessInput.currentMonthlyDebtService ?? 0) > 0
        ? readinessInput.currentMonthlyDebtService ?? 0
        : 0;

      setValues((current) => ({
        ...current,
        monthlyNetIncome: current.monthlyNetIncome || readinessInput.monthlyNetIncome || 0,
        realEstateDebt: current.realEstateDebt || breakdown?.realEstateDebt || 0,
        creditCards: current.creditCards || breakdown?.creditCards || 0,
        vehicleEquipment: current.vehicleEquipment || breakdown?.vehicleEquipment || 0,
        linesOfCredit: current.linesOfCredit || breakdown?.linesOfCredit || 0,
        otherDebt: current.otherDebt || breakdown?.otherDebt || aggregateOtherDebt || 0,
      }));

      if (
        readinessInput.termMonths != null ||
        readinessInput.interestRatePct != null ||
        readinessInput.downPaymentPct != null
      ) {
        window.setTimeout(() => {
          if (readinessInput.termMonths != null && readinessInput.termMonths > 0) setCustomTermMonths(Math.round(readinessInput.termMonths));
          if (readinessInput.interestRatePct != null && readinessInput.interestRatePct >= 0) setCustomRatePercent(Math.min(readinessInput.interestRatePct, 100));
          if (readinessInput.downPaymentPct != null && readinessInput.downPaymentPct >= 0) setCustomDownPaymentPercent(Math.min(readinessInput.downPaymentPct, 100));
        }, 0);
      }
    } catch {
      // A malformed local readiness draft should not block the calculator.
    }
  }, [demoInput]);

  // Use a type-safe array of loan purpose keys for the dropdown
  const loanPurposeKeys = Object.keys(loanPurposes) as (keyof typeof loanPurposes)[];

  const defaultPurpose = loanPurposes['Working Capital']!;
  const selectedPurpose = loanPurpose ? loanPurposes[loanPurpose] : null;
  const activePurpose = selectedPurpose ?? defaultPurpose;
  const [customTermMonths, setCustomTermMonths] = useState<number>(defaultPurpose.defaultTerm);
  const [customRatePercent, setCustomRatePercent] = useState<number>(defaultPurpose.defaultRate * 100);
  const [customDownPaymentPercent, setCustomDownPaymentPercent] = useState<number>((defaultPurpose.defaultDownPaymentPct ?? 0) * 100);
  const principal = parseCurrencyInputValue(loanAmount) ?? 0;
  const selectedRate = customRatePercent / 100;
  const selectedTerm = customTermMonths;
  const selectedDownPaymentPct = customDownPaymentPercent / 100;
  const selectedPaymentMode = activePurpose.paymentMode ?? 'amortized';
  const isLineOfCreditPurpose = loanPurpose === 'Line of Credit';
  const downPaymentAmount = isLineOfCreditPurpose
    ? 0
    : Math.min(Math.round(principal * selectedDownPaymentPct), principal);
  const financedPrincipal = isLineOfCreditPurpose
    ? principal
    : Math.max(principal - downPaymentAmount, 0);
  const estimatedPayment = financedPrincipal && loanPurpose
    ? Math.round(
        calculateMonthlyLoanPayment(
          financedPrincipal,
          selectedRate,
          selectedTerm,
          selectedPaymentMode === 'interest_only',
        ),
      )
    : 0;

  React.useEffect(() => {
    setCustomTermMonths(activePurpose.defaultTerm);
    setCustomRatePercent(activePurpose.defaultRate * 100);
    setCustomDownPaymentPercent((activePurpose.defaultDownPaymentPct ?? 0) * 100);
    setIsEditingAssumptions(false);
  }, [activePurpose]);

  React.useEffect(() => {
    if (!showResults) return;
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showResults]);

  const updateNumericField = (name: keyof DscrFormValues, value: number) => {
    setError('');
    setValidationError(null);
    let parsed = value;
    if (Number.isNaN(parsed) || parsed < 0) parsed = 0;
    if (parsed > 10000000) parsed = 10000000;
    const newValues = {
      ...values,
      [name]: parsed,
    };
    setValues(newValues);
    onValuesChange?.(newValues);
  };

  const updateLoanAmountValue = (value: number) => {
    setError('');
    setValidationError(null);
    let num = value;
    if (Number.isNaN(num) || num < 0) num = 0;
    if (num > 10000000) num = 10000000;
    if (!num) {
      setLoanAmount('');
      return;
    }
    setLoanAmount(`$${formatSharedCurrencyInput(String(num))}`);
  };

  const handleRatePercentChange = (numericValue: number) => {
    const nextValue = Number.isNaN(numericValue) ? 0 : Math.min(Math.max(numericValue, 0), 100);
    setCustomRatePercent(nextValue);
    trackCalculatorInteraction({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: 'assumption_rate_updated',
      loan_purpose: loanPurpose || undefined,
      loan_amount: principal || undefined,
      assumption_rate: nextValue,
    });
  };

  const handleTermSelectChange = (value: string) => {
    const numericValue = parseInt(value, 10);
    const nextValue = Number.isNaN(numericValue) ? defaultPurpose.defaultTerm : numericValue;
    setCustomTermMonths(nextValue);
    trackCalculatorInteraction({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: 'assumption_term_updated',
      loan_purpose: loanPurpose || undefined,
      loan_amount: principal || undefined,
      assumption_term_months: nextValue,
    });
  };

  const handleDownPaymentPercentChange = (numericValue: number) => {
    const nextValue = Number.isNaN(numericValue) ? 0 : Math.min(Math.max(numericValue, 0), 100);
    setCustomDownPaymentPercent(nextValue);
    trackCalculatorInteraction({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: 'assumption_down_payment_percent_updated',
      loan_purpose: loanPurpose || undefined,
      loan_amount: principal || undefined,
      assumption_down_payment_pct: nextValue,
    });
  };

  const handleDownPaymentAmountChange = (numericValue: number) => {
    const nextAmount = Number.isFinite(numericValue) ? Math.min(Math.max(numericValue, 0), principal) : 0;
    const nextPercent = principal > 0 ? (nextAmount / principal) * 100 : 0;
    const roundedPercent = Number(nextPercent.toFixed(6));
    setCustomDownPaymentPercent(roundedPercent);
    trackCalculatorInteraction({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: 'assumption_down_payment_amount_updated',
      loan_purpose: loanPurpose || undefined,
      loan_amount: principal || undefined,
      assumption_down_payment_pct: roundedPercent,
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateNumericField(e.target.name as keyof DscrFormValues, parseFloat(e.target.value));
  };

  const toggleDebtBreakdownEditing = () => {
    setIsEditingDebtBreakdown((current) => !current);
    trackCalculatorInteraction({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: isEditingDebtBreakdown ? 'debt_breakdown_closed' : 'debt_breakdown_opened',
      loan_purpose: loanPurpose || undefined,
      loan_amount: principal || undefined,
      monthly_debt_service: totalProjectedDebtService || undefined,
    });
  };

  const handleLoanAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = sanitizeCurrencyInput(e.target.value, { max: 10_000_000 });
    const num = parseCurrencyInput(raw);
    updateLoanAmountValue(num);
  };

  const handleLoanPurposeChange = (value: string) => {
    setError('');
    setValidationError(null);
    setLoanPurpose(value as keyof typeof loanPurposes | '');
    trackCalculatorInteraction({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: 'loan_purpose_selected',
      loan_purpose: value,
      loan_amount: principal || undefined,
    });
  };

  const focusField = (fieldId: string, openSelect: boolean = false) => {
    window.requestAnimationFrame(() => {
      const field = document.getElementById(fieldId) as HTMLElement | null;
      if (!field) return;
      field.focus();
      if (openSelect) {
        field.click();
      }
    });
  };

  const validateRequiredFields = () => {
    if (values.monthlyNetIncome <= 0) {
      setValidationError({ field: 'monthlyNetIncome', message: 'Please enter your monthly cash flow before debt payments.' });
      focusField('monthlyNetIncome');
      return false;
    }

    if (principal <= 0) {
      setValidationError({ field: 'dscr-calc-form-loan-amount', message: 'Please enter your total project cost or funding need.' });
      focusField('dscr-calc-form-loan-amount');
      return false;
    }

    if (!loanPurpose) {
      setValidationError({ field: 'loanPurpose', message: 'Please choose your loan purpose.' });
      focusField('loanPurpose', true);
      return false;
    }

    setValidationError(null);
    return true;
  };

  const calculateDscr = () => {
    const totalMonthlyDebtPayments = 
      values.realEstateDebt +
      values.creditCards +
      values.vehicleEquipment +
      values.linesOfCredit +
      values.otherDebt;

    const totalMonthlyDebt = totalMonthlyDebtPayments + estimatedPayment;

    if (totalMonthlyDebt === 0) return null;
    if (values.monthlyNetIncome === 0) return null;
    return values.monthlyNetIncome / totalMonthlyDebt;
  };

  const handleCalculate = () => {
    persistReadinessDraftForWorkspace();
    setShowResults(true);
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const dscr = calculateDscr();
  const totalMonthlyDebtPayments = 
    values.realEstateDebt +
    values.creditCards +
    values.vehicleEquipment +
      values.linesOfCredit +
      values.otherDebt;
  const totalProjectedDebtService = totalMonthlyDebtPayments + estimatedPayment;
  const dscrBand = dscr !== null ? getDscrBand(dscr) : null;
  const dscrStatus = dscrBand?.quickStatus ?? null;
  const nextStepConfig = dscrBand?.nextStep ?? null;
  const debtNeededPerDollarEarned = dscr !== null && dscr > 0 ? 1 / dscr : null;
  const debtLeftoverPerDollarEarned = dscr !== null && dscr > 0 ? Math.max(1 - (1 / dscr), 0) : null;
  const meaningHeadline = dscrBand ? getMeaningHeadline(dscrBand.id) : '';
  const dollarTranslation =
    debtNeededPerDollarEarned === null || dscr === null
      ? ''
      : dscr < 1
        ? `For every $1.00 of monthly cash flow before debt, about ${formatRatioDollarAmount(debtNeededPerDollarEarned)} is needed for debt payments. The modeled debt load is running ahead of the cash flow supporting it.`
        : `For every $1.00 of monthly cash flow before debt, about ${formatRatioDollarAmount(debtNeededPerDollarEarned)} goes toward debt payments, leaving about ${formatRatioDollarAmount(debtLeftoverPerDollarEarned ?? 0)} after debt.`;
  const isBelowBenchmark = dscr !== null && dscr < DSCR_BENCHMARK;
  const isBelowOneDscr = dscr !== null && dscr < 1;
  const shouldShowIncomeAdjustmentCallout = isBelowBenchmark && !isBelowOneDscr;
  const shouldShowBenchmarkTargetBox = isBelowBenchmark;
  const defaultPurposeMeta = loanPurposeMeta['Working Capital']!;
  const selectedPurposeMeta = loanPurposeMeta[loanPurpose] ?? defaultPurposeMeta;
  const selectedPurposeTitle = selectedPurpose?.title ?? 'Choose Loan Purpose';
  const selectedPurposeDescription = selectedPurpose?.description ?? 'Choose the option that best matches what you want the funds to do for your business.';
  const SelectedPurposeIcon = selectedPurposeMeta.icon;
  const benchmarkMonthlyCapacity = Math.max((values.monthlyNetIncome / DSCR_BENCHMARK) - totalMonthlyDebtPayments, 0);
  const maxFinancedAmountAtBenchmark = Math.max(
    0,
    Math.round(
      calculatePrincipalFromPaymentCapacity(
        benchmarkMonthlyCapacity,
        selectedRate,
        selectedTerm,
        selectedPaymentMode === 'interest_only',
      ),
    ),
  );
  const maxLoanAmountAtBenchmark = Math.max(
    0,
    Math.round(
      selectedDownPaymentPct >= 1 ? 0 : maxFinancedAmountAtBenchmark / (1 - selectedDownPaymentPct),
    ),
  );
  const additionalCapacity = Math.max(maxLoanAmountAtBenchmark - principal, 0);
  const amountAboveBenchmarkTarget = Math.max(principal - maxLoanAmountAtBenchmark, 0);
  const benchmarkMath = calculateDscrBenchmarkMath(values.monthlyNetIncome, totalProjectedDebtService);
  const primaryIsPackaging = nextStepConfig?.primaryCtaKind === 'packaging';
  const estimatedPaymentSummary = isLineOfCreditPurpose
    ? `Assumes the full line is drawn. Estimated as ${formatCurrency(financedPrincipal)} x ${(selectedRate * 100).toFixed(2)}% / 12.`
    : selectedPaymentMode === 'interest_only'
      ? `Based on a ${selectedTerm}-month term at ${(selectedRate * 100).toFixed(2)}% interest-only`
      : `Based on a ${selectedTerm}-month term at ${(selectedRate * 100).toFixed(2)}%`;

  const purposeSpecificCaution = (() => {
    if (loanPurpose === 'Debt Refinance / Consolidation') {
      return 'This quick check still counts every existing payment you entered. If the new loan will pay some of them off, the result may be too conservative. In the full analysis, model only the debts that will remain after closing.';
    }
    if (loanPurpose === 'Business Acquisition') {
      return 'For an acquisition, use the target business\'s verified cash flow and post-close debt. Do not rely on your current company\'s numbers unless both businesses will support repayment.';
    }
    if (loanPurpose === 'Business Expansion / New Location') {
      return 'Expansion revenue is projection, not proven cash flow. Lenders will usually require a supported budget, realistic ramp-up assumptions, and enough liquidity to survive delays.';
    }
    if (loanPurpose === 'Line of Credit') {
      return 'This estimate assumes the full line is drawn and uses interest-only payments. A lender may qualify the line differently, so treat this as directional.';
    }
    return '';
  })();

  const getDebtFieldMobileLayoutClassName = (fieldName: (typeof debtFieldMeta)[number]['name']) => {
    if (fieldName !== 'vehicleEquipment') return '';
    return 'sm:col-span-2';
  };

  const persistReadinessDraftForWorkspace = () => {
    if (demoInput) return;
    if (typeof window === 'undefined') return;
    if (!loanPurpose && !principal && !values.monthlyNetIncome) return;

    let existing: BorrowerReadinessInput = {};
    try {
      const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
      existing = raw ? ((JSON.parse(raw) as { input?: BorrowerReadinessInput }).input ?? {}) : {};
    } catch {
      existing = {};
    }

    const nextLoanPurpose = normalizeLoanPurpose(loanPurpose) ?? loanPurpose ?? null;
    const existingLoanPurpose = normalizeLoanPurpose(existing.loanPurpose) ?? existing.loanPurpose ?? null;
    const sameCoreRequest = existingLoanPurpose === nextLoanPurpose &&
      (existing.loanAmount ?? null) === (principal || null) &&
      (existing.monthlyNetIncome ?? null) === (values.monthlyNetIncome || null) &&
      (existing.currentMonthlyDebtService ?? null) === totalMonthlyDebtPayments &&
      existing.termMonths === selectedTerm &&
      existing.interestRatePct === customRatePercent &&
      existing.downPaymentPct === customDownPaymentPercent;

    const input: BorrowerReadinessInput = {
      ...existing,
      loanPurpose: nextLoanPurpose,
      loanAmount: principal || null,
      monthlyNetIncome: values.monthlyNetIncome || null,
      currentMonthlyDebtService: totalMonthlyDebtPayments,
      currentMonthlyDebtBreakdown: {
        realEstateDebt: values.realEstateDebt,
        creditCards: values.creditCards,
        vehicleEquipment: values.vehicleEquipment,
        linesOfCredit: values.linesOfCredit,
        otherDebt: values.otherDebt,
      },
      termMonths: selectedTerm,
      interestRatePct: customRatePercent,
      downPaymentPct: customDownPaymentPercent,
      validatedDscr: sameCoreRequest ? existing.validatedDscr ?? null : null,
      validatedEbitda: sameCoreRequest ? existing.validatedEbitda ?? null : null,
    };

    window.localStorage.setItem(
      BORROWER_READINESS_STORAGE_KEY,
      JSON.stringify({
        input,
        result: calculateBorrowerReadiness(input),
        source: 'dscr-quick-check',
        updatedAt: new Date().toISOString(),
      }),
    );
    window.dispatchEvent(new CustomEvent('borrower-readiness-updated'));
  };

  const handleExploreLoanPackaging = (sectionId: string, ctaLabel: string = 'Just Get My File Lender-Ready') => {
    trackCtaClick({
      page_template: analyticsPageTemplate,
      section_id: sectionId,
      cta_id: 'explore_loan_services',
      cta_label: ctaLabel,
      destination_url: '/loan-packaging?phase=documents',
    });
    persistReadinessDraftForWorkspace();
    router.push('/loan-packaging?phase=documents');
  };

  const handleStartLoanBrokering = (sectionId: string) => {
    trackCtaClick({
      page_template: analyticsPageTemplate,
      section_id: sectionId,
      cta_id: 'start_loan_brokering',
      cta_label: 'Move Forward With Expert Help',
      destination_url: '/loan-packaging?phase=deliver',
    });
    persistReadinessDraftForWorkspace();
    router.push('/loan-packaging?phase=deliver');
  };

  const handleExploreCashFlowAnalysis = (sectionId: string, ctaLabel: string = 'Validate With Full Analysis First') => {
    trackCtaClick({
      page_template: analyticsPageTemplate,
      section_id: sectionId,
      cta_id: 'explore_cash_flow_analysis',
      cta_label: ctaLabel,
      destination_url: comprehensiveAnalysisPath,
    });
    openBankAnalysis();
  };

  const handleStartComprehensiveAnalysis = (sectionId: string) => {
    trackCtaClick({
      page_template: analyticsPageTemplate,
      section_id: sectionId,
      cta_id: 'start_comprehensive_analysis',
      cta_label: 'Start Free Bank-Level Analysis',
      destination_url: comprehensiveAnalysisPath,
    });
    openBankAnalysis();
  };

  const openBankAnalysis = () => {
    persistReadinessDraftForWorkspace();
    if (window.location.pathname === '/loan-packaging') {
      window.dispatchEvent(new CustomEvent('cashflow:set-mode', { detail: 'bank' }));
      return;
    }
    router.push(comprehensiveAnalysisPath);
  };

  React.useEffect(() => {
    if (!showResults || dscr === null || !dscrBand) return;

    const signature = [
      dscrBand.id,
      dscr.toFixed(4),
      principal,
      totalProjectedDebtService,
      selectedRate.toFixed(4),
      selectedTerm,
      selectedDownPaymentPct.toFixed(4),
      loanPurpose,
    ].join('|');

    if (lastResultSignatureRef.current === signature) return;
    lastResultSignatureRef.current = signature;

    trackCalculatorResult({
      page_template: analyticsPageTemplate,
      placement: analyticsPlacement,
      interaction_name: 'result_viewed',
      loan_purpose: loanPurpose || undefined,
      dscr_band: dscrBand.id,
      dscr_value: Number(dscr.toFixed(2)),
      loan_amount: principal || undefined,
      monthly_income: values.monthlyNetIncome || undefined,
      monthly_debt_service: totalProjectedDebtService || undefined,
      benchmark_gap: Number((dscr - DSCR_BENCHMARK).toFixed(2)),
      assumption_rate: Number(customRatePercent.toFixed(2)),
      assumption_term_months: selectedTerm,
      assumption_down_payment_pct: Number(customDownPaymentPercent.toFixed(2)),
      recommended_action: nextStepConfig?.primaryCtaKind,
    });
  }, [
    analyticsPageTemplate,
    analyticsPlacement,
    customDownPaymentPercent,
    customRatePercent,
    dscr,
    dscrBand,
    loanPurpose,
    nextStepConfig,
    principal,
    selectedDownPaymentPct,
    selectedTerm,
    selectedRate,
    showResults,
    totalProjectedDebtService,
    values.monthlyNetIncome,
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <div
        className={
          embedded
            ? 'relative'
            : 'relative overflow-hidden rounded-[30px] border border-slate-200 bg-[linear-gradient(180deg,#ffffff_0%,#f8fafc_42%,#f2f7f6_100%)] shadow-[0_36px_90px_-48px_rgba(15,23,42,0.55)]'
        }
      >
        {!embedded && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent" />}
        {!embedded && <div className="absolute -left-16 top-10 h-36 w-36 rounded-full bg-emerald-200/35 blur-3xl" />}
        {!embedded && <div className="absolute right-0 top-0 h-44 w-44 rounded-full bg-sky-200/25 blur-3xl" />}

        <div className={embedded ? 'relative' : 'relative p-3 sm:p-4 lg:p-4.5'}>
          {!embedded && (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold uppercase tracking-[0.24em] text-emerald-800">
                <Calculator className="h-4 w-4" />
                Check My DSCR
              </div>
              <div className="max-w-3xl space-y-2">
                <h1 className="text-3xl font-semibold tracking-[-0.04em] text-slate-950 sm:text-4xl">
                  Quick DSCR estimate.
                </h1>
                <p className="max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
                  Enter cash flow before debt payments, current monthly debt payments, and the funding need to estimate coverage fast.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {formHighlights.map((highlight) => (
                  <span
                    key={highlight}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/90 px-3 py-2 text-sm font-medium text-slate-700 shadow-sm"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {highlight}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mb-1.5 sm:hidden">
            <p className="text-[11px] leading-4 text-slate-500">
              <span className="font-medium text-slate-700">What is DSCR?</span> DSCR shows lenders whether your business cash flow can comfortably cover its debt payments. A stronger DSCR can make your loan request look safer and more fundable.
            </p>
          </div>

          <form className={embedded ? 'space-y-1.5 sm:space-y-2' : 'mt-2 space-y-1.5 sm:space-y-2'} onSubmit={(e) => e.preventDefault()}>
            <div className="grid gap-1.5 sm:gap-2 xl:grid-cols-[1.05fr_1.35fr] xl:items-start">
              <section className="p-2 sm:rounded-[24px] sm:border sm:border-slate-200 sm:bg-white/90 sm:p-3 sm:shadow-[0_24px_70px_-50px_rgba(15,23,42,0.7)] backdrop-blur xl:h-full">
                <div className="hidden flex-row items-center justify-between gap-2 border-b border-slate-200 pb-1 sm:flex sm:pb-1.5">
                  <div className="flex flex-row items-baseline gap-1.5 sm:block">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Loan Request</p>
                    <h2 className="text-base font-semibold tracking-[-0.03em] text-slate-950 sm:text-xl">Main inputs</h2>
                  </div>
                  <div className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 sm:text-xs`}>
                    <Clock3 className="h-3.5 w-3.5 text-slate-500" />
                    Under 1 minute
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:gap-2">
                  <InputField
                    label="Monthly Cash Flow Before Debt"
                    name="monthlyNetIncome"
                    placeholder="10,000"
                    tooltip="Use a conservative recurring monthly amount available after ordinary operating expenses and needed owner compensation, but before any existing or proposed loan payments. Do not enter revenue. If the business is seasonal, use a cautious 6-12 month average."
                    description="After expenses and before loan payments, not revenue."
                    errorMessage={validationError?.field === 'monthlyNetIncome' ? validationError.message : undefined}
                    value={values.monthlyNetIncome}
                    onChange={handleInputChange}
                    required
                    icon={TrendingUp}
                    compact
                    hideDescriptionOnMobile
                    hideTooltipOnMobile
                    inlineOnMobile="stacked"
                    optimizeLabelMobile={compactMobileLayout}
                    tabIndex={1}
                  />
                  <InputField
                    label="Loan / Project Amount"
                    name="loanAmount"
                    placeholder="100,000"
                    tooltip="Enter the total cost or funding need before any down payment. We subtract the down payment to estimate the financed amount."
                    description="Total cost or funding need before down payment"
                    errorMessage={validationError?.field === 'dscr-calc-form-loan-amount' ? validationError.message : undefined}
                    value={parseCurrencyInputValue(loanAmount) ?? 0}
                    onChange={handleLoanAmountChange}
                    required
                    id="dscr-calc-form-loan-amount"
                    icon={BadgeDollarSign}
                    compact
                    hideDescriptionOnMobile
                    hideTooltipOnMobile
                    inlineOnMobile="stacked"
                    optimizeLabelMobile={compactMobileLayout}
                    tabIndex={2}
                  />
                </div>

                <div className="mt-1.5 sm:rounded-[20px] sm:border sm:border-slate-200 bg-slate-50/80 p-2 sm:mt-2 sm:p-2.5">
                  <div className="hidden flex-row items-center justify-between gap-2 sm:flex">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Loan Purpose</p>
                      <h3 className="text-base font-semibold tracking-[-0.03em] text-slate-950 sm:text-lg">What will this loan be used for?</h3>
                    </div>
                    <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-800 sm:text-xs">
                      <SelectedPurposeIcon className="h-3.5 w-3.5" />
                      {selectedPurposeMeta.eyebrow}
                    </div>
                  </div>
                  <Select value={loanPurpose} onValueChange={handleLoanPurposeChange}>
                    <SelectTrigger
                      id="loanPurpose"
                      tabIndex={3}
                      className="h-auto min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left shadow-sm outline-none transition-all duration-200 focus:border-slate-900 focus:ring-2 focus:ring-slate-200 sm:mt-1.5 sm:min-h-12 sm:rounded-2xl sm:px-4 sm:py-2.5 sm:focus:ring-4"
                      data-ga-id="dscr-calc-form-loan-purpose"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 sm:flex sm:h-10 sm:w-10">
                          <SelectedPurposeIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold leading-5 text-slate-950 sm:text-sm">
                            {selectedPurposeTitle}
                          </div>
                          <div className="mt-0.5 text-xs leading-4 text-slate-500 sm:text-xs">
                            {loanPurpose ? selectedPurposeDescription : 'Pick the option that best matches this request'}
                          </div>
                        </div>
                      </div>
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
                      {loanPurposeKeys.map((purpose) => {
                        const purposeConfig: LoanPurpose = loanPurposes[purpose];
                        const OptionIcon = (loanPurposeMeta[purpose] ?? defaultPurposeMeta).icon;

                        return (
                          <SelectItem
                            key={purpose}
                            value={purpose}
                            className="rounded-xl py-3 pl-9 pr-3 focus:bg-slate-50 focus:text-slate-950"
                          >
                            <div className="flex items-start gap-3">
                              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                                <OptionIcon className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-slate-950">
                                  {purposeConfig.title}
                                </div>
                                <div className="mt-0.5 text-xs leading-5 text-slate-500">
                                  {purposeConfig.menuSubtitle ?? purposeConfig.description}
                                </div>
                              </div>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {validationError?.field === 'loanPurpose' && (
                    <p className="mt-2 text-sm font-medium text-rose-600">{validationError.message}</p>
                  )}
                  <p className="mt-1 hidden text-sm leading-6 text-slate-600 sm:block">
                    {selectedPurposeDescription}
                  </p>
                </div>
              </section>

              <section className="p-2 sm:rounded-[24px] sm:border sm:border-slate-200 sm:bg-white/90 sm:p-3 sm:shadow-[0_24px_70px_-50px_rgba(15,23,42,0.7)] backdrop-blur xl:h-full">
                <div className="hidden flex-row items-center justify-between gap-2 border-b border-slate-200 pb-1 sm:flex sm:pb-1.5">
                  <div className="flex flex-row items-baseline gap-1.5 sm:block">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Existing Debt</p>
                    <h2 className="text-base font-semibold tracking-[-0.03em] text-slate-950 sm:text-xl">Current monthly debt payments</h2>
                  </div>
                  <div className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-900 sm:text-xs`}>
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
                    Payments only, not balances
                  </div>
                </div>

                <div className="mb-1 sm:hidden">
                  <p className="text-xs font-semibold text-slate-700">Monthly Debt Payments</p>
                  <p className="text-[11px] leading-4 text-slate-500">Enter minimum required monthly payments, not total balances.</p>
                </div>

                <div className={`mt-1.5 grid gap-1.5 grid-cols-1 sm:mt-2 sm:gap-2 sm:grid-cols-2`}>
                  {debtFieldMeta.map((field, index) => (
                    <div key={field.name} className={getDebtFieldMobileLayoutClassName(field.name)}>
                      <InputField
                        label={field.shortLabel ?? field.label}
                        name={field.name}
                        placeholder={field.placeholder}
                        tooltip={field.tooltip}
                        description={field.description}
                        value={values[field.name]}
                        onChange={handleInputChange}
                        id={field.id}
                        icon={field.icon}
                        compact
                        hideDescriptionOnMobile
                        hideTooltipOnMobile
                        inlineOnMobile
                        optimizeLabelMobile={compactMobileLayout}
                        tabIndex={4 + index}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="mt-1.5 flex flex-col items-center sm:mt-2">
              <div className="w-full max-w-sm">
                <Button
                  tabIndex={9}
                  onClick={(e) => {
                    if (!validateRequiredFields()) {
                      trackCalculatorInteraction({
                        page_template: analyticsPageTemplate,
                        placement: analyticsPlacement,
                        interaction_name: 'calculate_validation_failed',
                        loan_purpose: loanPurpose || undefined,
                        loan_amount: principal || undefined,
                        monthly_income: values.monthlyNetIncome || undefined,
                      });
                      e.preventDefault();
                      return;
                    }
                    setError('');
                    trackCalculatorInteraction({
                      page_template: analyticsPageTemplate,
                      placement: analyticsPlacement,
                      interaction_name: 'calculate_submitted',
                      loan_purpose: loanPurpose || undefined,
                      loan_amount: principal || undefined,
                      monthly_income: values.monthlyNetIncome || undefined,
                      monthly_debt_service: totalProjectedDebtService || undefined,
                      assumption_rate: Number(customRatePercent.toFixed(2)),
                      // assumption_term_months: selectedTerm,
                      assumption_down_payment_pct: Number(customDownPaymentPercent.toFixed(2)),
                    });
                    handleCalculate();
                  }}
                  className="group relative h-9 w-full overflow-hidden rounded-2xl border border-emerald-300/70 bg-[linear-gradient(135deg,#34d399_0%,#22c55e_42%,#0f766e_100%)] px-6 text-sm font-semibold text-white shadow-[0_22px_55px_-28px_rgba(16,185,129,0.72)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_30px_70px_-28px_rgba(13,148,136,0.68)] active:translate-y-0 active:scale-[0.985] sm:h-10 sm:text-base"
                  id="dscr-calc-btn-calculate"
                >
                  <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,transparent_0%,rgba(255,255,255,0.2)_22%,transparent_44%)] opacity-0 transition-all duration-500 group-hover:translate-x-full group-hover:opacity-100" />
                  <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/70" />
                  <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.18),transparent_55%)] opacity-80" />
                  <span className="relative flex items-center justify-center">
                    <span className="tracking-[0.01em]">Check My DSCR</span>
                    <ArrowRight className="ml-2 h-5 w-5 transition duration-300 group-hover:translate-x-1 group-active:translate-x-0.5" />
                  </span>
                </Button>
                <p className="mt-1.5 text-center text-[11px] text-slate-500">This does not affect your credit.</p>
              </div>
            </div>

            {showResults && dscr !== null && dscrStatus && (
              <div ref={resultsRef} className="mt-3 space-y-3 scroll-mt-24 sm:mt-6 sm:space-y-5">
                <section className={`overflow-hidden rounded-[1.4rem] border ${dscrStatus.borderClassName} bg-[linear-gradient(180deg,#ffffff_0%,#f8fafc_100%)] shadow-[0_28px_70px_-44px_rgba(15,23,42,0.38)] sm:rounded-[2rem]`}>
                  <div className="border-b border-slate-200/80 px-3 py-3 sm:px-5 sm:py-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500 sm:text-xs sm:tracking-[0.2em]">DSCR Result</p>
                        <h3 className="mt-1 text-xl font-black tracking-[-0.04em] text-slate-950 sm:mt-2 sm:text-2xl">Here&apos;s How Your Request Looks</h3>
                        <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-600 sm:mt-2 sm:text-sm sm:leading-6">
                          <span className="sm:hidden">Request: {formatCurrency(principal)} for {selectedPurposeTitle}</span>
                          <span className="hidden sm:inline">Based on a total project or funding need of {formatCurrency(principal)} for {selectedPurposeTitle}, your entered cash flow produces:</span>
                        </p>
                      </div>
                      <span className={`hidden rounded-full border px-3 py-1 text-xs font-semibold sm:inline-flex ${dscrStatus.badgeClassName}`}>
                        {dscrStatus.label}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-0 xl:grid-cols-[0.9fr_1.1fr]">
                    <div className={`border-b border-slate-200/80 p-3 sm:p-5 xl:border-b-0 xl:border-r ${dscrStatus.panelClassName}`}>
                      <DscrGauge value={dscr} />

                      <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:gap-3">
                        <div className="min-w-0 rounded-2xl border border-white/80 bg-white/90 p-2.5 sm:p-4">
                          <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.14em] text-slate-500 sm:text-[11px] sm:tracking-[0.16em]">Monthly Cash Flow</p>
                          <p className="mt-1 break-words text-lg font-black tracking-[-0.04em] text-emerald-700 sm:mt-2 sm:text-2xl">{formatCurrency(values.monthlyNetIncome)}</p>
                        </div>
                        <div className="min-w-0 rounded-2xl border border-white/80 bg-white/90 p-2.5 sm:p-4">
                          <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.14em] text-slate-500 sm:text-[11px] sm:tracking-[0.16em]">Total Debt Service</p>
                          <p className="mt-1 break-words text-lg font-black tracking-[-0.04em] text-rose-700 sm:mt-2 sm:text-2xl">{formatCurrency(totalProjectedDebtService)}</p>
                        </div>
                        <div className="min-w-0 rounded-2xl border border-white/80 bg-white/90 p-2.5 sm:p-4">
                          <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.14em] text-slate-500 sm:text-[11px] sm:tracking-[0.16em]">Est. Loan Payment</p>
                          <p className="mt-1 break-words text-lg font-black tracking-[-0.04em] text-slate-950 sm:mt-2 sm:text-2xl">{formatCurrency(estimatedPayment)}<span className="text-xs font-semibold tracking-normal text-slate-500">/mo</span></p>
                        </div>
                        <div className="min-w-0 rounded-2xl border border-white/80 bg-white/90 p-2.5 sm:p-4">
                          <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.14em] text-slate-500 sm:text-[11px] sm:tracking-[0.16em]">Project / Funding Need</p>
                          <p className="mt-1 break-words text-lg font-black tracking-[-0.04em] text-slate-950 sm:mt-2 sm:text-2xl">{formatCurrency(principal)}</p>
                        </div>
                      </div>

                      <div className="mt-3 rounded-2xl border border-white/80 bg-white/90 p-3 sm:p-4">
                        <div className="sm:mt-2">
                          <p className="text-sm font-bold uppercase tracking-[0.16em] text-slate-950">What this means</p>
                          <p className="mt-1 text-sm font-semibold text-slate-950 sm:text-base">{meaningHeadline}</p>
                          <p className="mt-1.5 text-xs leading-5 text-slate-700 sm:mt-2 sm:text-sm sm:leading-6">{dollarTranslation}</p>
                          <p className="mt-2 hidden text-sm leading-6 text-slate-600 sm:block">{dscrStatus.summary}</p>
                        </div>
                        <div className="mt-3 hidden sm:block">
                          <p className="text-sm font-bold uppercase tracking-[0.16em] text-slate-950">How This May Look To A Lender</p>
                          <p className="mt-1 text-sm leading-6 text-slate-600">{dscrStatus.lenderRead}</p>
                        </div>
                        {shouldShowIncomeAdjustmentCallout && (
                          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3">
                            <p className="text-sm leading-6 text-amber-950">
                              This quick check uses only the cash flow you entered. The full analysis tests documented recurring income, non-cash expenses, one-time items, existing debt, and the proposed payment. Valid adjustments may improve the result, but the lender makes the final decision.
                            </p>
                            <Button
                              type="button"
                              onClick={() => handleStartComprehensiveAnalysis('calculator_below_benchmark_callout')}
                              className="mt-3 h-10 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
                            >
                              Start Free Bank-Level Analysis
                            </Button>
                          </div>
                        )}
                        <div className={`mt-3 rounded-2xl border p-3 sm:hidden ${primaryIsPackaging ? 'border-emerald-200 bg-emerald-50/80' : 'border-amber-200 bg-amber-50/80'}`}>
                          <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${primaryIsPackaging ? 'text-emerald-700' : 'text-amber-700'}`}>Best next move</p>
                          <p className="mt-1 text-sm font-semibold text-slate-950">{nextStepConfig?.title}</p>
                          <p className="mt-1 text-xs leading-5 text-slate-700">{nextStepConfig?.description}</p>
                          {primaryIsPackaging ? (
                            <>
                              <Button
                                type="button"
                                onClick={() => handleExploreLoanPackaging('calculator_mobile_top_package', 'Package This Loan')}
                                className="mt-2 h-10 w-full rounded-xl bg-slate-900 text-sm font-bold text-white transition-colors hover:bg-slate-800"
                              >
                                Package This Loan
                              </Button>
                              <Button
                                type="button"
                                onClick={() => handleExploreCashFlowAnalysis('calculator_mobile_top_analysis', 'Validate Full Cash Flow First')}
                                className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                              >
                                Validate Full Cash Flow First
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                type="button"
                                onClick={() => handleStartComprehensiveAnalysis('calculator_mobile_top_analysis')}
                                className="mt-2 h-10 w-full rounded-xl bg-slate-900 text-sm font-bold text-white transition-colors hover:bg-slate-800"
                              >
                                Start Free Bank-Level Analysis
                              </Button>
                              <Button
                                type="button"
                                onClick={() => handleExploreLoanPackaging('calculator_mobile_top_services', 'Explore Loan Services')}
                                className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                              >
                                Explore Loan Services
                              </Button>
                            </>
                          )}
                        </div>
                        {purposeSpecificCaution ? (
                          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Purpose-specific check</p>
                            <p className="mt-1 text-xs leading-5 text-slate-700">{purposeSpecificCaution}</p>
                          </div>
                        ) : null}
                        <p className="mt-3 text-xs leading-5 text-slate-500">
                          Directional estimate only. Lenders may recalculate cash flow and required debt payments from tax returns, financial statements, bank statements, credit reports, and their own payment assumptions. This is not an approval or commitment.
                        </p>
                      </div>
                    </div>

                    <div className="p-3 sm:p-5">
                      <div className="space-y-2 sm:hidden">
                        <details className="rounded-2xl border border-slate-200 bg-slate-50">
                          <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">How a lender may read this</summary>
                          <div className="border-t border-slate-200 px-3 py-2.5">
                            <p className="text-xs leading-5 text-slate-600">{dscrStatus.lenderRead}</p>
                          </div>
                        </details>
                        <details className="rounded-2xl border border-slate-200 bg-slate-50">
                          <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">How we calculated this</summary>
                          <div className="border-t border-slate-200 px-3 py-2.5">
                            <p className="text-xs font-semibold text-slate-700">Monthly Cash Flow Before Debt / Monthly Debt Service = DSCR</p>
                            <p className="mt-1 text-base font-bold tracking-[-0.03em] text-slate-950">
                              {formatCurrency(values.monthlyNetIncome)} / {formatCurrency(totalProjectedDebtService)} = <span className={dscrStatus.valueClassName}>{dscr.toFixed(2)}</span>
                            </p>
                            <p className="mt-1.5 text-xs leading-5 text-slate-600">
                              Lenders compare cash flow available for debt service with required debt payments. Many use at least {DSCR_BENCHMARK.toFixed(2)}x as a benchmark, but policy varies.
                            </p>
                          </div>
                        </details>
                        <details className="rounded-2xl border border-slate-200 bg-white">
                          <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">Debt breakdown</summary>
                          <div className="space-y-1.5 border-t border-slate-200 px-3 py-2.5">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-500">Monthly payments used</p>
                              <button
                                type="button"
                                onClick={toggleDebtBreakdownEditing}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                              >
                                <PencilLine className="h-3 w-3" />
                                {isEditingDebtBreakdown ? 'Done' : 'Edit'}
                              </button>
                            </div>
                            {debtFieldMeta.map((field) => (
                              <div key={`mobile-debt-breakdown-${field.name}`} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                                <span className="text-xs font-medium text-slate-700">{field.shortLabel ?? field.label}</span>
                                {isEditingDebtBreakdown ? (
                                  <div className="relative w-32 shrink-0">
                                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">$</span>
                                    <CurrencyEditInput
                                      value={values[field.name] ?? 0}
                                      ariaLabel={`Edit ${field.shortLabel ?? field.label}`}
                                      onValueChange={(nextValue) => updateNumericField(field.name, nextValue)}
                                      className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-5 pr-2 text-right text-xs font-semibold text-slate-950 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-200"
                                    />
                                  </div>
                                ) : (
                                  <span className="text-xs font-semibold text-slate-950">{formatCurrency(values[field.name])}</span>
                                )}
                              </div>
                            ))}
                            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2">
                              <span className="text-xs font-semibold text-slate-950">Current Monthly Debt</span>
                              <span className="text-xs font-semibold text-slate-950">{formatCurrency(totalMonthlyDebtPayments)}</span>
                            </div>
                            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                              <div>
                                <span className="text-xs font-semibold text-emerald-950">Estimated Loan Payment</span>
                                <p className="mt-0.5 text-[10px] leading-4 text-emerald-700">{estimatedPaymentSummary}</p>
                              </div>
                              <span className="text-xs font-semibold text-emerald-950">{formatCurrency(estimatedPayment)}</span>
                            </div>
                            <div className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2">
                              <span className="text-xs font-semibold text-white">Total Monthly Debt Service</span>
                              <span className="text-xs font-semibold text-white">{formatCurrency(totalProjectedDebtService)}</span>
                            </div>
                          </div>
                        </details>
                        <details className="rounded-2xl border border-slate-200 bg-slate-50">
                          <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">Loan assumptions</summary>
                          <div className="border-t border-slate-200 px-3 py-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-500">Assumptions used</p>
                              <button
                                type="button"
                                onClick={() => setIsEditingAssumptions((current) => !current)}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                              >
                                <PencilLine className="h-3 w-3" />
                                {isEditingAssumptions ? 'Done' : 'Edit'}
                              </button>
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <div className="rounded-xl bg-white px-3 py-2">
                                <p className="text-[10px] font-medium text-slate-500">Purpose</p>
                                <p className="mt-0.5 text-xs font-semibold text-slate-950">{selectedPurposeTitle}</p>
                              </div>
                              <div className="rounded-xl bg-white px-3 py-2">
                                <p className="text-[10px] font-medium text-slate-500">Requested</p>
                                <p className="mt-0.5 text-xs font-semibold text-slate-950">{formatCurrency(principal)}</p>
                              </div>
                              <div className="rounded-xl bg-white px-3 py-2">
                                <p className="text-[10px] font-medium text-slate-500">Term</p>
                                <p className="mt-0.5 text-xs font-semibold text-slate-950">{isLineOfCreditPurpose ? 'LOC' : `${selectedTerm} Months`}</p>
                              </div>
                              <div className="rounded-xl bg-white px-3 py-2">
                                <p className="text-[10px] font-medium text-slate-500">Rate</p>
                                <p className="mt-0.5 text-xs font-semibold text-slate-950">{(selectedRate * 100).toFixed(2)}%</p>
                              </div>
                            </div>
                          </div>
                        </details>
                      </div>
                      <div className="hidden sm:block">
                      <div className="grid gap-3">
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">DSCR Formula</p>
                          <p className="mt-2 text-sm font-semibold text-slate-700">Monthly Cash Flow Before Debt / Monthly Debt Service = DSCR</p>
                          <p className="mt-2 text-lg font-bold tracking-[-0.03em] text-slate-950">
                            {formatCurrency(values.monthlyNetIncome)} / {formatCurrency(totalProjectedDebtService)} = <span className={dscrStatus.valueClassName}>{dscr.toFixed(2)}</span>
                          </p>
                          <p className="mt-2 text-sm leading-6 text-slate-600">
                            Lenders compare cash flow available for debt service with required debt payments. Many use at least {DSCR_BENCHMARK.toFixed(2)}x as a benchmark, but policy varies.
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Monthly Debt Service Breakdown</p>
                              <p className="mt-1 text-sm text-slate-600">These are the monthly payment amounts used in your DSCR.</p>
                            </div>
                            <button
                              type="button"
                              onClick={toggleDebtBreakdownEditing}
                              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-950"
                            >
                              <PencilLine className="h-3.5 w-3.5" />
                              {isEditingDebtBreakdown ? 'Done' : 'Edit'}
                            </button>
                          </div>

                          <div className="mt-3 space-y-2">
                            {debtFieldMeta.map((field) => (
                              <div key={`debt-breakdown-${field.name}`} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
                                <span className="text-sm font-medium text-slate-700">{field.label}</span>
                                {isEditingDebtBreakdown ? (
                                  <div className="relative w-40 shrink-0">
                                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">$</span>
                                    <CurrencyEditInput
                                      value={values[field.name] ?? 0}
                                      ariaLabel={`Edit ${field.shortLabel ?? field.label}`}
                                      onValueChange={(nextValue) => updateNumericField(field.name, nextValue)}
                                      className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-right text-sm font-semibold text-slate-950 focus:border-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-200"
                                    />
                                  </div>
                                ) : (
                                  <span className="text-sm font-semibold text-slate-950">{formatCurrency(values[field.name])}</span>
                                )}
                              </div>
                            ))}
                            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3">
                              <span className="text-sm font-semibold text-slate-950">Current Monthly Debt</span>
                              <span className="text-sm font-semibold text-slate-950">{formatCurrency(totalMonthlyDebtPayments)}</span>
                            </div>
                            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                              <div>
                                <span className="text-sm font-semibold text-emerald-950">Estimated Loan Payment</span>
                                <p className="mt-0.5 text-xs text-emerald-700">
                                  {estimatedPaymentSummary}
                                </p>
                              </div>
                              <span className="text-sm font-semibold text-emerald-950">{formatCurrency(estimatedPayment)}</span>
                            </div>
                            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-950 px-4 py-3">
                              <span className="text-sm font-semibold text-white">Total Monthly Debt Service</span>
                              <span className="text-sm font-semibold text-white">{formatCurrency(totalProjectedDebtService)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Loan Assumptions</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setIsEditingAssumptions((current) => !current);
                                trackCalculatorInteraction({
                                  page_template: analyticsPageTemplate,
                                  placement: analyticsPlacement,
                                  interaction_name: isEditingAssumptions ? 'assumptions_closed' : 'assumptions_opened',
                                  loan_purpose: loanPurpose || undefined,
                                  loan_amount: principal || undefined,
                                });
                              }}
                              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-950"
                            >
                              <PencilLine className="h-3.5 w-3.5" />
                              {isEditingAssumptions ? 'Done' : 'Edit'}
                            </button>
                          </div>
                          <div className="mt-3 space-y-3">
                            <div className="rounded-2xl border border-white bg-white px-4 py-3">
                              <p className="text-xs font-medium text-slate-500">Loan Purpose</p>
                              <p className="mt-1 text-sm font-semibold text-slate-950">{selectedPurposeTitle}</p>
                            </div>
                            <div className="rounded-2xl border border-white bg-white px-4 py-3">
                              <p className="text-xs font-medium text-slate-500">Project / Funding Need</p>
                              {isEditingAssumptions ? (
                                <div className="relative mt-2">
                                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">$</span>
                                  <CurrencyEditInput
                                    value={principal}
                                    ariaLabel="Edit loan or project amount"
                                    onValueChange={updateLoanAmountValue}
                                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm font-semibold text-slate-950 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-slate-200"
                                  />
                                </div>
                              ) : (
                                <p className="mt-1 text-sm font-semibold text-slate-950">{formatCurrency(principal)}</p>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2">
                              <div className="min-w-0 rounded-2xl border border-white bg-white px-3 py-3 sm:px-4">
                                <p className="text-[11px] font-medium leading-4 text-slate-500 sm:text-xs">{isEditingAssumptions ? 'Term (Months)' : 'Term'}</p>
                                {isLineOfCreditPurpose ? (
                                  <>
                                    <p className="mt-1 text-sm font-semibold text-slate-950">Not used for LOC payment</p>
                                    <p className="mt-1 text-xs leading-5 text-slate-500">Line-of-credit estimates use full amount x rate / 12.</p>
                                  </>
                                ) : isEditingAssumptions ? (
                                  <Select value={customTermMonths ? String(customTermMonths) : ''} onValueChange={handleTermSelectChange}>
                                    <SelectTrigger className="mt-2 h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-sm font-semibold text-slate-950 focus:border-slate-900 focus:ring-4 focus:ring-slate-200">
                                      <span>{customTermMonths ? String(customTermMonths) : 'Select'}</span>
                                    </SelectTrigger>
                                    <SelectContent className="rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
                                      {commonTermOptions.map((termOption) => (
                                        <SelectItem
                                          key={termOption}
                                          value={String(termOption)}
                                          className="rounded-xl py-2.5 pl-9 pr-3 text-sm focus:bg-slate-50 focus:text-slate-950"
                                        >
                                          {termOption} Months ({termOption / 12} {termOption === 12 ? 'Year' : 'Years'})
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <p className="mt-1 text-sm font-semibold text-slate-950">{selectedTerm} Months</p>
                                )}
                              </div>
                              <div className="min-w-0 rounded-2xl border border-white bg-white px-3 py-3 sm:px-4">
                                <p className="text-[11px] font-medium leading-4 text-slate-500 sm:text-xs">{isEditingAssumptions ? 'Rate (%)' : 'Rate'}</p>
                                {isEditingAssumptions ? (
                                  <div className="relative mt-2">
                                    <DecimalEditInput
                                      value={customRatePercent}
                                      ariaLabel="Edit interest rate percentage"
                                      onValueChange={handleRatePercentChange}
                                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 pr-8 text-sm font-semibold text-slate-950 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-slate-200"
                                    />
                                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">%</span>
                                  </div>
                                ) : (
                                  <p className="mt-1 text-sm font-semibold text-slate-950">{(selectedRate * 100).toFixed(2)}%</p>
                                )}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2">
                              <div className={`min-w-0 rounded-2xl border border-white bg-white px-3 py-3 sm:px-4 ${isEditingAssumptions ? 'sm:col-span-2' : ''}`}>
                                <p className="text-[11px] font-medium leading-4 text-slate-500 sm:text-xs">
                                  <span className="sm:hidden">Down Payment %</span>
                                  <span className="hidden sm:inline">{isEditingAssumptions ? 'Down Payment (%)' : 'Down Payment'}</span>
                                </p>
                                {isLineOfCreditPurpose ? (
                                  <>
                                    <p className="mt-1 text-sm font-semibold text-slate-950">0%</p>
                                    <p className="mt-1 text-xs leading-5 text-slate-500">LOC estimate assumes the full requested line is outstanding.</p>
                                  </>
                                ) : isEditingAssumptions ? (
                                  <div className="relative mt-2">
                                    <DecimalEditInput
                                      value={customDownPaymentPercent}
                                      ariaLabel="Edit down payment percentage"
                                      onValueChange={handleDownPaymentPercentChange}
                                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 pr-8 text-sm font-semibold text-slate-950 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-slate-200"
                                    />
                                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">%</span>
                                  </div>
                                ) : (
                                  <p className="mt-1 text-sm font-semibold text-slate-950">{(selectedDownPaymentPct * 100).toFixed(2).replace(/\.00$/, '')}%</p>
                                )}
                              </div>
                              <div className={`min-w-0 rounded-2xl border border-white bg-white px-3 py-3 sm:px-4 ${isEditingAssumptions ? 'sm:col-span-2' : ''}`}>
                                <p className="text-[11px] font-medium leading-4 text-slate-500 sm:text-xs">
                                  <span className="sm:hidden">Down Payment $</span>
                                  <span className="hidden sm:inline">Down Payment Amount</span>
                                </p>
                                {isLineOfCreditPurpose ? (
                                  <>
                                    <p className="mt-1 text-sm font-semibold text-slate-950">{formatCurrency(0)}</p>
                                    <p className="mt-1 text-xs leading-5 text-slate-500">No reduction is applied before estimating the LOC payment.</p>
                                  </>
                                ) : isEditingAssumptions ? (
                                  <div className="relative mt-2">
                                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">$</span>
                                    <CurrencyEditInput
                                      value={downPaymentAmount}
                                      ariaLabel="Edit down payment amount"
                                      onValueChange={handleDownPaymentAmountChange}
                                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm font-semibold text-slate-950 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-slate-200"
                                    />
                                  </div>
                                ) : (
                                  <p className="mt-1 text-sm font-semibold text-slate-950">{formatCurrency(downPaymentAmount)}</p>
                                )}
                              </div>
                            </div>
                            {!isEditingAssumptions && (
                              <div className="rounded-2xl border border-white bg-white px-4 py-3">
                                <p className="text-xs font-medium text-slate-500">Estimated Financed Amount</p>
                                <p className="mt-1 text-sm font-semibold text-slate-950">{formatCurrency(financedPrincipal)}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {shouldShowBenchmarkTargetBox && (
                        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">{DSCR_BENCHMARK.toFixed(2)}x Target</p>
                              <h4 className="mt-1 text-lg font-bold tracking-[-0.03em] text-slate-950">
                                {maxLoanAmountAtBenchmark > 0 ? `Estimated Total Amount Supported At ${DSCR_BENCHMARK.toFixed(2)}x` : `No New Loan Payment Fits At ${DSCR_BENCHMARK.toFixed(2)}x`}
                              </h4>
                              <p className="mt-2 text-sm leading-6 text-slate-700">
                                {maxLoanAmountAtBenchmark > 0
                                  ? `Based on your entered cash flow, existing monthly debt, and these loan assumptions, this is the estimated total project or funding amount that would keep the result at the common ${DSCR_BENCHMARK.toFixed(2)}x benchmark.`
                                  : `Based on your entered cash flow and existing monthly debt payments, this quick check does not show room for an additional loan payment while staying at ${DSCR_BENCHMARK.toFixed(2)}x DSCR.`}
                              </p>
                              <p className="mt-2 text-sm font-semibold leading-6 text-slate-900">
                                To reach {DSCR_BENCHMARK.toFixed(2)}x with the current request, either reduce total monthly debt service by about {formatCurrency(benchmarkMath.debtServiceReductionNeeded)} or document about {formatCurrency(benchmarkMath.cashFlowIncreaseNeeded)} more monthly cash flow. These are alternatives, not additive.
                              </p>
                            </div>
                            <div className="rounded-2xl border border-amber-200 bg-white/90 px-4 py-3 text-center sm:min-w-52">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                                Estimated Supported Amount
                              </p>
                              <p className="mt-2 text-3xl font-black tracking-[-0.05em] text-amber-700">{formatCurrency(maxLoanAmountAtBenchmark)}</p>
                            </div>
                          </div>

                          {maxLoanAmountAtBenchmark > 0 ? (
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <div className="rounded-2xl border border-white/90 bg-white/90 p-4">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Current Request</p>
                                <p className="mt-2 text-2xl font-black tracking-[-0.04em] text-slate-950">{formatCurrency(principal)}</p>
                              </div>
                              <div className="rounded-2xl border border-white/90 bg-white/90 p-4">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Amount Above {DSCR_BENCHMARK.toFixed(2)}x Target</p>
                                <p className="mt-2 text-2xl font-black tracking-[-0.04em] text-amber-700">{formatCurrency(amountAboveBenchmarkTarget)}</p>
                              </div>
                            </div>
                          ) : (
                            <p className="mt-3 text-sm leading-6 text-slate-700">
                              In plain terms, the existing debt payments already use too much of the cash flow entered here. Reduce existing debt, document stronger recurring cash flow, or improve operations before adding another payment.
                            </p>
                          )}
                        </div>
                      )}
                      </div>
                    </div>
                  </div>
                </section>

                {!demoInput && <DscrEmailCapture
                  result={{
                    dscr,
                    dscrBand: dscrBand?.id ?? getDscrBand(dscr).id,
                    loanPurpose: loanPurpose || selectedPurposeTitle,
                    requestedAmount: principal,
                    monthlyNetIncome: values.monthlyNetIncome,
                    currentMonthlyDebtService: totalMonthlyDebtPayments,
                    proposedMonthlyPayment: estimatedPayment,
                    totalMonthlyDebtService: totalProjectedDebtService,
                    interestRatePct: Number(customRatePercent.toFixed(4)),
                    termMonths: selectedTerm,
                    downPaymentPct: Number(customDownPaymentPercent.toFixed(4)),
                    recommendedAction: nextStepConfig?.primaryCtaKind,
                  }}
                  pageTemplate={analyticsPageTemplate}
                  placement={analyticsPlacement}
                />}

                {dscr >= DSCR_BENCHMARK && additionalCapacity > 0 && (
                  <section className="rounded-[1.5rem] border border-emerald-200 bg-[linear-gradient(135deg,rgba(236,253,245,0.96)_0%,rgba(255,255,255,1)_52%,rgba(240,253,250,0.98)_100%)] p-3 shadow-[0_24px_60px_-42px_rgba(16,185,129,0.35)] sm:rounded-[2rem] sm:p-5">
                    <div className="grid gap-3 sm:gap-5 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
                      <div>
                        <div className="inline-flex items-center rounded-full border border-emerald-200 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 sm:px-3 sm:text-xs">
                          Above Benchmark
                        </div>
                        <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700 sm:mt-3 sm:text-xs sm:tracking-[0.2em]">Bonus Insight</p>
                        <h3 className="mt-1 text-xl font-black tracking-[-0.04em] text-slate-950 sm:mt-2 sm:text-2xl">
                          <span className="sm:hidden">You may have room for more</span>
                          <span className="hidden sm:inline">You May Have Room For a Larger Request</span>
                        </h3>
                        <p className="mt-1.5 text-xs leading-5 text-slate-700 sm:mt-3 sm:text-sm sm:leading-6">
                          <span className="sm:hidden">Your DSCR is above the common {DSCR_BENCHMARK.toFixed(2)}x benchmark, which may leave room for additional funding.</span>
                          <span className="hidden sm:inline">Based on the numbers entered, coverage is above the common {DSCR_BENCHMARK.toFixed(2)}x benchmark.</span>
                        </p>
                        <p className="mt-3 hidden text-sm leading-6 text-slate-700 sm:block">
                          This means you may be able to support a larger request while staying near the common coverage benchmark. It is capacity math, not an approval range.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:gap-3">
                        <div className="rounded-2xl border border-emerald-200 bg-white/95 p-3 sm:p-4">
                          <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.14em] text-slate-500 sm:text-[11px] sm:tracking-[0.16em]">Estimated Max Total Amount</p>
                          <p className="mt-1 text-lg font-black tracking-[-0.05em] text-emerald-700 sm:mt-2 sm:text-3xl">{formatCurrency(maxLoanAmountAtBenchmark)}</p>
                        </div>
                        <div className="rounded-2xl border border-emerald-200 bg-white/95 p-3 sm:p-4">
                          <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.14em] text-slate-500 sm:text-[11px] sm:tracking-[0.16em]">Additional Project / Funding Capacity</p>
                          <p className="mt-1 text-lg font-black tracking-[-0.05em] text-emerald-700 sm:mt-2 sm:text-3xl">{formatCurrency(additionalCapacity)}</p>
                        </div>
                        <div className="col-span-2 rounded-2xl border border-white/90 bg-white/85 px-3 py-2.5 sm:px-4 sm:py-3">
                          <p className="text-xs font-medium text-slate-600 sm:text-sm">Current request: <span className="font-semibold text-slate-950">{formatCurrency(principal)}</span></p>
                          <p className="mt-2 hidden text-sm leading-6 text-emerald-800 sm:block">Use this as sizing guidance only. More debt is not automatically better simply because the model shows capacity.</p>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {nextStepConfig?.primaryCtaKind === 'analysis' && (
                  <section className="rounded-[1.5rem] border border-slate-200 bg-slate-950 p-4 shadow-[0_24px_60px_-42px_rgba(15,23,42,0.8)] sm:rounded-[2rem] sm:p-5">
                    <div className="grid gap-4 lg:grid-cols-[1fr_0.74fr] lg:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300">Best Next Move</span>
                          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-200">Full Cash Flow Review</span>
                        </div>
                        <h3 className="mt-3 text-xl font-black tracking-[-0.04em] text-white sm:text-2xl">{nextStepConfig.title}</h3>
                        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-200">
                          {nextStepConfig.description}
                        </p>

                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                          <div className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3">
                            <p className="text-sm font-semibold text-white">1. Review the numbers</p>
                            <p className="mt-1 text-xs leading-5 text-slate-300">Confirm cash flow, debt, and payment assumptions.</p>
                          </div>
                          <div className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3">
                            <p className="text-sm font-semibold text-white">2. Adjust the request</p>
                            <p className="mt-1 text-xs leading-5 text-slate-300">Test a smaller loan, lower payment, or better terms.</p>
                          </div>
                          <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-3">
                            <p className="text-sm font-semibold text-white">3. Decide before applying</p>
                            <p className="mt-1 text-xs leading-5 text-slate-200">Know whether to move forward, resize, or wait.</p>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Recommended Next Step</p>
                        <p className="mt-2 text-sm leading-6 text-slate-200">
                          Start with a deeper review before spending time packaging or applying.
                        </p>
                        <Button
                          className="mt-4 h-11 w-full rounded-2xl bg-white text-base font-bold text-slate-950 transition-colors hover:bg-slate-100"
                          size="lg"
                          onClick={() => handleStartComprehensiveAnalysis('calculator_full_analysis_upsell')}
                          id="dscr-calc-cta-cash-flow-analysis"
                        >
                          Start Free Bank-Level Analysis
                        </Button>
                        <Button
                          className="mt-2.5 h-10 w-full rounded-2xl border border-white/15 bg-white/5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                          size="lg"
                          onClick={() => handleExploreLoanPackaging('calculator_analysis_secondary_loan_services')}
                          id="dscr-calc-cta-loan-services-secondary"
                        >
                          Explore Loan Services
                        </Button>
                      </div>
                    </div>
                  </section>
                )}

                {nextStepConfig?.primaryCtaKind === 'packaging' && (
                  <section className="relative overflow-hidden rounded-[1.5rem] border border-sky-200/80 bg-[linear-gradient(135deg,#eff6ff_0%,#ffffff_48%,#dbeafe_100%)] p-4 shadow-[0_28px_70px_-42px_rgba(37,99,235,0.28)] sm:rounded-[2rem] sm:p-5">
                    <div className="pointer-events-none absolute -right-10 top-0 h-40 w-40 rounded-full bg-cyan-300/25 blur-3xl" />
                    <div className="relative grid gap-4 lg:grid-cols-[1fr_0.78fr] lg:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">Best Next Move</span>
                          <span className="rounded-full border border-sky-200 bg-white/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-600">Loan Packaging</span>
                        </div>
                        <h3 className="mt-3 text-xl font-black tracking-[-0.04em] text-slate-950 sm:text-2xl">Strong Position To Move Forward</h3>
                        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
                          Your DSCR suggests this request may be ready for lender preparation. The next step is making the numbers, documents, and story easy for a lender to review.
                        </p>

                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                          <div className="rounded-2xl border border-sky-100 bg-white/90 px-3 py-3">
                            <p className="text-sm font-semibold text-slate-950">Confirm fit</p>
                            <p className="mt-1 text-xs leading-5 text-slate-600">Check credit, documents, and business history.</p>
                          </div>
                          <div className="rounded-2xl border border-sky-100 bg-white/90 px-3 py-3">
                            <p className="text-sm font-semibold text-slate-950">Prepare the request</p>
                            <p className="mt-1 text-xs leading-5 text-slate-600">Make the loan amount, payment, and documents easy for a lender to review.</p>
                          </div>
                          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-3">
                            <p className="text-sm font-semibold text-emerald-950">Approach lenders</p>
                            <p className="mt-1 text-xs leading-5 text-emerald-800">Use packaging or brokered help to move forward.</p>
                          </div>
                        </div>

                        <p className="mt-3 text-xs leading-5 text-slate-500">
                          Lenders still review credit, documents, liquidity, collateral, industry, and deal structure.
                        </p>
                      </div>

                      <div className="rounded-[1.5rem] border border-slate-900/10 bg-slate-950 p-4 text-white shadow-[0_32px_80px_-44px_rgba(30,64,175,0.65)]">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-200/90">Choose Your Path</p>
                        <div className="mt-3 grid gap-2">
                          <div className="rounded-2xl border border-cyan-300/25 bg-white/10 px-3 py-3">
                            <p className="text-sm font-semibold text-white">Brokered Help</p>
                            <p className="mt-1 text-xs leading-5 text-sky-50/90">Best if you want help packaging and placing the request with lenders.</p>
                          </div>
                          <div className="rounded-2xl border border-white/12 bg-white/8 px-3 py-3">
                            <p className="text-sm font-semibold text-white">Packaging Only</p>
                            <p className="mt-1 text-xs leading-5 text-slate-100/90">Best if you already have lender contacts and need a cleaner file.</p>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-col gap-2">
                          <Button
                            className="h-11 rounded-2xl bg-[linear-gradient(135deg,#bbf7d0_0%,#34d399_45%,#059669_100%)] text-sm font-bold text-emerald-950 shadow-[0_20px_50px_-32px_rgba(16,185,129,0.9)] transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105"
                            size="lg"
                            onClick={() => handleStartLoanBrokering('calculator_packaging_brokering_primary')}
                            id="dscr-calc-cta-start-brokering"
                          >
                            Move Forward With Expert Help
                          </Button>
                          <Button
                            className="h-10 rounded-2xl border border-white/15 bg-white/10 text-sm font-semibold text-white transition-colors hover:bg-white/14"
                            size="lg"
                            onClick={() => handleExploreLoanPackaging('calculator_packaging_only_secondary', 'Just Get My File Lender-Ready')}
                            id="dscr-calc-cta-packaging-only"
                          >
                            Just Get My File Lender-Ready
                          </Button>
                        </div>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};

export default DscrQuickCalculator;
