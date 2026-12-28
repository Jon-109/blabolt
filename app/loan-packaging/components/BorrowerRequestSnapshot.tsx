import type { ReactNode } from 'react';

export type BorrowerRequestSnapshotItem = {
  label: string;
  value: string;
};

type Props = {
  items: BorrowerRequestSnapshotItem[];
  action?: ReactNode;
  trailing?: ReactNode;
};

export default function BorrowerRequestSnapshot({ items, action, trailing }: Props) {
  return (
    <section className="border-b border-slate-200 bg-white/95 text-slate-900 shadow-sm" aria-label="Borrower request snapshot">
      <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-5 xl:px-7">
        <div className="flex min-h-12 items-center justify-center gap-2 py-1.5">
          <div className="flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex shrink-0 items-center gap-2 pr-1">
              <span className="h-2 w-2 rounded-full bg-cyan-600" aria-hidden="true" />
              <span className="hidden whitespace-nowrap text-[11px] font-black uppercase tracking-[0.13em] text-slate-500 sm:inline">
                Request snapshot
              </span>
            </div>

            {items.map((item, index) => (
              <div key={item.label} className="contents" title={`${item.label}: ${item.value}`}>
                <span className={`shrink-0 pl-2 text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400 ${index > 0 ? 'border-l border-slate-200' : ''}`}>
                  {item.label}
                </span>
                <span className={`mr-1 shrink-0 whitespace-nowrap text-xs font-black text-slate-950 ${['Borrower', 'Business', 'Purpose'].includes(item.label) ? 'truncate lg:min-w-[8ch] lg:shrink' : ''}`}>
                  {item.value}
                </span>
              </div>
            ))}

            {trailing ? <div className="flex shrink-0 items-center gap-3 border-l border-slate-200 pl-3">{trailing}</div> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </div>
    </section>
  );
}
