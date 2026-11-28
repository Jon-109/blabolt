import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Calculator, FileText, Landmark, Newspaper } from 'lucide-react';

const pageUrl = 'https://www.businesslendingadvocate.com/blog';

export const metadata: Metadata = {
  title: 'Business Lending Insights | Loan Readiness, DSCR, Packaging, and SBA Guidance',
  description: 'Practical guidance on DSCR, cash-flow analysis, lender-ready documents, loan packaging, loan brokering, SBA preparation, and small business funding decisions.',
  alternates: { canonical: pageUrl },
  openGraph: {
    title: 'Business Lending Insights',
    description: 'Practical guidance for understanding repayment, preparing lender-ready files, and choosing the right funding path.',
    url: pageUrl,
    type: 'website',
    images: [{ url: '/images/og-preunderwriting-os.png', width: 1200, height: 630, alt: 'Business lending insights and loan readiness resources' }],
  },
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
  return (
    <main className="overflow-hidden bg-[#f7f8f6] text-slate-950">
      <section className="home-dossier-bg relative overflow-hidden bg-[#071824] text-white">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="relative mx-auto max-w-5xl px-4 py-10 text-center sm:px-6 sm:py-12">
          <div className="inline-flex items-center gap-2 border-x-2 border-amber-300 px-3 text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-100 sm:text-xs">
            <Newspaper className="h-4 w-4" />Business lending insights
          </div>
          <h1 className="mx-auto mt-4 max-w-[24ch] text-[1.9rem] font-black leading-[1] tracking-[-0.045em] text-balance sm:text-5xl">
            Practical guidance for getting lender-ready before you apply.
          </h1>
          <p className="mx-auto mt-4 max-w-3xl text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7">
            Clear education on cash flow, DSCR, lender documents, packaging, SBA preparation, and the decisions that shape a stronger financing file.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-800">Featured article</p>
            <h2 className="mt-2 text-2xl font-black tracking-[-0.03em] text-slate-950 sm:text-3xl">Start with the mistakes lenders notice first.</h2>
          </div>
          <Link href="/blog/how-to-make-your-business-loan-ready-5-mistakes" className="inline-flex items-center gap-2 text-sm font-extrabold text-cyan-900 hover:text-cyan-700">
            Read article <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <Link href="/blog/how-to-make-your-business-loan-ready-5-mistakes" className="group mt-5 grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-lg md:grid-cols-[0.34fr_0.66fr]">
          <div className="relative min-h-[260px] bg-slate-100">
            <Image src="/images/business-loan-readiness-cover.png" alt="Business loan readiness guide cover" fill className="object-cover transition duration-300 group-hover:scale-[1.02]" sizes="(min-width: 768px) 34vw, 100vw" />
          </div>
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap gap-2">
              {['Loan readiness', 'DSCR', 'Documents', 'Lender fit'].map((tag) => (
                <span key={tag} className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-extrabold text-cyan-900">{tag}</span>
              ))}
            </div>
            <h3 className="mt-5 max-w-[24ch] text-3xl font-black leading-tight tracking-[-0.035em] text-slate-950 sm:text-4xl">
              How to Make Your Business Loan-Ready: 5 Mistakes That Get Applications Rejected
            </h3>
            <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">
              Most denials are not mysterious. Mixed finances, weak repayment capacity, disorganized documents, poor lender fit, and uncertain numbers make files harder to trust. Learn how to fix the biggest issues before the lender asks.
            </p>
            <span className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-extrabold text-white transition group-hover:bg-cyan-900">
              Read the full guide <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </span>
          </div>
        </Link>
      </section>

      <section className="bg-white py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-800">Resource library</p>
            <h2 className="mt-2 text-2xl font-black tracking-[-0.03em] text-slate-950 sm:text-3xl">Use the guides and tools while the article library grows.</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">The most useful education is already built into the product guides, calculators, templates, and service workflows.</p>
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
            <Link href="/?analysis=bank#loan-readiness-check" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] transition hover:bg-[#ffda88]">Run Free Analysis <ArrowRight className="h-4 w-4" /></Link>
            <Link href="/loan-services" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1]">Explore Loan Services <FileText className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>
    </main>
  );
}
