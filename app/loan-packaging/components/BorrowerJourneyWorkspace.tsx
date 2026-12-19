'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeDollarSign,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  Handshake,
  Landmark,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

import CashFlowAnalysisWorkspace from '@/app/(components)/cash-flow/CashFlowAnalysisWorkspace';
import AuthAwareCheckoutButton from '@/app/services/components/AuthAwareCheckoutButton';
import AuthAwareRouteButton from '@/app/services/components/AuthAwareRouteButton';
import { mergeAccountReadinessIntoLocalDraft } from '@/lib/client/borrower-readiness-local';
import {
  BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY,
  BORROWER_READINESS_STORAGE_KEY,
  calculateBorrowerReadiness,
  mergeBorrowerReadinessInputs,
  type BorrowerReadinessInput,
  type BorrowerReadinessResult,
} from '@/lib/borrower-readiness';
import { DEFAULT_REQUIREMENT_ROWS, documentRequirementMatchesLoanPurpose, normalizeLoanPurpose } from '@/lib/loan-packaging/constants';
import BorrowerReadinessPanel from './BorrowerReadinessPanel';
import LoanJourneyPhaseNav, { type LoanJourneyPhase } from './LoanJourneyPhaseNav';
import LoanJourneyProgressRail from './LoanJourneyProgressRail';

type Props = {
  accessToken?: string | null;
  userId?: string | null;
  isAuthenticated: boolean;
  headingClassName: string;
  bodyClassName: string;
  paymentPending?: boolean;
  paymentActivationTimedOut?: boolean;
  canAccessTemplates?: boolean;
};

