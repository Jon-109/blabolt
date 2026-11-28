import type { Metadata } from 'next';

import LoanBrokeringPageClient from './LoanBrokeringPageClient';

const pageUrl = 'https://www.businesslendingadvocate.com/loan-brokering';

export const metadata: Metadata = {
  title: 'Business Loan Brokering | Lender Matching and Outreach With No Upfront Broker Fee',
  description: 'Build a lender-ready business loan package, then get help with lender matching, outreach, follow-up, and term review. Loan brokering fee is 1% only when financing closes.',
  keywords: [
    'business loan broker',
    'small business loan brokering',
    'lender matching',
    'business loan packaging and brokering',
    'SBA loan broker',
    'commercial loan broker',
  ],
  alternates: { canonical: pageUrl },
  openGraph: {
    siteName: 'Business Lending Advocate',
    title: 'Business Loan Brokering With No Upfront Broker Fee',
    description: 'A lender-ready package plus managed lender matching, outreach, follow-up, and term support. 1% success fee due only at closing.',
    url: pageUrl,
    type: 'website',
    images: [{ url: '/images/og-preunderwriting-os.png', width: 1200, height: 630, alt: 'Business loan brokering and lender outreach' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Business Loan Brokering With No Upfront Broker Fee',
    description: 'Build the lender-ready package and manage outreach through one success-fee process.',
    images: ['/images/og-preunderwriting-os.png'],
  },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Business Loan Brokering',
  url: pageUrl,
  provider: {
    '@type': 'Organization',
    name: 'Business Lending Advocate',
    url: 'https://www.businesslendingadvocate.com',
  },
  serviceType: 'Business loan packaging, lender matching, outreach, and financing process support',
  areaServed: 'United States',
  description: 'Business loan brokering that includes a lender-ready packaging workflow, lender matching, outreach coordination, follow-up support, and term review. No upfront broker fee.',
  offers: {
    '@type': 'Offer',
    price: '1% of funded amount',
    priceCurrency: 'USD',
    description: 'Success fee due only when financing closes through a lender introduced by Business Lending Advocate.',
  },
};

export default function LoanBrokeringPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <LoanBrokeringPageClient />
    </>
  );
}
