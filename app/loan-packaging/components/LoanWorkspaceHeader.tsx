import { ShieldCheck } from 'lucide-react';

type Props = {
  headingClassName?: string;
  nextWorkflowAction: string;
  percent: number;
  completed: number;
  total: number;
  demo?: boolean;
  embedded?: boolean;
};

export default function LoanWorkspaceHeader({ headingClassName = 'font-black', nextWorkflowAction, percent, completed, total, demo, embedded }: Props) {
  const Title = embedded ? 'h3' : 'h1';
  return (
    <section className="relative overflow-hidden bg-gradient-to-r from-slate-950 via-slate-900 to-blue-950 text-slate-100">
      <div className="absolute inset-0 opacity-20 bg-[linear-gradient(135deg,_#ffffff20_0%,_transparent_55%)]" />
      <div className="relative mx-auto w-full max-w-[1600px] px-6 py-2.5 xl:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 max-w-4xl flex-1">
            <p className="hidden items-center gap-2 rounded-full border border-blue-300/30 bg-blue-300/10 px-3 py-1 text-[11px] font-semibold tracking-[0.08em] uppercase sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              {demo ? 'Interactive sample · Changes stay in this demo' : 'Unified borrower workspace'}
            </p>
            <Title className={`${headingClassName} mt-1.5 text-2xl leading-tight lg:text-3xl`}>
              Build A Lender-Ready Package
            </Title>
            <p className="mt-1.5 max-w-3xl text-sm leading-5 text-slate-300">
              Pre-qualify, validate cash flow, prepare documents and the cover letter, then deliver to lenders.
            </p>
          </div>

          <div className="hidden rounded-2xl border border-slate-700 bg-slate-900/60 px-4 py-2.5 shadow-xl lg:block lg:w-[590px] xl:w-[630px]">
            <div className="grid gap-3 xl:grid-cols-[1.1fr_0.9fr] xl:items-center">
              <div className="border-b border-white/10 pb-2 xl:border-b-0 xl:border-r xl:pr-3 xl:pb-0">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-cyan-200">Next best action</p>
                <p className="mt-1 text-xs font-bold leading-4 text-white">{nextWorkflowAction}</p>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">Package completion</p>
                  <p className="mt-1 text-3xl font-black leading-none text-white">{percent}%</p>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="h-2 overflow-hidden rounded-full bg-slate-700">
                    <div className="h-full rounded-full bg-cyan-400 transition-all" style={{ width: `${percent}%` }} />
                  </div>
                  <p className="mt-2 text-xs font-semibold leading-4 text-slate-300">
                    {completed} of {total} required documents complete
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
