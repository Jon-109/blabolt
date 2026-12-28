type TemplateActionsProps = {
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
  disabled?: boolean;
  status: string;
  pdfUrl?: string | null;
};

export default function TemplateActions({
  onBack, onNext, nextLabel = 'Continue', disabled, status, pdfUrl,
}: TemplateActionsProps) {
  return (
    <div className="sticky bottom-0 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-sm backdrop-blur sm:px-5">
      {onBack && (
        <button type="button" onClick={onBack} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Back
        </button>
      )}
      <span role="status" className={`text-xs ${status === 'Save failed' ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>
        {status}
      </span>
      {pdfUrl && (
        <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-blue-700 underline">
          Last PDF
        </a>
      )}
      <button
        type="button"
        onClick={onNext}
        disabled={disabled}
        className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
      >
        {nextLabel}
      </button>
    </div>
  );
}
