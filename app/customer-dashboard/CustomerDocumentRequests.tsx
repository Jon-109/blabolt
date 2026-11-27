'use client';

import { useState } from 'react';
import {
  canBorrowerStartRequest,
  canBorrowerSubmitRequest,
  deriveDocumentRequestNextAction,
  isDocumentRequestOverdue,
} from '@/lib/partner/document-requests';
import type { BorrowerDocumentRequestWithEvents } from '@/lib/server/partner-document-requests';
import { supabase } from '@/supabase/helpers/client';

function formatDate(value: string | null): string {
  if (!value) return 'No due date';
  const date = new Date(value.includes('T') ? value : `${value}T12:00:00`);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : 'No due date';
}

function statusClasses(status: string): string {
  if (status === 'approved') return 'bg-emerald-100 text-emerald-800';
  if (status === 'submitted') return 'bg-blue-100 text-blue-800';
  if (status === 'rejected') return 'bg-rose-100 text-rose-800';
  if (status === 'in_progress') return 'bg-amber-100 text-amber-800';
  return 'bg-slate-100 text-slate-700';
}

async function authedPatch(requestId: string, payload: Record<string, string>) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  const response = await fetch(`/api/client/document-requests/${requestId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to update document request');
  return json.request;
}

async function authedAddNote(requestId: string, body: string) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  const response = await fetch(`/api/client/document-requests/${requestId}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ body }),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to add note');
  return json.event;
}

async function authedUploadEvidence(requestId: string, file: File, note: string) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  const formData = new FormData();
  formData.set('file', file);
  if (note) formData.set('note', note);
  const response = await fetch(`/api/client/document-requests/${requestId}/evidence`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Failed to upload evidence');
  return json.request;
}

export function CustomerDocumentRequests({
  initialRequests,
  canInteract,
}: {
  initialRequests: BorrowerDocumentRequestWithEvents[];
  canInteract: boolean;
}) {
  const [requests, setRequests] = useState(initialRequests);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [evidenceFiles, setEvidenceFiles] = useState<Record<string, File | null>>({});
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (requests.length === 0) {
    return null;
  }

  const sendNote = async (request: BorrowerDocumentRequestWithEvents) => {
    const body = notes[request.id]?.trim() ?? '';
    if (!body) return;
    setActionId(request.id);
    setError(null);
    try {
      const event = await authedAddNote(request.id, body);
      setRequests((current) => current.map((entry) => (
        entry.id === request.id ? { ...entry, events: [...entry.events, event] } : entry
      )));
      setNotes((current) => ({ ...current, [request.id]: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add note');
    } finally {
      setActionId(null);
    }
  };

  const uploadEvidence = async (request: BorrowerDocumentRequestWithEvents) => {
    const file = evidenceFiles[request.id];
    if (!file) return;
    setActionId(request.id);
    setError(null);
    try {
      const updated = await authedUploadEvidence(request.id, file, notes[request.id]?.trim() ?? '');
      setRequests((current) => current.map((entry) => (entry.id === request.id ? { ...entry, ...updated } : entry)));
      setEvidenceFiles((current) => ({ ...current, [request.id]: null }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload evidence');
    } finally {
      setActionId(null);
    }
  };

  const updateRequest = async (request: BorrowerDocumentRequestWithEvents, action: 'start') => {
    setActionId(request.id);
    setError(null);
    try {
      const note = notes[request.id]?.trim() ?? '';
      const updated = await authedPatch(request.id, note ? { action, note } : { action });
      setRequests((current) => current.map((entry) => (entry.id === request.id ? { ...entry, ...updated } : entry)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update document request');
    } finally {
      setActionId(null);
    }
  };

  return (
    <section className="mt-6 rounded-3xl border border-blue-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Requested Documents</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Items your financing partner is waiting on</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Upload evidence directly on each request. Mapped checklist requests can also submit automatically when the matching evidence is uploaded in your loan package.
          </p>
        </div>
      </div>
      {error ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div> : null}
      <div className="mt-4 space-y-3">
        {requests.map((request) => {
          const overdue = isDocumentRequestOverdue(request);
          const latestEvents = request.events.filter((event) => event.eventType === 'note' || event.eventType === 'reviewed').slice(-2);
          return (
            <div key={request.id} className={`rounded-2xl border p-4 ${overdue ? 'border-red-200 bg-red-50/50' : 'border-slate-200 bg-slate-50/70'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-slate-950">{request.title}</p>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${statusClasses(request.status)}`}>{request.status.replace(/_/g, ' ')}</span>
                    {overdue ? <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">Overdue</span> : null}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">Due {formatDate(request.dueDate)} · {deriveDocumentRequestNextAction(request, 'borrower')}</p>
                  {request.requirementKey ? <p className="mt-1 text-xs font-semibold text-blue-700">Mapped package item: {request.requirementKey}</p> : null}
                  {request.description ? <p className="mt-2 text-sm leading-6 text-slate-700">{request.description}</p> : null}
                  {request.reviewNote && request.status === 'rejected' ? (
                    <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900"><span className="font-bold">Correction requested:</span> {request.reviewNote}</div>
                  ) : null}
                  {latestEvents.map((event) => (
                    <div key={event.id} className="mt-2 rounded-xl bg-white p-3 text-sm text-slate-600 shadow-sm">
                      <span className="font-semibold capitalize text-slate-800">{event.actorRole} note:</span> {event.body}
                    </div>
                  ))}
                </div>
                {canInteract && request.status !== 'approved' ? (
                  <div className="w-full max-w-sm">
                    <textarea value={notes[request.id] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [request.id]: event.target.value }))} rows={2} maxLength={2000} placeholder="Optional note about what you uploaded" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950" />
                    {canBorrowerSubmitRequest(request.status) ? (
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
                        onChange={(event) => setEvidenceFiles((current) => ({ ...current, [request.id]: event.target.files?.[0] ?? null }))}
                        className="mb-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-blue-700"
                      />
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {canBorrowerStartRequest(request.status) ? (
                        <button type="button" disabled={actionId === request.id} onClick={() => updateRequest(request, 'start')} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Start</button>
                      ) : null}
                      {canBorrowerSubmitRequest(request.status) ? (
                        <button type="button" disabled={actionId === request.id || !evidenceFiles[request.id]} onClick={() => uploadEvidence(request)} className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                          {actionId === request.id ? 'Uploading...' : 'Upload Evidence'}
                        </button>
                      ) : null}
                      <button type="button" disabled={actionId === request.id || !(notes[request.id] ?? '').trim()} onClick={() => sendNote(request)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Send Note</button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
