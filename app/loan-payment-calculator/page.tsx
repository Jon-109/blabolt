import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Calculator, CheckCircle2, FileText, LineChart } from 'lucide-react';

import LoanPaymentCalculatorNew from './LoanPaymentCalculatorNew';

const pageUrl = 'https://www.businesslendingadvocate.com/loan-payment-calculator';

export const metadata: Metadata = {
  title: 'Business Loan Payment Calculator | Estimate Monthly Payments and Interest',
  description: 'Estimate business loan monthly payments, total interest, down payment impact, amortization, and interest-only carry before testing repayment capacity with DSCR analysis.',
  alternates: { canonical: pageUrl },
  openGraph: {
    title: 'Business Loan Payment Calculator',
    description: 'Estimate monthly payment, total interest, amortization, and interest-only carry for a proposed business loan.',
    url: pageUrl,
    type: 'website',
    images: [{ url: '/images/og-preunderwriting-os.png', width: 1200, height: 630, alt: 'Business loan payment calculator' }],
  },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Business Loan Payment Calculator',
  url: pageUrl,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Web',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  provider: {
    '@type': 'Organization',
    name: 'Business Lending Advocate',
    url: 'https://www.businesslendingadvocate.com',
  },
  description: 'Free business loan payment calculator for estimating amortized or interest-only monthly payments, total interest, down payment impact, and annual payment schedules.',
};

export default function LoanPaymentCalculatorPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <main className="overflow-hidden bg-[#f7f8f6] text-slate-950">
        <section className="home-dossier-bg relative overflow-hidden bg-[#071824] text-white">
          <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.12]" />
          <div className="relative mx-auto max-w-5xl px-4 py-10 text-center sm:px-6 sm:py-12">
            <div className="inline-flex items-center gap-2 border-x-2 border-amber-300 px-3 text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-100 sm:text-xs">
              <Calculator className="h-4 w-4" />Business loan payment calculator
            </div>
            <h1 className="mx-auto mt-4 max-w-[24ch] text-[1.9rem] font-black leading-[1] tracking-[-0.045em] text-balance sm:text-5xl">
              Estimate the payment before you decide whether the request makes sense.
            </h1>
            <p className="mx-auto mt-4 max-w-3xl text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7">
              Model amortized loans or interest-only lines, compare total interest, and use the estimated payment as an input for a deeper repayment-capacity analysis.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-300" />Free payment estimate</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-300" />Amortized or interest-only</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-300" />Annual schedule included</span>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-[0.34fr_0.66fr] lg:items-start">
            <aside className="space-y-4 lg:sticky lg:top-24">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-xl font-black tracking-[-0.03em] text-slate-950">How to use this estimate</h2>
                <div className="mt-4 space-y-4">
                  {[
                    ['Start with amount, term, and rate', 'Use the structure you expect, then test a conservative rate and a shorter term so the payment is not built on best-case assumptions.'],
                    ['Use down payment when relevant', 'For amortized financing, a down payment reduces the amount financed. Interest-only or line-of-credit scenarios assume the full amount is outstanding.'],
                    ['Review total interest, not just payment', 'A longer term can lower the payment while increasing total interest. The annual schedule makes that tradeoff easier to see.'],
                    ['Test repayment capacity next', 'A payment estimate does not prove the business can afford it. Use the cash-flow analysis to compare the payment with adjusted cash flow and existing debt.'],
                  ].map(([title, text], index) => (
                    <div key={title} className="flex gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0b3345] text-xs font-black text-white">{index + 1}</span>
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-950">{title}</h3>
                        <p className="mt-1 text-sm leading-6 text-slate-600">{text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <h2 className="text-sm font-black uppercase tracking-[0.14em] text-amber-900">Important limitation</h2>
                <p className="mt-2 text-sm leading-6 text-amber-950">
                  This calculator estimates payment mechanics only. It does not include lender fees, taxes, insurance, changing rates, covenants, collateral requirements, or whether the business has enough cash flow to support the debt.
                </p>
              </div>
            </aside>

            <div>
              <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 bg-[#0a2231] px-5 py-4 text-white">
                  <p className="text-sm font-black uppercase tracking-[0.14em] text-cyan-100">Payment model</p>
                  <p className="mt-1 text-xs text-slate-300">Estimate principal, interest, down payment impact, and annual carry.</p>
                </div>
                <div className="p-2 sm:p-5">
                  <LoanPaymentCalculatorNew />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-white py-9 sm:py-11">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-800">Next step</p>
              <h2 className="mt-2 text-2xl font-black tracking-[-0.03em] text-slate-950 sm:text-3xl">A payment estimate is only useful if cash flow can carry it.</h2>
              <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">Once you know the estimated payment, use the free cash-flow workflow to test that payment against business income, existing debt, supported add-backs, and lender-style DSCR logic.</p>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {[
                { href: '/loan-packaging?phase=validate', icon: LineChart, title: 'Run cash-flow analysis', text: 'Test the payment against real repayment capacity and generate lender-style reports.' },
                { href: '/loan-guides', icon: FileText, title: 'Choose the right loan guide', text: 'Understand what lenders focus on for the specific purpose you are funding.' },
                { href: '/loan-packaging', icon: ArrowRight, title: 'Build the lender file', text: 'Move from a rough estimate into a complete package with documents and a lender-facing narrative.' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.href + item.title} href={item.href} className="group rounded-2xl border border-slate-200 bg-[#f8faf9] p-5 transition hover:border-cyan-500 hover:bg-cyan-50">
                    <Icon className="h-5 w-5 text-cyan-800" />
                    <h3 className="mt-4 text-base font-extrabold text-slate-950">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{item.text}</p>
                    <span className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-cyan-900">Continue <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
