'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/supabase/helpers/client';

type Submission = {
  id: string;
  loanRequestId: string;
  clientAccountId: string | null;
  status: string;
  submittedAt: string | null;
  updatedAt: string | null;
  businessName: string;
  loanPurpose: string | null;
  loanAmount: number | null;
  annualRevenue: number | null;
  documentManifest: Array<Record<string, unknown>>;
  packageSnapshot: Record<string, unknown>;
  coverLetterSnapshot?: string | null;
  brokerFeeAgreement?: Record<string, unknown>;
  clientAccount?: Record<string, unknown> | null;
};

type Lender = {
  id: string;
  name: string;
  lender_type?: string | null;
  contact_email?: string | null;
  min_loan_amount?: number | null;
  max_loan_amount?: number | null;
  loan_purposes?: string[];
  industries?: string[];
  geographies?: string[];
  credit_box_notes?: string | null;
  notes?: string | null;
};

type Activity = {
  id: string;
  submission_id: string;
  lender_id?: string | null;
  activity_type: string;
  outcome?: string | null;
  subject?: string | null;
  body?: string | null;
  occurred_at: string;
};

const STATUSES = [
  'submitted',
  'in_review',
  'ready_for_outreach',
  'outreach_in_progress',
  'lender_interested',
  'connected',
  'funded',
  'closed_lost',
] as const;

const ACTIVITY_TYPES = [
  'note',
  'feeler_drafted',
  'feeler_sent',
  'follow_up_scheduled',
  'lender_response',
  'lender_interested',
  'lender_declined',
  'connected_to_borrower',
  'funded',
  'closed_lost',
] as const;

