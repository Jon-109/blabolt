import { normalizeLoanPurpose } from '@/lib/loan-packaging/constants';

type AnyRow = Record<string, unknown>;

export const OPTIONAL_THIRD_YEAR_REQUIREMENT_KEYS = new Set([
  'income_statement_annual_year_3',
  'business_tax_return_year_3',
]);

export const PARTNER_EVIDENCE_OVERFLOW_REQUIREMENT_KEYS = new Set([
  'additional_supporting_documents_4',
  'additional_supporting_documents_5',
  'additional_supporting_documents_6',
  'additional_supporting_documents_7',
  'additional_supporting_documents_8',
  'additional_supporting_documents_9',
  'additional_supporting_documents_10',
]);

export const USE_OF_FUNDS_PURPOSE_TRIGGERS: Array<{
  loanPurpose: string;
  reason: string;
  patterns: RegExp[];
}> = [
  {
    loanPurpose: 'Equipment Purchase',
    reason: 'your use-of-funds breakdown includes equipment, machinery, fixtures, installation, delivery, commercial upfit, tools, technology, or vehicle-related costs',
    patterns: [/\bequipment\b/i, /\bmachinery\b/i, /\bmachine\b/i, /\bfixture/i, /installation/i, /delivery/i, /freight/i, /upfit/i, /\btool/i, /technology/i, /computer/i, /software/i, /\bvehicle\b/i, /\btruck\b/i, /\bvan\b/i, /\bfleet\b/i],
  },
  {
    loanPurpose: 'Inventory Purchase',
    reason: 'your use-of-funds breakdown includes inventory, stock, supplies, materials, supplier, vendor, purchase order, freight, or warehousing costs',
    patterns: [/\binventory\b/i, /\bstock\b/i, /\bsupplies\b/i, /materials/i, /raw materials/i, /supplier/i, /vendor/i, /purchase order/i, /\bpo\b/i, /warehouse/i, /warehousing/i, /merchandise/i, /\bproduct\b/i, /\bgoods\b/i],
  },
  {
    loanPurpose: 'Debt Refinance / Consolidation',
    reason: 'your use-of-funds breakdown includes debt payoff, refinance, consolidation, merchant cash advance, credit card payoff, existing loan payoff, or a prepayment penalty',
    patterns: [/refinanc/i, /consolidat/i, /payoff/i, /pay off/i, /merchant cash advance/i, /\bmca\b/i, /credit card/i, /prepayment/i, /existing loan/i, /old loan/i, /current loan/i, /term loan/i, /note payoff/i, /lender payoff/i],
  },
  {
    loanPurpose: 'Business Acquisition',
    reason: 'your use-of-funds breakdown includes a business purchase, seller note, acquisition, buyout, closing, due diligence, or post-close working capital',
    patterns: [/acquisition/i, /business purchase/i, /buy a business/i, /buying a business/i, /purchase price/i, /seller note/i, /due diligence/i, /post-close/i, /closing cost/i, /goodwill/i, /asset purchase/i],
  },
  {
    loanPurpose: 'Commercial Real Estate Purchase',
    reason: 'your use-of-funds breakdown includes a property purchase, real estate purchase price, building purchase, down payment, title, survey, appraisal, or environmental report',
    patterns: [/real estate purchase/i, /property purchase/i, /building purchase/i, /buy.*property/i, /buy.*building/i, /purchase.*property/i, /purchase.*building/i, /commercial property/i, /commercial building/i, /owner[- ]occupied/i, /down payment/i, /title/i, /survey/i, /appraisal/i, /environmental/i, /phase i/i],
  },
  {
    loanPurpose: 'Commercial Real Estate Refinance',
    reason: 'your use-of-funds breakdown includes a commercial real estate refinance, mortgage payoff, property loan payoff, cash-out, escrow, or debt service reserve',
    patterns: [/commercial real estate refinance/i, /property refinance/i, /real estate refinance/i, /mortgage payoff/i, /property loan payoff/i, /cash-out/i, /cash out/i, /escrow/i, /debt service reserve/i, /dsra/i],
  },
  {
    loanPurpose: 'Business Expansion / New Location',
    reason: 'your use-of-funds breakdown includes expansion, a new location, lease deposit, hiring, training, launch marketing, opening costs, or growth-related costs',
    patterns: [/expansion/i, /expand/i, /growth/i, /new location/i, /second location/i, /additional location/i, /lease deposit/i, /security deposit/i, /hiring/i, /staffing/i, /training/i, /launch marketing/i, /grand opening/i, /opening/i],
  },
  {
    loanPurpose: 'Tenant Improvements / Renovation',
    reason: 'your use-of-funds breakdown includes renovation, tenant improvements, buildout, construction, permits, contractor, architect, furniture, signage, or leasehold improvement costs',
    patterns: [/tenant improvement/i, /\bti\b/i, /renovation/i, /remodel/i, /buildout/i, /build out/i, /construction/i, /leasehold improvement/i, /permit/i, /contractor/i, /architect/i, /furniture/i, /signage/i, /plumbing/i, /electrical/i, /hvac/i],
  },
  {
    loanPurpose: 'Franchise Purchase',
    reason: 'your use-of-funds breakdown includes franchise fees, franchisor costs, franchise training, territory fees, or franchise startup working capital',
    patterns: [/franchise/i, /franchisor/i, /fdd/i, /territory fee/i, /initial fee/i, /royalty/i],
  },
  {
    loanPurpose: 'Bridge Financing',
    reason: 'your use-of-funds breakdown includes bridge funding, a timing gap, temporary liquidity, pending sale, refinance takeout, short-term payoff, or interim financing need',
    patterns: [/bridge/i, /timing gap/i, /temporary liquidity/i, /pending sale/i, /takeout/i, /take out/i, /short-term payoff/i, /interim/i, /short term/i, /short-term/i, /gap financing/i],
  },
  {
    loanPurpose: 'Revolving Line of Credit',
    reason: 'your use-of-funds breakdown includes line-of-credit draws, receivables timing, seasonal operating needs, payroll timing, vendor payments, or revolving working capital needs',
    patterns: [/line of credit/i, /\bloc\b/i, /revolving/i, /draw/i, /receivable/i, /\bar\b/i, /seasonal/i, /payroll timing/i, /vendor payment/i, /cash cycle/i, /borrowing base/i],
  },
  {
    loanPurpose: 'Working Capital',
    reason: 'your use-of-funds breakdown includes working capital, payroll, rent, operating expenses, operating reserve, vendor payments, marketing, or a cash-flow cushion',
    patterns: [/working capital/i, /payroll/i, /rent/i, /operating expense/i, /operating reserve/i, /cash[- ]?flow/i, /cushion/i, /vendor payment/i, /utilities/i, /insurance/i, /marketing/i, /advertising/i, /supplies/i],
  },
];

