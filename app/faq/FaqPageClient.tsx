'use client';

import Link from 'next/link';
import { Sora } from 'next/font/google';
import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  BriefcaseBusiness,
  Calculator,
  FileCheck2,
  Handshake,
  Landmark,
  Mail,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  Radar,
  Search,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const headingFont = Sora({ subsets: ['latin'], weight: ['600', '700', '800'], display: 'swap' });

type FaqItem = {
  question: string;
  answer: string;
  cta?: { href: string; label: string };
};

type FaqCategory = {
  name: string;
  description: string;
  icon: LucideIcon;
  faqs: FaqItem[];
};

const categories: FaqCategory[] = [
  {
    name: 'Cash flow and repayment',
    description: 'Understand whether the proposed payment is supportable before you apply.',
    icon: Calculator,
    faqs: [
      {
        question: 'What is DSCR?',
        answer: 'Debt Service Coverage Ratio measures how much cash flow is available for each dollar of required debt payments. In simple terms, a 1.25x DSCR means the business generates about $1.25 of qualifying cash flow for every $1.00 of debt service. Lenders use it as one repayment measure, not as the only approval rule.',
        cta: { href: '/loan-packaging?phase=validate', label: 'Run the free cash-flow analysis' },
      },
      {
        question: 'What is the difference between the quick check and the bank-level analysis?',
        answer: 'The quick DSCR check uses a current snapshot for a directional estimate. The bank-level analysis reviews multiple periods, year-to-date performance, existing debts, supported add-backs, adjusted cash flow, and the proposed payment. It produces a more complete lender-style view and two downloadable reports.',
      },
      {
        question: 'Is the comprehensive cash-flow analysis really free?',
        answer: 'Yes. The guided bank-level workflow and lender-style reports are free. You can complete the analysis without a credit pull. Signing in lets you save the work to your borrower workspace.',
      },
      {
        question: 'Will the analysis affect my credit?',
        answer: 'No. The analysis uses the financial information you enter and does not require a credit pull. A lender will still verify credit and complete its own underwriting later.',
      },
    ],
  },
  {
    name: 'Loan packaging and templates',
    description: 'Learn how the borrower file becomes organized, consistent, and lender-ready.',
    icon: FileCheck2,
    faqs: [
      {
        question: 'What is included in Loan Packaging?',
        answer: 'Loan Packaging includes the guided loan profile, purpose-specific document checklist, all five financial templates, document organization, lender-facing cover-letter workflow, package ZIP export, and secure lender links. It is a one-time $499 service for owners who plan to handle lender outreach themselves.',
        cta: { href: '/loan-packaging?phase=documents', label: 'Preview loan packaging' },
      },
      {
        question: 'Which templates are included?',
        answer: 'The core set includes Balance Sheet, Income Statement, Business Debt Summary, Personal Debt Summary, and SBA Form 413 Personal Financial Statement. Each workflow asks plain-English questions, calculates totals, and generates polished lender-readable output.',
        cta: { href: '/services/templates-bundle', label: 'Compare all five templates' },
      },
      {
        question: 'Can I buy one template without Loan Packaging?',
        answer: 'Yes. Individual templates are $9.99 each. The complete five-template bundle is $29.99. If you purchase Loan Packaging, the guided templates are already included in that workflow.',
      },
      {
        question: 'Why does the cover letter matter?',
        answer: 'The cover letter gives the lender a concise narrative before they inspect the documents. It explains the borrower, amount, purpose, use of funds, repayment source, strengths, risks, and mitigation. BLA turns guided answers into an editable lender-facing draft so the story stays consistent with the package.',
      },
    ],
  },
  {
    name: 'Loan brokering and lender outreach',
    description: 'Understand the success-fee path and what happens after the package is built.',
    icon: Handshake,
    faqs: [
      {
        question: 'How is Loan Brokering different from Loan Packaging?',
        answer: 'Loan Packaging helps you build the file and deliver it yourself. Loan Brokering includes that packaging workflow and adds lender matching, outreach coordination, follow-up management, and term support.',
        cta: { href: '/loan-brokering', label: 'See how brokering works' },
      },
      {
        question: 'What does Loan Brokering cost?',
        answer: 'There is no upfront broker fee and no separate $499 packaging charge on the brokering path. The broker fee is 1% of the funded amount, due only if financing closes through a lender we introduce.',
      },
      {
        question: 'Do you guarantee approval or funding?',
        answer: 'No. No legitimate firm can guarantee approval. We improve organization, clarity, lender fit, and follow-through, but every lender independently evaluates credit, repayment ability, collateral, eligibility, and risk.',
      },
      {
        question: 'Can I still use my current bank?',
        answer: 'Yes. Some borrowers use Loan Packaging to deliver a stronger file to their existing bank. Others use brokering to compare lender fit and then decide whether their current bank or another lender is the better path.',
      },
    ],
  },
  {
    name: 'Loan Dashboard',
    description: 'For bankers, brokers, CPAs, fractional CFOs, consultants, and advisors managing multiple borrowers.',
    icon: Radar,
    faqs: [
      {
        question: 'What is the loan dashboard?',
        answer: 'The loan dashboard is a workspace for managing multiple borrower files. Partners can connect borrower workspaces, track readiness, monitor document requests, review financial extraction, manage loans and maturities, identify evidence gaps, and see package consistency issues across their client base.',
        cta: { href: '/partner', label: 'Explore Loan Dashboard' },
      },
      {
        question: 'Do borrowers pay when a partner invites them?',
        answer: 'No. Borrower workspaces are included as part of the partner relationship. The borrower receives guided inputs, templates, uploads, cash-flow analysis, packaging collaboration, and clear next steps without buying separate access.',
      },
      {
        question: 'What loan dashboard features are included?',
        answer: 'The loan dashboard includes transparent file-readiness scoring, missing-evidence detection, consistency warnings, loan portfolio tracking, action-center notifications, opt-in AI financial extraction review, cover-letter review states, team controls, billing management, and audit history.',
      },
      {
        question: 'How does AI financial extraction work?',
        answer: 'AI extraction is opt-in per client workspace. When enabled, uploaded income-statement and tax-return files can be converted into structured financial periods with confidence metadata. Partners review the extracted inputs, compare them with current values, inspect source documents, and approve or flag the result before relying on it.',
      },
      {
        question: 'What does the loan dashboard cost?',
        answer: 'Partners can start with a 14-day trial and no credit card. After the trial, self-serve plans are Solo Advisor at $149 per month, Professional Team at $399 per month, and Banker/Broker Office at $899 per month. Enterprise volume, white labeling, and bank rollouts are custom.',
      },
    ],
  },
  {
    name: 'SBA and lender requirements',
    description: 'Prepare for common lender questions before the file reaches underwriting.',
    icon: Landmark,
    faqs: [
      {
        question: 'Does SBA lend money directly?',
        answer: 'Usually no. Most SBA 7(a) borrowers apply through an SBA-approved bank, credit union, or other participating lender. SBA provides a guaranty to the lender when program requirements are met.',
        cta: { href: '/sba-7a-loans', label: 'Read the SBA 7(a) guide' },
      },
      {
        question: 'What documents do lenders commonly request?',
        answer: 'Requirements vary by loan purpose, amount, and lender. Common items include business and personal tax returns, year-to-date financial statements, historical financials, business and personal debt schedules, ownership information, bank statements, transaction documents, and a precise use-of-funds explanation.',
      },
      {
        question: 'Do I need perfect credit or full collateral?',
        answer: 'Not always, but weak credit or limited collateral must be understood in context. Lenders evaluate the full risk picture, including cash flow, management, industry, loan purpose, guarantees, collateral, and credit history. A clear package does not erase weakness, but it prevents avoidable confusion.',
      },
      {
        question: 'How long does financing take?',
        answer: 'Timing depends on the lender, product, complexity, documentation quality, and third-party requirements. Conventional or equipment requests can move faster than SBA or real-estate transactions. Complete evidence and fast follow-up usually reduce friction, but no honest timeline is universal.',
      },
    ],
  },
];

