import type { Metadata } from 'next';
import { headingFont, bodyFont } from './fonts';
import LoanPackagingEntryClient from './LoanPackagingEntryClient';

export const metadata: Metadata = {
  title: 'Loan Readiness Workspace',
  description: 'Start with free loan readiness, validate cash flow, and build a lender-ready package in one guided workspace.',
  robots: { index: false, follow: false },
};

type LoanPackagingPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LoanPackagingPage({ searchParams }: LoanPackagingPageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const pendingCheckoutSessionId =
    typeof resolvedSearchParams?.session_id === 'string' ? resolvedSearchParams.session_id : null;

  return (
    <LoanPackagingEntryClient
      headingClassName={headingFont.className}
      bodyClassName={bodyFont.className}
      pendingCheckoutSessionId={pendingCheckoutSessionId}
    />
  );
}
