export interface LoanPurpose {
  title: string;
  description: string;
  menuSubtitle?: string;
  defaultTerm: number;
  defaultRate: number;
  defaultDownPaymentPct?: number;
  paymentMode?: 'amortized' | 'interest_only';
}

export type LoanPurposeKey = keyof typeof loanPurposes;

export const DSCR_BENCHMARK = 1.25;
export const DSCR_GAUGE_MAX = 1.75;

export const loanPurposes = {
  'Working Capital': {
    title: 'Working Capital',
    description: 'Use this for everyday business costs like payroll, rent, inventory, or short-term cash flow needs.',
    menuSubtitle: 'Payroll, Rent, Inventory, And Everyday Costs',
    defaultTerm: 24,
    defaultRate: 0.08,
    defaultDownPaymentPct: 0,
    paymentMode: 'amortized',
  },
  'Equipment Purchase': {
    title: 'Equipment Purchase',
    description: 'Use this to buy equipment, machines, tools, or other assets your business will use.',
    menuSubtitle: 'Buying Equipment, Machines, Or Tools',
    defaultTerm: 60,
    defaultRate: 0.07,
    defaultDownPaymentPct: 0.1,
    paymentMode: 'amortized',
  },
  'Vehicle Purchase': {
    title: 'Vehicle Purchase',
    description: 'Use this for company cars, trucks, vans, or other business vehicles.',
    menuSubtitle: 'Company Cars, Trucks, Vans, Or Work Vehicles',
    defaultTerm: 60,
    defaultRate: 0.065,
    defaultDownPaymentPct: 0.15,
    paymentMode: 'amortized',
  },
  'Inventory Purchase': {
    title: 'Inventory Purchase',
    description: 'Use this to buy inventory, raw materials, or supplies before you sell them.',
    menuSubtitle: 'Stocking Products, Supplies, Or Materials',
    defaultTerm: 12,
    defaultRate: 0.08,
    defaultDownPaymentPct: 0,
    paymentMode: 'amortized',
  },
  'Real Estate Acquisition or Development': {
    title: 'Real Estate Acquisition Or Development',
    description: 'Use this to buy, build, or improve commercial property for the business.',
    menuSubtitle: 'Buying, Building, Or Improving Business Property',
    defaultTerm: 120,
    defaultRate: 0.06,
    defaultDownPaymentPct: 0.2,
    paymentMode: 'amortized',
  },
  'Business Acquisition': {
    title: 'Business Acquisition',
    description: 'Use this to buy an existing business, buy into one, or acquire a franchise.',
    menuSubtitle: 'Buying An Existing Business Or Franchise',
    defaultTerm: 84,
    defaultRate: 0.075,
    defaultDownPaymentPct: 0.2,
    paymentMode: 'amortized',
  },
  'Unexpected Expenses': {
    title: 'Unexpected Expenses',
    description: 'Use this for emergency costs, surprise repairs, or unplanned business bills.',
    menuSubtitle: 'Emergency Costs, Repairs, Or Surprise Bills',
    defaultTerm: 36,
    defaultRate: 0.09,
    defaultDownPaymentPct: 0,
    paymentMode: 'amortized',
  },
  'Line of Credit': {
    title: 'Line Of Credit',
    description: 'Use this when you want flexible access to funds you can draw as needed.',
    menuSubtitle: 'Flexible Funds You Can Draw As Needed',
    defaultTerm: 12,
    defaultRate: 0.1,
    defaultDownPaymentPct: 0,
    paymentMode: 'interest_only',
  },
  'Debt Refinance / Consolidation': {
    title: 'Debt Refinance / Consolidation',
    description: 'Use this to roll multiple business debts into one new payment.',
    menuSubtitle: 'Rolling Multiple Debts Into One Payment',
    defaultTerm: 60,
    defaultRate: 0.075,
    defaultDownPaymentPct: 0,
    paymentMode: 'amortized',
  },
  'Business Expansion / New Location': {
    title: 'Business Expansion / New Location',
    description: 'Use this when you are growing, opening another location, or adding capacity.',
    menuSubtitle: 'Growing The Business Or Opening Another Location',
    defaultTerm: 84,
    defaultRate: 0.08,
    defaultDownPaymentPct: 0.1,
    paymentMode: 'amortized',
  },
  'Bridge Financing': {
    title: 'Bridge Financing',
    description: 'Use this for short-term funding while you wait on a sale, refinance, or longer-term loan.',
    menuSubtitle: 'Short-Term Funding Until Longer-Term Money Arrives',
    defaultTerm: 12,
    defaultRate: 0.105,
    defaultDownPaymentPct: 0,
    paymentMode: 'interest_only',
  },
  Other: {
    title: 'Other',
    description: 'Use this if your loan purpose does not fit the common options above.',
    menuSubtitle: 'A Different Loan Need Not Listed Above',
    defaultTerm: 60,
    defaultRate: 0.085,
    defaultDownPaymentPct: 0.1,
    paymentMode: 'amortized',
  },
} as const satisfies Record<string, LoanPurpose>;

