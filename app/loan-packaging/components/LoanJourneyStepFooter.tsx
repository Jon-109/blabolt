'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';

type Props = {
  note: string;
  secondaryAction?: React.ReactNode;
  onBack?: () => void;
  onNext?: () => void;
  backLabel?: string;
  nextLabel?: string;
  nextDisabled?: boolean;
};

export default function LoanJourneyStepFooter({
  note,
  secondaryAction,
  onBack,
  onNext,
  backLabel = 'Back',
  nextLabel = 'Continue',
  nextDisabled = false,
}: Props) {
  return (
    <div className="sticky bottom-0 z-20 mt-4 rounded-t-2xl border border-slate-200 bg-white p-3 pr-20 shadow-[0_18px_45px_-24px_rgba(15,23,42,0.55)] backdrop-blur sm:pr-[17.5rem]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="hidden min-w-0 xl:block text-xs leading-5 text-slate-500">{note}</p>
        <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 lg:px-4 lg:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className={secondaryAction ? 'sr-only lg:not-sr-only' : ''}>{backLabel}</span>
            </button>
          ) : null}
          {secondaryAction}
          {onNext ? (
            <button
              type="button"
              onClick={onNext}
              disabled={nextDisabled}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-slate-950 px-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 lg:flex-none lg:px-4 lg:text-sm"
            >
              {nextLabel}
              <ArrowRight className="hidden h-4 w-4 lg:block" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
