'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/supabase/helpers/client';
import type { PartnerClientSummary } from '@/lib/server/partner-clients';
import { deriveFileReadinessScore } from '@/lib/partner/portfolio-os';

function formatDscr(value: number | null): string {
  return value == null ? 'N/A' : `${value.toFixed(2)}x`;
}

function formatDate(value: string | null): string {
  if (!value) return 'N/A';
  try {
    return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return 'N/A';
  }
}

function serviceLevelLabel(level: string): string {
  if (level === 'none') return 'No service yet';
  return level.charAt(0).toUpperCase() + level.slice(1);
}

async function authedFetch(path: string, init: RequestInit): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  return fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
}

export function PartnerDashboardClient({
  organizationId,
  initialClients,
}: {
  organizationId: string;
  organizationName: string;
  initialClients: PartnerClientSummary[];
}) {
  const router = useRouter();
  const [clients, setClients] = useState(initialClients);

  useEffect(() => {
    setClients(initialClients);
  }, [initialClients]);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const handleAddClient = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const response = await authedFetch('/api/partner/clients', {
        method: 'POST',
        body: JSON.stringify({
          email,
          fullName: fullName || undefined,
          businessName: businessName || undefined,
          organizationId,
        }),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to add client');
      }

      setNotice(
        json.created
          ? `${email} added. A secure invitation email has been sent for them to accept.`
          : `${email} already exists. A secure invitation has been sent or re-sent for them to connect to your organization.`,
      );
      setEmail('');
      setFullName('');
      setBusinessName('');
      setShowForm(false);
      router.refresh();
      setClients((current) => [
        {
          clientAccountId: String(json.client?.id ?? crypto.randomUUID()),
          userId: null,
          email: email.toLowerCase(),
          fullName,
          businessName,
          serviceLevel: 'none',
          hasSignedUp: false,
          invitationPending: true,
          workspaceConnected: Boolean(json.client?.organization_id),
          dscr: null,
          packageStatus: null,
          packageProgressPct: null,
          lastActivityAt: null,
          waitingRequestCount: 0,
          submittedRequestCount: 0,
          overdueRequestCount: 0,
          isStale: false,
          nextAction: 'No immediate action',
          missingEvidenceCount: 1,
          missingEvidenceUrgentCount: 1,
          missingEvidenceTop: 'Borrower workspace is not connected',
          consistencyIssueCount: 0,
          consistencyUrgentCount: 0,
          consistencyTop: null,
          readiness: deriveFileReadinessScore({
            workspaceConnected: false,
            invitationPending: true,
            packageProgressPct: null,
            packageStatus: null,
            dscr: null,
            configuredFinancialPeriods: 3,
            completedFinancialPeriods: 0,
            waitingRequestCount: 0,
            submittedRequestCount: 0,
            overdueRequestCount: 0,
            lastActivityAt: null,
          }),
        },
        ...current,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add client');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveClient = async (clientAccountId: string, clientEmail: string) => {
    if (!window.confirm(`Remove ${clientEmail} from your organization? Their account and data are not deleted.`)) {
      return;
    }

    setRemovingId(clientAccountId);
    setError(null);

    try {
      const response = await authedFetch('/api/partner/clients', {
        method: 'DELETE',
        body: JSON.stringify({ clientAccountId, organizationId }),
      });

      if (!response.ok) {
        const json = await response.json().catch(() => ({}));
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to remove client');
      }

      setClients((current) => current.filter((client) => client.clientAccountId !== clientAccountId));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove client');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Total Clients</p>
            <p className="text-2xl font-black text-slate-950">{clients.length}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Signed Up</p>
            <p className="text-2xl font-black text-slate-950">{clients.filter((client) => client.hasSignedUp).length}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">With DSCR</p>
            <p className="text-2xl font-black text-slate-950">{clients.filter((client) => client.dscr != null).length}</p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-blue-700">Needs Review</p>
            <p className="text-2xl font-black text-blue-950">{clients.reduce((total, client) => total + client.submittedRequestCount, 0)}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-amber-700">Stale Files</p>
            <p className="text-2xl font-black text-amber-950">{clients.filter((client) => client.isStale).length}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((open) => !open)}
          className="rounded-2xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
        >
          {showForm ? 'Cancel' : '+ Add Client'}
        </button>
      </div>

      {notice ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</div>
      ) : null}
      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>
      ) : null}

      {showForm ? (
        <form onSubmit={handleAddClient} className="grid gap-4 rounded-3xl border border-blue-100 bg-white p-5 shadow-sm sm:grid-cols-3">
          <div>
            <label htmlFor="client-email" className="block text-sm font-semibold text-slate-700">
              Client email *
            </label>
            <input
              id="client-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              placeholder="client@business.com"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-950 placeholder:text-slate-400"
            />
          </div>
          <div>
            <label htmlFor="client-name" className="block text-sm font-semibold text-slate-700">
              Full name
            </label>
            <input
              id="client-name"
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Jane Smith"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-950 placeholder:text-slate-400"
            />
          </div>
          <div>
            <label htmlFor="client-business" className="block text-sm font-semibold text-slate-700">
              Business name
            </label>
            <input
              id="client-business"
              type="text"
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
              placeholder="Smith Logistics LLC"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-950 placeholder:text-slate-400"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
            >
              {isSubmitting ? 'Adding...' : 'Add Client'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">DSCR</th>
              <th className="px-4 py-3">Package</th>
              <th className="px-4 py-3">Requests</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Last Activity</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {clients.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  No clients yet. Add your first client to start tracking their loan readiness.
                </td>
              </tr>
            ) : (
              clients.map((client) => (
                <tr key={client.clientAccountId} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    {!client.workspaceConnected ? (
                      <span className="font-bold text-slate-950">{client.fullName || client.email}</span>
                    ) : (
                      <Link
                        href={`/customer-dashboard?clientId=${encodeURIComponent(client.clientAccountId)}`}
                        className="font-bold text-slate-950 transition hover:text-blue-700 hover:underline"
                      >
                        {client.fullName || client.email}
                      </Link>
                    )}
                    <p className="text-xs text-slate-500">
                      {client.businessName ? `${client.businessName} · ` : ''}
                      {client.email}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-700">{serviceLevelLabel(client.serviceLevel)}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{formatDscr(client.dscr)}</td>
                  <td className="px-4 py-3 text-slate-700">{client.packageStatus || 'N/A'}</td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-bold text-slate-800">{client.nextAction}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {client.waitingRequestCount} waiting · {client.submittedRequestCount} review · {client.overdueRequestCount} overdue
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {client.hasSignedUp ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">Active</span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">{client.invitationPending ? 'Invitation Pending' : 'Invited'}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(client.lastActivityAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemoveClient(client.clientAccountId, client.email)}
                      disabled={removingId === client.clientAccountId}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:border-rose-200 hover:text-rose-700 disabled:opacity-50"
                    >
                      {removingId === client.clientAccountId ? 'Removing...' : 'Remove'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
