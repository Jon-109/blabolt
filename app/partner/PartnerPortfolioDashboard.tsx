'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Columns3, Plus } from 'lucide-react';
import { partnerAuthedFetch, readApiError } from './partner-fetch';
import type { PartnerClientSummary } from '@/lib/server/partner-clients';
import { deriveFileReadinessScore, type deriveLoanPortfolioMetrics } from '@/lib/partner/portfolio-os';

type LoanMetrics = ReturnType<typeof deriveLoanPortfolioMetrics>;
type ColumnKey = 'client' | 'readiness' | 'exposure' | 'dscr' | 'package' | 'requests' | 'maturity' | 'status' | 'activity';

const allColumns: Array<{ key: ColumnKey; label: string }> = [
  { key: 'client', label: 'Client' },
  { key: 'readiness', label: 'Readiness' },
  { key: 'exposure', label: 'Exposure' },
  { key: 'dscr', label: 'DSCR' },
  { key: 'package', label: 'Package' },
  { key: 'requests', label: 'Requests' },
  { key: 'maturity', label: 'Maturity' },
  { key: 'status', label: 'Status' },
  { key: 'activity', label: 'Activity' },
];

function money(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return 'N/A';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function compactMoney(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return 'N/A';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function formatDscr(value: number | null): string {
  return value == null ? 'N/A' : `${value.toFixed(2)}x`;
}

function formatDate(value: string | null): string {
  if (!value) return 'N/A';
  const parsed = new Date(value.includes('T') ? value : `${value}T12:00:00`);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'N/A';
}

function serviceLevelLabel(level: string): string {
  if (level === 'none') return 'No service yet';
  return level.charAt(0).toUpperCase() + level.slice(1);
}

function sortValue(client: PartnerClientSummary, metrics: LoanMetrics | undefined, key: ColumnKey, aiReviewCount = 0): string | number {
  switch (key) {
    case 'client': return client.businessName || client.fullName || client.email;
    case 'readiness': return client.readiness.score;
    case 'exposure': return metrics?.totalExposure ?? -1;
    case 'dscr': return client.dscr ?? -1;
    case 'package': return client.packageProgressPct ?? -1;
    case 'requests': return client.overdueRequestCount * 100 + aiReviewCount * 25 + client.submittedRequestCount * 10 + client.waitingRequestCount;
    case 'maturity': return metrics?.nextMaturityDate ?? '9999-12-31';
    case 'status': return client.nextAction;
    case 'activity': return client.lastActivityAt ?? '';
  }
}

export function PartnerPortfolioDashboard({
  organizationId,
  initialClients,
  loanMetricsByClient,
  extractionReviewCountByClient,
  initialVisibleColumns,
  initialSortKey,
  initialSortDirection,
}: {
  organizationId: string;
  initialClients: PartnerClientSummary[];
  loanMetricsByClient: Record<string, LoanMetrics>;
  extractionReviewCountByClient: Record<string, number>;
  initialVisibleColumns: ColumnKey[];
  initialSortKey: ColumnKey;
  initialSortDirection: 'asc' | 'desc';
}) {
  const router = useRouter();
  const [clients, setClients] = useState(initialClients);
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(initialVisibleColumns.length ? initialVisibleColumns : allColumns.map((column) => column.key));
  const [sortKey, setSortKey] = useState<ColumnKey>(initialSortKey);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(initialSortDirection);
  const [showColumnEditor, setShowColumnEditor] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sortedClients = useMemo(() => {
    return [...clients].sort((a, b) => {
      const av = sortValue(a, loanMetricsByClient[a.clientAccountId], sortKey, extractionReviewCountByClient[a.clientAccountId] ?? 0);
      const bv = sortValue(b, loanMetricsByClient[b.clientAccountId], sortKey, extractionReviewCountByClient[b.clientAccountId] ?? 0);
      const direction = sortDirection === 'asc' ? 1 : -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * direction;
      return String(av).localeCompare(String(bv)) * direction;
    });
  }, [clients, extractionReviewCountByClient, loanMetricsByClient, sortDirection, sortKey]);

  const portfolioTotals = useMemo(() => Object.values(loanMetricsByClient).reduce((totals, metrics) => ({
    exposure: totals.exposure + metrics.totalExposure,
    activeLoans: totals.activeLoans + metrics.activeLoanCount,
    pipeline: totals.pipeline + metrics.pipelineLoanCount,
    maturing: totals.maturing + metrics.maturingSoonCount,
  }), { exposure: 0, activeLoans: 0, pipeline: 0, maturing: 0 }), [loanMetricsByClient]);
  const averageReadiness = useMemo(() => (
    clients.length ? Math.round(clients.reduce((sum, client) => sum + client.readiness.score, 0) / clients.length) : 0
  ), [clients]);
  const evidenceTotals = useMemo(() => clients.reduce((totals, client) => ({
    gaps: totals.gaps + client.missingEvidenceCount,
    urgent: totals.urgent + client.missingEvidenceUrgentCount,
  }), { gaps: 0, urgent: 0 }), [clients]);
  const consistencyTotals = useMemo(() => clients.reduce((totals, client) => ({
    issues: totals.issues + client.consistencyIssueCount,
    urgent: totals.urgent + client.consistencyUrgentCount,
  }), { issues: 0, urgent: 0 }), [clients]);

  const savePreferences = async (columns = visibleColumns, key = sortKey, direction = sortDirection) => {
    try {
      await partnerAuthedFetch('/api/partner/dashboard-preferences', {
        method: 'PUT',
        body: JSON.stringify({ organizationId, visibleColumns: columns, sortKey: key, sortDirection: direction }),
      });
    } catch {
      // Preferences are a convenience; never block portfolio work.
    }
  };

  const changeSort = (key: ColumnKey) => {
    const nextDirection = sortKey === key && sortDirection === 'asc' ? 'desc' : 'asc';
    setSortKey(key);
    setSortDirection(nextDirection);
    void savePreferences(visibleColumns, key, nextDirection);
  };

  const toggleColumn = (key: ColumnKey) => {
    const next = visibleColumns.includes(key)
      ? visibleColumns.filter((column) => column !== key && column !== 'client')
      : [...visibleColumns, key];
    const normalized = next.length ? Array.from(new Set<ColumnKey>(['client', ...next])) : ['client' as ColumnKey];
    setVisibleColumns(normalized);
    void savePreferences(normalized);
  };

  const addClient = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await partnerAuthedFetch('/api/partner/clients', {
        method: 'POST',
        body: JSON.stringify({ email, fullName: fullName || undefined, businessName: businessName || undefined, organizationId }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to add client');
      const json = await response.json();
      setNotice(`${email} added. A secure invitation email has been sent or re-sent.`);
      setEmail('');
      setFullName('');
      setBusinessName('');
      setShowAddForm(false);
      setClients((current) => [{
        clientAccountId: String(json.client?.id ?? crypto.randomUUID()),
        userId: null,
        email: email.toLowerCase(),
        fullName,
        businessName,
        serviceLevel: 'none',
        hasSignedUp: false,
        invitationPending: true,
        workspaceConnected: false,
        dscr: null,
        packageStatus: null,
        packageProgressPct: null,
        lastActivityAt: null,
        waitingRequestCount: 0,
        submittedRequestCount: 0,
        overdueRequestCount: 0,
        isStale: false,
        nextAction: 'Awaiting secure invitation acceptance',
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
      }, ...current]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add client');
    } finally {
      setBusy(false);
    }
  };

  const columnVisible = (key: ColumnKey) => visibleColumns.includes(key);
  const header = (key: ColumnKey, label: string) => (
    <button type="button" onClick={() => changeSort(key)} className="inline-flex items-center gap-1 font-bold uppercase tracking-wide hover:text-blue-700">
      {label}{sortKey === key ? (sortDirection === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : null}
    </button>
  );

  return (
    <section id="portfolio" className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-9">
        <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-3 text-slate-950 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-slate-500">Clients</p><p className="mt-1 truncate text-2xl font-black">{clients.length}</p></div>
        <div className="min-w-0 rounded-3xl border border-emerald-200 bg-emerald-50 p-3 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-emerald-700">Avg readiness</p><p className="mt-1 truncate text-2xl font-black text-emerald-950">{averageReadiness}</p></div>
        <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-3 text-slate-950 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-slate-500">Portfolio exposure</p><p className="mt-1 truncate text-2xl font-black">{compactMoney(portfolioTotals.exposure)}</p></div>
        <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-3 text-slate-950 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-slate-500">Active facilities</p><p className="mt-1 truncate text-2xl font-black">{portfolioTotals.activeLoans}</p></div>
        <div className="min-w-0 rounded-3xl border border-blue-200 bg-blue-50 p-3 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-blue-700">Pipeline</p><p className="mt-1 truncate text-2xl font-black text-blue-950">{portfolioTotals.pipeline}</p></div>
        <div className="min-w-0 rounded-3xl border border-amber-200 bg-amber-50 p-3 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-amber-700">Maturing soon</p><p className="mt-1 truncate text-2xl font-black text-amber-950">{portfolioTotals.maturing}</p></div>
        <div className="min-w-0 rounded-3xl border border-violet-200 bg-violet-50 p-3 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-violet-700">AI reviews</p><p className="mt-1 truncate text-2xl font-black text-violet-950">{Object.values(extractionReviewCountByClient).reduce((sum, count) => sum + count, 0)}</p></div>
        <div className="min-w-0 rounded-3xl border border-rose-200 bg-rose-50 p-3 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-rose-700">Evidence gaps</p><p className="mt-1 truncate text-2xl font-black text-rose-950">{evidenceTotals.gaps}</p><p className="text-xs font-semibold text-rose-700">{evidenceTotals.urgent} urgent</p></div>
        <div className="min-w-0 rounded-3xl border border-orange-200 bg-orange-50 p-3 shadow-sm"><p className="truncate text-[10px] font-bold uppercase text-orange-700">Consistency</p><p className="mt-1 truncate text-2xl font-black text-orange-950">{consistencyTotals.issues}</p><p className="text-xs font-semibold text-orange-700">{consistencyTotals.urgent} urgent conflict{consistencyTotals.urgent === 1 ? '' : 's'}</p></div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-2xl font-black text-slate-950">Client portfolio</h2><p className="text-sm text-slate-600">Sortable operating view across banking relationships, evidence, and readiness.</p></div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowColumnEditor((open) => !open)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700"><Columns3 className="h-4 w-4" /> Columns</button>
          <button type="button" onClick={() => setShowAddForm((open) => !open)} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white"><Plus className="h-4 w-4" /> Add client</button>
        </div>
      </div>

      {showColumnEditor ? <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">{allColumns.map((column) => <label key={column.key} className={`rounded-full px-3 py-1.5 text-sm font-bold ring-1 ${columnVisible(column.key) ? 'bg-blue-700 text-white ring-blue-700' : 'bg-white text-slate-600 ring-slate-300'}`}><input type="checkbox" className="sr-only" disabled={column.key === 'client'} checked={columnVisible(column.key)} onChange={() => toggleColumn(column.key)} />{column.label}</label>)}</div> : null}
      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div> : null}
      {notice ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</div> : null}

      {showAddForm ? (
        <form onSubmit={addClient} className="grid gap-3 rounded-3xl border border-blue-100 bg-white p-4 shadow-sm md:grid-cols-4">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@business.com" className="h-11 rounded-xl border border-slate-300 px-3" />
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Contact name" className="h-11 rounded-xl border border-slate-300 px-3" />
          <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business name" className="h-11 rounded-xl border border-slate-300 px-3" />
          <button disabled={busy} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Adding…' : 'Send secure invitation'}</button>
        </form>
      ) : null}

      <div className="hidden overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500"><tr>
            {columnVisible('client') ? <th className="px-4 py-3">{header('client', 'Client')}</th> : null}
            {columnVisible('readiness') ? <th className="px-4 py-3">{header('readiness', 'Readiness')}</th> : null}
            {columnVisible('exposure') ? <th className="px-4 py-3">{header('exposure', 'Exposure')}</th> : null}
            {columnVisible('dscr') ? <th className="px-4 py-3">{header('dscr', 'DSCR')}</th> : null}
            {columnVisible('package') ? <th className="px-4 py-3">{header('package', 'Package')}</th> : null}
            {columnVisible('requests') ? <th className="px-4 py-3">{header('requests', 'Requests')}</th> : null}
            {columnVisible('maturity') ? <th className="px-4 py-3">{header('maturity', 'Maturity')}</th> : null}
            {columnVisible('status') ? <th className="px-4 py-3">{header('status', 'Status')}</th> : null}
            {columnVisible('activity') ? <th className="px-4 py-3">{header('activity', 'Activity')}</th> : null}
          </tr></thead>
          <tbody>
            {sortedClients.map((client) => {
              const metrics = loanMetricsByClient[client.clientAccountId];
              const aiReviewCount = extractionReviewCountByClient[client.clientAccountId] ?? 0;
              const readinessTone = client.readiness.score >= 85 ? 'bg-emerald-600' : client.readiness.score >= 65 ? 'bg-blue-600' : client.readiness.score >= 40 ? 'bg-amber-500' : 'bg-slate-400';
              return (
                <tr key={client.clientAccountId} className="border-t border-slate-100 hover:bg-blue-50/40">
                  {columnVisible('client') ? <td className="px-4 py-4"><Link href={`/partner/clients/${client.clientAccountId}`} className="font-black text-slate-950 hover:text-blue-700 hover:underline">{client.businessName || client.fullName || client.email}</Link><p className="text-xs text-slate-500">{client.fullName || ''} · {client.email}</p><p className="text-xs font-semibold text-slate-500">{serviceLevelLabel(client.serviceLevel)}</p></td> : null}
                  {columnVisible('readiness') ? <td className="px-4 py-4"><div className="flex items-center gap-2"><span className="text-lg font-black">{client.readiness.score}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">{client.readiness.label}</span></div><div className="mt-2 h-2 w-28 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${readinessTone}`} style={{ width: `${client.readiness.score}%` }} /></div><p className="mt-1 max-w-52 truncate text-xs text-slate-500" title={client.readiness.blockers[0] ?? client.readiness.strengths[0] ?? ''}>{client.readiness.blockers[0] ?? client.readiness.strengths[0] ?? 'No readiness drivers yet'}</p></td> : null}
                  {columnVisible('exposure') ? <td className="px-4 py-4"><p className="font-black">{money(metrics?.totalExposure)}</p><p className="text-xs text-slate-500">{metrics?.activeLoanCount ?? 0} active · {metrics?.pipelineLoanCount ?? 0} pipeline</p></td> : null}
                  {columnVisible('dscr') ? <td className={`px-4 py-4 font-black ${client.dscr != null && client.dscr < 1.2 ? 'text-amber-700' : ''}`}>{formatDscr(client.dscr)}</td> : null}
                  {columnVisible('package') ? <td className="px-4 py-4"><div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(0, Math.min(100, client.packageProgressPct ?? 0))}%` }} /></div><p className="mt-1 text-xs text-slate-500">{client.packageStatus ?? 'Not started'} · {client.packageProgressPct ?? 0}%</p>{client.consistencyIssueCount ? <p className={`mt-1 max-w-52 truncate text-xs font-black ${client.consistencyUrgentCount ? 'text-rose-700' : 'text-orange-700'}`} title={client.consistencyTop ?? ''}>{client.consistencyIssueCount} consistency issue{client.consistencyIssueCount === 1 ? '' : 's'}</p> : null}</td> : null}
                  {columnVisible('requests') ? <td className="px-4 py-4"><p className="text-xs font-bold text-slate-800">{client.nextAction}</p><p className="text-xs text-slate-500">{client.waitingRequestCount} waiting · {client.submittedRequestCount} review · {client.overdueRequestCount} overdue</p>{aiReviewCount ? <p className="mt-1 inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-xs font-black text-violet-800">{aiReviewCount} AI extraction review{aiReviewCount === 1 ? '' : 's'}</p> : null}{client.missingEvidenceCount ? <p className={`mt-1 max-w-64 truncate text-xs font-black ${client.missingEvidenceUrgentCount ? 'text-rose-700' : 'text-amber-700'}`} title={client.missingEvidenceTop ?? ''}>{client.missingEvidenceCount} evidence gap{client.missingEvidenceCount === 1 ? '' : 's'} · {client.missingEvidenceTop}</p> : null}</td> : null}
                  {columnVisible('maturity') ? <td className="px-4 py-4"><p className="font-bold">{formatDate(metrics?.nextMaturityDate ?? null)}</p><p className="text-xs text-slate-500">{metrics?.maturingSoonCount ?? 0} within 180 days</p></td> : null}
                  {columnVisible('status') ? <td className="px-4 py-4">{client.workspaceConnected ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">Connected</span> : <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Invitation pending</span>}</td> : null}
                  {columnVisible('activity') ? <td className="px-4 py-4 text-slate-600">{formatDate(client.lastActivityAt)}</td> : null}
                </tr>
              );
            })}
            {sortedClients.length === 0 ? <tr><td colSpan={visibleColumns.length} className="px-4 py-10 text-center text-slate-500">No clients yet. Add your first client to start building the portfolio.</td></tr> : null}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 lg:hidden">
        {sortedClients.map((client) => {
          const metrics = loanMetricsByClient[client.clientAccountId];
          const aiReviewCount = extractionReviewCountByClient[client.clientAccountId] ?? 0;
          return (
            <Link key={client.clientAccountId} href={`/partner/clients/${client.clientAccountId}`} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3"><div><p className="font-black text-slate-950">{client.businessName || client.fullName || client.email}</p><p className="text-xs text-slate-500">{client.email}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${client.workspaceConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{client.workspaceConnected ? 'Connected' : 'Pending'}</span></div>
              <div className="mt-3 rounded-2xl bg-slate-50 p-3"><div className="flex items-center justify-between gap-2 text-xs"><span className="font-bold text-slate-500">File readiness</span><span className="font-black text-slate-950">{client.readiness.score} · {client.readiness.label}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600" style={{ width: `${client.readiness.score}%` }} /></div></div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-sm"><div><p className="text-xs text-slate-500">Exposure</p><p className="font-bold">{money(metrics?.totalExposure)}</p></div><div><p className="text-xs text-slate-500">DSCR</p><p className="font-bold">{formatDscr(client.dscr)}</p></div><div><p className="text-xs text-slate-500">Overdue</p><p className="font-bold">{client.overdueRequestCount}</p></div></div>
              <p className="mt-3 text-xs font-bold text-blue-800">{client.nextAction}</p>
              {client.missingEvidenceCount ? <p className={`mt-2 text-xs font-black ${client.missingEvidenceUrgentCount ? 'text-rose-700' : 'text-amber-700'}`}>{client.missingEvidenceCount} evidence gap{client.missingEvidenceCount === 1 ? '' : 's'} · {client.missingEvidenceTop}</p> : null}
              {client.consistencyIssueCount ? <p className={`mt-1 text-xs font-black ${client.consistencyUrgentCount ? 'text-rose-700' : 'text-orange-700'}`}>{client.consistencyIssueCount} consistency issue{client.consistencyIssueCount === 1 ? '' : 's'} · {client.consistencyTop}</p> : null}
              {aiReviewCount ? <p className="mt-2 inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-xs font-black text-violet-800">{aiReviewCount} AI extraction review{aiReviewCount === 1 ? '' : 's'}</p> : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
