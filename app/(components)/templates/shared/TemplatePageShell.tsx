'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import TemplateSections, { type TemplateNavigation } from './TemplateSections';

type StatusTone = 'neutral' | 'saving' | 'saved' | 'error';

interface TemplatePageShellProps {
  title: string;
  subtitle: string;
  description: string;
  metricLabel: string;
  metricValue: string;
  metricSubvalue?: string;
  metricContent?: ReactNode;
  statusLabel?: string;
  statusTone?: StatusTone;
  hideStatusOnMobile?: boolean;
  hideMetricOnMobile?: boolean;
  showEyebrow?: boolean;
  metricClassName?: string;
  compactHero?: boolean;
  fullWidthBelowHero?: ReactNode;
  navigation?: TemplateNavigation;
  children: ReactNode;
}

const statusToneClassName: Record<StatusTone, string> = {
  neutral: 'bg-slate-300',
  saving: 'bg-amber-500 animate-pulse',
  saved: 'bg-emerald-500',
  error: 'bg-rose-500',
};

export default function TemplatePageShell({
  title,
  subtitle,
  description,
  metricLabel,
  metricValue,
  metricSubvalue,
  metricContent,
  statusLabel,
  statusTone = 'neutral',
  navigation,
  hideStatusOnMobile = Boolean(navigation),
  hideMetricOnMobile = Boolean(navigation),
  showEyebrow = !navigation,
  metricClassName = 'max-w-xs',
  compactHero = Boolean(navigation),
  fullWidthBelowHero,
  children,
}: TemplatePageShellProps) {
  const searchParams = useSearchParams();
  const workspace = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const activeIndex = navigation?.activeIndex;
  const previousIndex = useRef(activeIndex);
  useEffect(() => {
    if (previousIndex.current === activeIndex) return;
    previousIndex.current = activeIndex;
    if (content.current?.contains(document.activeElement) && document.activeElement?.matches('input, select, textarea')) return;
    content.current?.focus({ preventScroll: true });
    if ((workspace.current?.getBoundingClientRect().top ?? 0) < 64) {
      workspace.current?.scrollIntoView({ block: 'start' });
    }
  }, [activeIndex]);
  const source = searchParams.get('source');
  const returnTo = searchParams.get('returnTo');
  const loanRequestId = searchParams.get('loanRequestId');
  const showLoanPackageReturn = searchParams.get('embedded') !== '1' && (source === 'loan-packaging' || returnTo === 'loan-package');

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#dbeafe_0%,_#f8fafc_36%,_#f3f4f6_100%)] text-slate-900">
      <section className="relative overflow-hidden bg-gradient-to-r from-slate-950 via-slate-900 to-blue-950 text-slate-100">
        <div className="absolute inset-0 opacity-20 bg-[linear-gradient(120deg,_#ffffff1a_0%,_transparent_52%)]" />
        <div className={`relative mx-auto max-w-7xl px-4 sm:px-6 ${compactHero ? 'py-6 sm:py-7' : 'py-8 sm:py-10'}`}>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="max-w-3xl space-y-2.5">
              {showEyebrow ? (
                <p className="inline-flex items-center rounded-full border border-blue-300/40 bg-blue-300/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]">
                  Guided Template
                </p>
              ) : null}
              <h1 className={navigation ? 'text-balance text-2xl font-semibold tracking-tight sm:text-3xl' : 'overflow-hidden text-ellipsis whitespace-nowrap text-[clamp(1.08rem,5.4vw,1.45rem)] font-semibold tracking-tight sm:text-4xl'}>
                {title}
              </h1>
              {subtitle ? <p className="text-sm text-slate-300 sm:text-base">{subtitle}</p> : null}
              {description && <p className="text-sm text-slate-300">{description}</p>}
              {statusLabel ? (
                <div
                  className={`${hideStatusOnMobile ? 'hidden sm:inline-flex ' : 'inline-flex '}items-center gap-2 rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-200`}
                >
                  <span className={`h-2 w-2 rounded-full ${statusToneClassName[statusTone]}`} />
                  {statusLabel}
                </div>
              ) : null}
            </div>

            {navigation && hideMetricOnMobile && (
              <details className="text-sm md:hidden">
                <summary className="cursor-pointer font-medium text-slate-200">{metricLabel} {metricValue}</summary>
                {metricContent ?? <p className="mt-1 text-slate-300">{metricSubvalue}</p>}
              </details>
            )}
            <div className={`${hideMetricOnMobile ? 'hidden md:block ' : ''}w-full ${metricClassName} rounded-2xl border border-slate-700 bg-slate-900/60 p-4`}>
              {metricContent ? (
                metricContent
              ) : (
                <>
                  <p className="text-[11px] uppercase tracking-[0.08em] text-slate-400">{metricLabel}</p>
                  <p className="mt-2 text-3xl font-bold text-white">{metricValue}</p>
                  {metricSubvalue ? <p className="mt-1 text-xs text-slate-300">{metricSubvalue}</p> : null}
                </>
              )}
            </div>
          </div>
        </div>
      </section>
      {fullWidthBelowHero}
      {showLoanPackageReturn ? (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 sm:flex-row sm:items-center sm:justify-between">
            <span>You’re completing this template as part of your loan package checklist.</span>
            <Link
              href={loanRequestId ? `/loan-packaging?loanRequestId=${loanRequestId}` : '/loan-packaging'}
              className="inline-flex items-center justify-center rounded-md border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              ← Back to Loan Package
            </Link>
          </div>
        </div>
      ) : null}
      <main ref={workspace} className={`mx-auto max-w-7xl scroll-mt-16 px-4 py-5 sm:px-6 sm:py-6 ${navigation ? 'grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-6' : 'space-y-5'}`}>
        {navigation ? (
          <>
            <TemplateSections {...navigation} />
            <div ref={content} tabIndex={-1} role="region" aria-label={navigation.sections[activeIndex ?? 0]?.title} className="min-w-0 space-y-5 outline-none">
              {children}
            </div>
          </>
        ) : children}
      </main>
    </div>
  );
}
