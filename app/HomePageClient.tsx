"use client";

import Image from 'next/image';
import Link from 'next/link';
import { Sora } from 'next/font/google';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  Check,
  ClipboardCheck,
  Database,
  FileCheck2,
  FileSearch,
  FileStack,
  FileText,
  FolderCheck,
  Handshake,
  Landmark,
  Layers,
  LineChart,
  LockKeyhole,
  Network,
  PenLine,
  Radar,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import CashFlowAnalysisWorkspace from '@/app/(components)/cash-flow/CashFlowAnalysisWorkspace';
import ContactFormModal from '@/app/(components)/shared/ContactFormModal';
import GuidedTemplateDemo from '@/app/(components)/GuidedTemplateDemo';
import LoanPackagingDemo from '@/app/(components)/LoanPackagingDemo';
import TemplateLinkGrid from '@/app/(components)/TemplateLinkGrid';
import { trackCtaClick, trackSectionView } from '@/lib/analytics';

const headingFont = Sora({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  display: 'swap',
});

const operatingSteps = [
  { number: '01', label: 'Capture', title: 'Start with the borrower story', description: 'Guided templates, document requests, and cash-flow workflows collect the facts without forcing borrowers to decode lender language.', icon: PenLine },
  { number: '02', label: 'Spread', title: 'Turn financials into credit context', description: 'Prior years, YTD performance, debts, adjustments, EBITDA, and DSCR become reusable structured data instead of one-off spreadsheet work.', icon: LineChart },
  { number: '03', label: 'Validate', title: 'Expose gaps before a lender does', description: 'Missing evidence, inconsistent periods, unsupported add-backs, and narrative review needs surface while there is still time to fix them.', icon: ScanSearch },
  { number: '04', label: 'Package', title: 'Assemble a file lenders can review', description: 'The request, documents, financial templates, cover letter, and exports come together as one consistent lender-ready package.', icon: FolderCheck },
  { number: '05', label: 'Monitor', title: 'Keep the whole portfolio visible', description: 'Partners track readiness, exposure, requests, maturities, activity, and next actions across every borrower workspace they manage.', icon: Radar },
];

const readinessGap = [
  {
    audience: 'Borrowers',
    problem: 'They are asked for documents before anyone explains the credit story those documents need to prove.',
    outcome: 'Guided analysis, templates, and packaging turn anxiety into a concrete readiness path.',
    icon: Users,
  },
  {
    audience: 'Bankers & advisors',
    problem: 'They chase evidence across inboxes, spreadsheets, PDFs, and memory while high-value deals stall.',
    outcome: 'A multi-client command center makes status, blockers, maturities, and next actions visible.',
    icon: BriefcaseBusiness,
  },
  {
    audience: 'Lenders',
    problem: 'They receive inconsistent files that are expensive to understand before underwriting can even begin.',
    outcome: 'Structured financials, complete evidence, and a coherent narrative create a cleaner review surface.',
    icon: Landmark,
  },
];

const differentiators = [
  {
    label: 'Not a marketplace',
    title: 'Distribution is downstream. Readiness is the product.',
    description: 'BLA does not start by shopping a weak lead. It structures the borrower first so lender conversations begin with a coherent file.',
    icon: Network,
  },
  {
    label: 'Not a document folder',
    title: 'Evidence becomes reusable structured data.',
    description: 'Financial periods, debts, templates, cover-letter versions, package status, and review history compound instead of disappearing into attachments.',
    icon: Database,
  },
  {
    label: 'Not black-box AI',
    title: 'Automation stays reviewable and source-aware.',
    description: 'Optional extraction can assist with spreading, but confidence metadata, review states, audit access, and human approval keep control visible.',
    icon: Sparkles,
  },
  {
    label: 'Not episodic consulting',
    title: 'The high-frequency user is built in.',
    description: 'Borrowers create the wedge; bankers, brokers, CPAs, and advisors create recurring workflow value across many client files.',
    icon: Workflow,
  },
];

