import { calculateDscrBenchmarkMath, DSCR_BENCHMARK } from '@/lib/financial/dscr';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export default function RepaymentGuidance({ cashFlow, payments }: { cashFlow: number; payments: number }) {
  if (!Number.isFinite(cashFlow) || !Number.isFinite(payments) || payments <= 0) return null;
  const gap = calculateDscrBenchmarkMath(cashFlow, payments);
  const short = gap.cashFlowIncreaseNeeded > 0;
  return (
    <section className={`rounded-xl border p-4 text-sm leading-6 ${short ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-cyan-200 bg-cyan-50 text-cyan-950'}`}>
      <h3 className="font-black">{short ? 'What could hold this request back?' : 'How much room is left after payments?'}</h3>
      <p className="mt-1">
        At {DSCR_BENCHMARK.toFixed(2)}x debt coverage, {dollars.format(payments)} in monthly payments calls for about {dollars.format(payments * DSCR_BENCHMARK)} in monthly cash flow.
        {' '}Your figures show {dollars.format(cashFlow)}.
      </p>
      <p className="mt-1 font-semibold">
        {short ? (
          <>To reach that benchmark, document about {dollars.format(Math.ceil(gap.cashFlowIncreaseNeeded))} more recurring cash flow per month.
            {cashFlow > 0 && <> Alternatively, cut total monthly payments by about {dollars.format(Math.ceil(gap.debtServiceReductionNeeded))}. Try a smaller request or a larger down payment.</>}
          </>
        ) : <>That leaves about {dollars.format(gap.cashFlowSurplusAfterDebt)} per month after debt payments. Check that slower months and unexpected costs are covered too.</>}
      </p>
      <p className="mt-2 text-xs">This is a planning benchmark, not an approval decision. Lenders may use different cash-flow adjustments and also review credit, operating history and collateral.</p>
    </section>
  );
}
