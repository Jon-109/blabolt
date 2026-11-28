'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { OrganizationInvitation, OrganizationMemberSummary } from '@/lib/partner/invitations';
import { partnerAuthedFetch, readApiError } from './partner-fetch';

type SeatUsage = {
  seats: number;
  activeMemberCount: number;
  pendingInvitationCount: number;
  reservedSeats: number;
  availableSeats: number;
  atCapacity: boolean;
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : 'N/A';
}

export function PartnerTeamPanel({ organizationId, canManage }: { organizationId: string; canManage: boolean }) {
  const [members, setMembers] = useState<OrganizationMemberSummary[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [seatUsage, setSeatUsage] = useState<SeatUsage | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastInvitationUrl, setLastInvitationUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/members?organizationId=${encodeURIComponent(organizationId)}`);
      if (!response.ok) throw await readApiError(response, 'Failed to load team');
      const json = await response.json();
      setMembers(Array.isArray(json.members) ? json.members : []);
      setInvitations(Array.isArray(json.invitations) ? json.invitations : []);
      setSeatUsage(json.seatUsage ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team');
    } finally {
      setIsLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitInvitation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setNotice(null);
    setLastInvitationUrl(null);

    try {
      const response = await partnerAuthedFetch('/api/partner/members', {
        method: 'POST',
        body: JSON.stringify({ organizationId, email, role }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to send invitation');

      setLastInvitationUrl(typeof json.invitationUrl === 'string' ? json.invitationUrl : null);
      setNotice(json.emailSent ? `Invitation emailed to ${email}.` : `Invitation created for ${email}. Email delivery is not configured, so copy the invitation link below.`);
      setEmail('');
      setRole('member');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation');
    } finally {
      setIsSubmitting(false);
    }
  };

  const remove = async (payload: { invitationId?: string; memberId?: string }, label: string) => {
    if (!window.confirm(`Remove ${label}?`)) return;
    setActionId(payload.invitationId ?? payload.memberId ?? 'unknown');
    setError(null);
    try {
      const response = await partnerAuthedFetch('/api/partner/members', {
        method: 'DELETE',
        body: JSON.stringify({ organizationId, ...payload }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to update team');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team');
    } finally {
      setActionId(null);
    }
  };

  const copyInvitation = async () => {
    if (!lastInvitationUrl) return;
    await navigator.clipboard.writeText(lastInvitationUrl);
    setNotice('Invitation link copied.');
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Team</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Members & invitations</h2>
          <p className="mt-1 text-sm text-slate-600">
            {seatUsage ? `${seatUsage.reservedSeats} of ${seatUsage.seats} seats used` : 'Manage partner workspace access'}
          </p>
        </div>
      </div>

      {notice ? <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</div> : null}
      {error ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div> : null}
      {lastInvitationUrl ? (
        <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-3">
          <p className="break-all text-xs font-semibold text-blue-900">{lastInvitationUrl}</p>
          <button type="button" onClick={copyInvitation} className="mt-2 rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white">Copy Link</button>
        </div>
      ) : null}

      {canManage ? (
        <form onSubmit={submitInvitation} className="mt-4 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-[1fr_130px_auto]">
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="teammate@firm.com" className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950" />
          <select value={role} onChange={(event) => setRole(event.target.value as typeof role)} className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950">
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" disabled={isSubmitting || seatUsage?.atCapacity} className="h-11 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
            {isSubmitting ? 'Inviting...' : 'Invite'}
          </button>
        </form>
      ) : (
        <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">Only owners and admins can invite or remove team members.</p>
      )}
      {seatUsage?.atCapacity && canManage ? <p className="mt-2 text-xs font-semibold text-amber-700">All seats are used or reserved. Upgrade your plan or revoke a pending invitation.</p> : null}

      <div className="mt-5 space-y-3">
        {isLoading ? <p className="text-sm text-slate-500">Loading team...</p> : null}
        {!isLoading && members.map((member) => (
          <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3">
            <div>
              <p className="font-bold text-slate-950">{member.email || member.userId}</p>
              <p className="text-xs text-slate-500 capitalize">{member.role} · joined {formatDate(member.createdAt)}</p>
            </div>
            {canManage ? (
              <button type="button" disabled={actionId === member.id} onClick={() => remove({ memberId: member.id }, member.email || 'this member')} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50">Remove</button>
            ) : null}
          </div>
        ))}
        {!isLoading && invitations.filter((invitation) => invitation.status === 'pending').map((invitation) => (
          <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
            <div>
              <p className="font-bold text-amber-950">{invitation.email}</p>
              <p className="text-xs text-amber-700 capitalize">pending {invitation.role} invitation · expires {formatDate(invitation.expiresAt)}</p>
            </div>
            {canManage ? (
              <button type="button" disabled={actionId === invitation.id} onClick={() => remove({ invitationId: invitation.id }, invitation.email)} className="rounded-xl border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50">Revoke</button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
