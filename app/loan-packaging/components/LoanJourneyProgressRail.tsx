'use client';

import type { ReactNode } from 'react';
import { ArrowRight, CheckCircle2, Circle, Lock } from 'lucide-react';

import { LOAN_JOURNEY_PHASES, type LoanJourneyPhase } from './LoanJourneyPhaseNav';

export type LoanJourneyPhaseProgress = {
  percent?: number | null;
  detail?: string | null;
  complete?: boolean;
};

type Props = {
  activePhase: LoanJourneyPhase;
  hasPackageAccess?: boolean;
  readinessComplete?: boolean;
  validationComplete?: boolean;
  progress?: Partial<Record<LoanJourneyPhase, LoanJourneyPhaseProgress>>;
  nextAction?: string | null;
  accountNote?: ReactNode;
  onPhaseSelect?: (phase: LoanJourneyPhase) => void;
};

function clampPercent(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export default function LoanJourneyProgressRail({
  activePhase,
  hasPackageAccess = false,
  readinessComplete = false,
  validationComplete = false,
  progress,
  nextAction,
  accountNote,
  onPhaseSelect,
}: Props) {
  return (
    <aside className="sticky top-6 max-h-[calc(100dvh-3rem)] self-start overflow-y-auto rounded-[1.5rem] border border-slate-200 bg-white/95 p-4 shadow-sm" aria-label="Loan journey progress">
      <div className="border-b border-slate-100 pb-4">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-800">Your loan journey</p>
        <p className="mt-1 text-sm leading-5 text-slate-600">Follow the phases in order. Free steps come first; the full package unlocks only after packaging or brokering access.</p>
      </div>

      <div className="mt-4 space-y-2">
        {LOAN_JOURNEY_PHASES.map((phase, index) => {
          const Icon = phase.icon;
          const active = activePhase === phase.id;
          const free = phase.access === 'free';
          const unlocked = free || hasPackageAccess;
          const phaseProgress = progress?.[phase.id];
          const complete = phaseProgress?.complete ??
            ((phase.id === 'prequalify' && readinessComplete) ||
            (phase.id === 'validate' && validationComplete));
          const percent = clampPercent(phaseProgress?.percent ?? (complete ? 100 : 0));

          return (
            <button
              key={phase.id}
              type="button"
              onClick={() => onPhaseSelect?.(phase.id)}
              aria-current={active ? 'step' : undefined}
              className={`w-full rounded-2xl border p-3 text-left transition ${
                active
                  ? 'border-cyan-700 bg-[#0b3345] text-white shadow-[0_16px_34px_-26px_rgba(8,51,69,0.9)]'
                  : unlocked
                    ? 'border-slate-200 bg-white text-slate-900 hover:border-cyan-300 hover:bg-cyan-50/50'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 hover:bg-amber-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-white/10 text-amber-300' : unlocked ? 'bg-cyan-50 text-cyan-800' : 'bg-slate-200 text-slate-500'}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-black ${active ? 'text-white' : 'text-slate-950'}`}>{index + 1}. {phase.title}</span>
                    {complete ? (
                      <CheckCircle2 className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`} />
                    ) : !unlocked ? (
                      <Lock className="h-4 w-4 shrink-0 text-amber-600" />
                    ) : (
                      <Circle className={`h-4 w-4 shrink-0 ${active ? 'text-slate-400' : 'text-slate-300'}`} />
                    )}
                  </span>
                  <span className={`mt-1 block text-xs leading-5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>{phase.description}</span>
                  <span className="mt-2 flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.09em]">
                    <span className={complete ? 'text-emerald-600' : !unlocked ? 'text-amber-700' : active ? 'text-cyan-200' : 'text-slate-500'}>
                      {complete ? 'Done' : !unlocked ? 'Locked preview' : free ? 'Free' : 'Included'}
                    </span>
                    {percent != null ? <span className={active ? 'text-slate-300' : 'text-slate-400'}>{percent}%</span> : null}
                  </span>
                  {percent != null ? (
                    <span className={`mt-1.5 block h-1.5 overflow-hidden rounded-full ${active ? 'bg-white/15' : 'bg-slate-100'}`}>
                      <span className={`block h-full rounded-full transition-all ${complete ? 'bg-emerald-500' : active ? 'bg-amber-300' : 'bg-cyan-600'}`} style={{ width: `${percent}%` }} />
                    </span>
                  ) : null}
                  {phaseProgress?.detail ? <span className={`mt-1.5 block text-[11px] font-semibold ${active ? 'text-slate-300' : 'text-slate-500'}`}>{phaseProgress.detail}</span> : null}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {nextAction ? (
        <div className="mt-4 rounded-2xl border border-cyan-200 bg-cyan-50 p-4">
          <p className="text-xs font-black uppercase tracking-[0.12em] text-cyan-800">Recommended next action</p>
          <p className="mt-1.5 text-sm font-bold leading-5 text-cyan-950">{nextAction}</p>
        </div>
      ) : null}

      {accountNote ? <div className="mt-4">{accountNote}</div> : null}
    </aside>
  );
}
