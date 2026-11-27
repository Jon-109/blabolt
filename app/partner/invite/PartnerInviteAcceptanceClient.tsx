'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/supabase/helpers/client';

export function PartnerInviteAcceptanceClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Checking your invitation...');
  const [organizationName, setOrganizationName] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function acceptInvitation() {
      if (!token) {
        setStatus('error');
        setMessage('This invitation link is missing its token.');
        return;
      }

      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (!accessToken) {
        const target = `/partner/invite?token=${encodeURIComponent(token)}`;
        router.replace(`/login?redirectTo=${encodeURIComponent(target)}`);
        return;
      }

      try {
        const response = await fetch('/api/partner/invitations/accept', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ token }),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof json.error === 'string' ? json.error : 'Failed to accept invitation');
        }
        if (cancelled) return;
        setOrganizationName(typeof json.organization?.name === 'string' ? json.organization.name : null);
        setStatus('success');
        setMessage(json.alreadyMember ? 'You are already a member of this organization.' : 'Invitation accepted. Your partner workspace is ready.');
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Failed to accept invitation');
      }
    }

    void acceptInvitation();
    return () => {
      cancelled = true;
    };
  }, [router, token]);

  return (
    <div className="w-full max-w-lg rounded-[2rem] border border-white/80 bg-white p-8 text-center shadow-xl">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Partner Invitation</p>
      <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950">
        {status === 'loading' ? 'Accepting invitation...' : status === 'success' ? 'Welcome to the team' : 'Invitation problem'}
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">{message}</p>
      {organizationName ? <p className="mt-2 font-bold text-slate-950">{organizationName}</p> : null}
      {status === 'success' ? (
        <button type="button" onClick={() => router.replace('/partner')} className="mt-6 rounded-2xl bg-blue-700 px-6 py-3 text-sm font-bold text-white hover:bg-blue-800">
          Open Partner Portal
        </button>
      ) : null}
      {status === 'error' ? (
        <Link href="/partner" className="mt-6 inline-flex rounded-2xl border border-slate-300 px-6 py-3 text-sm font-bold text-slate-700">
          Go to Partner Portal
        </Link>
      ) : null}
    </div>
  );
}
