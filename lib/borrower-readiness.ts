import { calculateMonthlyLoanPayment, loanPurposes } from '@/lib/financial/dscr';

export const BORROWER_READINESS_STORAGE_KEY = 'bla-borrower-readiness-draft-v1';
export const BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY = 'bla-borrower-readiness-pending-save-v1';

export type SbaInterest = 'yes' | 'no' | 'not_sure';
export type ReadinessBand =
  | 'incomplete'
  | 'not_ready'
  | 'needs_work'
  | 'borderline'
  | 'ready'
  | 'strong_ready';
export type ReadinessAction = 'repair_structure' | 'validate_cash_flow' | 'loan_packaging' | 'loan_brokering';
export type CreditBand = 'unknown' | 'weak' | 'fair' | 'good' | 'very_good' | 'excellent';

export type BorrowerMonthlyDebtBreakdown = {
  realEstateDebt?: number | null;
  creditCards?: number | null;
  vehicleEquipment?: number | null;
  linesOfCredit?: number | null;
  otherDebt?: number | null;
};

export type BorrowerReadinessInput = {
  fullName?: string | null;
  businessAddress?: string | null;
  businessLocation?: string | null;
  employeeCount?: number | null;
  firstName?: string | null;
  businessName?: string | null;
  loanPurpose?: string | null;
  loanAmount?: number | null;
  monthlyNetIncome?: number | null;
  currentMonthlyDebtService?: number | null;
  currentMonthlyDebtBreakdown?: BorrowerMonthlyDebtBreakdown | null;
  creditScore?: number | null;
  creditScoreKnown?: boolean;
  yearsInBusiness?: number | null;
  businessStartDate?: string | null;
  sbaInterest?: SbaInterest | null;
  termMonths?: number | null;
  interestRatePct?: number | null;
  downPaymentPct?: number | null;
  validatedDscr?: number | null;
  validatedEbitda?: number | null;
  skipped?: boolean;
};

export function mergeBorrowerReadinessInputs(
  base: BorrowerReadinessInput | null | undefined,
  override: BorrowerReadinessInput | null | undefined,
): BorrowerReadinessInput {
  if (!base) return { ...(override ?? {}) };
  if (!override) return { ...base };

  const presentOverrideEntries = Object.entries(override).filter(([, value]) => (
    value !== undefined && value !== null && value !== ''
  ));

  const merged = {
    ...base,
    ...(Object.fromEntries(presentOverrideEntries) as BorrowerReadinessInput),
  };
  // A report belongs to the payment scenario it was calculated for.
  const scenarioChanged = ([
    'loanPurpose', 'loanAmount', 'monthlyNetIncome', 'currentMonthlyDebtService',
    'termMonths', 'interestRatePct', 'downPaymentPct',
  ] as const).some((key) => base[key] != null && base[key] !== merged[key]);
  if (scenarioChanged || override.validatedDscr !== undefined) {
    merged.validatedDscr = override.validatedDscr ?? null;
    merged.validatedEbitda = override.validatedEbitda ?? null;
  }
  return merged;
}

export type BorrowerReadinessResult = {
  score: number;
  band: ReadinessBand;
  label: string;
  shortLabel: string;
  summary: string;
  recommendedAction: ReadinessAction;
  recommendedPathLabel: string;
  dscr: number | null;
  estimatedMonthlyPayment: number;
  totalMonthlyDebtService: number;
  creditBand: CreditBand;
  creditLabel: string;
  confidence: 'low' | 'medium' | 'high';
  completenessPct: number;
  scoreBreakdown: {
    cashFlow: number;
    credit: number;
    timeInBusiness: number;
  };
  strengths: string[];
  concerns: string[];
  nextSteps: string[];
  sbaFitNote: string | null;
};

type PurposeAssumptions = {
  termMonths: number;
  annualRate: number;
  downPaymentPct: number;
  interestOnly: boolean;
};

function finite(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function calculateYearsInBusinessFromStartDate(value: string | null | undefined, referenceDate = new Date()): number | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec((value ?? '').trim());
  if (!match) return null;

  const startYear = Number(match[1]);
  const startMonthIndex = Number(match[2]) - 1;
  const startMonthNumber = startYear * 12 + startMonthIndex;
  const currentMonthNumber = referenceDate.getFullYear() * 12 + referenceDate.getMonth();
  const elapsedMonths = currentMonthNumber - startMonthNumber;
  if (elapsedMonths < 0 || startYear < 1800) return null;

  return Math.round((elapsedMonths / 12) * 10) / 10;
}

export function currentBusinessStartMonth(referenceDate = new Date()): string {
  return `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}`;
}