export type DscrPrimaryAction = 'analysis' | 'packaging';

export interface DscrQuickStatus {
  label: string;
  badgeClassName: string;
  valueClassName: string;
  borderClassName: string;
  panelClassName: string;
  summary: string;
  lenderRead: string;
}

export interface DscrNextStepConfig {
  title: string;
  description: string;
  businessAge: string;
  businessAgeNote: string;
  creditRange: string;
  creditNote: string;
  serviceEyebrow: string;
  serviceTitle: string;
  serviceDescription: string;
  serviceSupportLine: string;
  primaryCtaLabel: string;
  primaryCtaKind: DscrPrimaryAction;
}

export interface DscrCardCopy {
  lenderOutlook: string;
  explanation: string;
  nextSteps: string;
}

export interface DscrReportCopy {
  heading: string;
  rangeLabel: string;
  lead: string;
  lenderPerspective: string;
  bullets: string[];
  bottomLine: string;
  containerClassName: string;
  accentTextClassName: string;
}

export interface DscrBandDefinition {
  id:
    | 'needs-improvement'
    | 'very-tight'
    | 'borderline'
    | 'solid-start'
    | 'strong-position'
    | 'excellent-cushion';
  minInclusive: number;
  maxExclusive?: number;
  quickStatus: DscrQuickStatus;
  nextStep: DscrNextStepConfig;
  card: DscrCardCopy;
  report: DscrReportCopy;
  showExpandedAnalysisUpsell: boolean;
}

