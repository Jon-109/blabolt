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
  demo?: boolean;
  hasPackageAccess?: boolean;
  pendingAccount?: boolean;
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
  demo = false,
  hasPackageAccess = false,
  pendingAccount = false,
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
        const unavailable = pendingAccount && phase.id !== 'prequalify';
        const unlocked = !unavailable && (free || hasPackageAccess);
        const phaseProgress = progress?.[phase.id];
        const complete =
          phaseProgress?.complete ??
          ((phase.id === 'prequalify' && readinessComplete) ||
            (phase.id === 'validate' && validationComplete));
        const percent = clampPercent(phaseProgress?.percent ?? (complete ? 100 : null));
        const status = unavailable ? 'Locked' : complete ? 'Done' : free ? 'Free' : unlocked ? 'Open' : 'Locked';
        const detail = phaseProgress?.detail;

        return (
          <button
            key={phase.id}
            type="button"
            role="tab"
            disabled={unavailable}
            aria-selected={active}
            aria-current={active ? 'step' : undefined}
            title={detail ? `${phase.title}: ${detail}` : phase.description}
            onClick={() => {
              if (!demo) trackCtaClick({
                page_template: 'loan_packaging_workspace',
                section_id: 'journey_phase_nav',
                cta_id: `select_${phase.id}`,
                cta_label: phase.title,
                destination_url: `/loan-packaging?phase=${phase.id}`,
              });
              onPhaseSelect?.(phase.id);
            }}
            className={`group relative flex h-9 min-w-max items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-xl px-2.5 text-left transition md:min-w-0 md:px-2 ${
              active
                ? 'bg-[#0b3345] text-white shadow-[0_12px_28px_-20px_rgba(8,51,69,0.85)]'
                : unlocked
                  ? 'text-slate-800 hover:bg-cyan-50 hover:text-cyan-950'
                  : 'text-slate-500 hover:bg-amber-50 hover:text-amber-900'
            }`}
          >
            {complete ? (
              <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`} />
            ) : !unlocked ? (
              <Lock className="h-3 w-3 shrink-0 text-amber-600" />
            ) : (
              <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-cyan-200' : 'text-cyan-700'}`} />
            )}
            <span className={`shrink-0 text-[9px] font-black uppercase tracking-[0.1em] ${active ? 'text-cyan-200' : 'text-slate-400'}`}>
              Step {index + 1}
            </span>
            <span className={`min-w-0 truncate text-[13px] font-black leading-4 ${active ? 'text-white' : unlocked ? 'text-slate-950' : 'text-slate-600'}`}>
              {phase.shortTitle}
            </span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.08em] ${
                complete
                  ? active
                    ? 'bg-emerald-300/20 text-emerald-200'
                    : 'bg-emerald-100 text-emerald-700'
                  : !unlocked
                    ? 'bg-amber-100 text-amber-700'
                    : active
                      ? 'bg-white/10 text-cyan-100'
                      : 'bg-slate-100 text-slate-500'
              }`}
            >
              {status}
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