function renderAnswer(answer: string) {
  return <p className="text-sm leading-6 text-slate-600">{answer}</p>;
}

export default function FaqPageClient() {
  const [searchTerm, setSearchTerm] = useState('');
  const [openKey, setOpenKey] = useState<string | null>('cash-flow-and-repayment-0');

  const filteredCategories = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return categories;
    return categories
      .map((category) => ({
        ...category,
        faqs: category.faqs.filter((faq) => `${faq.question} ${faq.answer}`.toLowerCase().includes(query)),
      }))
      .filter((category) => category.faqs.length > 0);
  }, [searchTerm]);

  return (
    <main className="overflow-hidden bg-[#f7f8f6] text-slate-950">
      <section className="home-dossier-bg relative overflow-hidden bg-[#071824] text-white">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="relative mx-auto max-w-5xl px-4 py-10 text-center sm:px-6 sm:py-12">
          <div className="inline-flex items-center gap-2 border-x-2 border-amber-300 px-3 text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-100 sm:text-xs">
            <MessageCircle className="h-4 w-4" />Business lending answers
          </div>
          <h1 className={`${headingFont.className} mx-auto mt-4 max-w-[22ch] text-[1.9rem] font-extrabold leading-[1] tracking-[-0.045em] text-balance sm:text-5xl`}>
            Clear answers before you apply, package, or partner.
          </h1>
          <p className="mx-auto mt-4 max-w-3xl text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7">
            Learn how cash-flow analysis, loan packaging, lender outreach, templates, SBA preparation, and the loan dashboard fit together.
          </p>
          <div className="relative mx-auto mt-6 max-w-2xl">
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search DSCR, packaging, brokering, loan dashboard, SBA..."
              className="h-12 w-full rounded-2xl border border-white/15 bg-white/95 py-4 pl-12 pr-4 text-sm font-semibold text-slate-950 shadow-2xl outline-none transition focus:border-amber-300 focus:ring-4 focus:ring-amber-300/20"
            />
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          </div>
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {filteredCategories.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <p className="text-lg font-black text-slate-950">No matching answers found.</p>
              <p className="mt-2 text-sm text-slate-600">Try a broader term such as cash flow, packaging, partner, template, or SBA.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {filteredCategories.map((category) => {
                const Icon = category.icon;
                const categoryKey = category.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                return (
                  <section key={category.name} className="grid gap-4 lg:grid-cols-[0.32fr_0.68fr] lg:items-start">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-24">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b3345] text-white"><Icon className="h-5 w-5" /></span>
                      <h2 className={`${headingFont.className} mt-4 text-2xl font-extrabold tracking-[-0.03em] text-slate-950`}>{category.name}</h2>
                      <p className="mt-2 text-sm leading-6 text-slate-600">{category.description}</p>
                    </div>
                    <div className="space-y-3">
                      {category.faqs.map((faq, index) => {
                        const key = `${categoryKey}-${index}`;
                        const open = openKey === key;
                        return (
                          <article key={faq.question} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                            <button type="button" onClick={() => setOpenKey(open ? null : key)} aria-expanded={open} className="flex w-full items-center justify-between gap-4 p-5 text-left">
                              <span className="text-sm font-extrabold text-slate-950 sm:text-base">{faq.question}</span>
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                                {open ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                              </span>
                            </button>
                            {open ? (
                              <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4">
                                {renderAnswer(faq.answer)}
                                {faq.cta ? (
                                  <Link href={faq.cta.href} className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-cyan-900 transition hover:text-cyan-700">
                                    {faq.cta.label} <ArrowRight className="h-4 w-4" />
                                  </Link>
                                ) : null}
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { title: 'Check repayment first', text: 'Run the free cash-flow analysis before choosing a loan path.', href: '/loan-packaging?phase=validate', label: 'Start analysis', icon: Calculator },
              { title: 'Build the lender file', text: 'Use templates, packaging, or brokering based on how much support you want.', href: '/loan-packaging?phase=deliver', label: 'Compare services', icon: BriefcaseBusiness },
              { title: 'Manage many borrowers', text: 'Use the loan dashboard if you advise or manage multiple client files.', href: '/partner', label: 'Explore Loan Dashboard', icon: Radar },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.title} href={item.href} className="group rounded-2xl border border-slate-200 bg-[#f8faf9] p-5 transition hover:border-cyan-500 hover:bg-cyan-50">
                  <Icon className="h-5 w-5 text-cyan-800" />
                  <h2 className="mt-3 text-base font-extrabold text-slate-950">{item.title}</h2>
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
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Still have questions?</p>
          <h2 className={`${headingFont.className} mx-auto mt-2 max-w-[22ch] text-3xl font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-4xl`}>Talk through the request before you choose a path.</h2>
          <div className="mx-auto mt-6 grid max-w-2xl gap-3 sm:grid-cols-2">
            <a href="mailto:jonathan@businesslendingadvocate.com" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] transition hover:bg-[#ffda88]"><Mail className="h-4 w-4" />Email Our Team</a>
            <a href="tel:210-370-7402" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1]"><Phone className="h-4 w-4" />Call 210-370-7402</a>
          </div>
          <p className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-400"><Banknote className="h-4 w-4" />Educational guidance only. Lenders make independent credit decisions.</p>
        </div>
      </section>
    </main>
  );
}
