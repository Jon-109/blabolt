'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';

type Props = {
  note: string;
  onBack?: () => void;
  onNext?: () => void;
  backLabel?: string;
  nextLabel?: string;
  nextDisabled?: boolean;
};

export default function LoanJourneyStepFooter({
  note,
  onBack,
  onNext,
  backLabel = 'Back',
  nextLabel = 'Continue',
  nextDisabled = false,
}: Props) {
  return (
    <div className="sticky bottom-3 z-20 mt-4 rounded-2xl border border-slate-200 bg-white/95 p-3 pr-20 shadow-[0_18px_45px_-24px_rgba(15,23,42,0.55)] backdrop-blur sm:pr-[17.5rem]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-xs leading-5 text-slate-500">{note}</p>
        <div className="flex shrink-0 gap-2">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 sm:flex-none"
            >
              <ArrowLeft className="h-4 w-4" />
              {backLabel}
            </button>
          ) : null}
          {onNext ? (
            <button
              type="button"
              onClick={onNext}
              disabled={nextDisabled}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-black text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
            >
              {nextLabel}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
