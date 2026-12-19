'use client';

import { BarChart3, CheckCircle2, FileCheck2, FileText, Handshake, Lock, type LucideIcon } from 'lucide-react';

import { trackCtaClick } from '@/lib/analytics';

export type LoanJourneyPhase = 'prequalify' | 'validate' | 'documents' | 'cover-letter' | 'deliver';

type PhaseDefinition = {
  id: LoanJourneyPhase;
  title: string;
  shortTitle: string;
  description: string;
  access: 'free' | 'locked' | 'included';
  icon: LucideIcon;
};

export const LOAN_JOURNEY_PHASES: PhaseDefinition[] = [
  {
    id: 'prequalify',
    title: 'Pre-qualify',
    shortTitle: 'Pre-qualify',
    description: 'Answer a few plain-English questions and get a directional readiness recommendation.',
    access: 'free',
    icon: BarChart3,
  },
  {
    id: 'validate',
    title: 'Validate cash flow',
    shortTitle: 'Validate',
    description: 'Use the free bank-level analysis to test whether the numbers support the payment.',
    access: 'free',
    icon: FileCheck2,
  },
  {
    id: 'documents',
    title: 'Documents + templates',
    shortTitle: 'Documents',
    description: 'Collect lender evidence and complete guided financial templates in one checklist.',
    access: 'locked',
    icon: FileText,
  },
  {
    id: 'cover-letter',
    title: 'Cover letter',
    shortTitle: 'Cover letter',
    description: 'Turn the numbers and use of funds into a clear lender-facing story.',
    access: 'locked',
    icon: FileText,
  },
  {
    id: 'deliver',
    title: 'Deliver + find a deal',
    shortTitle: 'Deliver',
    description: 'Download and share the package yourself, or use brokered lender outreach.',
    access: 'locked',
    icon: Handshake,
  },
];

type Props = {
  activePhase: LoanJourneyPhase;
  hasPackageAccess?: boolean;
  readinessComplete?: boolean;
  validationComplete?: boolean;
  onPhaseSelect?: (phase: LoanJourneyPhase) => void;
  compact?: boolean;
};

export default function LoanJourneyPhaseNav({
  activePhase,
  hasPackageAccess = false,
  readinessComplete = false,
  validationComplete = false,
  onPhaseSelect,
  compact = false,
}: Props) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-5 md:overflow-visible md:pb-0" aria-label="Loan readiness workflow phases">
      {LOAN_JOURNEY_PHASES.map((phase, index) => {
        const Icon = phase.icon;
        const active = activePhase === phase.id;
        const free = phase.access === 'free';
        const unlocked = free || hasPackageAccess;
        const complete =
          (phase.id === 'prequalify' && readinessComplete) ||
          (phase.id === 'validate' && validationComplete);

        return (
          <button
            key={phase.id}
            type="button"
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
            aria-current={active ? 'step' : undefined}
            className={`group relative min-h-[88px] min-w-[188px] rounded-2xl border p-3 text-left transition md:min-h-[104px] md:min-w-0 ${
              active
                ? 'border-cyan-700 bg-[#0b3345] text-white shadow-[0_18px_40px_-28px_rgba(8,51,69,0.9)]'
                : unlocked
                  ? 'border-slate-200 bg-white text-slate-900 hover:border-cyan-300 hover:bg-cyan-50/50'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 hover:bg-amber-50/50'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active ? 'bg-white/10 text-amber-300' : unlocked ? 'bg-cyan-50 text-cyan-800' : 'bg-slate-200 text-slate-500'}`}>
                <Icon className="h-4 w-4" />
              </span>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-[0.09em] ${
                complete
                  ? 'bg-emerald-100 text-emerald-800'
                  : free
                    ? active ? 'bg-emerald-300 text-emerald-950' : 'bg-emerald-100 text-emerald-800'
                    : unlocked
                      ? active ? 'bg-cyan-300 text-cyan-950' : 'bg-cyan-100 text-cyan-800'
                      : 'bg-amber-100 text-amber-800'
              }`}>
                {complete ? <CheckCircle2 className="h-3 w-3" /> : !unlocked ? <Lock className="h-3 w-3" /> : null}
                {complete ? 'Done' : free ? 'Free' : unlocked ? 'Included' : 'Locked'}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className={`text-[10px] font-black uppercase tracking-[0.14em] ${active ? 'text-cyan-200' : 'text-slate-400'}`}>Step {index + 1}</span>
              <p className={`text-sm font-black ${active ? 'text-white' : 'text-slate-950'}`}>{compact ? phase.shortTitle : phase.title}</p>
            </div>
            {!compact ? (
              <p className={`mt-1 hidden text-xs leading-5 md:block ${active ? 'text-slate-300' : 'text-slate-500'}`}>{phase.description}</p>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