export interface SecondaryLoanPurposeMatch {
  loanPurpose: string;
  reason: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function getUseOfFundsText(loanRequest: AnyRow | null): string {
  const inputs = asRecord(loanRequest?.cover_letter_inputs);
  const breakdown = Array.isArray(inputs.useOfFundsBreakdown) ? inputs.useOfFundsBreakdown : [];

  return breakdown
    .map((entry) => asRecord(entry).description)
    .filter((description): description is string => typeof description === 'string')
    .join(' ');
}

export function inferSecondaryLoanPurposesFromUseOfFunds(
  loanRequest: AnyRow | null,
  primaryLoanPurpose: string | null | undefined,
): SecondaryLoanPurposeMatch[] {
  const useOfFundsText = getUseOfFundsText(loanRequest);
  const normalizedPrimary = normalizeLoanPurpose(primaryLoanPurpose);

  if (!useOfFundsText.trim()) {
    return [];
  }

  return USE_OF_FUNDS_PURPOSE_TRIGGERS.filter((trigger) => {
    const normalizedTrigger = normalizeLoanPurpose(trigger.loanPurpose);
    return normalizedTrigger && normalizedTrigger !== normalizedPrimary && trigger.patterns.some((pattern) => pattern.test(useOfFundsText));
  }).map((trigger) => ({ loanPurpose: trigger.loanPurpose, reason: trigger.reason }));
}

export function resolveApplicableLoanPurposes(loanRequest: AnyRow | null): Array<string | null> {
  const primaryPurpose = typeof loanRequest?.loan_purpose === 'string' ? loanRequest.loan_purpose : null;
  return [
    primaryPurpose,
    ...inferSecondaryLoanPurposesFromUseOfFunds(loanRequest, primaryPurpose).map((match) => match.loanPurpose),
  ];
}

export function requirementMatchesAnyPurpose(requirementPurpose: unknown, purposes: Array<string | null | undefined>): boolean {
  const normalizedRequirementPurpose = normalizeLoanPurpose(typeof requirementPurpose === 'string' ? requirementPurpose : null);
  if (!normalizedRequirementPurpose) {
    return true;
  }

  return purposes.some((purpose) => normalizeLoanPurpose(purpose) === normalizedRequirementPurpose);
}
