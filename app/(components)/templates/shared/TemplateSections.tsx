'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

export type TemplateNavigation = {
  sections: { title: string; answered: number; total: number }[];
  activeIndex: number;
  percent: number;
  onSelect: (index: number) => void;
};

export default function TemplateSections({ sections, activeIndex, percent, onSelect }: TemplateNavigation) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const active = sections[activeIndex];

  return (
    <nav aria-label="Template sections" className="self-start rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
      <div className="border-b border-slate-100 px-4 py-4">
        <div className="mb-2 flex items-baseline justify-between text-sm font-semibold">
          <span>Form progress</span>
          <span className="tabular-nums">{percent}%</span>
        </div>
        <div role="progressbar" aria-label="Form progress" aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-teal-600 motion-safe:transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <button
        type="button"
        aria-controls={listId}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold lg:hidden"
      >
        <span className="flex-1">{active?.title ?? 'Sections'}</span>
        {active && <span className="tabular-nums text-slate-600">{active.answered}/{active.total}</span>}
        <ChevronDown aria-hidden className={`h-4 w-4 ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <div id={listId} className={`${expanded ? 'block' : 'hidden'} p-2 lg:block`}>
        <div className="flex justify-between px-2 py-2 text-xs font-medium text-slate-500">
          <span>Section</span><span>Completed</span>
        </div>
        {sections.map(({ title, answered, total }, index) => {
          const current = activeIndex === index;
          const complete = total > 0 && answered === total;
          return (
            <button
              key={title}
              type="button"
              aria-current={current ? 'step' : undefined}
              onClick={() => {
                setExpanded(false);
                onSelect(index);
              }}
              className={`flex min-h-12 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm focus-visible:outline-blue-600 ${
                current ? 'bg-slate-900 font-semibold text-white' : 'font-medium text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs ${
                complete ? 'bg-teal-100 text-teal-800' : current ? 'bg-white/15' : 'bg-slate-100 text-slate-600'
              }`}>
                {complete ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <span className="flex-1">{title}</span>
              <span className={`text-xs tabular-nums ${current ? 'text-white' : complete ? 'text-teal-700' : 'text-slate-500'}`}>
                {answered}<span aria-hidden>/</span><span className="sr-only"> of </span>{total}
                <span className="sr-only"> completed</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
