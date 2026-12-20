import type { Metadata } from 'next';
import { Merriweather, Public_Sans } from 'next/font/google';
import LoanPackagingEntryClient from './LoanPackagingEntryClient';

const headingFont = Merriweather({
  subsets: ['latin'],
  weight: ['700', '900'],
  variable: '--font-bla-heading',
});

const bodyFont = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bla-body',
});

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
  const adminClientId =
    typeof resolvedSearchParams?.adminClientId === 'string' ? resolvedSearchParams.adminClientId : null;

  return (
    <LoanPackagingEntryClient
      headingClassName={headingFont.className}
      bodyClassName={bodyFont.className}
      pendingCheckoutSessionId={pendingCheckoutSessionId}
      adminClientId={adminClientId}
    />
  );
}
