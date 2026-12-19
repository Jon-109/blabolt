'use client';

import { CheckCircle2, Lock } from 'lucide-react';

import { trackCtaClick } from '@/lib/analytics';
import {
  LOAN_JOURNEY_PHASES,
  type LoanJourneyPhase,
  type LoanJourneyPhaseProgress,
} from './loan-journey-phases';

export type { LoanJourneyPhase, LoanJourneyPhaseProgress } from './loan-journey-phases';

type Props = {
  activePhase: LoanJourneyPhase;
  hasPackageAccess?: boolean;
  readinessComplete?: boolean;
  validationComplete?: boolean;
  progress?: Partial<Record<LoanJourneyPhase, LoanJourneyPhaseProgress>>;
  onPhaseSelect?: (phase: LoanJourneyPhase) => void;
};

function clampPercent(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export default function LoanJourneyPhaseNav({
  activePhase,
  hasPackageAccess = false,
  readinessComplete = false,
  validationComplete = false,
  progress,
  onPhaseSelect,
}: Props) {
  return (
    <div
      className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white/95 p-1 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:grid md:grid-cols-5 md:overflow-visible"
      role="tablist"
      aria-label="Loan readiness workflow phases"
    >
      {LOAN_JOURNEY_PHASES.map((phase, index) => {
        const Icon = phase.icon;
        const active = activePhase === phase.id;
        const free = phase.access === 'free';
        const unlocked = free || hasPackageAccess;
        const phaseProgress = progress?.[phase.id];
        const complete =
          phaseProgress?.complete ??
          ((phase.id === 'prequalify' && readinessComplete) ||
            (phase.id === 'validate' && validationComplete));
        const percent = clampPercent(phaseProgress?.percent ?? (complete ? 100 : null));
        const status = complete ? 'Done' : free ? 'Free' : unlocked ? 'Open' : 'Locked';
        const detail = phaseProgress?.detail;

        return (
          <button
            key={phase.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-current={active ? 'step' : undefined}
            title={detail ? `${phase.title} — ${detail}` : phase.description}
            onClick={() => {
              trackCtaClick({
                page_template: 'loan_packaging_workspace',
                section_id: 'journey_phase_nav',
                cta_id: `select_${phase.id}`,
                cta_label: phase.title,
                destination_url: `/loan-packaging?phase=${phase.id}`,
              });
              onPhaseSelect?.(phase.id);
            }}
            className={`group relative flex h-12 min-w-[154px] items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-xl px-3 text-left transition md:min-w-0 ${
              active
                ? 'bg-[#0b3345] text-white shadow-[0_12px_28px_-20px_rgba(8,51,69,0.85)]'
                : unlocked
                  ? 'text-slate-800 hover:bg-cyan-50 hover:text-cyan-950'
                  : 'text-slate-500 hover:bg-amber-50 hover:text-amber-900'
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                complete
                  ? active
                    ? 'bg-emerald-300 text-emerald-950'
                    : 'bg-emerald-100 text-emerald-700'
                  : active
                    ? 'bg-white/12 text-amber-300'
                    : unlocked
                      ? 'bg-cyan-100 text-cyan-800'
                      : 'bg-slate-200 text-slate-500'
              }`}
            >
              {complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : !unlocked ? <Lock className="h-3 w-3" /> : index + 1}
            </span>
            <Icon className={`hidden h-4 w-4 shrink-0 sm:block ${active ? 'text-cyan-200' : unlocked ? 'text-cyan-700' : 'text-slate-400'}`} />
            <span className="min-w-0">
              <span className={`block truncate text-sm font-black leading-4 ${active ? 'text-white' : 'text-slate-950'}`}>
                {phase.shortTitle}
              </span>
              <span
                className={`mt-0.5 block text-[9px] font-black uppercase tracking-[0.11em] leading-3 ${
                  complete
                    ? active
                      ? 'text-emerald-300'
                      : 'text-emerald-700'
                    : !unlocked
                      ? 'text-amber-700'
                      : active
                        ? 'text-cyan-200'
                        : 'text-slate-400'
                }`}
              >
                Step {index + 1} · {status}
              </span>
            </span>
            {percent != null ? (
              <span className={`absolute bottom-0 left-0 h-0.5 transition-all ${complete ? 'bg-emerald-500' : active ? 'bg-amber-300' : 'bg-cyan-500'}`} style={{ width: `${percent}%` }} />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
