'use client';

import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Settings2 } from 'lucide-react';
import { partnerAuthedFetch, readApiError } from './partner-fetch';

type AnyRow = Record<string, unknown>;

const preferenceFields = [
  ['document_submitted', 'Document submitted'],
  ['request_overdue', 'Overdue requests'],
  ['evidence_reviewed', 'Evidence reviewed'],
  ['client_activity', 'Client activity'],
  ['loan_maturity', 'Loan maturities'],
  ['ai_insights', 'AI insights'],
  ['weekly_digest', 'Weekly digest'],
] as const;

function formatDate(value: unknown) {
  if (typeof value !== 'string') return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
}

export function PartnerNotificationsPanel({ organizationId }: { organizationId: string }) {
  const [notifications, setNotifications] = useState<AnyRow[]>([]);
  const [preferences, setPreferences] = useState<AnyRow | null>(null);
  const [showPreferences, setShowPreferences] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [notificationsResponse, preferencesResponse] = await Promise.all([
        partnerAuthedFetch(`/api/partner/notifications?organizationId=${encodeURIComponent(organizationId)}`),
        partnerAuthedFetch(`/api/partner/notifications/preferences?organizationId=${encodeURIComponent(organizationId)}`),
      ]);
      if (!notificationsResponse.ok) throw await readApiError(notificationsResponse, 'Failed to load notifications');
      if (!preferencesResponse.ok) throw await readApiError(preferencesResponse, 'Failed to load preferences');
      const notificationsJson = await notificationsResponse.json();
      const preferencesJson = await preferencesResponse.json();
      setNotifications((notificationsJson.notifications ?? []) as AnyRow[]);
      setPreferences((preferencesJson.preferences ?? null) as AnyRow | null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  const markAllRead = async () => {
    setBusy(true);
    try {
      const response = await partnerAuthedFetch('/api/partner/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ organizationId, markAllRead: true }),
      });
      if (!response.ok) throw await readApiError(response, 'Failed to update notifications');
      setNotifications((current) => current.map((notification) => ({ ...notification, read_at: new Date().toISOString() })));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update notifications');
    } finally {
      setBusy(false);
    }
  };

  const savePreference = async (key: string, checked: boolean) => {
    const next = { ...(preferences ?? {}), [key]: checked };
    setPreferences(next);
    try {
      const camelKey = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
      await partnerAuthedFetch('/api/partner/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ organizationId, [camelKey]: checked }),
      });
    } catch {
      setError('Failed to save notification preference');
    }
  };

  const unread = notifications.filter((notification) => !notification.read_at).length;

  return (
    <section id="notifications" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-700 text-white"><Bell className="h-5 w-5" /></div>
          <div><h2 className="text-xl font-black text-slate-950">Action center</h2><p className="text-sm text-slate-600">{unread} unread action item{unread === 1 ? '' : 's'}</p></div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowPreferences((open) => !open)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700"><Settings2 className="h-4 w-4" /> Preferences</button>
          <button type="button" disabled={busy || unread === 0} onClick={() => void markAllRead()} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><CheckCheck className="h-4 w-4" /> Mark read</button>
        </div>
      </div>
      {error ? <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</div> : null}
      {showPreferences && preferences ? (
        <div className="mt-4 grid gap-2 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={preferences.in_app_enabled !== false} onChange={(e) => void savePreference('in_app_enabled', e.target.checked)} /> In-app notifications</label>
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={preferences.email_enabled === true} onChange={(e) => void savePreference('email_enabled', e.target.checked)} /> Email notifications</label>
          {preferenceFields.map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={preferences[key] !== false} onChange={(e) => void savePreference(key, e.target.checked)} />{label}</label>)}
        </div>
      ) : null}
      <div className="mt-4 space-y-2">
        {notifications.slice(0, 8).map((notification) => (
          <div key={String(notification.id)} className={`rounded-2xl border px-4 py-3 ${notification.read_at ? 'border-slate-200 bg-white opacity-70' : notification.severity === 'urgent' ? 'border-rose-200 bg-rose-50' : notification.severity === 'warning' ? 'border-amber-200 bg-amber-50' : 'border-blue-100 bg-blue-50/60'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold text-slate-950">{String(notification.title ?? 'Notification')}</p><p className="text-xs font-semibold text-slate-500">{formatDate(notification.created_at)}</p></div>
            {notification.body ? <p className="mt-1 text-sm text-slate-600">{String(notification.body)}</p> : null}
          </div>
        ))}
        {notifications.length === 0 ? <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">No notifications yet. Portfolio alerts, document events, maturities, and AI recommendations will appear here as they are generated.</p> : null}
      </div>
    </section>
  );
}