const partnerFeatures = [
  { title: 'Portfolio command center', description: 'Sort clients by readiness, exposure, DSCR, package completion, document requests, maturities, status, and activity.', icon: Radar },
  { title: 'Dedicated borrower workspaces', description: 'Each client gets guided templates, uploads, analysis, packaging, and the controls you configure for their file.', icon: Users },
  { title: 'Evidence request workflows', description: 'Request, track, remind, and review borrower documents without losing the thread in email.', icon: ClipboardCheck },
  { title: 'Financial spreading + extraction', description: 'Use banker-friendly prior-years-plus-YTD entry or opt into governed AI extraction with confidence and review metadata.', icon: ScanSearch },
  { title: 'Narrative version control', description: 'Borrower cover letters can be submitted, approved, returned with notes, and preserved as immutable versions.', icon: FileSearch },
  { title: 'Action center + audit context', description: 'Notifications, team roles, activity history, and operational controls keep the file moving with accountability.', icon: ShieldCheck },
];

const testimonials = [
  {
    quote: 'Their knowledge of the banking industry, attention to detail, and accountability have consistently helped me achieve major business milestones.',
    name: 'Timothy N. Ramon',
    role: 'President, JR Ramon & Sons',
    image: '/images/TimothyRamon.png',
  },
  {
    quote: 'They listened to my needs, created tailored solutions, and successfully closed the loans I needed to grow my business.',
    name: 'Skylar Moon',
    role: 'President, Boost Mobile Authorized Dealer',
    image: '/images/SkylarMoonProfilePicture.png',
  },
  {
    quote: 'Their guidance helped us secure funding that directly supported our organization’s growth.',
    name: 'Gerald M. Gonzales',
    role: 'Attorney at Law',
    image: '/images/GeraldPicture.png',
  },
];

function trackHomeCta(sectionId: string, ctaId: string, ctaLabel: string, destinationUrl: string) {
  trackCtaClick({ page_template: 'home', section_id: sectionId, cta_id: ctaId, cta_label: ctaLabel, destination_url: destinationUrl });
}

function SectionHeading({ eyebrow, title, description, light = false, centered = false }: { eyebrow: string; title: string; description: string; light?: boolean; centered?: boolean }) {
  return (
    <div className={`w-full ${centered ? 'text-center' : ''}`}>
      <p className={`text-xs font-black uppercase tracking-[0.2em] ${light ? 'text-amber-300' : 'text-cyan-800'}`}>{eyebrow}</p>
      <h2 className={`${headingFont.className} mt-2 text-3xl font-extrabold leading-[1.05] tracking-[-0.04em] sm:text-4xl ${light ? 'text-white' : 'text-slate-950'}`}>{title}</h2>
      <p className={`mt-3 w-full text-sm leading-6 sm:text-base ${light ? 'text-slate-300' : 'text-slate-600'}`}>{description}</p>
    </div>
  );
}

