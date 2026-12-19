'use client';

import Link from 'next/link';
import { Sora } from 'next/font/google';
import { useState } from 'react';
import {
  ArrowRight,
  Banknote,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileSearch,
  Handshake,
  Landmark,
  LineChart,
  LockKeyhole,
  PenLine,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import ContactFormModal from '@/app/(components)/shared/ContactFormModal';
import LoanPackagingDemo from '@/app/(components)/LoanPackagingDemo';
import LoanServiceReadinessModal from '@/app/(components)/LoanServiceReadinessModal';

const headingFont = Sora({ subsets: ['latin'], weight: ['600', '700', '800'], display: 'swap' });

const managedWork = [
  ['Package foundation', 'The full loan-packaging dashboard, five guided templates, document checklist, cover-letter workflow, and secure package delivery are included.', FileCheck2],
  ['Lender fit', 'We evaluate the request, purpose, size, industry, cash-flow profile, collateral, timing, and geography before deciding which lenders make sense.', FileSearch],
  ['Outreach management', 'Instead of sending the same file everywhere, the package is positioned for selected lenders and follow-up is coordinated through one process.', Send],
  ['Lender questions', 'Document requests, clarification questions, and underwriting follow-up are organized so the borrower is not rebuilding answers in every email thread.', ClipboardCheck],
  ['Term support', 'When lenders engage, we help compare structure, pricing, covenants, collateral, guarantees, conditions, and next steps in plain English.', Handshake],
];

const processSteps = [
  ['Readiness review', 'Confirm the amount, purpose, use of funds, timing, borrower profile, and whether the request is ready for lender attention.'],
  ['Package build', 'Complete financial documents, evidence, the borrower narrative, cover letter, and secure package materials.'],
  ['Lender matching', 'Identify lenders whose credit box, industry appetite, loan size, geography, and structure fit the request.'],
  ['Outreach and follow-up', 'Deliver the package, coordinate lender questions, keep the process moving, and organize additional evidence.'],
  ['Term review and closing support', 'Compare engaged lender feedback, understand conditions, and support the path toward closing.'],
];

const fitItems = [
  ['Strong fit', 'You want help identifying lender fit and managing outreach after the file is organized.'],
  ['Strong fit', 'The request is important enough that random applications and repeated follow-up would cost too much time.'],
  ['Strong fit', 'You want one team connecting the package, lender questions, term details, and closing process.'],
  ['Maybe not yet', 'The business cannot yet show repayment capacity, or the amount and use of funds are still unclear. Start with cash-flow analysis first.'],
];

const faqs = [
  ['Is there really no upfront broker fee?', 'Correct. Loan Brokering includes the packaging workflow without a separate $499 packaging charge. The broker fee is 1% of the funded amount and is due only if financing closes through a lender we introduce.'],
  ['Is the 1% fee added on top of the loan?', 'We include the estimated fee in the requested use of funds so it can generally be paid from closing proceeds. Final treatment depends on lender structure and closing requirements.'],
  ['Do you guarantee funding?', 'No. No legitimate broker can guarantee approval. We improve clarity, lender fit, presentation, and follow-through, but every lender makes its own credit decision.'],
  ['Can I use packaging without brokering?', 'Yes. Loan Packaging is available as a one-time $499 self-directed workflow if you already know which lenders you want to approach.'],
];

function SectionHeading({ eyebrow, title, description, light = false }: { eyebrow: string; title: string; description: string; light?: boolean }) {
  return (
    <div>
      <p className={`text-xs font-black uppercase tracking-[0.2em] ${light ? 'text-amber-300' : 'text-cyan-800'}`}>{eyebrow}</p>
      <h2 className={`${headingFont.className} mt-2 text-2xl font-extrabold leading-[1.08] tracking-[-0.04em] sm:text-3xl lg:text-4xl ${light ? 'text-white' : 'text-slate-950'}`}>{title}</h2>
      <p className={`mt-3 text-sm leading-6 sm:text-base ${light ? 'text-slate-300' : 'text-slate-600'}`}>{description}</p>
    </div>
  );
}

export default function LoanBrokeringPageClient() {
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);

  return (
    <div className="overflow-hidden bg-[#f7f8f6] text-slate-950">
      <section className="home-dossier-bg relative overflow-hidden bg-[#071824] text-white">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="mx-auto max-w-6xl text-center">
            <div className="inline-flex items-center gap-2 border-x-2 border-amber-300 px-3 text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-100 sm:text-xs">
              <Handshake className="h-4 w-4" />Success-fee lender outreach
            </div>
            <h1 className={`${headingFont.className} mx-auto mt-4 max-w-[24ch] text-[1.9rem] font-extrabold leading-[0.98] tracking-[-0.045em] text-balance sm:text-5xl lg:text-[3.45rem]`}>
              A lender-ready package plus managed lender outreach.
            </h1>
            <p className="mx-auto mt-4 max-w-5xl text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7">
              Build the complete financing file, then let Business Lending Advocate help identify lender fit, coordinate outreach, manage follow-up, and support the path toward closing. There is no upfront broker fee.
            </p>
            <div className="mx-auto mt-6 grid max-w-2xl gap-2.5 sm:grid-cols-2">
              <LoanServiceReadinessModal initialIntent="brokering" className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] shadow-[0_16px_35px_-18px_rgba(245,200,106,0.8)] transition hover:-translate-y-0.5 hover:bg-[#ffda88] sm:text-base">
                Start Brokering Review <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </LoanServiceReadinessModal>
              <Link href="/loan-packaging?phase=deliver" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1] sm:text-base">
                Compare Packaging Options <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />Packaging workflow included</span>
              <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />1% due only at closing</span>
              <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />No separate $499 charge</span>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white" aria-label="Brokering capabilities">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-slate-200 px-4 sm:grid-cols-4 sm:divide-y-0 sm:px-6 lg:px-8">
          {[
            ['Package built once', BriefcaseBusiness],
            ['Lender fit evaluated', FileSearch],
            ['Outreach coordinated', Send],
            ['Terms explained', Banknote],
          ].map(([label, icon]) => {
            const Icon = icon as LucideIcon;
            return <div key={label as string} className="flex min-h-16 items-center justify-center gap-2 px-2 py-3 text-center text-[11px] font-bold text-slate-700 sm:text-xs"><Icon className="h-4 w-4 shrink-0 text-cyan-800" />{label as string}</div>;
          })}
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Why brokering exists" title="A good file can still fail when it reaches the wrong lender." description="Lenders have different credit boxes, industry preferences, loan-size targets, collateral expectations, geography, timing, and risk appetite. Brokering connects package quality with distribution judgment." />
          <div className="mt-6 grid gap-3 lg:grid-cols-3">
            {[
              ['Random applications waste momentum', 'Owners often apply to the closest bank or the first online lender instead of the lender most likely to understand the request.', FileSearch],
              ['Follow-up fragments quickly', 'Every lender asks different questions. Without a system, evidence, explanations, and revised numbers scatter across inboxes.', ClipboardCheck],
              ['Terms need translation', 'Rate is only one part of the decision. Structure, covenants, collateral, guarantees, fees, and closing conditions affect the real outcome.', Banknote],
            ].map(([title, text, icon]) => {
              const Icon = icon as LucideIcon;
              return (
                <article key={title as string} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b3345] text-white"><Icon className="h-4 w-4" /></span>
                  <h3 className="mt-4 text-base font-extrabold text-slate-950">{title as string}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{text as string}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="home-ink-panel relative overflow-hidden bg-[#081b28] py-9 text-white sm:py-11">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.08]" />
        <div className="relative mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <SectionHeading light eyebrow="The actual package workflow" title="Brokering starts with the same lender-ready operating file." description="Before outreach begins, the dashboard organizes the loan profile, required documents, guided templates, cash-flow support, and lender-facing cover letter. This product preview shows the borrower-side packaging workflow included in the brokering path." />
          <div className="mt-5"><LoanPackagingDemo compact /></div>
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="What we manage" title="The service continues after the package is built." description="Loan Packaging helps you create the file. Loan Brokering adds the distribution, communication, and decision-support layer around that file." />
          <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-5">
            {managedWork.map(([title, text, icon], index) => {
              const Icon = icon as LucideIcon;
              return (
                <article key={title as string} className="rounded-2xl border border-slate-200 bg-[#f8faf9] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800"><Icon className="h-4 w-4" /></span>
                    <span className="text-xs font-black text-slate-300">{String(index + 1).padStart(2, '0')}</span>
                  </div>
                  <h3 className="mt-4 text-sm font-extrabold text-slate-950">{title as string}</h3>
                  <p className="mt-2 text-xs leading-5 text-slate-600">{text as string}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-[#f3f1ea] py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Process" title="What happens after you start." description="The goal is simple: prepare once, approach appropriate lenders, answer follow-up cleanly, and make the final decision with better context." />
          <div className="mt-6 grid gap-3 lg:grid-cols-5">
            {processSteps.map(([title, text], index) => (
              <article key={title} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0b3345] text-xs font-black text-white">{String(index + 1).padStart(2, '0')}</span>
                <h3 className="mt-4 text-sm font-extrabold text-slate-950">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-slate-600">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
            <div>
              <SectionHeading eyebrow="Pricing" title="No upfront broker fee. The fee is tied to a closed result." description="Loan Brokering includes the packaging workflow and adds lender outreach support. The broker fee is 1% of the funded amount, due only when financing closes through a lender we introduce." />
              <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-800">Loan Brokering</p>
                    <div className="mt-2 flex items-end gap-1"><span className="text-4xl font-black text-emerald-950">1%</span><span className="pb-1 text-sm font-bold text-emerald-800">of funded amount</span></div>
                  </div>
                  <span className="rounded-full bg-emerald-700 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-white">No upfront broker fee</span>
                </div>
                <ul className="mt-4 grid gap-2 text-sm text-emerald-950 sm:grid-cols-2">
                  {['Includes the full packaging workflow', 'No separate $499 packaging charge', 'Fee due only if financing closes', 'Estimated fee included in use of funds'].map((item) => <li key={item} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{item}</li>)}
                </ul>
              </div>
            </div>
            <div className="grid gap-3">
              {fitItems.map(([label, text]) => (
                <div key={text} className={`flex gap-3 rounded-2xl border p-4 ${label === 'Strong fit' ? 'border-cyan-200 bg-cyan-50' : 'border-amber-200 bg-amber-50'}`}>
                  {label === 'Strong fit' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-800" /> : <LineChart className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />}
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">{label}</p>
                    <p className="mt-1 text-sm leading-6 text-slate-700">{text}</p>
                  </div>
                </div>
              ))}
              <div className="rounded-2xl border border-slate-200 bg-[#f8faf9] p-4">
                <p className="flex items-center gap-2 text-sm font-extrabold text-slate-950"><ShieldCheck className="h-4 w-4 text-cyan-800" />Important expectation</p>
                <p className="mt-2 text-sm leading-6 text-slate-600">Brokering improves preparation, lender fit, coordination, and decision clarity. It does not guarantee approval, pricing, timing, or funding.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <SectionHeading eyebrow="Common questions" title="Clear answers before you choose brokering." description="The service is designed to be understandable before you sign anything." />
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {faqs.map(([question, answer]) => (
              <article key={question} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-sm font-extrabold text-slate-950">{question}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{answer}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#071824] py-10 text-white sm:py-12">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.1]" />
        <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Package plus lender outreach</p>
          <h2 className={`${headingFont.className} mx-auto mt-2 max-w-[22ch] text-3xl font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-4xl`}>Stop sending scattered files into the lending void.</h2>
          <p className="mx-auto mt-3 max-w-3xl text-sm leading-6 text-slate-300 sm:text-base">Start with a readiness review, build the file once, and use a managed process to approach lenders with a clearer request.</p>
          <div className="mx-auto mt-6 grid max-w-3xl gap-2.5 sm:grid-cols-3">
            <LoanServiceReadinessModal initialIntent="brokering" className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-4 py-3 text-sm font-extrabold text-[#071824] transition hover:bg-[#ffda88]">Start Brokering <ArrowRight className="h-4 w-4" /></LoanServiceReadinessModal>
            <Link href="/loan-packaging?phase=validate" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-cyan-200/25 bg-cyan-200/[0.09] px-4 py-3 text-sm font-bold text-white transition hover:bg-cyan-200/[0.15]">Check Repayment First <LineChart className="h-4 w-4" /></Link>
            <button type="button" onClick={() => setIsContactModalOpen(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1]">Discuss My Request <Users className="h-4 w-4" /></button>
          </div>
        </div>
      </section>
      <ContactFormModal isOpen={isContactModalOpen} onClose={() => setIsContactModalOpen(false)} source="loan-brokering-inquiry" />
    </div>
  );
}
