import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import LoanPackagingDashboardClient from '@/app/loan-packaging/LoanPackagingDashboardClient';
import { headingFont, bodyFont } from '@/app/loan-packaging/fonts';

export const metadata: Metadata = {
  title: 'Interactive Loan Packaging Dashboard Demo',
  description: 'Explore a sample Business Lending Advocate loan packaging workspace, including the loan profile, document checklist, lender cover letter, and secure package delivery flow.',
  alternates: { canonical: '/loan-packaging-demo' },
};

export default function LoanPackagingDemoPage() {
  return (
    <>
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 text-sm sm:px-7">
        <h1 className="font-extrabold text-slate-950">Interactive demo</h1>
        <p className="mr-auto text-xs text-slate-600">Fictional borrower. Changes reset on reload. Uploads and delivery are simulated.</p>
        <a href="/loan-packaging-demo" className="text-xs font-bold text-cyan-900 underline">Reset demo</a>
        <Link href="/loan-packaging" className="rounded-lg bg-[#f5c86a] px-3 py-2 text-xs font-bold text-slate-950">Start my request</Link>
      </div>
      <Suspense fallback={<p className="p-6">Loading sample workspace...</p>}>
        <LoanPackagingDashboardClient demo headingClassName={headingFont.className} bodyClassName={bodyFont.className} />
      </Suspense>
    </>
  );
}
