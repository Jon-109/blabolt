'use client';

import { useRef, useState } from 'react';
import { trackCalculatorInteraction } from '@/lib/analytics';
import { getWorksheet, type WorksheetId } from '@/lib/industry-worksheets';

export default function Worksheet({ id }: { id: WorksheetId }) {
  const { title, inputs, calculate } = getWorksheet(id);
  const defaults = inputs.map(([, value]) => String(value));
  const [values, setValues] = useState(defaults);
  const interacted = useRef(false);
  const result = values.every(value => value.trim() && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) < 1e12)
    ? calculate(...values.map(Number))
    : 'Enter a nonnegative number below one trillion in each field.';

  return (
    <section id="worksheet" className="mt-8 scroll-mt-24 rounded-2xl border border-cyan-900/20 bg-white p-5 shadow-sm sm:p-7">
      <h2 className="font-serif text-2xl font-bold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Enter your own figures to update the results below. The chart above keeps the original example. Calculations run in your browser.</p>
      {['loanComparison', 'capacity', 'salesTarget'].includes(id) && <p className="mt-2 text-sm leading-6 text-slate-600">Assumes fixed rates and equal monthly payments through payoff. Excludes fees. These are illustrations, not offers or an eligibility check.</p>}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {inputs.map(([label], index) => (
          <label key={label} className="flex flex-col justify-between gap-1 text-sm font-semibold">
            {label}
            <input type="number" min="0" step="any" inputMode="decimal" value={values[index]}
              onChange={e => {
                setValues(values.map((value, i) => i === index ? e.target.value : value));
                if (!interacted.current) {
                  interacted.current = true;
                  trackCalculatorInteraction({
                    page_template: 'blog_article', placement: id, interaction_name: 'worksheet_edited',
                  });
                }
              }}
              className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base font-normal tabular-nums focus:ring-2 focus:ring-cyan-800" />
          </label>
        ))}
      </div>
      <div role="status" aria-atomic="true" className="mt-5 space-y-3 rounded-xl bg-[#092534] p-4 text-white">
        {typeof result === 'string' ? result : result.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            {label}<strong className="break-all text-xl tabular-nums text-amber-200">{value}</strong>
          </div>
        ))}
      </div>
      <button type="button" className="mt-2 min-h-11 text-sm font-bold text-cyan-900 underline" onClick={() => setValues(defaults)}>Reset example</button>
    </section>
  );
}