function OperatingLayerVisual() {
  const inputRows = [
    { y: 52, label: 'Tax returns + P&L', detail: 'Historical performance' },
    { y: 120, label: 'Bank + debt data', detail: 'Obligations and liquidity' },
    { y: 188, label: 'Guided templates', detail: 'Borrower-friendly evidence' },
    { y: 256, label: 'Owner narrative', detail: 'Use of funds + repayment' },
  ];
  const outputRows = [
    { y: 52, label: 'DSCR brief', detail: 'Repayment context' },
    { y: 120, label: 'Evidence checklist', detail: 'Gaps + status' },
    { y: 188, label: 'Cover letter', detail: 'Reviewed narrative' },
    { y: 256, label: 'Lender package', detail: 'Portable borrower file' },
  ];

  return (
    <figure className="home-os-visual relative min-w-0 overflow-hidden rounded-[1.7rem] border border-white/10 bg-[#06121d]/90 p-2 shadow-[0_34px_100px_-45px_rgba(0,0,0,0.9)] sm:p-3">
      <div className="relative z-10 p-4 sm:hidden" aria-hidden="true">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-200">Borrower inputs</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {inputRows.map((row) => <div key={row.label} className="rounded-xl border border-white/10 bg-white/[0.055] px-3 py-2"><p className="text-xs font-extrabold text-slate-100">{row.label}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.detail}</p></div>)}
        </div>
        <div className="relative mx-auto my-2 h-7 w-px bg-gradient-to-b from-cyan-300/10 via-cyan-300/70 to-amber-300/70"><span className="home-mobile-flow-dot absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-cyan-200 shadow-[0_0_14px_rgba(103,232,249,.9)]" /></div>
        <div className="rounded-2xl border border-amber-300/40 bg-[linear-gradient(135deg,#0f5063,#071824)] px-4 py-4 text-center shadow-[0_18px_45px_-25px_rgba(245,200,106,.5)]">
          <p className="text-2xl font-black tracking-[0.08em] text-white">BLA</p>
          <p className="mt-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">Readiness layer</p>
          <p className="mt-1 text-[10px] font-semibold text-cyan-100">structure • validate • package</p>
        </div>
        <div className="relative mx-auto my-2 h-7 w-px bg-gradient-to-b from-amber-300/70 via-cyan-300/60 to-cyan-300/10"><span className="home-mobile-flow-dot absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-amber-200 shadow-[0_0_14px_rgba(245,200,106,.9)]" /></div>
        <div className="grid grid-cols-2 gap-2">
          {outputRows.map((row) => <div key={row.label} className="rounded-xl border border-amber-200/20 bg-amber-200/[0.07] px-3 py-2"><p className="text-xs font-extrabold text-amber-100">{row.label}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.detail}</p></div>)}
        </div>
        <div className="mt-3 rounded-2xl border border-cyan-200/15 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between gap-3"><p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-200">Partner Portfolio OS</p><p className="text-[9px] text-slate-500">live readiness</p></div>
          {[['Mesa Verde Equipment', 'package ready', 'w-[86%]', 'bg-emerald-300'], ['Northline Cafe Group', '2 evidence gaps', 'w-[58%]', 'bg-amber-300'], ['Harbor Dental Partners', 'review requested', 'w-[72%]', 'bg-cyan-300']].map(([client, status, width, color]) => <div key={client} className="mt-2"><div className="flex items-center justify-between gap-2 text-[10px]"><span className="font-bold text-slate-200">{client}</span><span className="text-slate-500">{status}</span></div><div className="mt-1 h-1 rounded-full bg-slate-700/70"><div className={`h-1 rounded-full ${width} ${color}`} /></div></div>)}
        </div>
      </div>
      <svg viewBox="0 0 720 520" className="relative z-10 hidden h-auto w-full sm:block" role="img" aria-labelledby="home-os-visual-title home-os-visual-desc">
        <title id="home-os-visual-title">Business Lending Advocate operating layer diagram</title>
        <desc id="home-os-visual-desc">Animated diagram showing borrower financial evidence moving through the BLA readiness layer and emerging as lender-ready outputs and portfolio visibility.</desc>
        <defs>
          <linearGradient id="home-os-core" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#0f5063" />
            <stop offset="52%" stopColor="#0a283a" />
            <stop offset="100%" stopColor="#061625" />
          </linearGradient>
          <linearGradient id="home-os-gold" x1="0" x2="1">
            <stop offset="0%" stopColor="#f5c86a" />
            <stop offset="100%" stopColor="#67e8f9" />
          </linearGradient>
          <filter id="home-os-blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="18" />
          </filter>
        </defs>

        <circle cx="360" cy="215" r="126" fill="#0e7490" opacity="0.12" filter="url(#home-os-blur)" />
        <circle cx="360" cy="215" r="94" fill="none" stroke="rgba(103,232,249,.24)" strokeWidth="1.2" strokeDasharray="4 10" className="home-os-orbit" />
        <circle cx="360" cy="215" r="72" fill="none" stroke="rgba(245,200,106,.24)" strokeWidth="1" strokeDasharray="3 8" className="home-os-orbit home-os-orbit-reverse" />

        {inputRows.map((row, index) => {
          const path = `M 200 ${row.y + 23} C 238 ${row.y + 23}, 240 215, 282 215`;
          return (
            <g key={row.label}>
              <path d={path} fill="none" stroke="rgba(103,232,249,.34)" strokeWidth="1.6" className="home-os-flow" style={{ animationDelay: `${index * -0.7}s` }} />
              <circle r="4" fill="#67e8f9" className="home-os-pulse" opacity="0.9">
                <animateMotion dur="4.6s" begin={`${index * 0.65}s`} repeatCount="indefinite" path={path} />
              </circle>
              <rect x="30" y={row.y} width="170" height="46" rx="14" fill="rgba(15,23,42,.78)" stroke="rgba(148,163,184,.24)" />
              <circle cx="50" cy={row.y + 23} r="4.5" fill="#67e8f9" opacity="0.88" />
              <text x="63" y={row.y + 19} fill="#e2e8f0" fontSize="12" fontWeight="700">{row.label}</text>
              <text x="63" y={row.y + 35} fill="#94a3b8" fontSize="9.5">{row.detail}</text>
            </g>
          );
        })}

        {outputRows.map((row, index) => {
          const path = `M 438 215 C 478 215, 480 ${row.y + 23}, 520 ${row.y + 23}`;
          return (
            <g key={row.label}>
              <path d={path} fill="none" stroke="rgba(245,200,106,.34)" strokeWidth="1.6" className="home-os-flow" style={{ animationDelay: `${index * -0.55}s` }} />
              <circle r="4" fill="#f5c86a" className="home-os-pulse" opacity="0.92">
                <animateMotion dur="4.2s" begin={`${index * 0.55 + 0.35}s`} repeatCount="indefinite" path={path} />
              </circle>
              <rect x="520" y={row.y} width="170" height="46" rx="14" fill="rgba(13,39,51,.82)" stroke="rgba(245,200,106,.22)" className="home-os-output-glow" style={{ animationDelay: `${index * 0.7}s` }} />
              <circle cx="540" cy={row.y + 23} r="4.5" fill="#f5c86a" opacity="0.9" />
              <text x="553" y={row.y + 19} fill="#fef3c7" fontSize="12" fontWeight="700">{row.label}</text>
              <text x="553" y={row.y + 35} fill="#cbd5e1" fontSize="9.5">{row.detail}</text>
            </g>
          );
        })}

        <rect x="282" y="151" width="156" height="128" rx="28" fill="url(#home-os-core)" stroke="rgba(245,200,106,.52)" strokeWidth="1.4" />
        <path d="M300 170h120M300 260h120" stroke="rgba(255,255,255,.08)" strokeWidth="1" />
        <text x="360" y="199" textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="800" letterSpacing="1.5">BLA</text>
        <text x="360" y="220" textAnchor="middle" fill="#f5c86a" fontSize="10" fontWeight="800" letterSpacing="2">READINESS LAYER</text>
        <text x="360" y="242" textAnchor="middle" fill="#a5f3fc" fontSize="9.5">structure • validate • package</text>
        <line x1="305" x2="415" y1="246" y2="246" stroke="url(#home-os-gold)" strokeWidth="2.5" strokeLinecap="round" className="home-os-scanline" opacity="0.72" />

        <rect x="112" y="350" width="496" height="132" rx="24" fill="rgba(2,8,23,.72)" stroke="rgba(103,232,249,.18)" />
        <text x="140" y="378" fill="#67e8f9" fontSize="10" fontWeight="800" letterSpacing="1.8">PARTNER PORTFOLIO OS</text>
        <text x="580" y="378" textAnchor="end" fill="#64748b" fontSize="9.5">live readiness view</text>
        {[
          { y: 402, client: 'Mesa Verde Equipment', status: 'package ready', width: 152, color: '#34d399' },
          { y: 430, client: 'Northline Cafe Group', status: '2 evidence gaps', width: 106, color: '#f5c86a' },
          { y: 458, client: 'Harbor Dental Partners', status: 'review requested', width: 132, color: '#67e8f9' },
        ].map((row, index) => (
          <g key={row.client}>
            <circle cx="145" cy={row.y + 6} r="4" fill={row.color} />
            <text x="158" y={row.y + 10} fill="#e2e8f0" fontSize="10.5" fontWeight="700">{row.client}</text>
            <text x="500" y={row.y + 10} textAnchor="end" fill="#94a3b8" fontSize="9.5">{row.status}</text>
            <rect x="330" y={row.y + 15} width="170" height="5" rx="2.5" fill="rgba(148,163,184,.16)" />
            <rect x="330" y={row.y + 15} width={Math.min(row.width, 170)} height="5" rx="2.5" fill={row.color} className="home-os-bar" style={{ animationDelay: `${index * 0.18 + 0.4}s` }} />
          </g>
        ))}
      </svg>
      <figcaption className="relative z-10 border-t border-white/10 px-4 py-3 text-center text-xs font-semibold leading-5 text-slate-400">
        One borrower file becomes structured evidence, lender-ready output, and portfolio intelligence.
      </figcaption>
    </figure>
  );
}

