import type { Metadata } from 'next';
import { Suspense } from 'react';
import LoanPackagingDashboardClient from '@/app/loan-packaging/LoanPackagingDashboardClient';
import { headingFont, bodyFont } from '@/app/loan-packaging/fonts';

export const metadata: Metadata = {
  title: 'Interactive Loan Packaging Dashboard Demo',
  description: 'Explore a sample Business Lending Advocate loan packaging workspace, including the loan profile, document checklist, lender cover letter, and secure package delivery flow.',
  alternates: { canonical: '/loan-packaging-demo' },
};

export default function LoanPackagingDemoPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading sample workspace...</p>}>
      <LoanPackagingDashboardClient demo headingClassName={headingFont.className} bodyClassName={bodyFont.className} />
    </Suspense>
  );
}