export const DSCR_BANDS: readonly DscrBandDefinition[] = [
  {
    id: 'needs-improvement',
    minInclusive: Number.NEGATIVE_INFINITY,
    maxExclusive: 1,
    quickStatus: {
      label: 'Does Not Cover Debt',
      badgeClassName: 'border-rose-200 bg-rose-50 text-rose-700',
      valueClassName: 'text-rose-600',
      borderClassName: 'border-rose-200',
      panelClassName: 'bg-rose-50/70',
      summary:
        'The cash flow entered does not cover the modeled debt payments. This request is not ready to submit as structured.',
      lenderRead:
        'Most lenders would view this as a high-decline-risk file because the business is short before any safety cushion. Credit, collateral, or a good story usually will not overcome a coverage shortfall by themselves.',
    },
    nextStep: {
      title: 'Do Not Apply Yet — Fix The Structure First',
      description:
        'Reduce the financed amount, increase the down payment, lower existing debt, extend the term, or document stronger recurring cash flow before lender outreach.',
      businessAge: 'Lender-specific',
      businessAgeNote: 'Operating history helps, but it does not replace enough cash flow.',
      creditRange: 'No universal minimum',
      creditNote: 'Strong credit may improve pricing, but it usually will not overcome DSCR below 1.00.',
      serviceEyebrow: 'Recommended First Step',
      serviceTitle: 'Find The Constraint Before You Apply',
      serviceDescription:
        'Use the full analysis to see whether the real problem is the loan size, payment structure, existing debt load, or unsupported cash flow.',
      serviceSupportLine: 'Best for avoiding wasted applications and choosing the right fix before lender outreach.',
      primaryCtaLabel: 'Find My Best Fix',
      primaryCtaKind: 'analysis',
    },
    card: {
      lenderOutlook: 'High decline risk as structured.',
      explanation:
        'The business is not showing enough cash flow to cover the modeled debt payments, before any cushion for volatility or lender adjustments.',
      nextSteps:
        'Do not apply yet. Resize or restructure the request, reduce existing debt, or validate documented cash-flow support first.',
    },
    report: {
      heading: 'Below 1.00 (Does Not Cover Debt)',
      rangeLabel: 'Below 1.00',
      lead: 'The business does not generate enough cash flow in this analysis to cover the modeled debt payments.',
      lenderPerspective:
        'This is normally a restructure-first file. Most lenders will not rely on projections, credit, collateral, or character to offset a direct coverage shortfall without strong verifiable support.',
      bullets: [
        'Do not submit this request as structured.',
        'Test a smaller financed amount, larger equity injection, longer term, lower rate, or reduced existing debt.',
        'Document only legitimate recurring cash flow and lender-acceptable add-backs; do not rely on optimistic growth.',
        'If cash flow is negative or already consumed by current debt, stabilize operations before taking on new debt.',
      ],
      bottomLine:
        'Bottom line: fix coverage first. Packaging a below-1.00 file usually makes a weak request look more polished, not more financeable.',
      containerClassName: 'bg-red-50 border-l-4 border-red-400 text-gray-800',
      accentTextClassName: 'text-red-700',
    },
    showExpandedAnalysisUpsell: false,
  },
  {
    id: 'very-tight',
    minInclusive: 1,
    maxExclusive: 1.1,
    quickStatus: {
      label: 'Very Tight',
      badgeClassName: 'border-orange-200 bg-orange-50 text-orange-700',
      valueClassName: 'text-orange-600',
      borderClassName: 'border-orange-200',
      panelClassName: 'bg-orange-50/70',
      summary:
        'The payment is technically covered, but there is almost no cushion. One weak month, expense increase, or lender adjustment could push coverage below 1.00.',
      lenderRead:
        'Many lenders would treat this as too fragile unless the rest of the file is unusually strong. Expect scrutiny of income consistency, existing debt, liquidity, credit, and whether the payment estimate is realistic.',
    },
    nextStep: {
      title: 'Create Cushion Before You Apply',
      description:
        'You are close, but close is not the same as financeable. First test a smaller financed amount, larger down payment, longer term, lower payment, or reduced existing debt.',
      businessAge: 'Lender-specific',
      businessAgeNote: 'A longer track record helps, but the thin cushion remains the main issue.',
      creditRange: 'No universal minimum',
      creditNote: 'Strong credit can help the file, but it does not replace repayment cushion.',
      serviceEyebrow: 'Recommended First Step',
      serviceTitle: 'Build A Safer Structure',
      serviceDescription:
        'Use the full analysis to quantify exactly how much payment reduction or documented cash-flow improvement is needed to reach a stronger range.',
      serviceSupportLine: 'Best for turning an almost-working request into a cleaner lender conversation.',
      primaryCtaLabel: 'Measure The Gap',
      primaryCtaKind: 'analysis',
    },
    card: {
      lenderOutlook: 'Technically covered, but fragile.',
      explanation:
        'The numbers show coverage without meaningful room for normal business volatility or underwriting adjustments.',
      nextSteps:
        'Create more cushion before applying: lower the payment, reduce other debt, increase equity, or validate stronger recurring cash flow.',
    },
    report: {
      heading: '1.00 to 1.09 (Very Tight)',
      rangeLabel: '1.00 - 1.09',
      lead: 'The business covers the modeled debt, but the margin is too thin to treat the request as comfortably financeable.',
      lenderPerspective:
        'A lender may still review the file, but this range often requires strong compensating factors and clean documentation because there is little room for error.',
      bullets: [
        'Do not mistake mathematical coverage for lender readiness.',
        'Use the right-sized amount estimate before applying; even a modest payment reduction can materially improve the file.',
        'Recheck omitted debts, owner compensation needs, cash taxes, capital expenditures, and seasonal swings.',
        'Move forward only if the structure improves or the rest of the file is clearly strong.',
      ],
      bottomLine:
        'Bottom line: workable only after tightening the structure or proving stronger recurring cash flow.',
      containerClassName: 'bg-orange-50 border-l-4 border-orange-400 text-gray-800',
      accentTextClassName: 'text-orange-700',
    },
    showExpandedAnalysisUpsell: true,
  },
  {
    id: 'borderline',
    minInclusive: 1.1,
    maxExclusive: 1.25,
    quickStatus: {
      label: 'Borderline',
      badgeClassName: 'border-amber-200 bg-amber-50 text-amber-700',
      valueClassName: 'text-amber-600',
      borderClassName: 'border-amber-200',
      panelClassName: 'bg-amber-50/70',
      summary:
        'The request may be workable, but it is still below the common 1.25x benchmark. There is some cushion, just not enough for many lenders to call it comfortable.',
      lenderRead:
        'Some lenders may consider this with strong credit, liquidity, collateral, or a compelling use of funds. Others will ask for a smaller amount, better terms, more equity, or cleaner support before moving forward.',
    },
    nextStep: {
      title: 'Tune The Structure Before Lender Outreach',
      description:
        'This is a decision point: quantify the gap to 1.25x, test practical structure changes, then package only if the full file supports the request.',
      businessAge: 'Lender-specific',
      businessAgeNote: 'Stable operating history can help explain the file, especially if cash flow is consistent.',
      creditRange: 'No universal minimum',
      creditNote: 'Credit quality matters more in this range because the coverage cushion alone is not decisive.',
      serviceEyebrow: 'Recommended First Step',
      serviceTitle: 'Close The Benchmark Gap',
      serviceDescription:
        'Measure the exact payment reduction or cash-flow support needed, then decide whether the best move is restructuring, validating, or packaging.',
      serviceSupportLine: 'Best for avoiding a premature application when a modest structural change could improve the outcome.',
      primaryCtaLabel: 'Close My DSCR Gap',
      primaryCtaKind: 'analysis',
    },
    card: {
      lenderOutlook: 'Possible, but below common comfort.',
      explanation:
        'The request is not automatically weak, but many lenders will want more cushion or stronger compensating factors.',
      nextSteps:
        'Quantify the gap to 1.25x, improve the structure if practical, and package only after the full review holds up.',
    },
    report: {
      heading: '1.10 to 1.24 (Borderline)',
      rangeLabel: '1.10 - 1.24',
      lead: 'The business shows some repayment cushion, but coverage remains below the common 1.25x benchmark.',
      lenderPerspective:
        'This is often a judgment-call range. Lender policy, credit, liquidity, collateral, industry risk, documentation quality, and cash-flow consistency can all determine whether the file moves forward.',
      bullets: [
        'Use the benchmark gap before deciding whether to apply.',
        'Test practical structure changes first: amount, term, rate, equity injection, or refinancing expensive existing debt.',
        'Validate add-backs with source documents; unsupported add-backs usually do not survive underwriting.',
        'If the rest of the file is strong, selective lender outreach may be reasonable; otherwise tighten the structure first.',
      ],
      bottomLine:
        'Bottom line: possible, but not a clean green light. Make the structure stronger or the support clearer before broad outreach.',
      containerClassName: 'bg-amber-50 border-l-4 border-amber-400 text-gray-800',
      accentTextClassName: 'text-amber-700',
    },
    showExpandedAnalysisUpsell: true,
  },
  {
    id: 'solid-start',
    minInclusive: 1.25,
    maxExclusive: 1.4,
    quickStatus: {
      label: 'Meets Benchmark',
      badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      valueClassName: 'text-emerald-600',
      borderClassName: 'border-emerald-200',
      panelClassName: 'bg-emerald-50/80',
      summary:
        'The modeled payment meets the common 1.25x benchmark, but the cushion is still moderate. This is a credible starting point, not an approval signal.',
      lenderRead:
        'Many lenders will view this as potentially workable if the cash flow is consistent and verifiable. They will still test credit, liquidity, collateral, debt accuracy, taxes, industry, and the use of funds.',
    },
    nextStep: {
      title: 'Validate The File, Then Package It',
      description:
        'You clear a common benchmark. The next job is proving the inputs, keeping the request disciplined, and presenting the file clearly.',
      businessAge: 'Lender-specific',
      businessAgeNote: 'Consistent operating history makes this coverage level more credible.',
      creditRange: 'No universal minimum',
      creditNote: 'Credit and liquidity can determine lender options even when coverage meets benchmark.',
      serviceEyebrow: 'Recommended Next Step',
      serviceTitle: 'Prepare A Clean Lender File',
      serviceDescription:
        'Organize tax returns, financial statements, debt verification, use of funds, and the cash-flow narrative before approaching lenders.',
      serviceSupportLine: 'Best for borrowers who appear financeable and want the file presented without avoidable inconsistencies.',
      primaryCtaLabel: 'Prepare My Lender File',
      primaryCtaKind: 'packaging',
    },
    card: {
      lenderOutlook: 'Credible starting point.',
      explanation:
        'Coverage meets a common benchmark, but lender comfort still depends on whether the supporting documents tell the same story.',
      nextSteps:
        'Validate the numbers, keep the request disciplined, and package the file cleanly before lender outreach.',
    },
    report: {
      heading: '1.25 to 1.39 (Meets Benchmark)',
      rangeLabel: '1.25 - 1.39',
      lead: 'Coverage meets the common 1.25x benchmark, which makes the request credible enough to prepare for lender review.',
      lenderPerspective:
        'This is not an automatic approval range. It means repayment coverage is no longer the obvious objection, so the quality and consistency of the rest of the file become decisive.',
      bullets: [
        'Move into validation and packaging rather than shopping casually.',
        'Do not increase the request just because the model shows some capacity.',
        'Verify debt balances and payments, cash-flow consistency, liquidity, credit, and use-of-funds support.',
        'Watch declining trends: a 1.25x average can still concern lenders if recent performance is weakening.',
      ],
      bottomLine:
        'Bottom line: credible if verified. Package carefully and keep the request disciplined.',
      containerClassName: 'bg-emerald-50 border-l-4 border-emerald-400 text-gray-800',
      accentTextClassName: 'text-emerald-700',
    },
    showExpandedAnalysisUpsell: true,
  },
  {
    id: 'strong-position',
    minInclusive: 1.4,
    maxExclusive: 1.75,
    quickStatus: {
      label: 'Strong Position',
      badgeClassName: 'border-teal-200 bg-teal-50 text-teal-700',
      valueClassName: 'text-teal-600',
      borderClassName: 'border-teal-200',
      panelClassName: 'bg-teal-50/80',
      summary:
        'The modeled payment has meaningful cushion. Cash flow coverage is a strength in this file, assuming the inputs are complete and verifiable.',
      lenderRead:
        'Many lenders will read this as a stronger repayment position. The next differentiators are documentation quality, credit, liquidity, collateral, industry, loan purpose, and whether the requested structure makes sense.',
    },
    nextStep: {
      title: 'Package The Strength — Do Not Waste It',
      description:
        'Use the strong coverage position to present a clean, consistent file and compare appropriate lenders instead of rushing into the first application.',
      businessAge: 'Lender-specific',
      businessAgeNote: 'Stable operations plus this coverage range can create a more productive lender conversation.',
      creditRange: 'No universal minimum',
      creditNote: 'Better credit may improve pricing and lender choice more than basic eligibility.',
      serviceEyebrow: 'Recommended Next Step',
      serviceTitle: 'Build A Lender-Ready Package',
      serviceDescription:
        'Turn strong coverage into a coherent request with verified financials, clear use of funds, debt support, and a lender-ready narrative.',
      serviceSupportLine: 'Best for borrowers who look strong on paper and want better lender conversations.',
      primaryCtaLabel: 'Package My Strong File',
      primaryCtaKind: 'packaging',
    },
    card: {
      lenderOutlook: 'Strong repayment coverage.',
      explanation:
        'The business shows meaningful room above modeled debt service, assuming expenses and debts are complete.',
      nextSteps:
        'Package the request professionally, verify the inputs, and use the stronger position to compare lender fit and terms.',
    },
    report: {
      heading: '1.40 to 1.74 (Strong Position)',
      rangeLabel: '1.40 - 1.74',
      lead: 'The business shows meaningful repayment cushion, making cash flow a strength in the file.',
      lenderPerspective:
        'Lenders will generally view this as a stronger starting point, but final terms still depend on verification, credit, liquidity, collateral, industry, and the specific loan purpose.',
      bullets: [
        'Package the file before outreach so the strength is easy to verify.',
        'Use the position to compare lender fit, structure, pricing, and covenants rather than accepting the first offer.',
        'Do not overborrow simply because additional capacity appears available.',
        'Recheck unusually strong results for omitted debts, understated expenses, or unsustainable one-time income.',
      ],
      bottomLine:
        'Bottom line: strong coverage. The best use of that strength is a disciplined, well-packaged request.',
      containerClassName: 'bg-teal-50 border-l-4 border-teal-400 text-gray-800',
      accentTextClassName: 'text-teal-700',
    },
    showExpandedAnalysisUpsell: true,
  },
  {
    id: 'excellent-cushion',
    minInclusive: 1.75,
    quickStatus: {
      label: 'Excellent Cushion',
      badgeClassName: 'border-cyan-200 bg-cyan-50 text-cyan-700',
      valueClassName: 'text-cyan-600',
      borderClassName: 'border-cyan-200',
      panelClassName: 'bg-cyan-50/80',
      summary:
        'The modeled payment has a wide cushion. That is a strong repayment signal, but unusually high coverage is also a reason to recheck whether expenses or debts were omitted.',
      lenderRead:
        'If verified, many lenders will view coverage as a major strength. Approval and pricing still depend on credit, liquidity, collateral, industry, documentation, loan purpose, and lender fit.',
    },
    nextStep: {
      title: 'Verify The Inputs, Then Shop From Strength',
      description:
        'Confirm the result is real, then package the file and compare lenders. Strong coverage can improve options, but only if underwriting reaches the same conclusion.',
      businessAge: 'Lender-specific',
      businessAgeNote: 'Operating history still matters, especially if cash flow is volatile or recently changed.',
      creditRange: 'No universal minimum',
      creditNote: 'At this level, credit may affect pricing and lender choice more than basic repayment coverage.',
      serviceEyebrow: 'Recommended Next Step',
      serviceTitle: 'Turn Strong Coverage Into Better Terms',
      serviceDescription:
        'Prepare a verifiable lender file so the strength survives underwriting and can be used to compare structure, pricing, and lender fit.',
      serviceSupportLine: 'Best for borrowers with strong coverage who want a polished file and better lender options.',
      primaryCtaLabel: 'Use My Strong Position',
      primaryCtaKind: 'packaging',
    },
    card: {
      lenderOutlook: 'Excellent repayment cushion.',
      explanation:
        'Coverage appears very strong, but the result should be validated because omitted debts or understated expenses can inflate it.',
      nextSteps:
        'Verify the inputs, package the file, and compare lenders from a position of strength.',
    },
    report: {
      heading: '1.75 And Higher (Excellent Cushion)',
      rangeLabel: '1.75+',
      lead: 'The business shows a wide repayment cushion, which is a strong cash-flow signal if the inputs are complete.',
      lenderPerspective:
        'This level can support confident lender conversations, but lenders will still verify the same calculation and evaluate credit, liquidity, collateral, industry, documentation, and deal structure.',
      bullets: [
        'Recheck the inputs before celebrating: omitted debts, missing expenses, one-time income, or owner compensation needs can inflate coverage.',
        'Package the file cleanly so the strength is easy for a lender to verify.',
        'Use the position to compare lender fit, pricing, structure, and covenants.',
        'Do not treat strong coverage as permission to overborrow or ignore post-close liquidity.',
      ],
      bottomLine:
        'Bottom line: excellent if verified. Validate first, then use the strength to negotiate from a better position.',
      containerClassName: 'bg-cyan-50 border-l-4 border-cyan-400 text-gray-800',
      accentTextClassName: 'text-cyan-700',
    },
    showExpandedAnalysisUpsell: false,
  },
] as const;