function money(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function dateTime(value: string | null | undefined) {
  if (!value) return 'N/A';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
  return parsed.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function label(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusClasses(status: string) {
  if (status === 'funded') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (status === 'closed_lost') return 'bg-rose-100 text-rose-800 border-rose-200';
  if (status === 'lender_interested' || status === 'connected') return 'bg-blue-100 text-blue-800 border-blue-200';
  if (status === 'outreach_in_progress') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  return 'bg-amber-100 text-amber-800 border-amber-200';
}

export default function LenderOutreachClient() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [lenders, setLenders] = useState<Lender[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stage, setStage] = useState('submitted');
  const [stageNote, setStageNote] = useState('');
  const [activityType, setActivityType] = useState('note');
  const [activityLenderId, setActivityLenderId] = useState('');
  const [activitySubject, setActivitySubject] = useState('');
  const [activityBody, setActivityBody] = useState('');
  const [lenderForm, setLenderForm] = useState({ name: '', lenderType: '', contactEmail: '', minLoanAmount: '', maxLoanAmount: '', loanPurposes: '', creditBoxNotes: '' });

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/admin/lender-outreach', { cache: 'no-store', headers });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Failed to load lender outreach.');
      setSubmissions(payload.submissions ?? []);
      setLenders(payload.lenders ?? []);
      setActivities(payload.activities ?? []);
      setSelectedId((current) => current ?? payload.submissions?.[0]?.id ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load lender outreach.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const selected = useMemo(() => submissions.find((submission) => submission.id === selectedId) ?? null, [submissions, selectedId]);
  useEffect(() => {
    if (selected) setStage(selected.status);
  }, [selected?.id, selected?.status]);

  const selectedActivities = useMemo(
    () => activities.filter((activity) => activity.submission_id === selectedId).slice(0, 20),
    [activities, selectedId],
  );

  const queueStats = useMemo(() => {
    const active = submissions.filter((submission) => !['funded', 'closed_lost'].includes(submission.status)).length;
    const interested = submissions.filter((submission) => ['lender_interested', 'connected', 'funded'].includes(submission.status)).length;
    const funded = submissions.filter((submission) => submission.status === 'funded').length;
    const feelersSent = activities.filter((activity) => activity.activity_type === 'feeler_sent').length;
    return { active, interested, funded, feelersSent };
  }, [activities, submissions]);

  const lenderSuggestions = useMemo(() => {
    if (!selected) return [];
    return lenders.map((lender) => {
      let score = 0;
      const reasons: string[] = [];
      if (selected.loanAmount != null) {
        const min = lender.min_loan_amount ?? 0;
        const max = lender.max_loan_amount ?? Number.POSITIVE_INFINITY;
        if (selected.loanAmount >= min && selected.loanAmount <= max) {
          score += 10;
          reasons.push('loan size fit');
        }
      }
      if (selected.loanPurpose && lender.loan_purposes?.some((purpose) => purpose.toLowerCase() === selected.loanPurpose?.toLowerCase())) {
        score += 8;
        reasons.push('purpose fit');
      }
      if (lender.credit_box_notes) score += 1;
      return { lender, score, reasons };
    }).sort((a, b) => b.score - a.score).slice(0, 5);
  }, [lenders, selected]);

  const postAction = async (body: Record<string, unknown>) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/admin/lender-outreach', { method: 'POST', headers, body: JSON.stringify(body) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Outreach update failed.');
      await load();
      return payload;
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Outreach update failed.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const updateStage = async () => {
    if (!selected) return;
    const result = await postAction({ action: 'update_stage', submissionId: selected.id, status: stage, note: stageNote });
    if (result) {
      setStageNote('');
      setNotice('Outreach stage updated and CRM synchronized.');
    }
  };

  const generateFeeler = async (lenderId: string) => {
    if (!selected) return;
    const result = await postAction({ action: 'generate_feeler', submissionId: selected.id, lenderId });
    if (result?.feeler) {
      setActivityType('feeler_sent');
      setActivityLenderId(lenderId);
      setActivitySubject(String(result.feeler.subject ?? ''));
      setActivityBody(String(result.feeler.body ?? ''));
      setNotice('Feeler drafted. Review or edit it below, then record it as sent after outreach is actually sent.');
    }
  };

  const logActivity = async () => {
    if (!selected) return;
    const result = await postAction({
      action: 'log_activity',
      submissionId: selected.id,
      lenderId: activityLenderId || null,
      activityType,
      subject: activitySubject,
      body: activityBody,
    });
    if (result) {
      setActivitySubject('');
      setActivityBody('');
      setNotice('Outreach activity recorded.');
    }
  };

  const createLender = async () => {
    const result = await postAction({
      action: 'create_lender',
      lender: {
        name: lenderForm.name,
        lenderType: lenderForm.lenderType,
        contactEmail: lenderForm.contactEmail,
        minLoanAmount: lenderForm.minLoanAmount ? Number(lenderForm.minLoanAmount) : null,
        maxLoanAmount: lenderForm.maxLoanAmount ? Number(lenderForm.maxLoanAmount) : null,
        loanPurposes: lenderForm.loanPurposes.split(',').map((value) => value.trim()).filter(Boolean),
        creditBoxNotes: lenderForm.creditBoxNotes,
      },
    });
    if (result) {
      setLenderForm({ name: '', lenderType: '', contactEmail: '', minLoanAmount: '', maxLoanAmount: '', loanPurposes: '', creditBoxNotes: '' });
      setNotice('Lender added to the outreach database.');
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">Broker operations</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Lender Outreach Queue</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Review immutable borrower submissions, move deals through outreach, record lender activity, and build the lender credit-box database.</p>
          </div>
          <a href="/admin" className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-900">Back to Admin</a>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Active outreach files', queueStats.active],
            ['Feelers sent', queueStats.feelersSent],
            ['Interested or connected', queueStats.interested],
            ['Funded outcomes', queueStats.funded],
          ].map(([statLabel, value]) => (
            <div key={statLabel} className="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">{statLabel}</p>
              <p className="mt-1 text-2xl font-black text-white">{value}</p>
            </div>
          ))}
        </div>

        {error ? <div className="mt-5 rounded-xl border border-rose-800 bg-rose-950/60 px-4 py-3 text-sm text-rose-100">{error}</div> : null}
        {notice ? <div className="mt-5 rounded-xl border border-emerald-800 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-100">{notice}</div> : null}

        {loading ? <div className="mt-10 text-sm text-slate-400">Loading outreach queue...</div> : (
          <div className="mt-8 grid gap-6 xl:grid-cols-[390px_1fr]">
            <section className="space-y-3">
              {submissions.length === 0 ? <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-400">No broker submissions yet.</div> : null}
              {submissions.map((submission) => (
                <button key={submission.id} type="button" onClick={() => setSelectedId(submission.id)} className={`w-full rounded-2xl border p-4 text-left transition ${selectedId === submission.id ? 'border-emerald-500 bg-emerald-950/40' : 'border-slate-800 bg-slate-900 hover:border-slate-700'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-white">{submission.businessName}</h2>
                      <p className="mt-1 text-xs text-slate-400">{money(submission.loanAmount)} · {submission.loanPurpose ?? 'Purpose not set'}</p>
                    </div>
                    <span className={`rounded-full border px-2 py-1 text-[11px] font-bold ${statusClasses(submission.status)}`}>{label(submission.status)}</span>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">Submitted {dateTime(submission.submittedAt)}</p>
                </button>
              ))}
            </section>

            {selected ? (
              <section className="space-y-6">
                <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Immutable submission snapshot</p>
                      <h2 className="mt-2 text-2xl font-black text-white">{selected.businessName}</h2>
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-500">Request</p><p className="mt-1 font-bold">{money(selected.loanAmount)}</p></div>
                        <div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-500">Purpose</p><p className="mt-1 font-bold">{selected.loanPurpose ?? 'N/A'}</p></div>
                        <div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-500">Revenue</p><p className="mt-1 font-bold">{money(selected.annualRevenue)}</p></div>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm">
                      <p className="text-xs font-bold uppercase text-slate-500">CRM state</p>
                      <p className="mt-2">Deal: <span className="font-bold">{label(String(selected.clientAccount?.deal_stage ?? 'not linked'))}</span></p>
                      <p className="mt-1">Lender: <span className="font-bold">{label(String(selected.clientAccount?.lender_status ?? 'not linked'))}</span></p>
                      <p className="mt-2 text-xs leading-5 text-slate-500">{String(selected.clientAccount?.next_step ?? '')}</p>
                    </div>
                  </div>

                  <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_260px]">
                    <div>
                      <label className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Outreach stage</label>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <select value={stage} onChange={(event) => setStage(event.target.value)} className="h-11 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white">
                          {STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}
                        </select>
                        <input value={stageNote} onChange={(event) => setStageNote(event.target.value)} placeholder="Optional stage note" className="h-11 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white placeholder:text-slate-600" />
                        <button type="button" disabled={saving || (stage === selected.status && !stageNote.trim())} onClick={() => void updateStage()} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-black text-emerald-950 hover:bg-emerald-400 disabled:opacity-50">Update</button>
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950 p-3 text-sm text-slate-400">
                      <span className="font-bold text-white">{selected.documentManifest.length}</span> documents frozen in the submission manifest.
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 xl:grid-cols-2">
                  <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
                    <h3 className="text-lg font-black">Suggested lender fit</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">Ranked from current credit-box data. Add lenders below to improve matching quality.</p>
                    <div className="mt-4 space-y-3">
                      {lenderSuggestions.map(({ lender, score, reasons }) => (
                        <div key={lender.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                          <div className="flex justify-between gap-3"><p className="font-bold text-white">{lender.name}</p><span className="text-xs font-bold text-emerald-300">{score} pts</span></div>
                          <p className="mt-1 text-xs text-slate-500">{lender.lender_type ?? 'Lender'} · {reasons.length ? reasons.join(' + ') : 'credit box needs review'}</p>
                          {lender.credit_box_notes ? <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-400">{lender.credit_box_notes}</p> : null}
                          <button type="button" disabled={saving} onClick={() => void generateFeeler(lender.id)} className="mt-3 rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-950 disabled:opacity-50">Draft Feeler</button>
                        </div>
                      ))}
                      {lenderSuggestions.length === 0 ? <p className="text-sm text-slate-500">No lenders in the database yet.</p> : null}
                    </div>

                    <div className="mt-5 rounded-2xl border border-slate-800 bg-slate-950 p-4">
                      <h4 className="font-bold">Add lender</h4>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <input value={lenderForm.name} onChange={(e) => setLenderForm({ ...lenderForm, name: e.target.value })} placeholder="Lender name *" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.lenderType} onChange={(e) => setLenderForm({ ...lenderForm, lenderType: e.target.value })} placeholder="Type: bank, credit union..." className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.contactEmail} onChange={(e) => setLenderForm({ ...lenderForm, contactEmail: e.target.value })} placeholder="Contact email" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.loanPurposes} onChange={(e) => setLenderForm({ ...lenderForm, loanPurposes: e.target.value })} placeholder="Purposes, comma separated" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.minLoanAmount} onChange={(e) => setLenderForm({ ...lenderForm, minLoanAmount: e.target.value })} placeholder="Min amount" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.maxLoanAmount} onChange={(e) => setLenderForm({ ...lenderForm, maxLoanAmount: e.target.value })} placeholder="Max amount" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                      </div>
                      <textarea value={lenderForm.creditBoxNotes} onChange={(e) => setLenderForm({ ...lenderForm, creditBoxNotes: e.target.value })} placeholder="Credit box notes" className="mt-2 min-h-20 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                      <button type="button" disabled={saving || lenderForm.name.trim().length < 2} onClick={() => void createLender()} className="mt-3 rounded-xl bg-blue-500 px-4 py-2 text-sm font-black text-white hover:bg-blue-400 disabled:opacity-50">Add Lender</button>
                    </div>
                  </section>

                  <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
                    <h3 className="text-lg font-black">Record outreach activity</h3>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <select value={activityType} onChange={(event) => setActivityType(event.target.value)} className="h-10 rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm">
                        {ACTIVITY_TYPES.map((type) => <option key={type} value={type}>{label(type)}</option>)}
                      </select>
                      <select value={activityLenderId} onChange={(event) => setActivityLenderId(event.target.value)} className="h-10 rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm">
                        <option value="">No lender attached</option>
                        {lenders.map((lender) => <option key={lender.id} value={lender.id}>{lender.name}</option>)}
                      </select>
                    </div>
                    <input value={activitySubject} onChange={(event) => setActivitySubject(event.target.value)} placeholder="Subject" className="mt-2 h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm" />
                    <textarea value={activityBody} onChange={(event) => setActivityBody(event.target.value)} placeholder="Notes, lender response, follow-up details, or feeler summary" className="mt-2 min-h-24 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                    <button type="button" disabled={saving} onClick={() => void logActivity()} className="mt-3 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-black text-emerald-950 hover:bg-emerald-400 disabled:opacity-50">Record Activity</button>

                    <h4 className="mt-6 font-bold">Timeline</h4>
                    <div className="mt-3 space-y-3">
                      {selectedActivities.map((activity) => (
                        <div key={activity.id} className="border-l-2 border-slate-700 pl-3">
                          <p className="text-sm font-bold text-white">{activity.subject ?? label(activity.activity_type)}</p>
                          <p className="text-xs text-slate-500">{label(activity.activity_type)} · {dateTime(activity.occurred_at)}</p>
                          {activity.body ? <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-400">{activity.body}</p> : null}
                        </div>
                      ))}
                      {selectedActivities.length === 0 ? <p className="text-sm text-slate-500">No activity yet.</p> : null}
                    </div>
                  </section>
                </div>

                <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <h3 className="text-lg font-black">Frozen cover letter</h3>
                      <p className="mt-1 text-xs text-slate-500">Exact narrative captured when the borrower submitted the broker package.</p>
                    </div>
                    <div className="rounded-xl bg-slate-950 px-3 py-2 text-xs text-slate-400">
                      <p>Agreement signed: {dateTime(typeof selected.brokerFeeAgreement?.signed_at === 'string' ? selected.brokerFeeAgreement.signed_at : null)}</p>
                      {selected.brokerFeeAgreement?.snapshotFilePath ? (
                        <a href={`/api/admin/lender-outreach/file?submissionId=${selected.id}&requirementKey=broker_fee_agreement`} target="_blank" rel="noreferrer" className="mt-1 inline-flex font-bold text-emerald-300 hover:text-emerald-200">Open frozen agreement</a>
                      ) : null}
                    </div>
                  </div>
                  <details className="mt-4 rounded-xl bg-slate-950 p-4">
                    <summary className="cursor-pointer text-sm font-bold text-emerald-300">Open submitted cover-letter snapshot</summary>
                    <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap font-sans text-sm leading-6 text-slate-300">{selected.coverLetterSnapshot ?? 'No cover-letter snapshot was captured.'}</pre>
                  </details>
                </section>

                <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
                  <h3 className="text-lg font-black">Frozen document manifest</h3>
                  <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                    {selected.documentManifest.map((document, index) => (
                      <div key={`${String(document.requirementKey)}-${index}`} className="rounded-xl bg-slate-950 p-3 text-sm">
                        <p className="font-bold text-white">{String(document.displayName ?? document.requirementKey)}</p>
                        <p className="mt-1 text-xs text-slate-500">{label(String(document.status ?? 'unknown'))} · {String(document.mimeType ?? 'file')}</p>
                        {document.snapshotFilePath ? (
                          <a
                            href={`/api/admin/lender-outreach/file?submissionId=${selected.id}&requirementKey=${encodeURIComponent(String(document.requirementKey ?? ''))}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-flex rounded-lg border border-emerald-700 px-2 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-950"
                          >
                            Open frozen copy
                          </a>
                        ) : (
                          <p className="mt-2 text-[11px] text-amber-400">Frozen copy unavailable</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
