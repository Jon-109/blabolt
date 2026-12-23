import { z } from 'zod';

const amount = z.number().finite().nullish();
const yearSchema = z.object({
  label: z.string(),
  revenue: amount,
  netIncome: amount,
  ebitda: amount,
  adjustedEbitda: amount,
  debtService: amount,
  dscr: amount,
});

type Year = z.infer<typeof yearSchema>;
const metrics: [string, Exclude<keyof Year, 'label'>][] = [
  ['Revenue', 'revenue'],
  ['Net income', 'netIncome'],
  ['EBITDA', 'ebitda'],
  ['Adjusted EBITDA', 'adjustedEbitda'],
  ['Debt payments incl. new loan', 'debtService'],
  ['Debt coverage (DSCR)', 'dscr'],
];
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export default function LenderLetter({ name, address, content, summary }: {
  name: string;
  address: string;
  content: string;
  summary: unknown;
}) {
  const parsed = z.object({ years: z.array(yearSchema).max(3) }).safeParse(summary);
  const years = parsed.success ? parsed.data.years : [];
  const greeting = /^(?:Dear [^\n]+|To whom it may concern)[,:]?\s*$/im;
  const text = greeting.test(content)
    ? content
    : `Dear Lending Team,\n\n${content}`;
  const closing = text.search(/^Sincerely[,:]?\s*$/im);
  const body = closing < 0 ? text : text.slice(0, closing);
  return (
    <article className="break-words bg-white font-serif text-[15px] leading-6 text-slate-900">
      <header className="mb-5 border-b border-slate-300 pb-4">
        <h2 className="text-2xl font-semibold leading-tight tracking-tight text-slate-950">{name}</h2>
        {address && <p className="mt-1 whitespace-pre-line font-sans text-xs leading-5 text-slate-600">{address}</p>}
      </header>
      {!/^re:/im.test(content) && <p className="mb-4 font-sans text-sm font-semibold text-slate-800">Re: Business financing request</p>}
      <div className="space-y-3">
        {body.trim().split(/\n\s*\n/).map((paragraph, index) => (
          <p key={index} className={`whitespace-pre-wrap [orphans:2] [widows:2] ${/^re:/i.test(paragraph) ? 'font-sans text-sm font-semibold text-slate-800' : ''}`}>{paragraph}</p>
        ))}
      </div>
      {years.length > 0 && (
        <section className="my-5 break-inside-avoid font-sans">
          <h3 className="border-b border-slate-800 pb-1 text-sm font-bold">Cash flow and repayment capacity</h3>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-right text-xs tabular-nums">
              <thead><tr><th className="py-2 text-left">Period</th>{years.map(year => <th key={year.label}>{year.label}</th>)}</tr></thead>
              <tbody>{metrics.filter(([, key]) => years.some(year => year[key] != null)).map(([label, key]) => (
                <tr key={key} className="border-t last:bg-slate-100 last:font-bold">
                  <th scope="row" className="py-1.5 text-left font-medium">{label}</th>
                  {years.map(year => {
                    const value = year[key];
                    return <td key={year.label} className="whitespace-nowrap pl-2">{value == null ? '—' : key === 'dscr' ? `${value.toFixed(2)}×` : dollars.format(value)}</td>;
                  })}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-slate-600">EBITDA is earnings before interest, taxes, depreciation and amortization. DSCR compares adjusted earnings with payments due in the same period.</p>
        </section>
      )}
      {closing >= 0 && <div className="mt-5 break-inside-avoid whitespace-pre-wrap">{text.slice(closing).replace(/^(Sincerely[,:]?)\s*\n/i, '$1\n\n')}</div>}
    </article>
  );
}