function normalizePurposeKey(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export type CalculatorLoanPurposeKey = keyof typeof loanPurposes;

export function getCalculatorLoanPurposeKey(loanPurpose: string | null | undefined): CalculatorLoanPurposeKey {
  const normalized = normalizePurposeKey(loanPurpose);
  if (loanPurpose && loanPurpose in loanPurposes) {
    return loanPurpose as CalculatorLoanPurposeKey;
  }

  if (normalized.includes('real estate') || normalized.includes('renovation') || normalized.includes('tenant')) {
    return 'Real Estate Acquisition or Development';
  }
  if (normalized.includes('acquisition') || normalized.includes('buyout') || normalized.includes('franchise')) {
    return 'Business Acquisition';
  }
  if (normalized.includes('line of credit')) {
    return 'Line of Credit';
  }
  if (normalized.includes('refinance') || normalized.includes('consolidation')) {
    return 'Debt Refinance / Consolidation';
  }
  if (normalized.includes('equipment')) {
    return 'Equipment Purchase';
  }
  if (normalized.includes('inventory')) {
    return 'Inventory Purchase';
  }
  if (normalized.includes('expansion')) {
    return 'Business Expansion / New Location';
  }
  if (normalized.includes('bridge')) {
    return 'Bridge Financing';
  }
  return 'Working Capital';
}

export function getPurposeAssumptions(loanPurpose: string | null | undefined): PurposeAssumptions {
  const config = loanPurposes[getCalculatorLoanPurposeKey(loanPurpose)];

  return {
    termMonths: config.defaultTerm,
    annualRate: config.defaultRate,
    downPaymentPct: config.defaultDownPaymentPct ?? 0,
    interestOnly: (config.paymentMode ?? 'amortized') === 'interest_only',
  };
}

export function getCreditBand(score: number | null | undefined): CreditBand {
  if (score == null || !Number.isFinite(score)) return 'unknown';
  if (score >= 740) return 'excellent';
  if (score >= 720) return 'very_good';
  if (score >= 680) return 'good';
  if (score >= 640) return 'fair';
  return 'weak';
}

export function getCreditLabel(score: number | null | undefined): string {
  const band = getCreditBand(score);
  if (band === 'unknown') return 'Not provided';
  if (band === 'excellent') return 'Excellent credit';
  if (band === 'very_good') return 'Very good credit';
  if (band === 'good') return 'Good credit';
  if (band === 'fair') return 'Fair credit';
  return 'Credit needs attention';
}

function scoreDscr(dscr: number | null): number {
  if (dscr == null) return 0;
  if (dscr >= 1.75) return 55;
  if (dscr >= 1.4) return 52;
  if (dscr >= 1.25) return 46;
  if (dscr >= 1.1) return 32;
  if (dscr >= 1) return 22;
  return 0;
}

function scoreCredit(score: number | null): number {
  if (score == null) return 0;
  if (score >= 740) return 35;
  if (score >= 720) return 32;
  if (score >= 680) return 27;
  if (score >= 640) return 18;
  if (score >= 580) return 8;
  return 0;
}

function scoreTimeInBusiness(years: number | null): number {
  if (years == null) return 0;
  if (years >= 3) return 10;
  if (years >= 2) return 8;
  if (years >= 1) return 5;
  return 2;
}

function formatDscr(dscr: number | null): string {
  return dscr == null ? 'an incomplete DSCR estimate' : `${dscr.toFixed(2)}x DSCR`;
}

export function estimateLoanPayment(input: BorrowerReadinessInput) {
  const loanAmount = Math.max(0, finite(input.loanAmount) ?? 0);
  const purposeAssumptions = getPurposeAssumptions(input.loanPurpose);
  const termMonths = Math.max(1, finite(input.termMonths) ?? purposeAssumptions.termMonths);
  const annualRate = clamp((finite(input.interestRatePct) ?? purposeAssumptions.annualRate * 100) / 100, 0, 1);
  const downPaymentPct = clamp((finite(input.downPaymentPct) ?? purposeAssumptions.downPaymentPct * 100) / 100, 0, 0.95);
  const downPaymentAmount = purposeAssumptions.interestOnly ? 0 : Math.min(loanAmount * downPaymentPct, loanAmount);
  const financedAmount = purposeAssumptions.interestOnly ? loanAmount : Math.max(loanAmount - downPaymentAmount, 0);
  const estimatedMonthlyPayment = loanAmount > 0
    ? Math.round(calculateMonthlyLoanPayment(financedAmount, annualRate, termMonths, purposeAssumptions.interestOnly))
    : 0;
  return { termMonths, annualRate, downPaymentPct, downPaymentAmount, financedAmount, estimatedMonthlyPayment, interestOnly: purposeAssumptions.interestOnly };
}

export function calculateBorrowerReadiness(input: BorrowerReadinessInput): BorrowerReadinessResult {
  const loanAmount = Math.max(0, finite(input.loanAmount) ?? 0);
  const monthlyNetIncome = finite(input.monthlyNetIncome);
  const currentMonthlyDebtService = Math.max(0, finite(input.currentMonthlyDebtService) ?? 0);
  const creditScore = input.creditScoreKnown === false ? null : finite(input.creditScore);
  const yearsInBusiness = calculateYearsInBusinessFromStartDate(input.businessStartDate) ?? finite(input.yearsInBusiness);
  const { financedAmount, estimatedMonthlyPayment } = estimateLoanPayment(input);
  const totalMonthlyDebtService = currentMonthlyDebtService + estimatedMonthlyPayment;
  const calculatedDscr = monthlyNetIncome != null && totalMonthlyDebtService > 0
    ? monthlyNetIncome / totalMonthlyDebtService
    : null;
  const validatedDscr = finite(input.validatedDscr);
  const dscr = validatedDscr ?? calculatedDscr;

  const cashFlowScore = scoreDscr(dscr);
  const creditScorePoints = scoreCredit(creditScore);
  const timeScore = scoreTimeInBusiness(yearsInBusiness);
  const score = clamp(Math.round(cashFlowScore + creditScorePoints + timeScore), 0, 100);

  const coreChecks = [
    Boolean(input.loanPurpose),
    loanAmount > 0,
    input.creditScoreKnown === false || creditScore != null,
    yearsInBusiness != null,
    Boolean(input.sbaInterest),
  ];
  const completenessPct = Math.round((coreChecks.filter(Boolean).length / coreChecks.length) * 100);
  const hasCoreRequest = Boolean(input.loanPurpose) && loanAmount > 0;
  const hasCoreCashFlow = hasCoreRequest && (validatedDscr != null || monthlyNetIncome != null);
  const baseConfidence = completenessPct >= 85 && validatedDscr != null
    ? 'high'
    : completenessPct >= 70
      ? 'medium'
      : 'low';
  const confidence = creditScore == null && baseConfidence === 'high' ? 'medium' : baseConfidence;

  const strengths: string[] = [];
  const concerns: string[] = [];
  const nextSteps: string[] = [];

  if (dscr != null && dscr >= 1.4) {
    strengths.push(`Cash flow appears strong at ${dscr.toFixed(2)}x coverage before lender verification.`);
  } else if (dscr != null && dscr >= 1.25) {
    strengths.push(`Cash flow meets the common 1.25x benchmark at ${dscr.toFixed(2)}x.`);
  } else if (dscr != null && dscr >= 1) {
    concerns.push(`Cash flow is below the common 1.25x benchmark at ${dscr.toFixed(2)}x.`);
  } else if (dscr != null) {
    concerns.push(`The modeled payment is not covered by current cash flow at ${dscr.toFixed(2)}x.`);
  } else {
    concerns.push('Cash-flow coverage has not been validated yet, so the free cash-flow review is the next required checkpoint.');
  }

  if (creditScore != null && creditScore >= 720) {
    strengths.push(`A self-reported ${creditScore} credit score may expand lender options and pricing.`);
  } else if (creditScore != null && creditScore >= 680) {
    strengths.push(`A self-reported ${creditScore} credit score is in a range many lenders consider workable.`);
  } else if (creditScore != null && creditScore >= 640) {
    concerns.push(`A self-reported ${creditScore} credit score may limit lender options, though strong cash flow can help.`);
  } else if (creditScore != null) {
    concerns.push(`A self-reported ${creditScore} credit score is likely to make approval difficult without strong compensating factors.`);
  } else {
    concerns.push('Credit is still unknown, so this readiness estimate is incomplete.');
  }

  if (yearsInBusiness != null && yearsInBusiness >= 2) {
    strengths.push(`${yearsInBusiness >= 3 ? 'Established' : 'More than two years of'} operating history helps lender confidence.`);
  } else if (yearsInBusiness != null && yearsInBusiness < 2) {
    concerns.push('Less than two years in business can make traditional lender approval harder.');
  }

  let band: ReadinessBand = 'incomplete';
  if (input.skipped) {
    band = 'ready';
  } else if (!hasCoreRequest) {
    band = 'incomplete';
  } else if (!hasCoreCashFlow) {
    band = 'borderline';
  } else if ((dscr != null && dscr < 1) || (creditScore != null && creditScore < 580) || score < 25) {
    band = 'not_ready';
  } else if (score < 45) {
    band = 'needs_work';
  } else if (score < 65 || creditScore == null || yearsInBusiness == null || (dscr != null && dscr < 1.25) || (creditScore != null && creditScore < 680)) {
    band = 'borderline';
  } else if (score >= 80 && (dscr ?? 0) >= 1.4 && (creditScore ?? 0) >= 680) {
    band = 'strong_ready';
  } else {
    band = 'ready';
  }

  const complexRequest = Boolean(
    input.sbaInterest === 'yes' ||
    (loanAmount >= 500000) ||
    normalizePurposeKey(input.loanPurpose).includes('acquisition') ||
    normalizePurposeKey(input.loanPurpose).includes('real estate') ||
    normalizePurposeKey(input.loanPurpose).includes('buyout') ||
    normalizePurposeKey(input.loanPurpose).includes('franchise'),
  );

  let recommendedAction: ReadinessAction = 'validate_cash_flow';
  if (input.skipped) {
    recommendedAction = complexRequest ? 'loan_brokering' : 'loan_packaging';
  } else if (band === 'not_ready' || band === 'needs_work') {
    recommendedAction = 'repair_structure';
  } else if (band === 'borderline' || band === 'incomplete') {
    recommendedAction = 'validate_cash_flow';
  } else {
    recommendedAction = complexRequest ? 'loan_brokering' : 'loan_packaging';
  }

  if (recommendedAction === 'repair_structure') {
    nextSteps.push('Use the free cash-flow validation to identify whether the problem is loan size, payment structure, existing debt, or unsupported income.');
    nextSteps.push('Do not apply broadly yet. Too many applications can create avoidable credit inquiries and lender friction.');
  } else if (recommendedAction === 'validate_cash_flow') {
    nextSteps.push('Complete the free bank-level cash-flow analysis so the DSCR is based on clearer historical financials.');
    nextSteps.push('Verify the loan amount, debts, credit score, and operating history before paying for packaging or contacting lenders.');
  } else {
    nextSteps.push('Validate the cash-flow inputs, then organize documents and the lender story before outreach.');
    nextSteps.push(complexRequest
      ? 'Because this request is larger or more complex, brokered lender matching may be the better-fit path.'
      : 'Because this request appears straightforward, the guided packaging workspace may be the best-fit path.');
  }

  const labelByBand: Record<ReadinessBand, [string, string, string]> = {
    incomplete: ['Incomplete', 'Tell us more', 'We need a few more details before giving a useful readiness recommendation.'],
    not_ready: ['Not ready yet', 'Not ready yet', `This request does not appear ready to submit based on ${formatDscr(dscr)} and the credit information provided.`],
    needs_work: ['Needs work', 'Needs work', `This request may need structural improvement before lender outreach. The current estimate is ${formatDscr(dscr)}.`],
    borderline: ['Borderline', 'Validate first', 'There may be a path forward, but cash flow or credit is close enough that validation should come before packaging.'],
    ready: ['Looks potentially ready', 'Ready to prepare', 'The request appears credible enough to validate and prepare for lender review. This is not an approval guarantee.'],
    strong_ready: ['Strong starting position', 'Strong position', 'Cash flow and credit both look favorable on a self-reported basis. The next advantage is a clean, consistent lender file.'],
  };

  const missingCashFlowValidation = hasCoreRequest && !hasCoreCashFlow;
  const [label, shortLabel, summary] = input.skipped
    ? [
      'Pre-qualification skipped',
      'Skipped check',
      'You chose to skip guided pre-qualification. Validate cash flow and credit before relying on any packaging or brokering recommendation.',
    ]
    : missingCashFlowValidation
      ? [
        'Ready for cash-flow validation',
        'Validate cash flow',
        'The request details are enough to continue, but repayment cash flow has not been validated yet. Cash-flow verification is required before packaging or lender outreach.',
      ]
      : labelByBand[band];
  const sbaAmountPlausible = financedAmount > 0 && financedAmount <= 5_000_000;
  const sbaFitNote = !sbaAmountPlausible
    ? null
    : input.sbaInterest === 'yes'
      ? 'SBA 7(a) may be worth exploring because it can offer longer terms and flexible uses, but it still requires strong documentation and repayment cash flow.'
      : input.sbaInterest === 'not_sure'
        ? 'Because this request is under the standard $5 million 7(a) maximum, SBA financing may be worth comparing if the purpose fits. Longer terms can lower the monthly payment.'
        : null;

  return {
    score,
    band,
    label,
    shortLabel,
    summary,
    recommendedAction,
    recommendedPathLabel: recommendedAction === 'loan_brokering'
      ? 'Brokered lender outreach'
      : recommendedAction === 'loan_packaging'
        ? 'Guided loan packaging'
        : recommendedAction === 'repair_structure'
          ? 'Fix the structure first'
          : 'Validate cash flow first',
    dscr,
    estimatedMonthlyPayment,
    totalMonthlyDebtService,
    creditBand: getCreditBand(creditScore),
    creditLabel: getCreditLabel(creditScore),
    confidence,
    completenessPct,
    scoreBreakdown: {
      cashFlow: cashFlowScore,
      credit: creditScorePoints,
      timeInBusiness: timeScore,
    },
    strengths,
    concerns,
    nextSteps,
    sbaFitNote,
  };
}
