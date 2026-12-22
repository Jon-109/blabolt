import type { DashboardPayload } from '@/app/loan-packaging/LoanPackagingDashboardClient';
import type { BorrowerReadinessInput } from '@/lib/borrower-readiness';
import { DEFAULT_REQUIREMENT_ROWS, documentRequirementMatchesLoanPurpose } from '@/lib/loan-packaging/constants';

export const sampleRequest = {
  fullName: 'Avery Rivera', firstName: 'Avery', businessName: 'Mesa Verde Equipment Co.', businessAddress: '1200 Example Way', businessLocation: 'Mesa, AZ 85201',
  businessStartDate: '2018-03', yearsInBusiness: 8, employeeCount: 12,
  loanPurpose: 'Equipment Purchase', loanAmount: 350000, creditScoreKnown: true,
  creditScore: 735, sbaInterest: 'yes', monthlyNetIncome: 18000, currentMonthlyDebtService: 6800,
} satisfies BorrowerReadinessInput;

const period = (revenue: number, cogs: number, operatingExpenses: number) => ({
  revenue, cogs, operatingExpenses, nonRecurringIncome: 0, nonRecurringExpenses: 0,
});

export const sampleFinancials = {
  year2024: period(1100000, 420000, 500000),
  year2025: period(1250000, 480000, 554000),
  year2026YTD: { ...period(990000, 378000, 450000), ytdMonth: '09' },
};

export function withSampleProgress(data: DashboardPayload): DashboardPayload {
  const required = data.requirements.filter(row => row.required && row.requirement_key !== 'cover_letter');
  const missing = required.filter(row => !data.documents.some(doc =>
    doc.requirement_key === row.requirement_key && (doc.excluded_from_package || doc.status !== 'not_started')));
  const next = missing[0];
  const completedRequired = required.length - missing.length;
  return { ...data, progress: {
    totalRequired: required.length, completedRequired,
    percentage: Math.round(100 * completedRequired / Math.max(1, required.length)),
    nextRequirement: next ? { requirementKey: next.requirement_key, displayName: next.display_name } : null,
  } };
}

export function sampleDocument(key: string, template: boolean): DashboardPayload['documents'][number] {
  return {
    id: key, requirement_key: key, source: template ? 'template' : 'upload',
    status: template ? 'generated' : 'uploaded', file_path: null, uploaded_at: null,
    metadata: null, excluded_from_package: false, excluded_at: null,
  };
}

export function createSampleDashboard(): DashboardPayload {
  const { businessName, loanPurpose, loanAmount } = sampleRequest;
  const requirements = DEFAULT_REQUIREMENT_ROWS.filter(row => row.is_active && row.service_type === 'loan_packaging'
    && documentRequirementMatchesLoanPurpose(row.loan_purpose, loanPurpose));
  const businessDescription = 'Mobile equipment repair and maintenance for commercial fleets.';
  return withSampleProgress({
    loanRequest: {
      id: 'sample', service_type: 'loan_packaging', status: 'in_progress', business_name: businessName,
      loan_amount: loanAmount, loan_purpose: loanPurpose, annual_revenue: 1250000, years_in_business: 8,
      business_description: businessDescription, cover_letter_status: 'draft',
      cover_letter_inputs: {
        businessDescription, industry: 'Industrial services', businessLocationDetails: 'Mesa, AZ',
        useOfFundsBreakdown: [{ description: 'Two service vehicles', amount: 260000 }, { description: 'Diagnostic equipment', amount: 90000 }],
      },
      cover_letter_content: `${businessName} requests $350,000 to purchase two field service vehicles and diagnostic equipment. The vehicles will allow two additional crews to serve our commercial fleet customers. Existing service contracts and additional repair revenue will support repayment.`,
      package_zip_path: null, package_zip_generated_at: null,
    },
    requirements, documents: requirements.slice(1, 6).map(row => sampleDocument(row.requirement_key, Boolean(row.template_key))),
    sharedProfile: { personalName: 'Avery Rivera', businessName, loanPurpose, loanAmount },
    templateSubmissions: [], legacyTemplateSubmissions: [], templateSharedContext: {},
    loanRequestTemplateContext: {}, cashFlowTemplatePrefill: {}, latestCashFlowAnalysisId: 'sample',
    cashFlowWorkspacePrefill: {
      id: 'sample', loan_purpose: loanPurpose, desired_amount: loanAmount, financials: sampleFinancials,
      debts: {
        entries: [{ category: 'VEHICLE_EQUIPMENT', description: 'Service fleet', monthlyPayment: '6800', originalLoanAmount: '320000', outstandingBalance: '148000' }],
        noDebtCategories: { REAL_ESTATE: true, CREDIT_CARD: true, LINE_OF_CREDIT: true, OTHER: true },
      },
    },
    cashFlowSummary: { id: 'sample', updatedAt: null, years: [{ label: '2025', revenue: 1250000, ebitda: 216000, adjustedEbitda: 216000, netIncome: 216000, debtService: 156444, dscr: 1.38 }] },
    progress: { totalRequired: 0, completedRequired: 0, percentage: 0, nextRequirement: null },
  });
}
