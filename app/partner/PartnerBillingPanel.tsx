'use client';

import { useCallback, useEffect, useState } from 'react';
import { PARTNER_BILLING_PLANS, PARTNER_SELF_SERVE_PLANS, type PartnerSelfServePlan } from '@/lib/stripe/partner-billing';
import { partnerAuthedFetch, readApiError } from './partner-fetch';

type BillingState = {
  plan: string;
  hasSubscription: boolean;
  isActive: boolean;
  needsAttention: boolean;
  canOpenBillingPortal: boolean;
  label: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
};

function formatDate(value: string | null): string {
  if (!value) return 'N/A';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : 'N/A';
}

export function PartnerBillingPanel({ organizationId, canManage }: { organizationId: string; canManage: boolean }) {
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [seats, setSeats] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [action, setAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/billing?organizationId=${encodeURIComponent(organizationId)}`);
      if (!response.ok) throw await readApiError(response, 'Failed to load billing');
      const json = await response.json();
      setBilling(json.billing ?? null);
      setSeats(typeof json.organization?.seats === 'number' ? json.organization.seats : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing');
    } finally {
      setIsLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    if (params.get('billing') === 'success') {
      setNotice('Checkout complete. Stripe will finish activating the subscription in a few seconds.');
      window.setTimeout(() => void load(), 2500);
    } else if (params.get('billing') === 'cancelled') {
      setNotice('Checkout was cancelled. No subscription was started.');
    }
  }, [load]);

  const startCheckout = async (plan: PartnerSelfServePlan) => {
    setAction(plan);
    setError(null);
    setNotice(null);
    try {
      const response = await partnerAuthedFetch('/api/partner/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ organizationId, plan }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to start checkout');
      if (typeof json.url !== 'string' || !json.url) throw new Error('Stripe did not return a checkout URL');
      window.location.assign(json.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start checkout');
      setAction(null);
    }
  };

  const openPortal = async () => {
    setAction('portal');
    setError(null);
    try {
      const response = await partnerAuthedFetch('/api/partner/billing/portal', {
        method: 'POST',
        body: JSON.stringify({ organizationId }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to open billing portal');
      if (typeof json.url !== 'string' || !json.url) throw new Error('Stripe did not return a portal URL');
      window.location.assign(json.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open billing portal');
      setAction(null);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Subscription</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Partner billing</h2>
          <p className="mt-1 text-sm text-slate-600">
            {isLoading ? 'Loading billing...' : `${billing?.label ?? 'Trial'} · ${seats ?? 1} seat${seats === 1 ? '' : 's'} · renews ${formatDate(billing?.currentPeriodEnd ?? null)}`}
          </p>
        </div>
        {billing?.canOpenBillingPortal && canManage ? (
          <button type="button" disabled={action === 'portal'} onClick={openPortal} className="rounded-2xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {action === 'portal' ? 'Opening...' : 'Manage Billing'}
          </button>
        ) : null}
      </div>

      {billing?.needsAttention ? <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">Your subscription payment needs attention. Open billing management to avoid interruption.</div> : null}
      {notice ? <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800">{notice}</div> : null}
      {error ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div> : null}

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        {PARTNER_SELF_SERVE_PLANS.map((planCode) => {
          const plan = PARTNER_BILLING_PLANS[planCode];
          const current = billing?.plan === planCode && billing.hasSubscription;
          return (
            <div key={plan.code} className={`rounded-2xl border p-4 ${current ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-black text-slate-950">{plan.name}</p>
                {current ? <span className="rounded-full bg-blue-700 px-2 py-1 text-[10px] font-bold uppercase text-white">Current</span> : null}
              </div>
              <p className="mt-2 text-2xl font-black text-slate-950">${plan.monthlyPriceUsd}<span className="text-sm font-semibold text-slate-500">/mo</span></p>
              <p className="mt-2 text-sm leading-6 text-slate-600">{plan.description}</p>
              <ul className="mt-3 space-y-1 text-xs font-semibold text-slate-600">
                <li>{plan.seats} team seat{plan.seats === 1 ? '' : 's'}</li>
                <li>Up to {plan.activeClientLimit} active clients</li>
                <li>Document requests and review workflow</li>
              </ul>
              {canManage ? (
                <button type="button" disabled={action !== null || current} onClick={() => (billing?.isActive ? openPortal() : startCheckout(plan.code))} className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                  {action === plan.code ? 'Opening...' : current ? 'Current Plan' : billing?.isActive ? 'Change in Portal' : 'Subscribe'}
                </button>
              ) : (
                <p className="mt-4 rounded-xl bg-white px-3 py-2 text-center text-xs font-semibold text-slate-500">Owner/admin manages billing</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">
        Need enterprise volume, white labeling, or SSO? Contact Business Lending Advocate for a custom office or enterprise agreement. Plan changes for existing subscriptions are completed in the Stripe billing portal.
      </p>
    </section>
  );
}
