'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { deriveAverageHoursToFirstLenderResponse, deriveLenderResponseRate, isFollowUpOverdue, lenderOutcomeLabel, LENDER_OUTCOME_ACTIVITY_TYPES, LENDER_OUTREACH_OUTCOMES, LENDER_REQUIRED_ACTIVITY_TYPES, type LenderOutreachOutcome } from '@/lib/lender-outreach/operations';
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
  coverLetterInputs?: Record<string, unknown>;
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
  lender_outcome?: LenderOutreachOutcome | null;
  subject?: string | null;
  body?: string | null;
  occurred_at: string;
  follow_up_due_at?: string | null;
  follow_up_completed_at?: string | null;
  follow_up_completion_note?: string | null;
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

const OUTCOME_ACTIVITY_TYPES = LENDER_OUTCOME_ACTIVITY_TYPES;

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
  const requestedSubmissionId = useSearchParams().get('submission');
  const deepLinkApplied = useRef(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [lenders, setLenders] = useState<Lender[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [queueSearch, setQueueSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [stage, setStage] = useState('submitted');
  const [stageNote, setStageNote] = useState('');
  const [activityType, setActivityType] = useState('note');
  const [activityLenderId, setActivityLenderId] = useState('');
  const [activitySubject, setActivitySubject] = useState('');
  const [activityBody, setActivityBody] = useState('');
  const [lenderOutcome, setLenderOutcome] = useState('');
  const [followUpDueAt, setFollowUpDueAt] = useState('');
  const [completingFollowUpId, setCompletingFollowUpId] = useState<string | null>(null);
  const [completionOutcome, setCompletionOutcome] = useState('');
  const [completionNote, setCompletionNote] = useState('');
  const [lenderForm, setLenderForm] = useState({ name: '', lenderType: '', website: '', contactName: '', contactEmail: '', contactPhone: '', minLoanAmount: '', maxLoanAmount: '', loanPurposes: '', industries: '', geographies: '', creditBoxNotes: '', notes: '' });

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }, []);

  const load = useCallback(async () => {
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
  }, [getAuthHeaders]);

  useEffect(() => { void load(); }, [load]);

  const selected = useMemo(() => submissions.find((submission) => submission.id === selectedId) ?? null, [submissions, selectedId]);
  useEffect(() => {
    if (!deepLinkApplied.current && requestedSubmissionId && submissions.some((submission) => submission.id === requestedSubmissionId)) {
      deepLinkApplied.current = true;
      setSelectedId(requestedSubmissionId);
    }
  }, [requestedSubmissionId, submissions]);

  const selectedSubmissionId = selected?.id ?? null;
  const selectedStatus = selected?.status ?? null;
  useEffect(() => {
    if (selectedSubmissionId && selectedStatus) setStage(selectedStatus);
  }, [selectedSubmissionId, selectedStatus]);

  const selectedActivities = useMemo(
    () => activities.filter((activity) => activity.submission_id === selectedId).slice(0, 20),
    [activities, selectedId],
  );

  const visibleSubmissions = useMemo(() => {
    const query = queueSearch.trim().toLowerCase();
    return submissions.filter((submission) => {
      if (statusFilter === 'active' && ['funded', 'closed_lost'].includes(submission.status)) return false;
      if (statusFilter !== 'active' && statusFilter !== 'all' && submission.status !== statusFilter) return false;
      if (!query) return true;
      return [submission.businessName, submission.loanPurpose ?? '', String(submission.loanAmount ?? '')].join(' ').toLowerCase().includes(query);
    });
  }, [queueSearch, statusFilter, submissions]);

  const queueStats = useMemo(() => {
    const active = submissions.filter((submission) => !['funded', 'closed_lost'].includes(submission.status)).length;
    const interested = submissions.filter((submission) => ['lender_interested', 'connected', 'funded'].includes(submission.status)).length;
    const funded = submissions.filter((submission) => submission.status === 'funded').length;
    const feelersSent = activities.filter((activity) => activity.activity_type === 'feeler_sent').length;
    const overdueFollowUps = activities.filter((activity) => isFollowUpOverdue(activity)).length;
    return { active, interested, funded, feelersSent, overdueFollowUps };
  }, [activities, submissions]);

  const funnelMetrics = useMemo(() => {
    const total = submissions.length;
    const countAtOrBeyond = (stages: string[]) => submissions.filter((submission) => stages.includes(submission.status)).length;
    const outreachStarted = countAtOrBeyond(['outreach_in_progress', 'lender_interested', 'connected', 'funded']);
    const interested = countAtOrBeyond(['lender_interested', 'connected', 'funded']);
    const connected = countAtOrBeyond(['connected', 'funded']);
    const funded = countAtOrBeyond(['funded']);
    const responseRate = deriveLenderResponseRate(activities);
    const averageHoursToFirstResponse = deriveAverageHoursToFirstLenderResponse(activities);
    const hoursToFirstFeeler = submissions.flatMap((submission) => {
      if (!submission.submittedAt) return [];
      const firstFeeler = activities
        .filter((activity) => activity.submission_id === submission.id && activity.activity_type === 'feeler_sent')
        .sort((a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime())[0];
      if (!firstFeeler) return [];
      return [(new Date(firstFeeler.occurred_at).getTime() - new Date(submission.submittedAt).getTime()) / 36e5];
    });
    const averageHoursToFirstFeeler = hoursToFirstFeeler.length
      ? Math.round(hoursToFirstFeeler.reduce((sum, value) => sum + value, 0) / hoursToFirstFeeler.length)
      : null;
    return {
      total,
      outreachStarted,
      interested,
      connected,
      funded,
      responseRate,
      averageHoursToFirstResponse,
      averageHoursToFirstFeeler,
    };
  }, [activities, submissions]);

  const nextOpenFollowUpBySubmission = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const activity of activities) {
      if (!activity.follow_up_due_at || activity.follow_up_completed_at) continue;
      const current = map.get(activity.submission_id);
      if (!current || new Date(activity.follow_up_due_at).getTime() < new Date(current.follow_up_due_at ?? '').getTime()) {
        map.set(activity.submission_id, activity);
      }
    }
    return map;
  }, [activities]);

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
      const selectedPurpose = selected.loanPurpose?.toLowerCase() ?? '';
      if (selectedPurpose && lender.loan_purposes?.some((purpose) => {
        const lenderPurpose = purpose.toLowerCase();
        return lenderPurpose === selectedPurpose || lenderPurpose.includes(selectedPurpose) || selectedPurpose.includes(lenderPurpose);
      })) {
        score += 8;
        reasons.push('purpose fit');
      }
      const industry = typeof selected.coverLetterInputs?.industry === 'string' ? selected.coverLetterInputs.industry.toLowerCase() : '';
      if (industry && lender.industries?.some((value) => industry.includes(value.toLowerCase()) || value.toLowerCase().includes(industry))) {
        score += 6;
        reasons.push('industry fit');
      }
      const locationText = [selected.coverLetterInputs?.businessLocation, selected.coverLetterInputs?.businessLocationDetails].filter((value): value is string => typeof value === 'string').join(' ').toLowerCase();
      if (locationText && lender.geographies?.some((value) => locationText.includes(value.toLowerCase()))) {
        score += 5;
        reasons.push('geography fit');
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
      setNotice('Feeler drafted. Review or edit it below, optionally schedule the first follow-up, then send it.');
    }
  };

  const sendFeeler = async () => {
    if (!selected || !activityLenderId) {
      setError('Choose a lender before sending the feeler.');
      return;
    }
    const result = await postAction({
      action: 'send_feeler',
      submissionId: selected.id,
      lenderId: activityLenderId,
      subject: activitySubject,
      body: activityBody,
      followUpDueAt: followUpDueAt ? new Date(followUpDueAt).toISOString() : undefined,
    });
    if (result) {
      setActivitySubject('');
      setActivityBody('');
      setFollowUpDueAt('');
      setNotice(followUpDueAt ? 'Lender feeler sent and follow-up scheduled. The file is now marked as outreach in progress.' : 'Lender feeler sent and recorded. The file is now marked as outreach in progress.');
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
      lenderOutcome: OUTCOME_ACTIVITY_TYPES.has(activityType) && lenderOutcome ? lenderOutcome : undefined,
      followUpDueAt: ['follow_up_scheduled', 'feeler_sent'].includes(activityType) && followUpDueAt ? new Date(followUpDueAt).toISOString() : undefined,
    });
    if (result) {
      setActivitySubject('');
      setActivityBody('');
      setLenderOutcome('');
      setFollowUpDueAt('');
      setNotice('Outreach activity recorded.');
    }
  };

  const completeFollowUp = async (activityId: string) => {
    if (!selected) return;
    const result = await postAction({
      action: 'complete_follow_up',
      submissionId: selected.id,
      activityId,
      lenderOutcome: completionOutcome || undefined,
      completionNote: completionNote || undefined,
    });
    if (result) {
      setCompletingFollowUpId(null);
      setCompletionOutcome('');
      setCompletionNote('');
      setNotice('Follow-up marked complete. Positive lender outcomes automatically update the outreach stage and borrower-safe timeline.');
    }
  };

  const createLender = async () => {
    const result = await postAction({
      action: 'create_lender',
      lender: {
        name: lenderForm.name,
        lenderType: lenderForm.lenderType,
        website: lenderForm.website,
        contactName: lenderForm.contactName,
        contactEmail: lenderForm.contactEmail,
        contactPhone: lenderForm.contactPhone,
        minLoanAmount: lenderForm.minLoanAmount ? Number(lenderForm.minLoanAmount) : null,
        maxLoanAmount: lenderForm.maxLoanAmount ? Number(lenderForm.maxLoanAmount) : null,
        loanPurposes: lenderForm.loanPurposes.split(',').map((value) => value.trim()).filter(Boolean),
        industries: lenderForm.industries.split(',').map((value) => value.trim()).filter(Boolean),
        geographies: lenderForm.geographies.split(',').map((value) => value.trim()).filter(Boolean),
        creditBoxNotes: lenderForm.creditBoxNotes,
        notes: lenderForm.notes,
      },
    });
    if (result) {
      setLenderForm({ name: '', lenderType: '', website: '', contactName: '', contactEmail: '', contactPhone: '', minLoanAmount: '', maxLoanAmount: '', loanPurposes: '', industries: '', geographies: '', creditBoxNotes: '', notes: '' });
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

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ['Active outreach files', queueStats.active],
            ['Feelers sent', queueStats.feelersSent],
            ['Interested or connected', queueStats.interested],
            ['Funded outcomes', queueStats.funded],
            ['Overdue follow-ups', queueStats.overdueFollowUps],
          ].map(([statLabel, value]) => (
            <div key={statLabel} className="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">{statLabel}</p>
              <p className="mt-1 text-2xl font-black text-white">{value}</p>
            </div>
          ))}
        </div>

        <section className="mt-5 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-sm font-black text-white">Broker funnel performance</h2>
              <p className="mt-1 text-xs text-slate-500">Submission-to-funding conversion and lender response metrics from live outreach activity.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-6">
              {[
                ['Submitted', funnelMetrics.total],
                ['Outreach', funnelMetrics.outreachStarted],
                ['Interested', funnelMetrics.interested],
                ['Connected', funnelMetrics.connected],
                ['Funded', funnelMetrics.funded],
                ['Response rate', `${funnelMetrics.responseRate}%`],
              ].map(([labelText, value]) => (
                <div key={labelText} className="rounded-xl bg-slate-950 px-3 py-2">
                  <p className="text-lg font-black text-white">{value}</p>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{labelText}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Average time from submission to first feeler: <span className="font-bold text-slate-300">{funnelMetrics.averageHoursToFirstFeeler == null ? 'Not enough data yet' : `${funnelMetrics.averageHoursToFirstFeeler} hours`}</span>
            <span className="mx-2 text-slate-700">·</span>
            Average time from feeler to first lender response: <span className="font-bold text-slate-300">{funnelMetrics.averageHoursToFirstResponse == null ? 'Not enough data yet' : `${funnelMetrics.averageHoursToFirstResponse} hours`}</span>
          </p>
        </section>

        {error ? <div className="mt-5 rounded-xl border border-rose-800 bg-rose-950/60 px-4 py-3 text-sm text-rose-100">{error}</div> : null}
        {notice ? <div className="mt-5 rounded-xl border border-emerald-800 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-100">{notice}</div> : null}

        {loading ? <div className="mt-10 text-sm text-slate-400">Loading outreach queue...</div> : (
          <div className="mt-8 grid gap-6 xl:grid-cols-[390px_1fr]">
            <section className="space-y-3">
              <div className="grid gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-3">
                <input value={queueSearch} onChange={(event) => setQueueSearch(event.target.value)} placeholder="Search business, purpose, amount..." className="h-10 rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm" />
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm">
                  <option value="active">Active files</option>
                  <option value="all">All files</option>
                  {STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}
                </select>
              </div>
              {submissions.length === 0 ? <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-400">No broker submissions yet.</div> : null}
              {visibleSubmissions.length === 0 && submissions.length > 0 ? <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-400">No files match the current filters.</div> : null}
              {visibleSubmissions.map((submission) => (
                <button key={submission.id} type="button" onClick={() => setSelectedId(submission.id)} className={`w-full rounded-2xl border p-4 text-left transition ${selectedId === submission.id ? 'border-emerald-500 bg-emerald-950/40' : 'border-slate-800 bg-slate-900 hover:border-slate-700'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-white">{submission.businessName}</h2>
                      <p className="mt-1 text-xs text-slate-400">{money(submission.loanAmount)} · {submission.loanPurpose ?? 'Purpose not set'}</p>
                    </div>
                    <span className={`rounded-full border px-2 py-1 text-[11px] font-bold ${statusClasses(submission.status)}`}>{label(submission.status)}</span>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">Submitted {dateTime(submission.submittedAt)}</p>
                  {nextOpenFollowUpBySubmission.get(submission.id) ? (
                    <p className={`mt-1 text-xs font-bold ${new Date(String(nextOpenFollowUpBySubmission.get(submission.id)?.follow_up_due_at)).getTime() < Date.now() ? 'text-rose-400' : 'text-amber-300'}`}>
                      Follow-up due {dateTime(nextOpenFollowUpBySubmission.get(submission.id)?.follow_up_due_at)}
                    </p>
                  ) : null}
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
                        <input value={lenderForm.contactName} onChange={(e) => setLenderForm({ ...lenderForm, contactName: e.target.value })} placeholder="Contact name" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.contactEmail} onChange={(e) => setLenderForm({ ...lenderForm, contactEmail: e.target.value })} placeholder="Contact email" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.contactPhone} onChange={(e) => setLenderForm({ ...lenderForm, contactPhone: e.target.value })} placeholder="Contact phone" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.website} onChange={(e) => setLenderForm({ ...lenderForm, website: e.target.value })} placeholder="Website" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.loanPurposes} onChange={(e) => setLenderForm({ ...lenderForm, loanPurposes: e.target.value })} placeholder="Purposes, comma separated" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.minLoanAmount} onChange={(e) => setLenderForm({ ...lenderForm, minLoanAmount: e.target.value })} placeholder="Min amount" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.maxLoanAmount} onChange={(e) => setLenderForm({ ...lenderForm, maxLoanAmount: e.target.value })} placeholder="Max amount" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.industries} onChange={(e) => setLenderForm({ ...lenderForm, industries: e.target.value })} placeholder="Industries, comma separated" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                        <input value={lenderForm.geographies} onChange={(e) => setLenderForm({ ...lenderForm, geographies: e.target.value })} placeholder="Geographies, comma separated" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                      </div>
                      <textarea value={lenderForm.creditBoxNotes} onChange={(e) => setLenderForm({ ...lenderForm, creditBoxNotes: e.target.value })} placeholder="Credit box notes" className="mt-2 min-h-20 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                      <textarea value={lenderForm.notes} onChange={(e) => setLenderForm({ ...lenderForm, notes: e.target.value })} placeholder="Relationship notes" className="mt-2 min-h-16 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                      <button type="button" disabled={saving || lenderForm.name.trim().length < 2 || Boolean(lenderForm.minLoanAmount && lenderForm.maxLoanAmount && Number(lenderForm.minLoanAmount) > Number(lenderForm.maxLoanAmount))} onClick={() => void createLender()} className="mt-3 rounded-xl bg-blue-500 px-4 py-2 text-sm font-black text-white hover:bg-blue-400 disabled:opacity-50">Add Lender</button>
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
                    {activityType === 'follow_up_scheduled' || activityType === 'feeler_sent' ? (
                      <label className="mt-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                        {activityType === 'feeler_sent' ? 'Optional first follow-up due' : 'Follow-up due'}
                        <input type="datetime-local" value={followUpDueAt} onChange={(event) => setFollowUpDueAt(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm normal-case tracking-normal text-slate-100" />
                      </label>
                    ) : null}
                    {OUTCOME_ACTIVITY_TYPES.has(activityType) ? (
                      <select value={lenderOutcome} onChange={(event) => setLenderOutcome(event.target.value)} className="mt-2 h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm">
                        <option value="">Select lender outcome</option>
                        {LENDER_OUTREACH_OUTCOMES.map((outcome) => <option key={outcome} value={outcome}>{lenderOutcomeLabel(outcome)}</option>)}
                      </select>
                    ) : null}
                    <input value={activitySubject} onChange={(event) => setActivitySubject(event.target.value)} placeholder="Subject" className="mt-2 h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm" />
                    <textarea value={activityBody} onChange={(event) => setActivityBody(event.target.value)} placeholder="Notes, lender response, follow-up details, or feeler summary" className="mt-2 min-h-24 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={saving || (activityType === 'follow_up_scheduled' && !followUpDueAt) || (LENDER_REQUIRED_ACTIVITY_TYPES.has(activityType) && !activityLenderId)} onClick={() => void logActivity()} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-black text-emerald-950 hover:bg-emerald-400 disabled:opacity-50">Record Activity</button>
                      {activityType === 'feeler_sent' ? (
                        <button type="button" disabled={saving || !activityLenderId || !activitySubject.trim() || !activityBody.trim()} onClick={() => void sendFeeler()} className="rounded-xl bg-blue-500 px-4 py-2 text-sm font-black text-white hover:bg-blue-400 disabled:opacity-50">Send Feeler Email</button>
                      ) : null}
                    </div>

                    <h4 className="mt-6 font-bold">Timeline</h4>
                    <div className="mt-3 space-y-3">
                      {selectedActivities.map((activity) => (
                        <div key={activity.id} className="border-l-2 border-slate-700 pl-3">
                          <p className="text-sm font-bold text-white">{activity.subject ?? label(activity.activity_type)}</p>
                          <p className="text-xs text-slate-500">{label(activity.activity_type)} · {dateTime(activity.occurred_at)}</p>
                          {activity.lender_outcome ? <p className="mt-1 text-xs font-bold text-blue-300">Outcome: {lenderOutcomeLabel(activity.lender_outcome)}</p> : null}
                          {activity.follow_up_due_at ? (
                            <p className={`mt-1 text-xs font-bold ${activity.follow_up_completed_at ? 'text-emerald-400' : isFollowUpOverdue(activity) ? 'text-rose-400' : 'text-amber-300'}`}>
                              Follow-up {activity.follow_up_completed_at ? `completed ${dateTime(activity.follow_up_completed_at)}` : `due ${dateTime(activity.follow_up_due_at)}`}
                            </p>
                          ) : null}
                          {activity.follow_up_completion_note ? <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-emerald-200">Completion note: {activity.follow_up_completion_note}</p> : null}
                          {activity.follow_up_due_at && !activity.follow_up_completed_at ? (
                            completingFollowUpId === activity.id ? (
                              <div className="mt-2 grid gap-2 rounded-xl border border-slate-700 bg-slate-950 p-3">
                                <select value={completionOutcome} onChange={(event) => setCompletionOutcome(event.target.value)} className="h-9 rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs">
                                  <option value="">Select lender outcome</option>
                                  {LENDER_OUTREACH_OUTCOMES.map((outcome) => <option key={outcome} value={outcome}>{lenderOutcomeLabel(outcome)}</option>)}
                                </select>
                                <textarea value={completionNote} onChange={(event) => setCompletionNote(event.target.value)} placeholder="Completion note, requested documents, decline reason, or next step" className="min-h-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs" />
                                <div className="flex gap-2">
                                  <button type="button" disabled={saving} onClick={() => void completeFollowUp(activity.id)} className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-emerald-950 disabled:opacity-50">Complete follow-up</button>
                                  <button type="button" onClick={() => { setCompletingFollowUpId(null); setCompletionOutcome(''); setCompletionNote(''); }} className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-300">Cancel</button>
                                </div>
                              </div>
                            ) : (
                              <button type="button" onClick={() => { setCompletingFollowUpId(activity.id); setCompletionOutcome(''); setCompletionNote(''); }} className="mt-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-800">Mark follow-up complete</button>
                            )
                          ) : null}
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
