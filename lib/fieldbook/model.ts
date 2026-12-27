import type { Article } from '../articles';

const sources = {
  loans: ['SBA: Comparing loan programs and offers', 'https://www.sba.gov/loans/'],
  sba: ['SBA: 7(a) purposes and eligibility', 'https://www.sba.gov/loans/7a-loans/'],
  rules: ['SBA: Current lender procedures', 'https://www.sba.gov/document/sop-50-10-lender-development-company-loan-programs/'],
  terms: ['SBA: Program terms and lender requirements', 'https://www.sba.gov/sba-lenders/'],
  property: ['SBA: 504 fixed asset financing', 'https://www.sba.gov/loans/504-loans/'],
  micro: ['SBA: Microloan uses and limits', 'https://www.sba.gov/loans/microloans/'],
  personal: ['SBA: Official Form 413', 'https://www.sba.gov/document/sba-form-413-personal-financial-statement/'],
  borrower: ['SBA: Borrower Information Form 1919', 'https://www.sba.gov/document/sba-form-1919-borrower-information-form/'],
  guarantee: ['SBA: Unconditional guarantee', 'https://www.sba.gov/document/sba-form-148-unconditional-guarantee/'],
  plan: ['SBA: Business plans and financial projections', 'https://www.sba.gov/counseling/plan-your-business/#business-plan'],
  acquisition: ['SBA: Buying a business or franchise', 'https://www.sba.gov/counseling/plan-your-business/#buy-franchise'],
  finance: ['SBA: Managing your finances', 'https://www.sba.gov/counseling/manage-your-business/#manage-your-finances'],
  equipment: ['SBA: Buying assets and equipment', 'https://www.sba.gov/counseling/manage-your-business/#buy-assets-and-equip'],
  records: ['IRS: Business records and supporting evidence', 'https://www.irs.gov/publications/p583'],
  time: ['IRS: Accounting periods and methods', 'https://www.irs.gov/publications/p538'],
  costs: ['IRS: Small business income and costs', 'https://www.irs.gov/publications/p334'],
  assets: ['IRS: Depreciation of business property', 'https://www.irs.gov/publications/p946'],
  wages: ['IRS: Employer tax guide', 'https://www.irs.gov/publications/p15'],
  sale: ['IRS: Asset acquisition statement', 'https://www.irs.gov/forms-pubs/about-form-8594'],
  credit: ['13 CFR 120.150: SBA credit review criteria', 'https://www.law.cornell.edu/cfr/text/13/120.150'],
  franchise: ['16 CFR 436.5: Franchise disclosure items', 'https://www.law.cornell.edu/cfr/text/16/436.5'],
  lien: ['Model UCC 9-310: Financing statements and exceptions', 'https://www.law.cornell.edu/ucc/9/9-310'],
  release: ['Model UCC 9-513: Termination statements', 'https://www.law.cornell.edu/ucc/9/9-513'],
  collateral: ['OCC: Asset-Based Lending handbook (PDF)', 'https://www.occ.gov/publications-and-resources/publications/comptrollers-handbook/files/asset-based-lending/pub-ch-asset-based-lending.pdf'],
  refinance: ['OCC: Commercial refinance risk', 'https://www.occ.gov/news-issuances/bulletins/2024/bulletin-2024-29.html'],
  coverage: ['Bank of America: Debt service coverage ratio', 'https://business.bankofamerica.com/en/resources/debt-service-coverage-ratio-video'],
  liquidity: ['ACCA: Working capital management', 'https://www.accaglobal.com/gb/en/student/exam-support-resources/fundamentals-exams-study-resources/f9/technical-articles/wcm.html'],
} as const;

const tools = {
  cash: ['Test repayment capacity', '/cash-flow-analysis'],
  detailed: ['Explore detailed cash flow analysis', '/comprehensive-cash-flow-analysis'],
  payment: ['Calculate a payment', '/loan-payment-calculator'],
  demo: ['Preview a sample loan package', '/loan-packaging-demo'],
  letter: ['Preview the cover letter', '/loan-packaging-demo?phase=cover-letter'],
  package: ['Compare loan preparation services', '/loan-services'],
  broker: ['Explore lender outreach', '/loan-brokering'],
  sba: ['Read the SBA 7(a) guide', '/sba-7a-loans'],
  set: ['Compare the five templates', '/services/templates-bundle'],
  balance: ['View the balance sheet template', '/services/templates/balance-sheet'],
  income: ['View the income statement template', '/services/templates/income-statement'],
  debt: ['View the business debt summary', '/services/templates/business-debt-summary'],
  individual: ['View the personal debt summary', '/services/templates/personal-debt-summary'],
  personal: ['Explore the Form 413 workflow', '/services/templates/personal-financial-statement'],
} as const;

export interface Study {
  slug: string;
  title: string;
  seo?: string;
  description: string;
  answer: string;
  sections: Article['sections'];
  chart: [[string, number], [string, number], [string, number]];
  note: string;
  banker: string;
  refs: [keyof typeof sources, keyof typeof sources, ...(keyof typeof sources)[]];
  next: [keyof typeof tools, string];
  read: string;
  question?: string;
  worksheet?: Article['worksheet'];
  operation?: '+' | '-';
}

export function series(title: string, topic: string, guide: Article['guide'], studies: Study[]) {
  const slugs = studies.map(study => study.slug);
  const posts = studies.map((item): Article => {
    const [tool, advice] = item.next;
    const [label, href] = tools[tool];
    const [metric, amount] = item.chart[2];
    return {
      slug: item.slug, title: item.title, seoTitle: item.seo ?? item.title, description: item.description,
      date: '2026-12-27', topic, guide, answer: item.answer, sections: item.sections,
      image: `/images/articles/${item.slug}.png`,
      alt: `${item.seo ?? item.title} — ${metric}: ${amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })} in the worked example.`,
      chart: { title: `${item.seo ?? item.title} / example`, rows: item.chart, note: item.note, operation: item.operation },
      sources: item.refs.map(key => sources[key]), banker: item.banker,
      action: ['Your next step', advice, label, href], sbaQuestion: item.question, worksheet: item.worksheet,
      related: [item.read],
    };
  });
  return { path: { title, slugs }, posts };
}
