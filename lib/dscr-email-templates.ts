import 'server-only';

import { escapeEmailHtml, getPublicSiteUrl } from '@/lib/email';
import { calculateDscrBenchmarkMath, DSCR_BENCHMARK } from '@/lib/financial/dscr';

export type DscrEmailBand =
  | 'needs-improvement'
  | 'very-tight'
  | 'borderline'
  | 'solid-start'
  | 'strong-position'
  | 'excellent-cushion';

export interface DscrEmailResultData {
  firstName?: string;
  businessName?: string;
  email: string;
  dscr: number;
  dscrBand: DscrEmailBand;
  loanPurpose: string;
  requestedAmount: number;
  monthlyNetIncome: number;
  currentMonthlyDebtService: number;
  proposedMonthlyPayment: number;
  totalMonthlyDebtService: number;
  interestRatePct: number;
  termMonths: number;
  downPaymentPct: number;
  recommendedAction?: 'analysis' | 'packaging';
  marketingConsent: boolean;
  unsubscribeToken: string;
}

type Recommendation = {
  label: string;
  headline: string;
  explanation: string;
  nextStep: string;
  ctaLabel: string;
  ctaPath: string;
  accent: string;
};

const RECOMMENDATIONS: Record<DscrEmailBand, Recommendation> = {
  'needs-improvement': {
    label: 'Does Not Cover Debt',
    headline: 'Do not apply as structured.',
    explanation: 'The cash flow entered does not cover the current and proposed debt payments. That is a direct coverage shortfall, not a packaging problem.',
    nextStep: 'Reduce the financed amount, increase equity, lower existing debt, improve terms, or validate stronger recurring cash flow before lender outreach.',
    ctaLabel: 'Find My Best Fix',
    ctaPath: '/loan-packaging?phase=validate',
    accent: '#dc2626',
  },
  'very-tight': {
    label: 'Very Tight',
    headline: 'The payment is covered, but the cushion is too thin.',
    explanation: 'The result leaves almost no room for a weak month, expense pressure, omitted debt, or a lender adjustment. Technical coverage is not the same as lender readiness.',
    nextStep: 'Create cushion first: test a smaller amount, larger down payment, lower payment, longer term, reduced existing debt, or documented recurring cash-flow support.',
    ctaLabel: 'Measure The Gap',
    ctaPath: '/loan-packaging?phase=validate',
    accent: '#ea580c',
  },
  borderline: {
    label: 'Borderline',
    headline: 'The request is close, but still below the common benchmark.',
    explanation: 'Some lenders may consider this range with strong compensating factors. Others will want more cushion, cleaner documentation, more equity, or a better structure before moving forward.',
    nextStep: 'Quantify the exact gap to 1.25x, improve the structure if practical, then package only if the full file supports the request.',
    ctaLabel: 'Close My DSCR Gap',
    ctaPath: '/loan-packaging?phase=validate',
    accent: '#ca8a04',
  },
  'solid-start': {
    label: 'Meets Benchmark',
    headline: 'The request meets a common coverage benchmark.',
    explanation: 'This is a credible starting point, not an approval. The next question is whether tax returns, financial statements, debt records, credit, liquidity, and the use of funds support the same story.',
    nextStep: 'Validate the inputs and prepare a clean lender file. Do not increase the request just because the model shows limited extra capacity.',
    ctaLabel: 'Prepare My Lender File',
    ctaPath: '/loan-packaging?phase=documents',
    accent: '#059669',
  },
  'strong-position': {
    label: 'Strong Position',
    headline: 'Cash-flow coverage looks strong if the inputs are complete.',
    explanation: 'The modeled payment has meaningful cushion. Approval and terms still depend on verification, credit, liquidity, collateral, industry, loan purpose, and lender fit.',
    nextStep: 'Package the file cleanly and compare appropriate lenders from a stronger position. Do not overborrow simply because capacity appears available.',
    ctaLabel: 'Package My Strong File',
    ctaPath: '/loan-packaging?phase=documents',
    accent: '#047857',
  },
  'excellent-cushion': {
    label: 'Excellent Cushion',
    headline: 'Excellent coverage — verify it before relying on it.',
    explanation: 'A very high DSCR can be a real strength, but it can also signal omitted debts, understated expenses, one-time income, or missing owner-compensation needs.',
    nextStep: 'Recheck the inputs, document the cash flow, then use the strong position to compare lender fit, pricing, structure, and covenants.',
    ctaLabel: 'Use My Strong Position',
    ctaPath: '/loan-packaging?phase=documents',
    accent: '#065f46',
  },
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function buildDscrResultEmail(data: DscrEmailResultData) {
  const recommendation = RECOMMENDATIONS[data.dscrBand];
  const siteUrl = getPublicSiteUrl();
  const ctaUrl = `${siteUrl}${recommendation.ctaPath}`;
  const unsubscribeUrl = `${siteUrl}/email/unsubscribe?token=${encodeURIComponent(data.unsubscribeToken)}`;
  const greeting = data.firstName?.trim() ? `Hi ${escapeEmailHtml(data.firstName.trim())},` : 'Hello,';
  const businessLine = data.businessName?.trim()
    ? `<p style="margin:0 0 18px;color:#475569;">Result prepared for <strong>${escapeEmailHtml(data.businessName.trim())}</strong>.</p>`
    : '';
  const consentFooter = data.marketingConsent
    ? `<p style="margin:8px 0 0;font-size:12px;color:#64748b;">You also asked to receive occasional financing-readiness guidance. You can <a href="${unsubscribeUrl}" style="color:#0f766e;">unsubscribe here</a>.</p>`
    : '<p style="margin:8px 0 0;font-size:12px;color:#64748b;">This transactional email was sent because you requested a copy of your DSCR result.</p>';

  const benchmarkMath = calculateDscrBenchmarkMath(data.monthlyNetIncome, data.totalMonthlyDebtService);
  const monthlyPosition = benchmarkMath.cashFlowSurplusAfterDebt >= 0
    ? `${formatCurrency(benchmarkMath.cashFlowSurplusAfterDebt)} remains each month after the modeled debt payments, before cash taxes, owner distributions, capital expenditures, working-capital needs, or lender adjustments.`
    : `${formatCurrency(Math.abs(benchmarkMath.cashFlowSurplusAfterDebt))} is missing each month before any benchmark cushion or lender adjustments.`;
  const benchmarkGuidance = data.dscr < DSCR_BENCHMARK
    ? `To reach ${DSCR_BENCHMARK.toFixed(2)}x with the current debt load, either reduce monthly debt service by about ${formatCurrency(benchmarkMath.debtServiceReductionNeeded)} or document about ${formatCurrency(benchmarkMath.cashFlowIncreaseNeeded)} more monthly cash flow. These are alternatives, not additive.`
    : `At ${DSCR_BENCHMARK.toFixed(2)}x, the model shows about ${formatCurrency(benchmarkMath.additionalDebtServiceCapacity)} per month of debt-service capacity above the current payments. Treat that as a sizing ceiling, not a recommendation to borrow more.`;

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:680px;margin:0 auto;padding:28px 14px;">
      <div style="background:#071824;color:#fff;border-radius:18px 18px 0 0;padding:26px;">
        <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#a5f3fc;">Business Lending Advocate</p>
        <h1 style="margin:0;font-size:28px;line-height:1.2;">Your DSCR result and recommended next step</h1>
      </div>
      <div style="background:#fff;border-radius:0 0 18px 18px;padding:26px;box-shadow:0 16px 45px rgba(15,23,42,.08);">
        <p style="margin:0 0 14px;font-size:16px;">${greeting}</p>
        ${businessLine}
        <div style="border:1px solid #cbd5e1;border-radius:16px;padding:20px;text-align:center;background:#f8fafc;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#64748b;">Estimated DSCR</p>
          <p style="margin:8px 0 4px;font-size:46px;font-weight:800;color:${recommendation.accent};">${data.dscr.toFixed(2)}x</p>
          <p style="margin:0;font-size:14px;font-weight:700;color:${recommendation.accent};">${recommendation.label}</p>
        </div>
        <h2 style="margin:24px 0 8px;font-size:20px;">${recommendation.headline}</h2>
        <p style="margin:0 0 14px;line-height:1.65;color:#334155;">${recommendation.explanation}</p>
        <p style="margin:0 0 14px;line-height:1.65;color:#334155;"><strong>Recommended next step:</strong> ${recommendation.nextStep}</p>
        <div style="margin:0 0 22px;border-left:4px solid ${recommendation.accent};background:#f8fafc;padding:14px 16px;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#64748b;">Coverage math</p>
          <p style="margin:8px 0 0;line-height:1.55;color:#334155;">${monthlyPosition}</p>
          <p style="margin:8px 0 0;line-height:1.55;color:#334155;"><strong>Benchmark check:</strong> ${benchmarkGuidance}</p>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 22px;font-size:14px;">
          <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#64748b;">Loan purpose</td><td style="padding:9px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${escapeEmailHtml(data.loanPurpose)}</td></tr>
          <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#64748b;">Project / funding need entered</td><td style="padding:9px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${formatCurrency(data.requestedAmount)}</td></tr>
          <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#64748b;">Monthly cash flow before debt</td><td style="padding:9px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${formatCurrency(data.monthlyNetIncome)}</td></tr>
          <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#64748b;">Current monthly debt</td><td style="padding:9px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${formatCurrency(data.currentMonthlyDebtService)}</td></tr>
          <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#64748b;">Estimated proposed payment</td><td style="padding:9px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${formatCurrency(data.proposedMonthlyPayment)}</td></tr>
          <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#64748b;">Down payment assumption</td><td style="padding:9px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${data.downPaymentPct.toFixed(2)}%</td></tr>
          <tr><td style="padding:9px;color:#64748b;">Rate / term assumptions</td><td style="padding:9px;text-align:right;font-weight:700;">${data.interestRatePct.toFixed(2)}% / ${data.termMonths} months</td></tr>
        </table>
        <a href="${ctaUrl}" style="display:block;border-radius:12px;background:#0f172a;color:#fff;text-decoration:none;text-align:center;padding:14px 18px;font-weight:700;">${recommendation.ctaLabel}</a>
        <div style="margin-top:24px;padding-top:18px;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:12px;line-height:1.55;color:#64748b;">This estimate is based only on the information and assumptions entered into the calculator. It is not a loan approval, credit decision, commitment, or substitute for lender underwriting.</p>
          ${consentFooter}
        </div>
      </div>
    </div>
  </body>
</html>`;

  const text = `${greeting}\n\nYour estimated DSCR is ${data.dscr.toFixed(2)}x (${recommendation.label}).\n\n${recommendation.headline}\n${recommendation.explanation}\n\nRecommended next step: ${recommendation.nextStep}\n\nLoan purpose: ${data.loanPurpose}\nProject / funding need entered: ${formatCurrency(data.requestedAmount)}\nMonthly cash flow before debt: ${formatCurrency(data.monthlyNetIncome)}\nCurrent monthly debt: ${formatCurrency(data.currentMonthlyDebtService)}\nEstimated proposed payment: ${formatCurrency(data.proposedMonthlyPayment)}\nCoverage position: ${monthlyPosition}\nBenchmark check: ${benchmarkGuidance}\nDown payment assumption: ${data.downPaymentPct.toFixed(2)}%\nAssumptions: ${data.interestRatePct.toFixed(2)}% / ${data.termMonths} months\n\n${recommendation.ctaLabel}: ${ctaUrl}\n\nThis estimate is not a loan approval, credit decision, or commitment.${data.marketingConsent ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ''}`;

  return {
    subject: `Your DSCR result: ${data.dscr.toFixed(2)}x (${recommendation.label})`,
    html,
    text,
  };
}

export function buildInternalDscrLeadEmail(data: DscrEmailResultData) {
  const recommendation = RECOMMENDATIONS[data.dscrBand];
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><h1>New DSCR result lead</h1><p><strong>${escapeEmailHtml(data.email)}</strong> requested their DSCR result.</p><table style="border-collapse:collapse;"><tr><td style="padding:6px 12px 6px 0;">DSCR</td><td><strong>${data.dscr.toFixed(2)}x: ${recommendation.label}</strong></td></tr><tr><td style="padding:6px 12px 6px 0;">Name</td><td>${escapeEmailHtml(data.firstName || 'Not provided')}</td></tr><tr><td style="padding:6px 12px 6px 0;">Business</td><td>${escapeEmailHtml(data.businessName || 'Not provided')}</td></tr><tr><td style="padding:6px 12px 6px 0;">Purpose</td><td>${escapeEmailHtml(data.loanPurpose)}</td></tr><tr><td style="padding:6px 12px 6px 0;">Requested</td><td>${formatCurrency(data.requestedAmount)}</td></tr><tr><td style="padding:6px 12px 6px 0;">Monthly cash flow</td><td>${formatCurrency(data.monthlyNetIncome)}</td></tr><tr><td style="padding:6px 12px 6px 0;">Total debt service</td><td>${formatCurrency(data.totalMonthlyDebtService)}</td></tr><tr><td style="padding:6px 12px 6px 0;">Marketing consent</td><td>${data.marketingConsent ? 'Yes' : 'No'}</td></tr></table></body></html>`;
  return {
    subject: `DSCR lead ${data.dscr.toFixed(2)}x: ${escapeEmailHtml(data.loanPurpose)}`,
    html,
    text: `New DSCR result lead\nEmail: ${data.email}\nName: ${data.firstName || 'Not provided'}\nBusiness: ${data.businessName || 'Not provided'}\nDSCR: ${data.dscr.toFixed(2)}x (${recommendation.label})\nPurpose: ${data.loanPurpose}\nRequested: ${formatCurrency(data.requestedAmount)}\nMarketing consent: ${data.marketingConsent ? 'Yes' : 'No'}`,
  };
}
