'use client';

import { useRef, useState } from 'react';
import { trackCalculatorInteraction } from '@/lib/analytics';

export default function CaseMath({ rows, operation, slug }: { rows: [string, number][]; operation: '+' | '-'; slug: string }) {
  const defaults = rows.slice(0, 2).map(([, amount]) => String(amount));
  const [values, setValues] = useState(defaults);
  const tracked = useRef(false);
  const valid = values.every(value => value.trim() && Number(value) >= 0 && Number(value) < 1e12);
  const result = Number(values[0]) + (operation === '+' ? 1 : -1) * Number(values[1]);
  const output = rows[2];
  if (!output) return null;
  return (
    <section id="worksheet" className="mt-6 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      <h3 className="font-serif text-2xl font-bold">Try your own numbers</h3>
      <p className="mt-2 text-sm text-slate-600">Amounts in dollars. The chart keeps the original example. Your figures stay in this browser.</p>
      <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
        {rows.slice(0, 2).map(([label], index) => (
          <div className={`min-w-0 ${index ? 'contents' : ''}`} key={index}>
            {index === 1 && <span className="text-center text-2xl font-bold text-cyan-800 sm:pb-2">{operation}</span>}
            <label className="block min-w-0 text-sm font-semibold">{label}
              <input type="number" inputMode="decimal" min="0" step="any" value={values[index]}
                className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 px-3 text-base font-normal focus:ring-2 focus:ring-cyan-700"
                onChange={event => {
                  setValues(values.map((value, i) => i === index ? event.target.value : value));
                  if (!tracked.current) {
                    tracked.current = true;
                    trackCalculatorInteraction({ page_template: 'blog_article', placement: slug, interaction_name: 'worksheet_edited' });
                  }
                }} />
            </label>
          </div>
        ))}
      </div>
      <div role="status" aria-atomic="true" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#092534] p-4 text-sm text-white">
        {valid ? <>{output[0]}<strong className="break-all text-xl tabular-nums text-amber-200">{result.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</strong></> : 'Enter two nonnegative amounts below one trillion.'}
      </div>
      <button type="button" className="mt-2 min-h-11 text-sm font-bold text-cyan-900 underline" onClick={() => setValues(defaults)}>Reset example</button>
    </section>
  );
}
