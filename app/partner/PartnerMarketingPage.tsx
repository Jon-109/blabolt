'use client';

import Link from 'next/link';
import { Sora } from 'next/font/google';
import { useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileSearch,
  Landmark,
  LayoutDashboard,
  LineChart,
  LockKeyhole,
  Radar,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import ContactFormModal from '@/app/(components)/shared/ContactFormModal';
import LoanPackagingDemo from '@/app/(components)/LoanPackagingDemo';
import type { PartnerClientSummary } from '@/lib/server/partner-clients';
import {
  deriveFileReadinessScore,
  deriveLoanPortfolioMetrics,
  type PartnerClientLoan,
} from '@/lib/partner/portfolio-os';
import {
  PARTNER_BILLING_PLANS,
  PARTNER_SELF_SERVE_PLANS,
  PARTNER_TRIAL_DAYS,
} from '@/lib/stripe/partner-billing';
import { PartnerPortfolioDashboard } from './PartnerPortfolioDashboard';

const headingFont = Sora({ subsets: ['latin'], weight: ['600', '700', '800'], display: 'swap' });
const demoNow = new Date('2026-11-27T12:00:00');

const isoDaysAgo = (days: number) => new Date(demoNow.getTime() - days * 86400000).toISOString();
const dateDaysAhead = (days: number) => {
  const date = new Date(demoNow.getTime() + days * 86400000);
  return date.toISOString().slice(0, 10);
};

type ClientSeed = Omit<PartnerClientSummary, 'readiness'> & {
  readinessInput: Parameters<typeof deriveFileReadinessScore>[0];
};

function makeClient(seed: ClientSeed): PartnerClientSummary {
  const { readinessInput, ...client } = seed;
  return {
    ...client,
    readiness: deriveFileReadinessScore(readinessInput, demoNow),
  };
}

function makeLoan(input: Partial<PartnerClientLoan> & Pick<PartnerClientLoan, 'id' | 'clientAccountId'>): PartnerClientLoan {
  return {
    facilityType: 'term_loan',
    status: 'active',
    loanName: null,
    lenderName: null,
    originalAmount: null,
    currentBalance: null,
    interestRate: null,
    paymentAmount: null,
    paymentFrequency: 'monthly',
    openedOn: null,
    maturityDate: null,
    closedOn: null,
    collateral: null,
    guarantors: null,
    covenants: null,
    notes: null,
    externalReference: null,
    ...input,
  };
}

const demoClients: PartnerClientSummary[] = [
  makeClient({
    clientAccountId: 'demo-mesa-verde',
    userId: 'demo-user-mesa',
    email: 'ops@mesaverdeexample.com',
    fullName: 'Jordan Lee',
    businessName: 'Mesa Verde Equipment',
    serviceLevel: 'packaging',
    hasSignedUp: true,
    invitationPending: false,
    workspaceConnected: true,
    dscr: 1.42,
    packageStatus: 'In review',
    packageProgressPct: 86,
    lastActivityAt: isoDaysAgo(1),
    waitingRequestCount: 1,
    submittedRequestCount: 2,
    overdueRequestCount: 0,
    isStale: false,
    nextAction: 'Review submitted insurance evidence',
    missingEvidenceCount: 1,
    missingEvidenceUrgentCount: 0,
    missingEvidenceTop: 'Current business insurance certificate',
    consistencyIssueCount: 0,
    consistencyUrgentCount: 0,
    consistencyTop: null,
    readinessInput: {
      workspaceConnected: true,
      packageProgressPct: 86,
      packageStatus: 'In review',
      dscr: 1.42,
      configuredFinancialPeriods: 4,
      completedFinancialPeriods: 4,
      waitingRequestCount: 1,
      submittedRequestCount: 2,
      overdueRequestCount: 0,
      lastActivityAt: isoDaysAgo(1),
    },
  }),
  makeClient({
    clientAccountId: 'demo-northline-cafe',
    userId: 'demo-user-northline',
    email: 'finance@northlineexample.com',
    fullName: 'Alicia Reyes',
    businessName: 'Northline Cafe Group',
    serviceLevel: 'comprehensive',
    hasSignedUp: true,
    invitationPending: false,
    workspaceConnected: true,
    dscr: 1.08,
    packageStatus: 'In progress',
    packageProgressPct: 57,
    lastActivityAt: isoDaysAgo(3),
    waitingRequestCount: 3,
    submittedRequestCount: 1,
    overdueRequestCount: 1,
    isStale: false,
    nextAction: 'Resolve missing year-to-date financial evidence',
    missingEvidenceCount: 3,
    missingEvidenceUrgentCount: 1,
    missingEvidenceTop: '2026 year-to-date income statement',
    consistencyIssueCount: 2,
    consistencyUrgentCount: 1,
    consistencyTop: 'Requested amount differs from cash-flow analysis',
    readinessInput: {
      workspaceConnected: true,
      packageProgressPct: 57,
      packageStatus: 'In progress',
      dscr: 1.08,
      configuredFinancialPeriods: 4,
      completedFinancialPeriods: 2,
      waitingRequestCount: 3,
      submittedRequestCount: 1,
      overdueRequestCount: 1,
      aiReviewCount: 2,
      consistencyIssueCount: 2,
      consistencyUrgentCount: 1,
      lastActivityAt: isoDaysAgo(3),
    },
  }),
  makeClient({
    clientAccountId: 'demo-harbor-dental',
    userId: 'demo-user-harbor',
    email: 'admin@harbordentalexample.com',
    fullName: 'Morgan Shah',
    businessName: 'Harbor Dental Partners',
    serviceLevel: 'brokering',
    hasSignedUp: true,
    invitationPending: false,
    workspaceConnected: true,
    dscr: 1.31,
    packageStatus: 'Package assembled',
    packageProgressPct: 78,
    lastActivityAt: isoDaysAgo(2),
    waitingRequestCount: 0,
    submittedRequestCount: 1,
    overdueRequestCount: 0,
    isStale: false,
    nextAction: 'Approve extracted 2025 financial period',
    missingEvidenceCount: 0,
    missingEvidenceUrgentCount: 0,
    missingEvidenceTop: null,
    consistencyIssueCount: 1,
    consistencyUrgentCount: 0,
    consistencyTop: 'Debt service does not match active facility schedule',
    readinessInput: {
      workspaceConnected: true,
      packageProgressPct: 78,
      packageStatus: 'Package assembled',
      dscr: 1.31,
      configuredFinancialPeriods: 4,
      completedFinancialPeriods: 3,
      waitingRequestCount: 0,
      submittedRequestCount: 1,
      overdueRequestCount: 0,
      aiReviewCount: 1,
      consistencyIssueCount: 1,
      consistencyUrgentCount: 0,
      lastActivityAt: isoDaysAgo(2),
    },
  }),
  makeClient({
    clientAccountId: 'demo-copperline',
    userId: null,
    email: 'owner@copperlineexample.com',
    fullName: 'Sam Whitaker',
    businessName: 'Copperline Fabrication',
    serviceLevel: 'none',
    hasSignedUp: false,
    invitationPending: true,
    workspaceConnected: false,
    dscr: null,
    packageStatus: null,
    packageProgressPct: null,
    lastActivityAt: null,
    waitingRequestCount: 0,
    submittedRequestCount: 0,
    overdueRequestCount: 0,
    isStale: false,
    nextAction: 'Awaiting secure invitation acceptance',
    missingEvidenceCount: 1,
    missingEvidenceUrgentCount: 1,
    missingEvidenceTop: 'Borrower workspace is not connected',
    consistencyIssueCount: 0,
    consistencyUrgentCount: 0,
    consistencyTop: null,
    readinessInput: {
      workspaceConnected: false,
      invitationPending: true,
      packageProgressPct: null,
      packageStatus: null,
      dscr: null,
      configuredFinancialPeriods: 4,
      completedFinancialPeriods: 0,
      waitingRequestCount: 0,
      submittedRequestCount: 0,
      overdueRequestCount: 0,
      lastActivityAt: null,
    },
  }),
];

const demoLoans: PartnerClientLoan[] = [
  makeLoan({
    id: 'demo-loan-1',
    clientAccountId: 'demo-mesa-verde',
    facilityType: 'equipment',
    status: 'active',
    loanName: 'CNC equipment term loan',
    lenderName: 'Example Community Bank',
    originalAmount: 410000,
    currentBalance: 352000,
    interestRate: 7.25,
    paymentAmount: 4860,
    maturityDate: dateDaysAhead(420),
  }),
  makeLoan({
    id: 'demo-loan-2',
    clientAccountId: 'demo-mesa-verde',
    facilityType: 'line_of_credit',
    status: 'active',
    loanName: 'Operating line',
    lenderName: 'Example Community Bank',
    originalAmount: 150000,
    currentBalance: 88000,
    interestRate: 8.1,
    paymentAmount: 950,
    maturityDate: dateDaysAhead(160),
  }),
  makeLoan({
    id: 'demo-loan-3',
    clientAccountId: 'demo-mesa-verde',
    facilityType: 'sba_7a',
    status: 'application',
    loanName: 'Expansion request',
    lenderName: 'Example lender',
    originalAmount: 525000,
    currentBalance: null,
  }),
  makeLoan({
    id: 'demo-loan-4',
    clientAccountId: 'demo-northline-cafe',
    facilityType: 'term_loan',
    status: 'watch',
    loanName: 'Restaurant buildout loan',
    lenderName: 'Example Bank',
    originalAmount: 210000,
    currentBalance: 174000,
    interestRate: 9.2,
    paymentAmount: 2780,
    maturityDate: dateDaysAhead(138),
  }),
  makeLoan({
    id: 'demo-loan-5',
    clientAccountId: 'demo-harbor-dental',
    facilityType: 'commercial_real_estate',
    status: 'active',
    loanName: 'Owner-occupied office mortgage',
    lenderName: 'Example Credit Union',
    originalAmount: 780000,
    currentBalance: 694000,
    interestRate: 6.8,
    paymentAmount: 5920,
    maturityDate: dateDaysAhead(510),
  }),
  makeLoan({
    id: 'demo-loan-6',
    clientAccountId: 'demo-harbor-dental',
    facilityType: 'equipment',
    status: 'underwriting',
    loanName: 'Operatory equipment request',
    lenderName: 'Example lender',
    originalAmount: 185000,
    currentBalance: null,
  }),
];

const demoLoanMetrics = {
  'demo-mesa-verde': deriveLoanPortfolioMetrics(demoLoans.filter((loan) => loan.clientAccountId === 'demo-mesa-verde'), demoNow),
  'demo-northline-cafe': deriveLoanPortfolioMetrics(demoLoans.filter((loan) => loan.clientAccountId === 'demo-northline-cafe'), demoNow),
  'demo-harbor-dental': deriveLoanPortfolioMetrics(demoLoans.filter((loan) => loan.clientAccountId === 'demo-harbor-dental'), demoNow),
  'demo-copperline': deriveLoanPortfolioMetrics([], demoNow),
};

const demoExtractionReviewCounts = {
  'demo-mesa-verde': 0,
  'demo-northline-cafe': 2,
  'demo-harbor-dental': 1,
  'demo-copperline': 0,
};

const operatingCapabilities: Array<{ title: string; text: string; icon: LucideIcon }> = [
  {
    title: 'Portfolio command center',
    text: 'Sort every borrower by readiness, exposure, DSCR, package progress, evidence gaps, requests, maturity, status, and activity.',
    icon: Radar,
  },
  {
    title: 'Client workspaces',
    text: 'Give each borrower a guided place for cash flow, templates, document uploads, loan packaging, and partner instructions.',
    icon: LayoutDashboard,
  },
  {
    title: 'Document control',
    text: 'Create requests, track waiting, submitted, and overdue evidence, then review source documents without searching email threads.',
    icon: ClipboardCheck,
  },
  {
    title: 'AI extraction review',
    text: 'Opt each workspace into document extraction, then approve or flag structured financial periods with source and reconciliation detail.',
    icon: Sparkles,
  },
  {
    title: 'Package intelligence',
    text: 'Surface missing evidence, cross-document inconsistencies, cover-letter review state, and readiness blockers before lender distribution.',
    icon: FileCheck2,
  },
  {
    title: 'Copilot and action center',
    text: 'Use curated workspace context for client-specific analysis while notifications keep maturities, reviews, and follow-up visible.',
    icon: Bot,
  },
];

const launchUpgrades = [
  ['Transparent readiness score', 'A 0 to 100 file-readiness model combines evidence completeness, financial coverage, workflow health, and engagement.'],
  ['Missing-evidence detection', 'The system identifies required borrower evidence that is absent, stale, or blocking the next financing step.'],
  ['Consistency warnings', 'Use-of-funds, cash-flow, debt-service, cover-letter, and facility data are cross-checked before they create lender confusion.'],
  ['Expandable extraction detail', 'Partners can compare extracted and current financial inputs, review source documents, and reconcile EBITDA or adjusted EBITDA.'],
  ['Loan portfolio records', 'Track active facilities, pipeline requests, balances, rates, payments, maturities, collateral, guarantors, and covenants.'],
  ['Team, billing, and audit controls', 'Seat-based organizations, plan limits, invitation workflows, subscription management, and audit history are built in.'],
];

const partnerSteps = [
  ['Add the borrower', 'Send a secure invitation or connect an existing borrower workspace.'],
  ['Configure the file', 'Choose required templates, cash-flow depth, packaging access, document rules, and AI extraction preferences.'],
  ['Collect evidence', 'The borrower completes guided inputs while requests, uploads, reminders, and status stay visible.'],
  ['Review and resolve', 'Approve extracted financials, resolve conflicts, review the cover letter, and close evidence gaps.'],
  ['Monitor the portfolio', 'Track readiness, exposure, maturities, pipeline, borrower activity, and next actions across every client.'],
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

function PartnerProductPreview() {
  return (
    <div className="mt-8 max-w-full overflow-hidden rounded-[1.5rem] border border-white/15 bg-slate-100 shadow-[0_35px_100px_-45px_rgba(0,0,0,0.85)]">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </div>
        <div className="rounded-lg bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-500">businesslendingadvocate.com/partner</div>
        <span className="hidden rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-emerald-800 sm:inline-flex">Actual product UI</span>
      </div>
      <div className="relative max-h-[680px] overflow-hidden bg-slate-100 p-2 sm:p-4">
        <div aria-hidden="true" className="pointer-events-none select-none">
          <PartnerPortfolioDashboard
            organizationId="demo-organization"
            initialClients={demoClients}
            loanMetricsByClient={demoLoanMetrics}
            extractionReviewCountByClient={demoExtractionReviewCounts}
            initialVisibleColumns={['client', 'readiness', 'exposure', 'dscr', 'package', 'requests', 'maturity', 'status']}
            initialSortKey="readiness"
            initialSortDirection="desc"
          />
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-100 via-slate-100/80 to-transparent" />
      </div>
    </div>
  );
}

export default function PartnerMarketingPage() {
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);

  return (
    <main className="overflow-hidden bg-[#f7f8f6] text-slate-950">
      <section className="home-dossier-bg relative overflow-hidden bg-[#071824] text-white">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid min-w-0 gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <div className="min-w-0 max-w-full">
              <div className="inline-flex items-center gap-2 border-x-2 border-amber-300 px-3 text-[9px] font-bold uppercase tracking-[0.14em] text-cyan-100 sm:text-xs sm:tracking-[0.18em]">
                <Landmark className="h-4 w-4" />December 1 launch · Partner Portfolio OS
              </div>
              <h1 className={`${headingFont.className} mt-4 max-w-[18ch] break-words text-[1.9rem] font-extrabold leading-[0.98] tracking-[-0.045em] text-balance sm:text-5xl lg:text-[3.55rem]`}>
                The operating system for professionals who move borrower files.
              </h1>
              <p className="mt-4 max-w-full text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7">
                Bankers, brokers, CPAs, fractional CFOs, and advisors can connect borrower workspaces, collect evidence, review financial extraction, resolve package issues, and monitor an entire client portfolio before a deal reaches underwriting.
              </p>
              <div className="mt-6 grid w-full max-w-2xl gap-2.5 sm:grid-cols-2">
                <Link href="/login?redirectTo=%2Fpartner" className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] shadow-[0_16px_35px_-18px_rgba(245,200,106,0.8)] transition hover:-translate-y-0.5 hover:bg-[#ffda88] sm:text-base">
                  Start {PARTNER_TRIAL_DAYS}-Day Partner Trial <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </Link>
                <a href="#partner-product" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1] sm:text-base">
                  See the Workspace <ArrowRight className="h-4 w-4" />
                </a>
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-300 sm:text-sm">
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />No credit card to start</span>
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />Borrower workspaces included</span>
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />AI extraction is opt-in</span>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:justify-end">
              {[
                ['Readiness', '0-100 file scoring', LineChart],
                ['Evidence', 'Gap detection + requests', FileSearch],
                ['Portfolio', 'Loans, maturity, pipeline', Radar],
              ].map(([label, text, icon]) => {
                const Icon = icon as LucideIcon;
                return (
                  <div key={label as string} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur">
                    <Icon className="h-5 w-5 text-amber-300" />
                    <p className="mt-3 text-sm font-black text-white">{label as string}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-300">{text as string}</p>
                  </div>
                );
              })}
            </div>
          </div>
          <div id="partner-product" className="scroll-mt-24">
            <PartnerProductPreview />
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-slate-400">Product preview uses demo data inside the real Partner Portfolio OS interface.</p>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white" aria-label="Partner operating capabilities">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-slate-200 px-4 sm:grid-cols-4 sm:divide-y-0 sm:px-6 lg:px-8">
          {[
            ['Portfolio command center', Radar],
            ['Guided borrower workspaces', LayoutDashboard],
            ['Evidence + financial intelligence', FileCheck2],
            ['Team, audit, and billing controls', ShieldCheck],
          ].map(([label, icon]) => {
            const Icon = icon as LucideIcon;
            return <div key={label as string} className="flex min-h-16 items-center justify-center gap-2 px-2 py-3 text-center text-[11px] font-bold text-slate-700 sm:text-xs"><Icon className="h-4 w-4 shrink-0 text-cyan-800" />{label as string}</div>;
          })}
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="What the workspace does" title="One operating layer across the borrower relationship." description="The Partner Portal is not a static CRM. It coordinates borrower inputs, evidence, financial review, loan-package readiness, and portfolio monitoring in one system." />
          <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {operatingCapabilities.map((capability) => {
              const Icon = capability.icon;
              return (
                <article key={capability.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.5)]">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b3345] text-white"><Icon className="h-4 w-4" /></span>
                  <h3 className="mt-4 text-base font-extrabold text-slate-950">{capability.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{capability.text}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="home-ink-panel relative overflow-hidden bg-[#081b28] py-9 text-white sm:py-11">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.08]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading light eyebrow="New for December 1" title="The launch upgrades turn client management into file intelligence." description="These are live product capabilities, not roadmap concepts. They help partners see what is missing, what conflicts, what needs review, and which borrower file is closest to lender-ready." />
          <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {launchUpgrades.map(([title, text]) => (
              <article key={title} className="rounded-2xl border border-white/10 bg-white/[0.055] p-4">
                <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                <h3 className="mt-3 text-base font-extrabold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="px-1 sm:px-0">
            <SectionHeading eyebrow="Borrower-side execution" title="Your clients see a guided workspace, not another confusing portal." description="Borrowers get clear next steps, guided templates, document upload paths, cash-flow analysis, and package assembly. Partners can preview the borrower experience and control what each workspace requires." />
          </div>
          <div className="mt-5"><LoanPackagingDemo compact /></div>
        </div>
      </section>

      <section className="bg-[#f3f1ea] py-9 sm:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="How it operates" title="From client invitation to portfolio visibility in five steps." description="The system is designed for high-frequency advisors who need repeatable execution across many borrower files." />
          <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-5">
            {partnerSteps.map(([title, text], index) => (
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
          <div className="grid gap-6 lg:grid-cols-[0.72fr_1.28fr] lg:items-start">
            <div>
              <SectionHeading eyebrow="Plans and launch access" title="Start with a trial, then choose the workspace size that fits your book." description={`Every plan includes borrower workspaces, portfolio visibility, document requests, action-center notifications, team controls, audit history, and the December file-intelligence upgrades. The trial lasts ${PARTNER_TRIAL_DAYS} days and does not require a credit card.`} />
              <div className="mt-5 rounded-2xl border border-cyan-200 bg-cyan-50 p-4">
                <p className="flex items-center gap-2 text-sm font-extrabold text-cyan-950"><LockKeyhole className="h-4 w-4" />AI extraction is controlled per client workspace.</p>
                <p className="mt-2 text-sm leading-6 text-cyan-900">It is available only when the partner enables it for that client. Uploaded financial documents are processed for structured extraction with review states and source-document traceability.</p>
              </div>
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {PARTNER_SELF_SERVE_PLANS.map((planCode) => {
                const plan = PARTNER_BILLING_PLANS[planCode];
                const featured = planCode === 'team';
                return (
                  <article key={plan.code} className={`relative flex flex-col rounded-2xl border p-5 shadow-sm ${featured ? 'border-cyan-500 bg-cyan-50/70' : 'border-slate-200 bg-[#f8faf9]'}`}>
                    {featured ? <span className="absolute right-4 top-4 rounded-full bg-cyan-700 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-white">Most team value</span> : null}
                    <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-800">{plan.name}</p>
                    <div className="mt-3 flex items-end gap-1"><span className="text-3xl font-black text-slate-950">${plan.monthlyPriceUsd}</span><span className="pb-1 text-sm font-semibold text-slate-500">/mo</span></div>
                    <p className="mt-3 text-sm leading-6 text-slate-600">{plan.description}</p>
                    <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
                      <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{plan.seats} team seat{plan.seats === 1 ? '' : 's'}</li>
                      <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Up to {plan.activeClientLimit} active borrower workspaces</li>
                      <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Full portfolio, evidence, packaging, and review workflow</li>
                    </ul>
                    <Link href="/login?redirectTo=%2Fpartner" className={`mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-extrabold transition ${featured ? 'bg-[#0b3345] text-white hover:bg-[#0d4056]' : 'border border-slate-300 bg-white text-slate-950 hover:border-cyan-500 hover:bg-cyan-50'}`}>
                      Start Trial <ArrowRight className="h-4 w-4" />
                    </Link>
                  </article>
                );
              })}
            </div>
          </div>
          <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-[#f8faf9] p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-extrabold text-slate-950">Need enterprise volume, white labeling, or bank-level rollout?</p>
              <p className="mt-1 text-sm text-slate-600">Talk with us about custom office, enterprise, and implementation support.</p>
            </div>
            <button type="button" onClick={() => setIsContactModalOpen(true)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-extrabold text-slate-950 transition hover:border-cyan-500 hover:bg-cyan-50">
              Contact Partner Team <Users className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <SectionHeading eyebrow="Partner questions" title="What advisors usually ask before starting." description="Straight answers about borrower cost, data control, and how the workspace fits your process." />
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {[
              ['Do borrowers pay to use their workspace?', 'No. Borrower workspaces are included as part of the partner relationship. Clients can complete guided inputs, upload evidence, and collaborate without buying their own template or packaging access.'],
              ['Is this a loan approval or credit-decision system?', 'No. It organizes readiness, evidence, financial context, and workflow before underwriting. Lenders still make independent credit decisions.'],
              ['Does the copilot read private files?', 'Copilot uses curated structured workspace data, portfolio records, document workflow state, and document metadata. It is not positioned as unrestricted access to unrelated client data or raw private file contents.'],
              ['Can we control what each borrower must complete?', 'Yes. Partners can configure templates, cash-flow requirements, packaging access, document requirements, cover-letter review, and AI extraction per client workspace.'],
            ].map(([question, answer]) => (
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
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">December 1 partner launch</p>
          <h2 className={`${headingFont.className} mx-auto mt-2 max-w-[22ch] text-3xl font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-4xl`}>Run your borrower book like an operating system, not an inbox.</h2>
          <p className="mx-auto mt-3 max-w-3xl text-sm leading-6 text-slate-300 sm:text-base">Start the trial, add a client, configure the workspace, and see how quickly scattered borrower work becomes visible portfolio intelligence.</p>
          <div className="mx-auto mt-6 grid w-full max-w-2xl gap-2.5 sm:grid-cols-2">
            <Link href="/login?redirectTo=%2Fpartner" className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] transition hover:bg-[#ffda88]">Start Partner Trial <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
            <button type="button" onClick={() => setIsContactModalOpen(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1]">Talk About Enterprise <BellRing className="h-4 w-4" /></button>
          </div>
        </div>
      </section>
      <ContactFormModal isOpen={isContactModalOpen} onClose={() => setIsContactModalOpen(false)} source="partner-portfolio-os-inquiry" />
    </main>
  );
}