export default function Home() {
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const seenSectionsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    trackSectionView({ page_template: 'home', section_id: 'hero', section_label: 'Hero' });
    seenSectionsRef.current.add('hero');
  }, []);

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>('[data-home-reveal]'));
    const reveal = (section: HTMLElement) => {
      section.classList.add('home-reveal-visible');
      const sectionId = section.dataset.analyticsSection;
      if (sectionId && !seenSectionsRef.current.has(sectionId)) {
        seenSectionsRef.current.add(sectionId);
        trackSectionView({ page_template: 'home', section_id: sectionId, section_label: section.dataset.analyticsLabel });
      }
      section.querySelectorAll<HTMLElement>('.home-stagger').forEach((node, index) => {
        node.style.transitionDelay = `${Math.min(index * 70, 280)}ms`;
        node.classList.add('home-reveal-visible');
      });
    };

    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sections.forEach(reveal);
      return;
    }

    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      reveal(entry.target as HTMLElement);
      observer.unobserve(entry.target);
    }), { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="overflow-hidden bg-[#f7f8f6] text-slate-950">
      <section className="home-dossier-bg relative isolate overflow-hidden bg-[#071824] text-white">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-11 lg:px-8 lg:py-12">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[0.88fr_1.12fr] lg:gap-7">
            <div className="min-w-0 text-center lg:text-left">
              <div className="inline-flex max-w-full items-center gap-2 border-x-2 border-amber-300 px-3 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-100 sm:text-xs sm:tracking-[0.2em]">
                <Landmark className="h-4 w-4 shrink-0" /><span className="sm:hidden">Dec 1 launch · Partner OS</span><span className="hidden sm:inline">December 1 launch · Partner Portfolio OS</span>
              </div>
              <h1 className={`${headingFont.className} mx-auto mt-4 max-w-[18ch] text-[2rem] font-extrabold leading-[1] tracking-[-0.045em] text-white text-balance sm:text-5xl lg:mx-0 lg:text-[3.65rem]`}>
                <span className="sm:hidden">The<br /><span className="whitespace-nowrap">pre-underwriting</span><br />operating system<br />for business lending.</span><span className="hidden sm:inline">The <span className="whitespace-nowrap">pre-underwriting</span> operating system for business lending.</span>
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7 lg:mx-0">
                BLA turns scattered borrower financials, documents, and loan narratives into structured, review-ready files — while giving bankers, brokers, CPAs, and advisors portfolio-level visibility before a deal reaches underwriting.
              </p>
              <div className="mx-auto mt-5 grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2 lg:mx-0">
                <Link href="#loan-readiness-check" onClick={() => trackHomeCta('hero', 'home_hero_readiness', 'Run Free Borrower Analysis', '#loan-readiness-check')} className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#f5c86a] px-5 py-3 text-sm font-extrabold text-[#071824] shadow-[0_16px_35px_-18px_rgba(245,200,106,0.8)] transition hover:-translate-y-0.5 hover:bg-[#ffda88] sm:text-base">Run Free Borrower Analysis <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
                <Link href="/partner" onClick={() => trackHomeCta('hero', 'home_hero_partner', 'Launch Partner Workspace', '/partner')} className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-cyan-200/25 bg-cyan-200/[0.1] px-5 py-3 text-sm font-extrabold text-white transition hover:border-cyan-200/45 hover:bg-cyan-200/[0.16] sm:text-base">Launch Partner Workspace <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-300 sm:text-sm lg:justify-start">
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />No credit pull</span>
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />Borrower-friendly guided inputs</span>
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />Reviewable, source-aware automation</span>
              </div>
              <Link href="#operating-layer" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-cyan-100 transition hover:text-white">See how the operating layer works <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            <OperatingLayerVisual />
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white" aria-label="Platform capabilities">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-slate-200 px-4 sm:grid-cols-4 sm:divide-y-0 sm:px-6 lg:px-8">
          {[
            ['Cash-flow spreading + DSCR', LineChart],
            ['Guided borrower evidence', FileCheck2],
            ['Package assembly + narrative', LockKeyhole],
            ['Portfolio command center', Radar],
          ].map(([label, icon]) => {
            const Icon = icon as LucideIcon;
            return <div key={label as string} className="flex min-h-14 items-center justify-center gap-2 px-2 py-3 text-center text-[11px] font-bold text-slate-700 sm:text-xs"><Icon className="h-4 w-4 shrink-0 text-cyan-800" />{label as string}</div>;
          })}
        </div>
      </section>

      <section id="operating-layer" className="scroll-mt-20 bg-[#f7f8f6] py-9 sm:py-11" data-home-reveal data-analytics-section="operating_layer" data-analytics-label="Operating Layer">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="The category gap" title="Small-business lending does not break in underwriting. It breaks before underwriting." description="Borrowers, advisors, and lenders are all working on the same file — but without a shared system for readiness, evidence, and financial context. BLA owns that missing layer." />
          <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-3">
            {readinessGap.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.audience} className="home-stagger rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.5)]">
                  <div className="flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0b3345] text-white"><Icon className="h-4 w-4" /></span><h3 className="text-base font-extrabold text-slate-950">{item.audience}</h3></div>
                  <p className="mt-4 text-sm font-semibold leading-6 text-slate-800">{item.problem}</p>
                  <div className="mt-4 rounded-xl bg-cyan-50 p-3 text-sm leading-6 text-cyan-950"><span className="font-black">With BLA:</span> {item.outcome}</div>
                </article>
              );
            })}
          </div>

          <div className="relative mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="pointer-events-none absolute left-[7%] right-[7%] top-8 hidden h-px bg-gradient-to-r from-transparent via-cyan-700/30 to-transparent xl:block" />
            {operatingSteps.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.number} className="home-stagger relative rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.5)] transition hover:-translate-y-1 hover:border-cyan-300">
                  <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0b3345] text-white"><Icon className="h-4 w-4" /></span><p className="text-sm font-black uppercase tracking-[0.12em] text-cyan-800">{item.label}</p></div><span className="text-[11px] font-black tracking-[0.2em] text-slate-400">{item.number}</span></div>
                  <h3 className="mt-3 text-base font-extrabold leading-5 text-slate-950">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-5 text-slate-600">{item.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11" data-home-reveal data-analytics-section="differentiation" data-analytics-label="Differentiation">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="What separates BLA" title="The wedge is workflow. The moat is structured readiness." description="The platform is valuable on day one because it solves a painful file-preparation problem. It becomes more defensible as every borrower, partner, document, financial period, and review strengthens the readiness layer." />
          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {differentiators.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.label} className="home-stagger rounded-2xl border border-slate-200 bg-[#fbfcfa] p-5 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.45)]">
                  <div className="flex items-center justify-between gap-3"><p className="text-[11px] font-black uppercase tracking-[0.16em] text-cyan-800">{item.label}</p><Icon className="h-5 w-5 text-amber-600" /></div>
                  <h3 className="mt-4 text-lg font-extrabold leading-6 text-slate-950">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
                </article>
              );
            })}
          </div>
          <div className="mt-5 overflow-hidden rounded-[1.4rem] border border-cyan-900/10 bg-[#0b3345] p-5 text-white sm:p-6">
            <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-[0.25fr_0.75fr]">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-amber-300">The compounding loop</p>
              <p className="text-base font-semibold leading-7 text-cyan-50">Borrower demand creates better files. Better files attract high-frequency partners. Partner usage standardizes evidence. Standards make every future file faster to prepare, compare, and review.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="loan-readiness-check" className="scroll-mt-20 bg-white pb-9 pt-6 sm:pb-11 sm:pt-8" data-home-reveal data-analytics-section="free_analysis" data-analytics-label="Free Analysis">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="border-t border-slate-200 px-1 pt-8 sm:px-0">
            <SectionHeading centered eyebrow="Proof, not promise" title="Try the cash-flow engine before you trust the platform." description="Start with a 60-second directional DSCR check, or switch to a guided bank-level review with multi-period financials, detailed debts, supported adjustments, and a lender-style report. No account or credit pull is required." />
          </div>
          <div className="mt-5"><CashFlowAnalysisWorkspace /></div>
        </div>
      </section>

      <section id="partner-os" className="home-ink-panel relative overflow-hidden scroll-mt-20 bg-[#081b28] py-9 text-white sm:py-11" data-home-reveal data-analytics-section="partner_os" data-analytics-label="Partner Portfolio OS">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.08]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading light eyebrow="December 1 launch" title="Partner Portfolio OS gives high-frequency advisors the other half of the network." description="Bankers, brokers, CPAs, fractional CFOs, consultants, and business advisors can manage many borrower files from one secure operating layer — without forcing every client through a generic portal or a messy email chain." />
          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[0.82fr_1.18fr]">
            <div className="home-stagger rounded-[1.4rem] border border-white/10 bg-white/[0.06] p-5 shadow-[0_24px_70px_-45px_rgba(0,0,0,0.85)]">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-amber-300">Built for the people who move deals</p>
              <h3 className={`${headingFont.className} mt-3 text-2xl font-extrabold leading-tight tracking-[-0.03em]`}>One client file is useful. A portfolio of ready clients is infrastructure.</h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">The borrower-side workflow creates clean inputs. The partner workspace turns those inputs into visibility, accountability, and repeatable operating leverage across an entire book of clients.</p>
              <div className="mt-5 grid grid-cols-1 gap-2 text-sm font-semibold text-cyan-50">
                {['Bankers managing borrower relationships and maturities', 'Brokers preparing files before lender distribution', 'CPAs and advisors supporting financing readiness', 'Teams that need evidence, approvals, and audit context'].map((item) => <span key={item} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />{item}</span>)}
              </div>
              <Link href="/partner" onClick={() => trackHomeCta('partner_os', 'home_partner_os_launch', 'Open Partner Portal', '/partner')} className="group mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-[#071824] transition hover:bg-cyan-50">Open Partner Portal <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {partnerFeatures.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article key={feature.title} className="home-stagger rounded-2xl border border-white/10 bg-white/[0.055] p-4 transition hover:border-cyan-200/30 hover:bg-white/[0.08]">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-200"><Icon className="h-4 w-4" /></span>
                    <h3 className="mt-3 text-base font-extrabold text-white">{feature.title}</h3>
                    <p className="mt-1.5 text-sm leading-5 text-slate-300">{feature.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11" data-home-reveal data-analytics-section="packaging" data-analytics-label="Loan Packaging">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="px-1 sm:px-0">
            <SectionHeading eyebrow="Borrower-side execution" title="The borrower workspace turns readiness into a complete lender package." description="Loan packaging is where structured preparation becomes tangible. The dashboard guides borrowers through the loan profile, required documents, financial templates, lender-facing cover letter, and secure package delivery — without starting over in a separate system." />
          </div>
          <div className="mt-5"><LoanPackagingDemo compact /></div>
        </div>
      </section>

      <section className="bg-[#f3f1ea] py-9 sm:py-11" data-home-reveal data-analytics-section="templates" data-analytics-label="Guided Templates">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="px-1 sm:px-0">
            <SectionHeading eyebrow="The financial foundation" title="Five guided documents that make the evidence layer concrete." description="Most lenders need a clear view of the business and each guarantor. These guided workflows collect the underlying information, check the totals, and generate consistently formatted PDFs that feed the broader package." />
          </div>
          <div className="mt-5"><GuidedTemplateDemo compact /></div>
          <div className="mt-4"><TemplateLinkGrid /></div>
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11" data-home-reveal data-analytics-section="sba_support" data-analytics-label="SBA Support">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-[#f8faf9] shadow-[0_20px_55px_-42px_rgba(15,23,42,0.4)]">
            <div className="bg-[#0b3345] p-5 text-white sm:p-6">
              <div><div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-amber-300"><Building2 className="h-4 w-4" />SBA 7(a) preparation</div><h2 className={`${headingFont.className} mt-2 text-2xl font-extrabold leading-tight tracking-[-0.035em] sm:text-3xl`}>SBA 7(a) can help a strong business qualify for more flexible financing.</h2><p className="mt-2 max-w-6xl text-sm leading-6 text-slate-300">You still borrow from a bank or participating lender. The SBA guarantees part of the lender’s risk, which can make longer repayment terms or a broader range of loan purposes possible. You still need enough cash flow to repay the loan and a complete borrower file.</p><div className="mt-4 flex justify-center"><Link href="/sba-7a-loans" onClick={() => trackHomeCta('sba_support', 'home_sba_support', 'Explore SBA Loan Support', '/sba-7a-loans')} className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-slate-950">Understand SBA 7(a) <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link></div></div>
              <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-semibold text-cyan-50"><span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">Up to $5 million</span><span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">Up to 10 or 25 years by purpose</span><span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">Lender-issued • SBA-guaranteed portion</span></div>
            </div>
            <div className="grid grid-cols-2 gap-px bg-slate-200 sm:grid-cols-4">
              {[["Test repayment capacity", BarChart3], ["Complete SBA Form 413", FileText], ["Organize business financials", FileStack], ["Build the lender package", BriefcaseBusiness]].map(([label, icon]) => {
                const Icon = icon as LucideIcon;
                return <div key={label as string} className="flex min-h-20 items-center gap-3 bg-white p-3 sm:p-4"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800"><Icon className="h-4 w-4" /></span><p className="text-xs font-extrabold leading-4 text-slate-900 sm:text-sm sm:leading-5">{label as string}</p></div>;
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11" data-home-reveal data-analytics-section="client_proof" data-analytics-label="Client Proof">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Human proof behind the system" title="The software is opinionated because it was built from real lending work." description="BLA productizes practical lending guidance, careful preparation, and borrower advocacy grounded in real banking experience." />
          <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
            {testimonials.map((testimonial) => (
              <figure key={testimonial.name} className="home-stagger flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.45)] sm:p-5">
                <div className="flex items-center gap-1 text-amber-600" aria-label="Five star testimonial">{Array.from({ length: 5 }).map((_, index) => <span key={index} className="text-sm">★</span>)}</div>
                <blockquote className="mt-3 flex-1 text-sm font-medium leading-6 text-slate-700">“{testimonial.quote}”</blockquote>
                <figcaption className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3"><div><p className="text-sm font-extrabold text-slate-950">{testimonial.name}</p><p className="mt-0.5 text-xs text-slate-500">{testimonial.role}</p></div><div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"><Image src={testimonial.image} alt={testimonial.name} fill sizes="48px" className="object-cover" /></div></figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#071824] py-9 text-white sm:py-11" data-home-reveal data-analytics-section="bottom_cta" data-analytics-label="Bottom CTA">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.1]" />
        <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Choose your entry point</p>
          <h2 className={`${headingFont.className} mx-auto mt-2 max-w-3xl text-3xl font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-4xl`}>Make the file clear before the credit decision depends on it.</h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">Borrowers can start with the numbers for free. Partners can launch a workspace and manage readiness across their client base. When expert help is needed, the same system carries the work forward.</p>
          <div className="mx-auto mt-5 grid max-w-4xl grid-cols-1 gap-2 sm:grid-cols-3">
            <Link href="/?analysis=bank#loan-readiness-check" onClick={() => { trackHomeCta('bottom_cta', 'home_bottom_analysis', 'Run Free Bank-Level Analysis', '/?analysis=bank#loan-readiness-check'); window.dispatchEvent(new CustomEvent('cashflow:set-mode', { detail: 'bank' })); }} className="group flex min-h-14 items-center justify-between rounded-xl bg-[#f5c86a] px-4 py-3 text-left font-extrabold text-[#071824] transition hover:bg-[#ffda88]"><span><span className="block text-[11px] uppercase tracking-[0.13em] opacity-70">For borrowers</span>Run Bank-Level Analysis</span><ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
            <Link href="/partner" onClick={() => trackHomeCta('bottom_cta', 'home_bottom_partner', 'Open Partner Portal', '/partner')} className="group flex min-h-14 items-center justify-between rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-left font-extrabold text-white transition hover:bg-white/[0.1]"><span><span className="block text-[11px] uppercase tracking-[0.13em] text-cyan-200">For bankers + advisors</span>Open Partner Portal</span><Radar className="h-4 w-4 transition group-hover:scale-110" /></Link>
            <button type="button" onClick={() => { trackHomeCta('bottom_cta', 'home_bottom_funding_interest', 'Discuss My Funding Request', '#funding-interest-modal'); setIsContactModalOpen(true); }} className="group flex min-h-14 w-full items-center justify-between rounded-xl border border-cyan-200/25 bg-cyan-200/[0.09] px-4 py-3 text-left font-extrabold text-white transition hover:bg-cyan-200/[0.15]"><span><span className="block text-[11px] uppercase tracking-[0.13em] text-cyan-200">Need a guided path?</span>Discuss My Request</span><Users className="h-4 w-4 transition group-hover:scale-110" /></button>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-400">
            <span className="inline-flex items-center gap-1.5"><Layers className="h-3.5 w-3.5 text-cyan-300" />Borrower readiness</span>
            <span className="inline-flex items-center gap-1.5"><Target className="h-3.5 w-3.5 text-cyan-300" />Partner visibility</span>
            <span className="inline-flex items-center gap-1.5"><Handshake className="h-3.5 w-3.5 text-cyan-300" />Optional expert support</span>
          </div>
        </div>
      </section>
      <ContactFormModal isOpen={isContactModalOpen} onClose={() => setIsContactModalOpen(false)} source="home-funding-interest" />
    </div>
  );
}
