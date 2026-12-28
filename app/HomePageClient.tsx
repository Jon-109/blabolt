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
  FileCheck2,
  FileStack,
  FileText,
  Handshake,
  Landmark,
  Layers,
  LineChart,
  LockKeyhole,
  Radar,
  Target,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import CashFlowAnalysisWorkspace from '@/app/(components)/cash-flow/CashFlowAnalysisWorkspace';
import ContactFormModal from '@/app/(components)/shared/ContactFormModal';
import GuidedTemplateDemo from '@/app/(components)/GuidedTemplateDemo';
import LoanPackagingDemo from '@/app/(components)/LoanPackagingDemo';
import TemplateLinkGrid from '@/app/(components)/TemplateLinkGrid';
import { LOAN_JOURNEY_PHASES } from '@/app/loan-packaging/components/loan-journey-phases';
import { trackCtaClick, trackSectionView } from '@/lib/analytics';

const headingFont = Sora({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  display: 'swap',
});

const beginnerQuestions = [
  {
    question: 'Where do I start if I have never applied for a business loan?',
    answer: 'Start with how much you need, what you will buy and when your business opened. An estimated credit score helps, but you can choose “I do not know.” For the payment check, bring your monthly net income (profit after expenses) and monthly debt payments. You do not need to upload documents to try it.',
  },
  {
    question: 'Is pre-qualification an approval? Will it affect my credit?',
    answer: 'No. Our free check uses numbers you enter. It does not pull your credit, submit an application or promise funding. Underwriting is the lender’s own review of your finances, credit and ability to repay. Ask the lender when it will check your credit.',
  },
  {
    question: 'What is cash flow, and what does a DSCR of 1.25 mean?',
    answer: 'Cash flow is money moving in and out of your business. The debt service coverage ratio (DSCR) compares cash available for debt payments with all required payments, including the proposed loan. If you have $5,000 available per month and payments total $4,000, that is 1.25x. At 1.00x you have just enough. Below that, try a smaller loan and check the numbers again. Each lender sets its own requirements.',
  },
  {
    question: 'How is the quick check different from the bank-level analysis?',
    answer: 'The quick check uses monthly estimates. The detailed analysis uses past years and year-to-date figures (from January through your latest completed month), individual debts and adjustments. It shows EBITDA: earnings before interest, taxes, depreciation and amortization. This is a starting point for comparing operating earnings, not the cash in your bank account.',
  },
  {
    question: 'What documents might a lender ask for?',
    answer: 'Common requests include tax returns, bank statements, a profit and loss statement (income and expenses), a balance sheet (what you own and owe) and a debt schedule (loan balances and payments). Your checklist depends on the purpose of the loan. A cover letter explains how you will use the money and repay it.',
  },
  {
    question: 'What is the difference between collateral and a personal guarantee?',
    answer: 'Collateral is an asset, such as equipment, that a lender can claim if the loan is not repaid. A personal guarantee is your promise to repay if the business cannot. A lender may require both. Ask what assets and personal obligations are covered before signing.',
  },
  {
    question: 'What is free, and who contacts lenders?',
    answer: 'The readiness check and both cash-flow tools are free. You can stop there. Guided packaging costs $499 once and you contact lenders yourself. With brokering, we help contact lenders under a signed agreement. There is no separate packaging charge; a 1% fee applies if financing closes through a lender we introduce. On $100,000 funded, that is $1,000.',
  },
  {
    question: 'Can I come back later?',
    answer: 'Use Save progress in the loan workspace and sign in to save your readiness profile. Some drafts stay in this browser. Use a private device, and do not rely on browser drafts when switching devices or clearing browser data.',
  },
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
    { y: 28, label: 'Income records', detail: 'Historical performance' },
    { y: 96, label: 'Bank + debt data', detail: 'What you owe' },
    { y: 164, label: 'Guided templates', detail: 'Financial forms' },
    { y: 232, label: 'Loan purpose', detail: 'Use of funds + repayment' },
  ];
  const outputRows = [
    { y: 62, label: 'Payment check', detail: 'Can you repay?' },
    { y: 164, label: 'Cover letter', detail: 'Your loan request' },
    { y: 266, label: 'Lender package', detail: 'Ready to share' },
  ];

  return (
    <figure className="home-os-visual relative flex min-w-0 flex-col overflow-hidden rounded-[1.7rem] border border-white/10 bg-[#06121d]/90 p-2 shadow-[0_34px_100px_-45px_rgba(0,0,0,0.9)]">
      <div className="relative z-10 p-4 sm:hidden" aria-hidden="true">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-200">Borrower inputs</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {inputRows.map((row) => <div key={row.label} className="rounded-xl border border-white/10 bg-white/[0.055] px-3 py-2"><p className="text-xs font-extrabold text-slate-100">{row.label}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.detail}</p></div>)}
        </div>
        <div className="relative mx-auto my-2 h-7 w-px bg-gradient-to-b from-cyan-300/10 via-cyan-300/70 to-amber-300/70"><span className="home-mobile-flow-dot absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-cyan-200 shadow-[0_0_14px_rgba(103,232,249,.9)]" /></div>
        <div className="rounded-2xl border border-amber-300/40 bg-[linear-gradient(135deg,#0f5063,#071824)] px-4 py-4 text-center shadow-[0_18px_45px_-25px_rgba(245,200,106,.5)]">
          <p className="text-2xl font-black tracking-[0.08em] text-white">BLA</p>
          <p className="mt-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">Loan workspace</p>
          <p className="mt-1 text-[10px] font-semibold text-cyan-100">structure • validate • package</p>
        </div>
        <div className="relative mx-auto my-2 h-7 w-px bg-gradient-to-b from-amber-300/70 via-cyan-300/60 to-cyan-300/10"><span className="home-mobile-flow-dot absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-amber-200 shadow-[0_0_14px_rgba(245,200,106,.9)]" /></div>
        <div className="grid grid-cols-2 gap-2">
          {outputRows.map((row) => <div key={row.label} className="rounded-xl border border-amber-200/20 bg-amber-200/[0.07] px-3 py-2"><p className="text-xs font-extrabold text-amber-100">{row.label}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.detail}</p></div>)}
        </div>
      </div>
      <div className="relative z-10 hidden flex-1 items-center sm:flex">
      <svg viewBox="0 0 720 335" className="h-auto w-full" role="img" aria-labelledby="home-os-visual-title home-os-visual-desc">
        <title id="home-os-visual-title">Business Lending Advocate loan readiness workflow diagram</title>
        <desc id="home-os-visual-desc">Animated diagram showing borrower financial evidence moving through BLA and emerging as lender-ready outputs and client visibility.</desc>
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

        <circle cx="360" cy="190" r="126" fill="#0e7490" opacity="0.12" filter="url(#home-os-blur)" />
        <circle cx="360" cy="190" r="94" fill="none" stroke="rgba(103,232,249,.24)" strokeWidth="1.2" strokeDasharray="4 10" className="home-os-orbit" />
        <circle cx="360" cy="190" r="72" fill="none" stroke="rgba(245,200,106,.24)" strokeWidth="1" strokeDasharray="3 8" className="home-os-orbit home-os-orbit-reverse" />

        {inputRows.map((row, index) => {
          const path = `M 200 ${row.y + 23} C 238 ${row.y + 23}, 240 190, 282 190`;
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
          const path = `M 438 190 C 478 190, 480 ${row.y + 23}, 520 ${row.y + 23}`;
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

        <rect x="282" y="126" width="156" height="128" rx="28" fill="url(#home-os-core)" stroke="rgba(245,200,106,.52)" strokeWidth="1.4" />
        <path d="M300 145h120M300 235h120" stroke="rgba(255,255,255,.08)" strokeWidth="1" />
        <text x="360" y="174" textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="800" letterSpacing="1.5">BLA</text>
        <text x="360" y="195" textAnchor="middle" fill="#f5c86a" fontSize="10" fontWeight="800" letterSpacing="2">LOAN WORKSPACE</text>
        <text x="360" y="217" textAnchor="middle" fill="#a5f3fc" fontSize="9.5">structure • validate • package</text>
        <line x1="305" x2="415" y1="221" y2="221" stroke="url(#home-os-gold)" strokeWidth="2.5" strokeLinecap="round" className="home-os-scanline" opacity="0.72" />
      </svg>
      </div>
      <figcaption className="relative z-10 border-t border-white/10 px-4 py-3 text-center text-xs font-semibold leading-5 text-slate-400">
        One borrower file becomes organized evidence, lender-ready output, and clear client visibility.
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
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[0.88fr_1.12fr] lg:items-stretch lg:gap-7">
            <div className="min-w-0 text-center lg:text-left">
              <div className="inline-flex max-w-full items-center gap-2 border-x-2 border-amber-300 px-3 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-100 sm:text-xs sm:tracking-[0.2em]">
                <Landmark className="h-4 w-4 shrink-0" />Business loan readiness platform
              </div>
              <h1 className={`${headingFont.className} mx-auto mt-4 max-w-[15ch] text-[2rem] font-extrabold leading-[1] tracking-[-0.045em] text-white text-balance sm:max-w-none sm:text-5xl lg:mx-0 lg:text-[3.2rem] xl:text-[3.55rem]`}>
                Get lender-ready faster.
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-6 text-slate-300 sm:text-lg sm:leading-7 lg:mx-0">
                See whether your business can afford a new loan payment for free. Then use the same workspace to gather documents, explain your request and choose who contacts lenders.
              </p>
              <div className="mx-auto mt-5 grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2 lg:mx-0">
                <a href="#loan-readiness-check" onClick={() => trackHomeCta('hero', 'home_hero_readiness', 'Start Free Check', '#loan-readiness-check')} className="group inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#f5c86a] px-4 py-3 text-sm font-extrabold text-[#071824] shadow-[0_16px_35px_-18px_rgba(245,200,106,0.8)] transition hover:-translate-y-0.5 hover:bg-[#ffda88]">Start Free Check <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></a>
                <Link href="/loan-packaging-demo" onClick={() => trackHomeCta('hero', 'home_hero_demo', 'Try the Interactive Demo', '/loan-packaging-demo')} className="group inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-cyan-200/25 bg-cyan-200/[0.1] px-4 py-3 text-sm font-extrabold text-white transition hover:border-cyan-200/45 hover:bg-cyan-200/[0.16]">Try the Interactive Demo <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-300 sm:text-sm lg:justify-start">
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />No credit pull</span>
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />No account to start</span>
                <span className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-300" />Paid services are optional</span>
              </div>
            </div>
            <OperatingLayerVisual />
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white" aria-label="Platform capabilities">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-slate-200 px-4 sm:grid-cols-4 sm:divide-y-0 sm:px-6 lg:px-8">
          {[
            ['Payment estimate', LineChart],
            ['Document checklist', FileCheck2],
            ['Loan package', LockKeyhole],
            ['Lender sharing', Radar],
          ].map(([label, icon]) => {
            const Icon = icon as LucideIcon;
            return <div key={label as string} className="flex min-h-14 items-center justify-center gap-2 px-2 py-3 text-center text-[11px] font-bold text-slate-700 sm:text-xs"><Icon className="h-4 w-4 shrink-0 text-cyan-800" />{label as string}</div>;
          })}
        </div>
      </section>

      <section id="operating-layer" className="scroll-mt-20 bg-[#f7f8f6] py-9 sm:py-11" data-home-reveal data-analytics-section="operating_layer" data-analytics-label="Operating Layer">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-800">How it works</p>
          <div className="mt-2 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <h2 className={`${headingFont.className} text-3xl font-extrabold leading-tight tracking-[-0.04em] sm:text-4xl`}>One loan request, five steps.</h2>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-cyan-800 underline underline-offset-4">
              <a href="#loan-faq">New to borrowing? Start with the FAQ</a>
            </div>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">Start with the two free checks. Preview the remaining steps before you decide whether to pay for help. Only a lender can approve a loan.</p>
          <div className="relative mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="pointer-events-none absolute left-[7%] right-[7%] top-8 hidden h-px bg-gradient-to-r from-transparent via-cyan-700/30 to-transparent xl:block" />
            {LOAN_JOURNEY_PHASES.map((item, index) => {
              const Icon = item.icon;
              const href = `/loan-packaging?phase=${item.id}`;
              return (
                <Link key={item.id} href={href} onClick={() => trackHomeCta('operating_layer', `home_phase_${item.id}`, item.shortTitle, href)} className="home-stagger relative rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.5)] transition hover:-translate-y-1 hover:border-cyan-300">
                  <div className="flex items-center gap-3 text-xs font-black uppercase tracking-wider text-cyan-800">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b3345] text-white"><Icon className="h-4 w-4" /></span>
                    Step {index + 1} &middot; {item.access === 'free' ? 'Free' : 'Preview'}
                  </div>
                  <h3 className="mt-3 flex items-center justify-between text-base font-extrabold leading-5 text-slate-950">{item.shortTitle}<ArrowRight className="h-4 w-4" /></h3>
                  <p className="mt-1.5 text-sm leading-5 text-slate-600">{item.description}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-white pb-9 pt-6 sm:pb-11 sm:pt-8" data-home-reveal data-analytics-section="free_analysis" data-analytics-label="Free Analysis">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="border-t border-slate-200 px-1 pt-8 sm:px-0">
            <SectionHeading centered eyebrow="Free payment check" title="Can your business cover the new payment?" description="Use monthly estimates for a quick check or enter detailed financial records for a closer look. Your debt service coverage ratio (DSCR) shows how much money is available for each $1 in debt payments. A result of 1.25x means $1.25 is available for every $1 owed." />
          </div>
          <div id="loan-readiness-check" tabIndex={-1} className="mt-5 scroll-mt-20">
            <CashFlowAnalysisWorkspace />
          </div>
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-9 sm:py-11" data-home-reveal data-analytics-section="packaging" data-analytics-label="Loan Packaging">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="px-1 sm:px-0">
            <SectionHeading eyebrow="Loan packaging" title="See what you would send a lender." description="A loan package puts your request, financial records and cover letter together. Try the sample below, then preview your own checklist. Choose guided packaging for $499 if you want to contact lenders yourself, or compare broker assistance." />
          </div>
          <div className="mt-5"><LoanPackagingDemo compact /></div>
        </div>
      </section>

      <section className="bg-[#f3f1ea] py-9 sm:py-11" data-home-reveal data-analytics-section="templates" data-analytics-label="Guided Templates">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="px-1 sm:px-0">
            <SectionHeading eyebrow="Financial templates" title="Build the forms lenders often request." description="Work through income, expenses, assets and debts one question at a time. Download a PDF when you finish. You can buy forms separately, but all five are included with loan packaging." />
          </div>
          <div className="mt-5"><GuidedTemplateDemo compact /></div>
          <div className="mt-4"><TemplateLinkGrid /></div>
        </div>
      </section>

      <section className="bg-white py-9 sm:py-11" data-home-reveal data-analytics-section="sba_support" data-analytics-label="SBA Support">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-[#f8faf9] shadow-[0_20px_55px_-42px_rgba(15,23,42,0.4)]">
            <div className="bg-[#0b3345] p-5 text-white sm:p-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-amber-300"><Building2 className="h-4 w-4" />SBA 7(a) preparation</div>
                <div className="mt-3 grid gap-4 lg:grid-cols-[0.76fr_0.24fr] lg:items-end">
                  <div>
                    <h2 className={`${headingFont.className} text-2xl font-extrabold leading-tight tracking-[-0.035em] sm:text-3xl`}>Why consider SBA 7(a) financing?</h2>
                    <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-300">Through the 7(a) program, the U.S. Small Business Administration (SBA) guarantees part of a participating lender’s loan. That can help a business get more time to repay. The guarantee protects the lender. You still owe the full amount.</p>
                  </div>
                  <div className="flex lg:justify-end"><Link href="/sba-7a-loans" onClick={() => trackHomeCta('sba_support', 'home_sba_support', 'Explore SBA Loan Support', '/sba-7a-loans')} className="group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-slate-950">Understand SBA 7(a) <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link></div>
                </div>
                <div className="mt-5 grid gap-2 sm:grid-cols-3">
                  {[
                    ['Longer repayment terms', 'Many business purposes can extend up to 10 years, and real estate can extend up to 25 years. Longer terms may lower the monthly payment.'],
                    ['Flexible uses of funds', 'Depending on lender and program fit, funds may support working capital, equipment, owner-occupied real estate, acquisitions, or refinancing.'],
                    ['Real underwriting still applies', 'The lender issues the loan and still evaluates cash flow, credit, collateral, ownership, documents, and required guaranties.'],
                  ].map(([title, text]) => <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4"><p className="text-sm font-extrabold text-white">{title}</p><p className="mt-1.5 text-xs leading-5 text-slate-300">{text}</p></div>)}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-semibold text-cyan-50"><span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">Up to $5 million</span><span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">Lender-issued</span><span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">Partial SBA guaranty</span></div>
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
          <SectionHeading eyebrow="Client experiences" title="What business owners say about our team" description="These clients describe their own experiences with our lending support. Financing outcomes vary by business and lender." />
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

      <section id="loan-faq" className="scroll-mt-20 bg-white py-10 sm:py-14" data-home-reveal data-analytics-section="loan_faq" data-analytics-label="Loan FAQ">
        <div className="mx-auto grid max-w-7xl items-start gap-6 px-4 sm:px-6 lg:grid-cols-[1fr_2fr] lg:gap-12 lg:px-8">
          <div>
            <SectionHeading eyebrow="Frequently asked questions" title="Your first business loan, in plain English." description="Learn what lenders look for, what the numbers mean and when you might need help." />
            <div className="mt-5 flex flex-wrap gap-5 text-sm font-bold text-cyan-800 underline underline-offset-4">
              <Link href="/faq">Search all FAQs</Link>
              <Link href="/loan-guides">Browse loan guides</Link>
              <Link href="/blog">Read business loan examples</Link>
            </div>
          </div>
          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {beginnerQuestions.map(({ question, answer }) => (
              <details key={question} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-bold text-slate-950 hover:text-cyan-800 [&::-webkit-details-marker]:hidden">
                  {question}
                  <span aria-hidden="true" className="text-xl text-cyan-800 group-open:rotate-45">+</span>
                </summary>
                <p className="pb-5 pr-4 leading-7 text-slate-700">{answer}</p>
              </details>
            ))}
            <div className="flex flex-wrap items-center gap-3 py-5 text-sm font-bold">
              <span className="mr-auto text-slate-950">Still have questions?</span>
              <a href="mailto:jonathan@businesslendingadvocate.com" className="rounded-xl bg-cyan-900 px-4 py-3 text-white hover:bg-cyan-800">Email Jonathan</a>
              <a href="tel:210-370-7402" className="py-3 text-cyan-900 underline underline-offset-4">Call 210-370-7402</a>
            </div>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#071824] py-9 text-white sm:py-11" data-home-reveal data-analytics-section="bottom_cta" data-analytics-label="Bottom CTA">
        <div className="home-noise pointer-events-none absolute inset-0 opacity-[0.1]" />
        <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Choose your entry point</p>
          <h2 className={`${headingFont.className} mx-auto mt-2 max-w-3xl text-3xl font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-4xl lg:whitespace-nowrap`}>Ready to check your numbers?</h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">Check your cash flow for free or talk through your loan request with our team.</p>
          <div className="mx-auto mt-5 grid max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
            <Link href="/loan-packaging?phase=validate&analysis=bank" onClick={() => trackHomeCta('bottom_cta', 'home_bottom_analysis', 'Run Free Bank-Level Analysis', '/loan-packaging?phase=validate&analysis=bank')} className="group flex min-h-14 items-center justify-between rounded-xl bg-[#f5c86a] px-4 py-3 text-left font-extrabold text-[#071824] transition hover:bg-[#ffda88]"><span><span className="block text-[11px] uppercase tracking-[0.13em] opacity-70">For borrowers</span>Run Bank-Level Analysis</span><ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>
            <button type="button" onClick={() => { trackHomeCta('bottom_cta', 'home_bottom_funding_interest', 'Discuss My Funding Request', '#funding-interest-modal'); setIsContactModalOpen(true); }} className="group flex min-h-14 w-full items-center justify-between rounded-xl border border-cyan-200/25 bg-cyan-200/[0.09] px-4 py-3 text-left font-extrabold text-white transition hover:bg-cyan-200/[0.15]"><span><span className="block text-[11px] uppercase tracking-[0.13em] text-cyan-200">Need a guided path?</span>Discuss My Request</span><Users className="h-4 w-4 transition group-hover:scale-110" /></button>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-400">
            <span className="inline-flex items-center gap-1.5"><Layers className="h-3.5 w-3.5 text-cyan-300" />Borrower readiness</span>
            <span className="inline-flex items-center gap-1.5"><Target className="h-3.5 w-3.5 text-cyan-300" />Client visibility</span>
            <span className="inline-flex items-center gap-1.5"><Handshake className="h-3.5 w-3.5 text-cyan-300" />Optional expert support</span>
          </div>
        </div>
      </section>
      <ContactFormModal isOpen={isContactModalOpen} onClose={() => setIsContactModalOpen(false)} source="home-funding-interest" />
    </div>
  );
}
