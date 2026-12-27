import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Calculator, FileText, Landmark } from 'lucide-react';

import { articles, originalPost, summary, origin } from '@/lib/articles';
import Library from './Library';

const title = 'Business Loan Articles, Examples & Calculators';
const cover = articles[0]?.image ?? originalPost.image;
const description = 'Search plain-English SBA guides, check loan payments and explore worked examples of business financial statements, lender questions and closing costs.';
export const metadata: Metadata = {
  title, description, alternates: { canonical: '/blog' },
  openGraph: { title, description, type: 'website', url: '/blog', images: [cover] },
  twitter: { card: 'summary_large_image', title, description, images: [cover] },
};

const resourcePaths = [
  {
    href: '/loan-guides',
    icon: BookOpenCheck,
    title: 'Loan Guides by Purpose',
    text: 'Choose working capital, equipment, SBA 7(a), commercial real estate, business acquisition, or debt refinance guides based on what you are trying to fund.',
    label: 'Browse loan guides',
  },
  {
    href: '/sba-7a-loans',
    icon: Landmark,
    title: 'SBA 7(a) Loan Guide',
    text: 'Understand eligibility, lender expectations, required documents, maturity rules, use-of-funds logic, and the SBA packaging workflow.',
    label: 'Read the SBA guide',
  },
  {
    href: '/loan-services',
    icon: FileText,
    title: 'Loan Packaging Services',
    text: 'See how guided templates, document organization, cover letters, packaging, and lender outreach turn scattered information into a coherent file.',
    label: 'Explore services',
  },
  {
    href: '/cash-flow-analysis',
    icon: Calculator,
    title: 'Cash-Flow Analysis',
    text: 'Start with repayment capacity. Use the free quick check or complete the deeper bank-level analysis before you decide what payment is realistic.',
    label: 'Run free analysis',
  },
];

export default function BlogPage() {
  const posts = [...articles.map(summary), originalPost];
  const schema = {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, url: `${origin}/blog`,
    mainEntity: { '@type': 'ItemList', numberOfItems: posts.length, itemListElement: posts.map(({slug, title}, i) => ({
      '@type': 'ListItem', position: i + 1, name: title, url: `${origin}/blog/${slug}`,
    })) },
  };
  return (
    <div className="bg-[#f7f8f6] text-slate-950">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
      <Library posts={posts} />
      <section className="bg-white py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-800">Resource library</p>
            <h2 className="mt-2 text-2xl font-black tracking-[-0.03em] text-slate-950 sm:text-3xl">Put the numbers to work.</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">Choose a financing guide, check a payment or start assembling your file.</p>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {resourcePaths.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className="group rounded-2xl border border-slate-200 bg-[#f8faf9] p-5 transition hover:border-cyan-500 hover:bg-cyan-50">
                  <Icon className="h-5 w-5 text-cyan-800" />
                  <h3 className="mt-4 text-base font-extrabold text-slate-950">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{item.text}</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-cyan-900">{item.label}<ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#071824] py-10 text-white sm:py-12">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.1]" />
        <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">From education to action</p>
          <h2 className="mx-auto mt-2 max-w-[24ch] text-3xl font-black leading-[1.04] tracking-[-0.04em] sm:text-4xl">Do not just read about readiness. Measure it.</h2>
          <p className="mx-auto mt-3 max-w-3xl text-sm leading-6 text-slate-300 sm:text-base">Run the free analysis, understand your repayment capacity, then choose the packaging or lender-support path that fits the request.</p>
          <div className="mx-auto mt-6 grid max-w-2xl gap-3 sm:grid-cols-2">
            <Link href="/cash-flow-analysis" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] transition hover:bg-[#ffda88]">Run Free Analysis <ArrowRight className="h-4 w-4" /></Link>
            <Link href="/loan-services" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1]">Explore Loan Services <FileText className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>
    </div>
  );
}
