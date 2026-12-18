import type { Metadata } from 'next';

import FaqPageClient from './FaqPageClient';

const pageUrl = 'https://www.businesslendingadvocate.com/faq';

export const metadata: Metadata = {
  title: 'Business Lending FAQ | Cash Flow, Loan Packaging, Brokering, Templates, and Loan Dashboard',
  description: 'Clear answers about DSCR, cash-flow analysis, loan packaging, loan brokering, lender-ready templates, SBA preparation, pricing, and the loan dashboard.',
  alternates: { canonical: pageUrl },
  openGraph: {
    title: 'Business Lending FAQ',
    description: 'Understand cash-flow analysis, loan packaging, lender outreach, templates, SBA preparation, and the loan dashboard before you apply.',
    url: pageUrl,
    type: 'website',
    images: [{ url: '/images/og-preunderwriting-os.png', width: 1200, height: 630, alt: 'Business Lending Advocate FAQ' }],
  },
};

export default function FAQPage() {
  return <FaqPageClient />;
}
