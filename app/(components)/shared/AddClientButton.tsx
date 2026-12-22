'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/supabase/helpers/client';

const services = [
  ['packaging', 'Loan packaging'], ['brokering', 'Loan brokering'],
  ['templates', 'All templates'], ['comprehensive', 'Comprehensive analysis'],
] as const;

export default function AddClientButton({ onCreated }: { onCreated?: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setError('');
    setSaving(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error('Sign in as an administrator to continue.');
      const response = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: values.get('fullName'), businessName: values.get('businessName'), email: values.get('email'),
          sendInvite: invite,
          accessPackaging: values.has('packaging'),
          accessTemplates: values.has('templates'),
          accessComprehensive: values.has('comprehensive'),
          serviceLevel: values.has('brokering') ? 'brokering' : undefined,
        }),
      });
      const payload = await response.json();
      const id = payload.client?.user_id || payload.client?.id;
      if (!response.ok || !id) throw new Error(payload.error || 'Could not create client.');
      dialog.current?.close();
      form.reset();
      setInvite(false);
      onCreated?.();
      router.push(`/loan-packaging?adminClientId=${encodeURIComponent(id)}&phase=prequalify`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create client.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => { setError(''); dialog.current?.showModal(); }} className="shrink-0 rounded-full bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-800">Add Client</button>
      <dialog ref={dialog} aria-label="Add client" onCancel={(event) => { if (saving) event.preventDefault(); }} className="m-auto max-h-[90dvh] w-[min(32rem,94vw)] overflow-y-auto rounded-2xl bg-white p-5 text-left text-slate-900 shadow-xl backdrop:bg-slate-950/50">
        <form onSubmit={create} className="space-y-4 text-sm">
          <h2 className="text-xl font-black">Add client</h2>
          <p>Start with a name, business or email. Save pre-qualification now, or invite the client to open all workspace steps for staff preparation.</p>
          {['fullName', 'businessName', 'email'].map((name, index) => (
            <label key={name} className="block font-bold">
              {['Client name', 'Business name', 'Email'][index]}
              <input name={name} type={index === 2 ? 'email' : 'text'} required={invite && index === 2} minLength={2} maxLength={180} className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal" />
            </label>
          ))}
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 font-bold">Optional access grants</legend>
            {services.map(([key, label]) => <label key={key}><input type="checkbox" name={key} /> {label}</label>)}
          </fieldset>
          <label className="block rounded-xl bg-cyan-50 p-3 font-semibold"><input type="checkbox" checked={invite} onChange={(event) => setInvite(event.target.checked)} /> Send an invitation email now</label>
          {error && <p role="alert" className="text-rose-800">{error}</p>}
          <div className="flex justify-end gap-4">
            <button disabled={saving} type="button" onClick={() => dialog.current?.close()}>Cancel</button>
            <button disabled={saving} className="rounded-xl bg-slate-950 px-4 py-2 font-bold text-white">{saving ? 'Creating...' : invite ? 'Create and send invitation' : 'Create without email'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
