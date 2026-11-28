import type { MetadataRoute } from 'next';

import { loanGuides } from '@/lib/loanGuides';

const siteUrl = 'https://www.businesslendingadvocate.com';
const lastModified = new Date('2026-03-28T00:00:00.000Z');

const routes: Array<{
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;
  priority: number;
}> = [
  { path: '/', changeFrequency: 'weekly', priority: 1 },
  { path: '/cash-flow-analysis', changeFrequency: 'weekly', priority: 0.95 },
  { path: '/comprehensive-cash-flow-analysis', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/loan-services', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/loan-brokering', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/partner', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/loan-packaging-demo', changeFrequency: 'monthly', priority: 0.78 },
  { path: '/loan-payment-calculator', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/sba-7a-loans', changeFrequency: 'monthly', priority: 0.75 },
  { path: '/services/templates-bundle', changeFrequency: 'monthly', priority: 0.74 },
  { path: '/services/templates/balance-sheet', changeFrequency: 'monthly', priority: 0.68 },
  { path: '/services/templates/income-statement', changeFrequency: 'monthly', priority: 0.68 },
  { path: '/services/templates/business-debt-summary', changeFrequency: 'monthly', priority: 0.68 },
  { path: '/services/templates/personal-debt-summary', changeFrequency: 'monthly', priority: 0.68 },
  { path: '/services/templates/personal-financial-statement', changeFrequency: 'monthly', priority: 0.68 },
  { path: '/loan-guides', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/blog', changeFrequency: 'weekly', priority: 0.65 },
  { path: '/faq', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/privacy-policy', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/terms-of-service', changeFrequency: 'yearly', priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries = routes.map((route) => ({
    url: `${siteUrl}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const guideEntries = loanGuides.map((guide) => ({
    url: `${siteUrl}/loan-guides/${guide.slug}`,
    lastModified,
    changeFrequency: 'monthly' as const,
    priority: 0.72,
  }));

  return [...staticEntries, ...guideEntries];
}
