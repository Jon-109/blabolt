import type { Metadata } from 'next';

import HomePageClient from './HomePageClient';

const homePageUrl = 'https://www.businesslendingadvocate.com/';
const homeOgImage = 'https://www.businesslendingadvocate.com/images/og-preunderwriting-os.png';

export const metadata: Metadata = {
  title: 'Business Lending Advocate | Business Loan Readiness Platform',
  description:
    'Turn scattered borrower financials, documents, and loan narratives into lender-ready files with cash-flow analysis, guided templates, packaging, and clear client-file tracking.',
  keywords: [
    'pre-underwriting software',
    'borrower readiness platform',
    'free DSCR calculator',
    'business loan calculator',
    'debt service coverage ratio',
    'business loan packaging',
    'free cash flow analysis',
    'financial spreading software',
    'banker portfolio dashboard',
    'broker borrower portal',
    'SBA Form 413',
    'SBA 7a loan packaging',
    'lender ready financial templates',
    'small business funding',
    'loan readiness',
  ],
  alternates: {
    canonical: homePageUrl,
  },
  category: 'finance',
  openGraph: {
    siteName: 'Business Lending Advocate',
    title: 'Business Loan Readiness Platform for Borrowers and Advisors',
    description:
      'Structure borrower financials, evidence, narratives, and client progress before a deal reaches underwriting.',
    url: homePageUrl,
    type: 'website',
    images: [
      {
        url: homeOgImage,
        width: 1200,
        height: 630,
        alt: 'Business Lending Advocate loan readiness workflow diagram',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Business Loan Readiness Platform for Borrowers and Advisors',
    description:
      'Structure borrower financials, evidence, narratives, and client progress before a deal reaches underwriting.',
    images: [homeOgImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

const homePageSchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${homePageUrl}#organization`,
      name: 'Business Lending Advocate',
      url: homePageUrl,
      logo: 'https://www.businesslendingadvocate.com/images/Logo.png',
      description:
        'Business loan readiness software combining DSCR analysis, guided evidence collection, financial spreading, loan packaging, and clear client-file tracking.',
    },
    {
      '@type': 'WebSite',
      '@id': `${homePageUrl}#website`,
      url: homePageUrl,
      name: 'Business Lending Advocate',
      inLanguage: 'en-US',
      publisher: {
        '@id': `${homePageUrl}#organization`,
      },
    },
    {
      '@type': 'WebPage',
      '@id': `${homePageUrl}#webpage`,
      url: homePageUrl,
      name: 'Business Lending Advocate | Business Loan Readiness Platform',
      description:
        'Analyze repayment strength, structure borrower evidence, create lender-ready documents, and manage borrower readiness across client files.',
      inLanguage: 'en-US',
      isPartOf: {
        '@id': `${homePageUrl}#website`,
      },
      about: {
        '@id': `${homePageUrl}#organization`,
      },
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: [
          {
            '@type': 'Service',
            position: 1,
            name: 'Free DSCR Calculator',
            serviceType: 'Debt service coverage ratio calculator',
            url: 'https://www.businesslendingadvocate.com/cash-flow-analysis',
            description: 'Quick first-pass debt service coverage ratio estimate for business loan readiness.',
          },
          {
            '@type': 'Service',
            position: 2,
            name: 'Free Bank-Level Cash Flow Analysis',
            serviceType: 'Business cash flow analysis',
            url: 'https://www.businesslendingadvocate.com/comprehensive-cash-flow-analysis',
            description: 'Free lender-style cash flow review with historical context, DSCR analysis, debt summary, and downloadable PDF reports.',
          },
          {
            '@type': 'Service',
            position: 3,
            name: 'Loan Packaging Dashboard and Templates',
            serviceType: 'Loan packaging service',
            url: 'https://www.businesslendingadvocate.com/loan-packaging',
            description: 'Guided document preparation, templates, and lender-ready packaging support.',
          },
          {
            '@type': 'Service',
            position: 4,
            name: 'Loan Dashboard',
            serviceType: 'Borrower readiness and client workflow software',
            url: 'https://www.businesslendingadvocate.com/partner',
            description: 'Multi-client borrower readiness, evidence collection, financial spreading, review workflows, and client-file visibility for bankers, brokers, CPAs, and advisors.',
          },
        ],
      },
    },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homePageSchema) }}
      />
      <HomePageClient />
    </>
  );
}
