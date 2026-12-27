import type { Metadata } from 'next';
import { Suspense } from 'react';

import ComprehensiveCashFlowAnalysisClient from './ComprehensiveCashFlowAnalysisClient';

const pageUrl = 'https://www.businesslendingadvocate.com/comprehensive-cash-flow-analysis';

export const metadata: Metadata = {
  title: 'Free Bank-Level Cash Flow Analysis Workspace',
  robots: { index: false, follow: false },
  description: 'Complete a free multi-period business cash-flow analysis with adjusted cash flow, existing debt review, proposed payment testing, and downloadable lender-style reports.',
  alternates: { canonical: pageUrl },
  openGraph: {
    title: 'Free Bank-Level Cash Flow Analysis',
    description: 'Use the free guided workspace to evaluate repayment capacity before applying for business financing.',
    url: pageUrl,
    type: 'website',
    images: [{ url: '/images/og-preunderwriting-os.png', width: 1200, height: 630, alt: 'Bank-level cash flow analysis workspace' }],
  },
};

export default function ComprehensiveCashFlowAnalysisPage() {
  return <Suspense fallback={<p className="p-6">Loading analysis...</p>}><ComprehensiveCashFlowAnalysisClient /></Suspense>;
}