export function getDscrBand(value: number): DscrBandDefinition {
  if (!Number.isFinite(value)) {
    return value === Number.POSITIVE_INFINITY ? DSCR_BANDS[DSCR_BANDS.length - 1]! : DSCR_BANDS[0]!;
  }
  return (
    DSCR_BANDS.find((band) => value >= band.minInclusive && (band.maxExclusive === undefined || value < band.maxExclusive)) ??
    DSCR_BANDS[DSCR_BANDS.length - 1]!
  );
}

export function calculateMonthlyLoanPayment(
  principal: number,
  annualRate: number,
  termMonths: number,
  isInterestOnly: boolean = false,
) {
  if (!principal || annualRate < 0) return 0;
  const monthlyRate = annualRate / 12;

  if (isInterestOnly) {
    return principal * monthlyRate;
  }

  if (!termMonths) return 0;
  if (monthlyRate === 0) return principal / termMonths;

  return (principal * monthlyRate * Math.pow(1 + monthlyRate, termMonths)) / (Math.pow(1 + monthlyRate, termMonths) - 1);
}

export function calculatePrincipalFromPaymentCapacity(
  monthlyPaymentCapacity: number,
  annualRate: number,
  termMonths: number,
  isInterestOnly: boolean,
) {
  if (monthlyPaymentCapacity <= 0) return 0;
  const monthlyRate = annualRate / 12;

  if (isInterestOnly) {
    if (monthlyRate <= 0) return 0;
    return monthlyPaymentCapacity / monthlyRate;
  }

  if (termMonths <= 0) return 0;
  if (monthlyRate <= 0) return monthlyPaymentCapacity * termMonths;

  const factor = (Math.pow(1 + monthlyRate, termMonths) - 1) / (monthlyRate * Math.pow(1 + monthlyRate, termMonths));
  return monthlyPaymentCapacity * factor;
}

