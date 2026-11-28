'use client';

import { useCallback, useEffect, useState } from 'react';
import { partnerAuthedFetch, readApiError } from './partner-fetch';

type AuditEvent = {
  id: string;
  actorRole: string;
  action: string;
  entityType: string;
  clientName: string | null;
  clientEmail: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : 'N/A';
}

function actionLabel(action: string): string {
  return action.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function actorClasses(role: string): string {
  if (role === 'partner') return 'bg-blue-100 text-blue-800';
  if (role === 'borrower') return 'bg-emerald-100 text-emerald-800';
  return 'bg-slate-100 text-slate-700';
}

export function PartnerAuditPanel({ organizationId }: { organizationId: string }) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/audit?organizationId=${encodeURIComponent(organizationId)}`);
      if (!response.ok) throw await readApiError(response, 'Failed to load audit activity');
      const json = await response.json();
      setEvents(Array.isArray(json.events) ? json.events : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit activity');
    } finally {
      setIsLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleEvents = expanded ? events : events.slice(0, 8);

  return (
    <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Audit Log</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Sensitive activity and client-file history</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Tracks evidence views, request decisions, reminders, client access changes, invitations, and billing actions for operational accountability.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
          Refresh
        </button>
      </div>

      {error ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div> : null}

      <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
        {isLoading ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">Loading audit activity...</div>
        ) : events.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">No audit events recorded yet.</div>
        ) : (
          visibleEvents.map((event) => (
            <div key={event.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 last:border-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${actorClasses(event.actorRole)}`}>{event.actorRole}</span>
                  <p className="text-sm font-bold text-slate-900">{actionLabel(event.action)}</p>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {event.clientName || event.clientEmail ? `Client: ${event.clientName || event.clientEmail}` : `Entity: ${event.entityType.replace(/_/g, ' ')}`}
                </p>
                {typeof event.metadata.email === 'string' ? <p className="mt-1 text-xs text-slate-500">Email: {event.metadata.email}</p> : null}
              </div>
              <p className="text-xs font-medium text-slate-500">{formatDateTime(event.createdAt)}</p>
            </div>
          ))
        )}
      </div>

      {events.length > 8 ? (
        <button type="button" onClick={() => setExpanded((current) => !current)} className="mt-3 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
          {expanded ? 'Show Less' : `Show All ${events.length} Events`}
        </button>
      ) : null}
    </section>
  );
}
