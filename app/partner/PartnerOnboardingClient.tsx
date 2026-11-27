'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/supabase/helpers/client';

const ORG_TYPES = [
  { value: 'advisor', label: 'Business Advisor' },
  { value: 'loan_broker', label: 'Loan Broker' },
  { value: 'bank', label: 'Bank' },
  { value: 'credit_union', label: 'Credit Union' },
  { value: 'cpa', label: 'CPA / Accounting Firm' },
  { value: 'sba_consultant', label: 'SBA Consultant' },
  { value: 'other', label: 'Other' },
];

export function PartnerOnboardingClient() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [type, setType] = useState('advisor');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      const response = await fetch('/api/partner/organizations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, type }),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to create organization');
      }

      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organization');
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm">
      <div>
        <label htmlFor="org-name" className="block text-sm font-semibold text-slate-700">
          Organization name
        </label>
        <input
          id="org-name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. First Community Bank"
          required
          minLength={2}
          className="mt-1.5 h-12 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 text-slate-950 placeholder:text-slate-400"
        />
      </div>

      <div>
        <label htmlFor="org-type" className="block text-sm font-semibold text-slate-700">
          Organization type
        </label>
        <select
          id="org-type"
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="mt-1.5 h-12 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 text-slate-950"
        >
          {ORG_TYPES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      ) : null}

      <button
        type="submit"
        disabled={isSubmitting}
        className="h-12 w-full rounded-2xl bg-blue-700 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-60"
      >
        {isSubmitting ? 'Creating...' : 'Create Organization'}
      </button>
    </form>
  );
}