function formatCurrency(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'Not set';
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function formatDscr(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'Not calculated';
  return `${value.toFixed(2)}x`;
}

function ServiceChoiceCards({ recommendedAction }: { recommendedAction?: BorrowerReadinessResult['recommendedAction'] }) {
  const packagingRecommended = recommendedAction === 'loan_packaging';
  const brokeringRecommended = recommendedAction === 'loan_brokering';

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <article className={`rounded-[1.5rem] border bg-white p-5 shadow-sm ${packagingRecommended ? 'border-cyan-400 ring-2 ring-cyan-100' : 'border-slate-200'}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            {packagingRecommended ? <span className="rounded-full bg-cyan-100 px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-cyan-800">Recommended from your inputs</span> : null}
            <h3 className="mt-2 text-xl font-black text-slate-950">Guided Loan Packaging</h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">Best if you want to organize the file yourself and contact lenders directly.</p>
          </div>
          <div className="text-right"><p className="text-3xl font-black text-slate-950">$499</p><p className="text-xs font-semibold text-slate-500">one-time</p></div>
        </div>
        <ul className="mt-4 space-y-2 text-sm text-slate-700">
          {['Purpose-specific document checklist', 'Five guided financial templates', 'Lender cover-letter workflow', 'Package ZIP and secure lender links'].map((item) => <li key={item} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{item}</li>)}
        </ul>
        <AuthAwareCheckoutButton productType="loan_packaging" className="mt-5 h-12 w-full rounded-xl bg-slate-950 text-sm font-black text-white hover:bg-slate-800">
          Unlock Packaging Workspace <ArrowRight className="ml-2 h-4 w-4" />
        </AuthAwareCheckoutButton>
      </article>

      <article className={`rounded-[1.5rem] border bg-emerald-50/60 p-5 shadow-sm ${brokeringRecommended ? 'border-emerald-500 ring-2 ring-emerald-100' : 'border-emerald-200'}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            {brokeringRecommended ? <span className="rounded-full bg-emerald-600 px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-white">Recommended from your inputs</span> : null}
            <h3 className="mt-2 text-xl font-black text-slate-950">Loan Brokering</h3>
            <p className="mt-1 text-sm leading-6 text-slate-700">Best if you want help matching lenders, managing outreach, and following up.</p>
          </div>
          <div className="text-right"><p className="text-3xl font-black text-slate-950">1%</p><p className="text-xs font-semibold text-slate-500">only if funded</p></div>
        </div>
        <ul className="mt-4 space-y-2 text-sm text-slate-700">
          {['Everything in Guided Loan Packaging', 'No separate $499 upfront packaging fee', 'Lender matching and outreach support', 'Follow-up and deal coordination'].map((item) => <li key={item} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{item}</li>)}
        </ul>
        <AuthAwareRouteButton route="/loan-brokering/agreement" className="mt-5 h-12 w-full rounded-xl bg-emerald-700 text-sm font-black text-white hover:bg-emerald-600">
          Start Brokered Path <Handshake className="ml-2 h-4 w-4" />
        </AuthAwareRouteButton>
      </article>
    </div>
  );
}

function LockedDocumentsPreview({ loanPurpose, canAccessTemplates = false }: { loanPurpose?: string | null; canAccessTemplates?: boolean }) {
  const requirements = useMemo(() => {
    return DEFAULT_REQUIREMENT_ROWS
      .filter((requirement) => requirement.service_type === 'loan_packaging')
      .filter((requirement) => documentRequirementMatchesLoanPurpose(requirement.loan_purpose, loanPurpose))
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [loanPurpose]);

  const visible = requirements.slice(0, 6);
  const locked = requirements.slice(6, 14);

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_0.72fr]">
      <section className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-800">Step 3 preview · Documents + templates</p>
            <h2 className="mt-2 text-2xl font-black text-slate-950">Know what lenders will ask for before you pay.</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              These are common starting requirements{loanPurpose ? ` for ${loanPurpose}` : ''}. The full workspace adapts the checklist as your loan profile and use of funds become clearer.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800">Preview · locked</span>
        </div>

        <div className="mt-5 space-y-3">
          {visible.map((requirement, index) => (
            <div key={requirement.requirement_key} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-100 text-sm font-black text-cyan-900">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-black text-slate-950">{requirement.display_name}</p>
                  {requirement.template_key ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.08em] text-emerald-800">Guided template included</span> : null}
                </div>
                <p className="mt-1 text-sm leading-5 text-slate-600">{requirement.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="relative mt-3 overflow-hidden rounded-2xl border border-slate-200">
          <div className="space-y-3 p-4 blur-[3px] select-none" aria-hidden="true">
            {locked.map((requirement) => (
              <div key={requirement.requirement_key} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-black text-slate-950">{requirement.display_name}</p>
                <p className="mt-1 text-sm text-slate-600">{requirement.description}</p>
              </div>
            ))}
          </div>
          <div className="absolute inset-0 flex items-center justify-center bg-white/45 p-4">
            <div className="rounded-2xl border border-slate-200 bg-white/95 px-5 py-4 text-center shadow-xl">
              <Lock className="mx-auto h-5 w-5 text-slate-700" />
              <p className="mt-2 text-sm font-black text-slate-950">Unlock the complete adaptive checklist</p>
              <p className="mt-1 max-w-sm text-xs leading-5 text-slate-600">Additional items appear based on your exact use of funds, business type, and lender evidence needs.</p>
            </div>
          </div>
        </div>
      </section>

      <aside className="space-y-4">
        <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
          <FileCheck2 className="h-6 w-6 text-cyan-800" />
          <h3 className="mt-3 text-lg font-black text-slate-950">What “packaging” means in plain English</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Lenders do not just want files. They want a file that makes sense together: consistent financials, clear debt details, a supported use of funds, and a believable repayment story. Packaging organizes that work before a lender reviews it.
          </p>
        </div>
        <div className="rounded-[1.5rem] border border-cyan-200 bg-cyan-50 p-5">
          <Sparkles className="h-6 w-6 text-cyan-800" />
          <h3 className="mt-3 text-lg font-black text-cyan-950">Templates are connected to the package here</h3>
          <p className="mt-2 text-sm leading-6 text-cyan-900">
            The balance sheet, profit and loss, debt summaries, and personal financial statement are built into the same checklist. Completed templates feed the package instead of becoming disconnected PDFs.
          </p>
          {canAccessTemplates ? (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs font-black uppercase tracking-[0.1em] text-emerald-800">Template access already active</p>
              <p className="mt-1 text-xs leading-5 text-emerald-900">You already own the standalone template library. Packaging connects those templates to the adaptive checklist and final package workflow.</p>
              <Link href="/templates" className="mt-2 inline-flex items-center gap-1 text-xs font-black text-emerald-950 underline decoration-emerald-300 underline-offset-4">
                Open your template library <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ) : null}
        </div>
        <div className="rounded-[1.5rem] border border-slate-900 bg-slate-950 p-5 text-white shadow-xl">
          <CreditCard className="h-6 w-6 text-amber-300" />
          <h3 className="mt-3 text-lg font-black">Ready to unlock the real checklist?</h3>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Choose self-guided packaging for $499, or sign the broker agreement if you want lender outreach help with no separate upfront packaging fee.
          </p>
          <div className="mt-4 grid gap-2">
            <AuthAwareCheckoutButton productType="loan_packaging" className="h-11 w-full rounded-xl bg-white text-sm font-black text-slate-950 hover:bg-slate-100">
              Unlock Guided Packaging <ArrowRight className="ml-2 h-4 w-4" />
            </AuthAwareCheckoutButton>
            <AuthAwareRouteButton route="/loan-brokering/agreement" className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-black text-white hover:bg-emerald-500">
              Start Brokered Path <Handshake className="ml-2 h-4 w-4" />
            </AuthAwareRouteButton>
          </div>
        </div>
      </aside>
    </div>
  );
}

function CoverLetterPreview() {
  return (
    <div className="grid gap-5 xl:grid-cols-[0.75fr_1fr]">
      <section className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-800">Step 4 preview · Cover letter</p>
        <h2 className="mt-2 text-2xl font-black text-slate-950">Turn the file into a story a lender can understand.</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Many borrowers have acceptable numbers but lose momentum because the lender cannot quickly understand the request. The cover letter connects the business, use of funds, repayment source, strengths, and known weaknesses.
        </p>
        <div className="mt-4 space-y-3">
          {[
            'Business overview written in plain English',
            'Use-of-funds breakdown tied to the loan amount',
            'Repayment explanation connected to cash flow',
            'Strengths and weaknesses addressed before the lender asks',
          ].map((item) => <div key={item} className="flex gap-2 text-sm font-semibold text-slate-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{item}</div>)}
        </div>
      </section>
      <section className="relative overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
        <div className="blur-[2.5px] select-none" aria-hidden="true">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-500">Sample lender narrative</p>
          <h3 className="mt-3 text-xl font-black text-slate-950">Mesa Verde Equipment Co. is requesting $350,000 to expand field service capacity.</h3>
          <p className="mt-4 text-sm leading-7 text-slate-700">The company has operated for seven years and generates recurring revenue from commercial maintenance contracts. The requested financing will purchase two service vehicles and diagnostic equipment. Repayment is expected from operating cash flow created by existing contracts and incremental field capacity.</p>
          <p className="mt-3 text-sm leading-7 text-slate-700">Historical cash flow supports the proposed payment with additional cushion. The primary risk is timing of new technician hiring, which management is addressing through a phased deployment plan.</p>
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-white/40 p-4">
          <div className="rounded-2xl border border-slate-200 bg-white/95 px-5 py-4 text-center shadow-xl">
            <Lock className="mx-auto h-5 w-5 text-slate-700" />
            <p className="mt-2 text-sm font-black text-slate-950">Unlock the guided cover-letter builder</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-slate-600">Your loan details, cash-flow analysis, and use of funds feed the narrative instead of starting from a blank page.</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function DeliverPreview({ recommendedAction }: { recommendedAction?: BorrowerReadinessResult['recommendedAction'] }) {
  return (
    <div className="space-y-5">
      <section className="rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-800">Step 5 preview · Deliver + find a deal</p>
        <h2 className="mt-2 text-2xl font-black text-slate-950">Choose how you want lender outreach to work.</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">
          Once the package is complete, you can download it and create secure lender access links yourself, or use the brokered path where BLA helps match lenders, send outreach, and manage follow-up. Both paths use the same organized borrower file.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><Package className="h-5 w-5 text-cyan-800" /><p className="mt-2 font-black text-slate-950">Complete package</p><p className="mt-1 text-sm leading-5 text-slate-600">A coherent ZIP with documents, templates, cover letter, and supporting evidence.</p></div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><ShieldCheck className="h-5 w-5 text-cyan-800" /><p className="mt-2 font-black text-slate-950">Secure sharing</p><p className="mt-1 text-sm leading-5 text-slate-600">Password-protected lender access links instead of scattered email attachments.</p></div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><Handshake className="h-5 w-5 text-cyan-800" /><p className="mt-2 font-black text-slate-950">Optional outreach</p><p className="mt-1 text-sm leading-5 text-slate-600">Brokered matching, feelers, follow-up, and borrower-safe status visibility.</p></div>
        </div>
      </section>
      <ServiceChoiceCards recommendedAction={recommendedAction} />
    </div>
  );
}

export default function BorrowerJourneyWorkspace({
  accessToken = null,
  isAuthenticated,
  headingClassName,
  bodyClassName,
  paymentPending = false,
  paymentActivationTimedOut = false,
  canAccessTemplates = false,
}: Props) {
  const searchParams = useSearchParams();
  const phaseParam = searchParams.get('phase');
  const cancelledParam = searchParams.get('cancelled');
  const [activePhase, setActivePhase] = useState<LoanJourneyPhase>('prequalify');
  const [readinessInput, setReadinessInput] = useState<BorrowerReadinessInput | null>(null);
  const [readinessResult, setReadinessResult] = useState<BorrowerReadinessResult | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [checkoutCancelled, setCheckoutCancelled] = useState(false);
  const [accountReadinessSynced, setAccountReadinessSynced] = useState(() => !isAuthenticated || !accessToken);
  const workspaceContentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActivePhase(
      phaseParam === 'validate' || phaseParam === 'documents' || phaseParam === 'cover-letter' || phaseParam === 'deliver'
        ? phaseParam
        : 'prequalify',
    );
    setCheckoutCancelled(cancelledParam === 'true');
  }, [cancelledParam, phaseParam]);

  useEffect(() => {
    const hydrateReadinessDraft = () => {
      try {
        const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw) as { input?: BorrowerReadinessInput; result?: BorrowerReadinessResult };
        if (!draft.input) return;
        setReadinessInput(draft.input);
        setReadinessResult(draft.result ?? calculateBorrowerReadiness(draft.input));
      } catch {
        // A malformed local draft should not block the workspace.
      }
    };

    hydrateReadinessDraft();
    window.addEventListener('borrower-readiness-updated', hydrateReadinessDraft);
    window.addEventListener('storage', hydrateReadinessDraft);
    return () => {
      window.removeEventListener('borrower-readiness-updated', hydrateReadinessDraft);
      window.removeEventListener('storage', hydrateReadinessDraft);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (!isAuthenticated || !accessToken) {
      setAccountReadinessSynced(true);
      return undefined;
    }

    let cancelled = false;
    setAccountReadinessSynced(false);

    async function syncAccountReadinessDraft() {
      try {
        const response = await fetch('/api/borrower-readiness', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const payload = response.ok ? await response.json().catch(() => null) : null;
        const profile = payload?.profile as { input?: BorrowerReadinessInput; updatedAt?: string | null } | undefined;
        if (!cancelled && profile?.input) {
          mergeAccountReadinessIntoLocalDraft({
            accountInput: profile.input,
            accountUpdatedAt: profile.updatedAt,
          });
        }
      } catch {
      } finally {
        if (!cancelled) {
          setAccountReadinessSynced(true);
        }
      }
    }

    void syncAccountReadinessDraft();
    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !accessToken || typeof window === 'undefined') return;
    if (window.localStorage.getItem(BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY) !== 'true') return;

    let cancelled = false;

    async function savePendingReadinessDraft() {
      try {
        const rawDraft = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
        const localDraft = rawDraft ? JSON.parse(rawDraft) as { input?: BorrowerReadinessInput } : null;
        if (!localDraft?.input) {
          window.localStorage.removeItem(BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY);
          return;
        }

        const profileResponse = await fetch('/api/borrower-readiness', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const profilePayload = profileResponse.ok ? await profileResponse.json().catch(() => null) : null;
        const mergedInput = mergeBorrowerReadinessInputs(profilePayload?.profile?.input ?? null, localDraft.input);

        const saveResponse = await fetch('/api/borrower-readiness', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(mergedInput),
        });
        const savePayload = await saveResponse.json().catch(() => null);
        if (!saveResponse.ok) return;

        window.localStorage.removeItem(BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY);
        if (!cancelled) {
          const savedInput = savePayload?.profile?.input as BorrowerReadinessInput | undefined;
          if (savedInput) {
            setReadinessInput(savedInput);
            setReadinessResult(calculateBorrowerReadiness(savedInput));
          }
          setProfileSaved(true);
        }
      } catch {
        // Keep the pending-save marker so a later workspace load can retry.
      }
    }

    void savePendingReadinessDraft();
    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthenticated]);

  const markReadinessForPostLoginSave = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BORROWER_READINESS_PENDING_SAVE_STORAGE_KEY, 'true');
    }
  }, []);

  const selectPhase = useCallback((phase: LoanJourneyPhase) => {
    setActivePhase(phase);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('phase', phase);
      window.history.replaceState({}, '', url.toString());
      window.requestAnimationFrame(() => {
        workspaceContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, []);

  const handleResultChange = useCallback((input: BorrowerReadinessInput, result: BorrowerReadinessResult) => {
    setReadinessInput(input);
    setReadinessResult(result);
  }, []);

  const readinessComplete = Boolean(readinessInput?.skipped) || readinessResult?.completenessPct === 100;
  const validationComplete = readinessInput?.validatedDscr != null;
  const readinessProgressPct = readinessInput?.skipped ? 100 : readinessResult?.completenessPct ?? 0;
  const workspaceNextAction = !readinessComplete
    ? 'Finish the free pre-qualification inputs so the workspace can recommend the safest next step.'
    : !validationComplete
      ? 'Validate the cash flow with the free bank-level review before paying for packaging.'
      : 'Compare guided packaging with brokered outreach and unlock the full package workflow.';
  const accountNote = !isAuthenticated ? (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-amber-800">Browser-only progress</p>
      <p className="mt-1.5 text-sm leading-5 text-amber-900">You can use the free steps without an account. Right now, unfinished progress is stored only in this browser.</p>
      <Link href={`/login?redirectTo=${encodeURIComponent(`/loan-packaging?phase=${activePhase}`)}`} onClick={markReadinessForPostLoginSave} className="mt-2 inline-flex items-center gap-1 text-xs font-black text-amber-950 underline decoration-amber-300 underline-offset-4 hover:text-amber-800">
        Sign in or create a free account to save <ArrowRight className="h-3 w-3" />
      </Link>
    </div>
  ) : null;

  return (
    <div className={`${bodyClassName} min-h-screen bg-[radial-gradient(circle_at_top,_#dbeafe_0%,_#f8fafc_34%,_#f5f5f4_100%)] text-slate-900`}>
      <section className="relative overflow-hidden bg-gradient-to-r from-slate-950 via-slate-900 to-[#0b3345] text-white">
        <div className="absolute inset-0 opacity-20 bg-[linear-gradient(135deg,_#ffffff20_0%,_transparent_55%)]" />
        <div className="relative mx-auto w-full max-w-[1600px] px-6 py-10 xl:px-8">
          <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr] xl:items-end">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-300/10 px-4 py-1 text-xs font-black uppercase tracking-[0.12em] text-cyan-100">
                <ShieldCheck className="h-4 w-4" /> Unified loan readiness workspace
              </p>
              <h1 className={`${headingClassName} mt-4 max-w-3xl text-4xl leading-tight lg:text-5xl`}>
                Start with readiness. Finish with a lender-ready file.
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-7 text-slate-300">
                One guided workspace for pre-qualification, cash-flow validation, documents, templates, cover letter, and lender delivery. The free steps come first; packaging unlocks only when you are ready.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold text-slate-200">
                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">No credit pull</span>
                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">Free readiness + validation</span>
                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5">{isAuthenticated ? 'Save readiness to your account when ready' : 'Create an account only when you want to save'}</span>
              </div>
            </div>

            <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.07] p-4 shadow-2xl backdrop-blur">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-200">Your request snapshot</p>
              <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">Borrower</p><p className="mt-1 truncate text-sm font-black text-white">{readinessInput?.firstName || 'Not set'}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">Business</p><p className="mt-1 truncate text-sm font-black text-white">{readinessInput?.businessName || 'Not set'}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">Loan purpose</p><p className="mt-1 truncate text-sm font-black text-white">{normalizeLoanPurpose(readinessInput?.loanPurpose) ?? readinessInput?.loanPurpose ?? 'Not set'}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">Amount</p><p className="mt-1 text-sm font-black text-white">{formatCurrency(readinessInput?.loanAmount)}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">DSCR</p><p className="mt-1 text-sm font-black text-white">{formatDscr(readinessResult?.dscr)}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">Credit</p><p className="mt-1 text-sm font-black text-white">{readinessInput?.creditScoreKnown === false ? 'Unknown' : readinessInput?.creditScore ?? 'Unknown'}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">SBA 7(a)</p><p className="mt-1 text-sm font-black text-white">{readinessInput?.sbaInterest === 'yes' ? 'Interested' : readinessInput?.sbaInterest === 'no' ? 'Not now' : 'Not sure'}</p></div>
                <div className="rounded-xl bg-slate-950/35 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">Readiness</p><p className="mt-1 text-sm font-black text-white">{readinessResult?.shortLabel ?? 'Start here'}</p></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 xl:px-8">
        {paymentPending ? (
          <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <span>{paymentActivationTimedOut ? 'Payment confirmation is taking longer than expected. If your payment completed, check again to refresh access.' : 'Payment confirmation is still being finalized. You can use the free readiness steps while access is activated.'}</span>
            {paymentActivationTimedOut ? <button type="button" onClick={() => window.location.reload()} className="inline-flex shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-black text-amber-950">Check again</button> : null}
          </div>
        ) : null}
        {checkoutCancelled ? (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
            Checkout was cancelled. Your free readiness progress is still here whenever you are ready to continue.
          </div>
        ) : null}
        {profileSaved ? (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
            Your readiness profile is saved and connected to your workspace.
          </div>
        ) : null}
        {!isAuthenticated ? (
          <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 sm:flex-row sm:items-center sm:justify-between xl:hidden">
            <span>Free progress is stored only in this browser until you sign in or create a free account.</span>
            <Link href={`/login?redirectTo=${encodeURIComponent(`/loan-packaging?phase=${activePhase}`)}`} onClick={markReadinessForPostLoginSave} className="inline-flex shrink-0 items-center gap-1 font-black underline decoration-amber-300 underline-offset-4">
              Save my progress <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : null}

        <div className="xl:grid xl:grid-cols-[290px_minmax(0,1fr)] xl:items-start xl:gap-5">
          <div className="hidden xl:block">
            <LoanJourneyProgressRail
              activePhase={activePhase}
              hasPackageAccess={false}
              readinessComplete={readinessComplete}
              validationComplete={validationComplete}
              progress={{
                prequalify: {
                  percent: readinessProgressPct,
                  detail: readinessInput?.skipped ? 'Skipped intentionally' : readinessResult ? `${readinessProgressPct}% of readiness inputs complete` : 'Not started',
                },
                validate: {
                  percent: validationComplete ? 100 : 0,
                  detail: validationComplete ? `Validated at ${formatDscr(readinessInput?.validatedDscr)}` : 'Free bank-level review',
                },
                documents: { percent: 0, detail: 'Preview available · full checklist locked' },
                'cover-letter': { percent: 0, detail: 'Preview available · builder locked' },
                deliver: { percent: 0, detail: 'Compare packaging and brokered outreach' },
              }}
              nextAction={workspaceNextAction}
              accountNote={accountNote}
              onPhaseSelect={selectPhase}
            />
          </div>

          <div ref={workspaceContentRef} className="min-w-0 scroll-mt-24">
            <div className="xl:hidden">
              <LoanJourneyPhaseNav
                activePhase={activePhase}
                hasPackageAccess={false}
                readinessComplete={readinessComplete}
                validationComplete={validationComplete}
                onPhaseSelect={selectPhase}
              />
            </div>

        <div className="mt-5">
          {activePhase === 'prequalify' ? (
            <BorrowerReadinessPanel
              accessToken={accessToken}
              isAuthenticated={isAuthenticated}
              onResultChange={handleResultChange}
              onSaved={() => setProfileSaved(true)}
              onPhaseRequest={selectPhase}
            />
          ) : null}

          {activePhase === 'validate' ? (
            <div className="space-y-4">
              <section className="rounded-[1.5rem] border border-cyan-200 bg-cyan-50 p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-800">Step 2 · Free validation</p>
                    <h2 className="mt-2 text-2xl font-black text-cyan-950">Validate the payment before paying for packaging.</h2>
                    <p className="mt-2 max-w-4xl text-sm leading-6 text-cyan-900">
                      Start with the quick DSCR check or switch to the bank-level review. The bank-level version uses multi-period financials and debt details so you can see the file more like a lender would.
                    </p>
                  </div>
                  <button type="button" onClick={() => selectPhase('documents')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-cyan-700 bg-white px-4 text-sm font-black text-cyan-900">
                    Skip to package preview <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
              {!accountReadinessSynced ? (
                <div className="rounded-[1.5rem] border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-600 shadow-sm">
                  Syncing your saved readiness details before opening validation...
                </div>
              ) : (
                <CashFlowAnalysisWorkspace initialMode="bank" onContinueToPackage={() => selectPhase('documents')} />
              )}
            </div>
          ) : null}

          {activePhase === 'documents' ? <LockedDocumentsPreview loanPurpose={readinessInput?.loanPurpose} canAccessTemplates={canAccessTemplates} /> : null}
          {activePhase === 'cover-letter' ? <CoverLetterPreview /> : null}
          {activePhase === 'deliver' ? <DeliverPreview recommendedAction={readinessResult?.recommendedAction} /> : null}
        </div>

        {activePhase !== 'deliver' ? (
          <section className="mt-6 rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">When you are ready</p>
                <h2 className="mt-1 text-xl font-black text-slate-950">Unlock the full package workflow only after the free steps make sense.</h2>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Packaging and brokering both include the document checklist, templates, cover-letter workflow, and delivery tools. The difference is who manages lender outreach.</p>
              </div>
              <button type="button" onClick={() => selectPhase('deliver')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-black text-white hover:bg-slate-800">
                Compare Packaging + Brokering <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
