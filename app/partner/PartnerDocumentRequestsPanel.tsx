'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  deriveDocumentRequestNextAction,
  deriveDocumentRequestSummary,
  isDocumentRequestOverdue,
  type PartnerDocumentRequest,
  type PartnerDocumentRequestEvent,
} from '@/lib/partner/document-requests';
import type { PartnerClientSummary } from '@/lib/server/partner-clients';
import { partnerAuthedFetch, readApiError } from './partner-fetch';

type RequestWithEvents = PartnerDocumentRequest & { events: PartnerDocumentRequestEvent[] };

type Summary = ReturnType<typeof deriveDocumentRequestSummary>;

function formatDate(value: string | null): string {
  if (!value) return 'N/A';
  const date = new Date(value.includes('T') ? value : `${value}T12:00:00`);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : 'N/A';
}

function statusClasses(status: string): string {
  if (status === 'approved') return 'bg-emerald-100 text-emerald-800';
  if (status === 'submitted') return 'bg-blue-100 text-blue-800';
  if (status === 'rejected') return 'bg-rose-100 text-rose-800';
  if (status === 'cancelled') return 'bg-slate-100 text-slate-500';
  if (status === 'in_progress') return 'bg-amber-100 text-amber-800';
  return 'bg-slate-100 text-slate-700';
}

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