export interface DscrBenchmarkMath {
  targetDebtServiceAtBenchmark: number;
  debtServiceReductionNeeded: number;
  cashFlowIncreaseNeeded: number;
  cashFlowSurplusAfterDebt: number;
  additionalDebtServiceCapacity: number;
}

export function calculateDscrBenchmarkMath(
  cashFlowAvailableForDebt: number,
  totalDebtService: number,
  benchmark: number = DSCR_BENCHMARK,
): DscrBenchmarkMath {
  const safeCashFlow = Number.isFinite(cashFlowAvailableForDebt) ? cashFlowAvailableForDebt : 0;
  const safeDebtService = Number.isFinite(totalDebtService) ? Math.max(totalDebtService, 0) : 0;
  const safeBenchmark = benchmark > 0 ? benchmark : DSCR_BENCHMARK;
  const targetDebtServiceAtBenchmark = Math.max(safeCashFlow / safeBenchmark, 0);

  return {
    targetDebtServiceAtBenchmark,
    debtServiceReductionNeeded: Math.max(safeDebtService - targetDebtServiceAtBenchmark, 0),
    cashFlowIncreaseNeeded: Math.max((safeDebtService * safeBenchmark) - safeCashFlow, 0),
    cashFlowSurplusAfterDebt: safeCashFlow - safeDebtService,
    additionalDebtServiceCapacity: Math.max(targetDebtServiceAtBenchmark - safeDebtService, 0),
  };
}