export function PartnerDocumentRequestsPanel({
  organizationId,
  clients,
}: {
  organizationId: string;
  clients: PartnerClientSummary[];
}) {
  const [requests, setRequests] = useState<RequestWithEvents[]>([]);
  const [summary, setSummary] = useState<Summary>(deriveDocumentRequestSummary([]));
  const [clientAccountId, setClientAccountId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requirementKey, setRequirementKey] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [evidenceLoadingId, setEvidenceLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clientById = useMemo(() => new Map(clients.map((client) => [client.clientAccountId, client])), [clients]);

  const loadRequests = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/document-requests?organizationId=${encodeURIComponent(organizationId)}`);
      if (!response.ok) throw await readApiError(response, 'Failed to load document requests');
      const json = await response.json();
      const nextRequests = Array.isArray(json.requests) ? (json.requests as RequestWithEvents[]) : [];
      setRequests(nextRequests);
      setSummary(deriveDocumentRequestSummary(nextRequests));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load document requests');
    } finally {
      setIsLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const response = await partnerAuthedFetch('/api/partner/document-requests', {
        method: 'POST',
        body: JSON.stringify({
          organizationId,
          clientAccountId,
          title,
          description: description || null,
          requirementKey: requirementKey || null,
          dueDate: dueDate || null,
          priority,
        }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to create document request');

      setNotice('Document request created. Your client will see it in their dashboard.');
      setTitle('');
      setDescription('');
      setRequirementKey('');
      setDueDate('');
      setPriority('normal');
      setClientAccountId('');
      setShowForm(false);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create document request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const runAction = async (request: RequestWithEvents, action: 'approve' | 'reject' | 'cancel' | 'reopen') => {
    setActionId(request.id);
    setError(null);
    setNotice(null);

    try {
      const response = await partnerAuthedFetch(`/api/partner/document-requests/${request.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          organizationId,
          action,
          reviewNote: reviewNotes[request.id] || undefined,
        }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to update request');
      setNotice(action === 'approve' ? 'Submission approved.' : action === 'reject' ? 'Correction requested.' : 'Request updated.');
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update request');
    } finally {
      setActionId(null);
    }
  };

  const sendReminder = async (request: RequestWithEvents) => {
    setActionId(request.id);
    setError(null);
    setNotice(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/document-requests/${request.id}/reminders`, {
        method: 'POST',
        body: JSON.stringify({ organizationId }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to send reminder');
      setNotice('Reminder email sent to the borrower.');
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reminder');
    } finally {
      setActionId(null);
    }
  };

  const openEvidence = async (request: RequestWithEvents) => {
    setEvidenceLoadingId(request.id);
    setError(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/document-requests/${request.id}/evidence?organizationId=${encodeURIComponent(organizationId)}`);
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to open evidence');
      if (typeof json.url !== 'string' || !json.url) throw new Error('Evidence link was not returned');
      window.open(json.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open evidence');
    } finally {
      setEvidenceLoadingId(null);
    }
  };

  const addNote = async (request: RequestWithEvents) => {
    const body = (noteDrafts[request.id] ?? '').trim();
    if (!body) return;

    setActionId(request.id);
    setError(null);
    try {
      const response = await partnerAuthedFetch(`/api/partner/document-requests/${request.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ organizationId, body }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to add note');
      setNoteDrafts((current) => ({ ...current, [request.id]: '' }));
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add note');
    } finally {
      setActionId(null);
    }
  };

  return (
    <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Document Requests</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Collect, review, and approve borrower evidence</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Send targeted requests, track borrower progress, add notes, and approve or reject submissions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((open) => !open)}
          className="rounded-2xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-800"
        >
          {showForm ? 'Cancel' : '+ New Request'}
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-500">Open</p><p className="text-xl font-black text-slate-950">{summary.open + summary.inProgress}</p></div>
        <div className="rounded-2xl bg-blue-50 p-3"><p className="text-xs font-semibold text-blue-700">Needs Review</p><p className="text-xl font-black text-blue-950">{summary.submitted}</p></div>
        <div className="rounded-2xl bg-amber-50 p-3"><p className="text-xs font-semibold text-amber-700">Overdue</p><p className="text-xl font-black text-amber-950">{summary.overdue}</p></div>
        <div className="rounded-2xl bg-emerald-50 p-3"><p className="text-xs font-semibold text-emerald-700">Approved</p><p className="text-xl font-black text-emerald-950">{summary.approved}</p></div>
      </div>

      {notice ? <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</div> : null}
      {error ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div> : null}

      {showForm ? (
        <form onSubmit={handleCreate} className="mt-4 grid gap-4 rounded-2xl border border-blue-100 bg-blue-50/50 p-4 lg:grid-cols-4">
          <div className="lg:col-span-1">
            <label className="block text-sm font-semibold text-slate-700" htmlFor="request-client">Client *</label>
            <select id="request-client" value={clientAccountId} onChange={(event) => setClientAccountId(event.target.value)} required className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950">
              <option value="">Select client</option>
              {clients.filter((client) => client.workspaceConnected).map((client) => <option key={client.clientAccountId} value={client.clientAccountId}>{client.fullName || client.email}</option>)}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-sm font-semibold text-slate-700" htmlFor="request-title">Document or evidence needed *</label>
            <input id="request-title" value={title} onChange={(event) => setTitle(event.target.value)} required minLength={3} maxLength={180} placeholder="2025 business tax return" className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700" htmlFor="request-due">Due date</label>
            <input id="request-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700" htmlFor="request-priority">Priority</label>
            <select id="request-priority" value={priority} onChange={(event) => setPriority(event.target.value as typeof priority)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950">
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700" htmlFor="request-key">Package checklist key</label>
            <input id="request-key" value={requirementKey} onChange={(event) => setRequirementKey(event.target.value)} placeholder="business_tax_return_year_1" className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950" />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-sm font-semibold text-slate-700" htmlFor="request-description">Instructions</label>
            <input id="request-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="Please upload the complete filed return, including all schedules." className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950" />
          </div>
          <div className="lg:col-span-4">
            <button type="submit" disabled={isSubmitting || clients.length === 0} className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-800 disabled:opacity-60">
              {isSubmitting ? 'Creating...' : 'Create Request'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
        {isLoading ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">Loading document requests...</div>
        ) : requests.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">No document requests yet. Create one when a borrower file is missing evidence.</div>
        ) : (
          requests.map((request) => {
            const client = clientById.get(request.clientAccountId);
            const overdue = isDocumentRequestOverdue(request);
            const expanded = expandedId === request.id;
            return (
              <div key={request.id} className="border-b border-slate-100 p-4 last:border-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-slate-950">{request.title}</p>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${statusClasses(request.status)}`}>{statusLabel(request.status)}</span>
                      {overdue ? <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">Overdue</span> : null}
                      {request.priority !== 'normal' ? <span className="rounded-full bg-purple-100 px-2.5 py-1 text-xs font-bold capitalize text-purple-800">{request.priority}</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {client ? `${client.fullName || client.email}${client.businessName ? ` · ${client.businessName}` : ''}` : 'Client'} · due {formatDate(request.dueDate)} · {deriveDocumentRequestNextAction(request, 'partner')}
                      {request.reminderCount > 0 ? ` · ${request.reminderCount} reminder${request.reminderCount === 1 ? '' : 's'}` : ''}
                    </p>
                    {request.requirementKey ? <p className="mt-1 text-xs font-semibold text-blue-700">Mapped package item: {request.requirementKey}</p> : null}
                    {request.description ? <p className="mt-2 text-sm leading-6 text-slate-600">{request.description}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {request.status === 'submitted' ? (
                      <>
                        <button type="button" disabled={actionId === request.id} onClick={() => runAction(request, 'approve')} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60">Approve</button>
                        <button type="button" disabled={actionId === request.id} onClick={() => runAction(request, 'reject')} className="rounded-xl bg-rose-700 px-3 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60">Reject</button>
                      </>
                    ) : null}
                    {request.status !== 'approved' && request.status !== 'cancelled' ? (
                      <button type="button" disabled={actionId === request.id} onClick={() => runAction(request, 'cancel')} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 hover:border-rose-300 hover:text-rose-700 disabled:opacity-60">Cancel</button>
                    ) : null}
                    {request.status === 'cancelled' || request.status === 'rejected' ? (
                      <button type="button" disabled={actionId === request.id} onClick={() => runAction(request, 'reopen')} className="rounded-xl border border-blue-300 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-60">Reopen</button>
                    ) : null}
                    {request.status === 'open' || request.status === 'in_progress' || request.status === 'rejected' ? (
                      <button type="button" disabled={actionId === request.id} onClick={() => sendReminder(request)} className="rounded-xl border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50 disabled:opacity-60">Remind</button>
                    ) : null}
                    {request.evidenceDocumentId ? (
                      <button type="button" disabled={evidenceLoadingId === request.id} onClick={() => openEvidence(request)} className="rounded-xl border border-blue-300 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-60">
                        {evidenceLoadingId === request.id ? 'Opening...' : 'Evidence'}
                      </button>
                    ) : null}
                    <button type="button" onClick={() => setExpandedId(expanded ? null : request.id)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                      {expanded ? 'Hide' : 'Details'}
                    </button>
                  </div>
                </div>

                {expanded ? (
                  <div className="mt-4 rounded-2xl bg-slate-50 p-4">
                    {request.status === 'submitted' ? (
                      <div className="mb-4">
                        <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">Review note</label>
                        <input value={reviewNotes[request.id] ?? ''} onChange={(event) => setReviewNotes((current) => ({ ...current, [request.id]: event.target.value }))} placeholder="Required for rejection; optional for approval" className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950" />
                      </div>
                    ) : null}
                    <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Activity</p>
                        <div className="mt-2 space-y-2">
                          {request.events.length ? request.events.slice(-6).map((event) => (
                            <div key={event.id} className="rounded-xl bg-white p-3 text-sm shadow-sm">
                              <p className="font-semibold capitalize text-slate-800">{event.actorRole} · {event.eventType.replace(/_/g, ' ')}</p>
                              {event.body ? <p className="mt-1 whitespace-pre-wrap text-slate-600">{event.body}</p> : null}
                              <p className="mt-1 text-xs text-slate-400">{formatDate(event.createdAt)}</p>
                            </div>
                          )) : <p className="text-sm text-slate-500">No activity yet.</p>}
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Add note</label>
                        <textarea value={noteDrafts[request.id] ?? ''} onChange={(event) => setNoteDrafts((current) => ({ ...current, [request.id]: event.target.value }))} rows={3} maxLength={2000} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950" placeholder="Add context for your team or the borrower" />
                        <button type="button" disabled={actionId === request.id || !(noteDrafts[request.id] ?? '').trim()} onClick={() => addNote(request)} className="mt-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Add Note</button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
