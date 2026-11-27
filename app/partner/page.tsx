import { cookies } from 'next/headers';
import { createClient } from '@/supabase/helpers/server';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { listPartnerClients } from '@/lib/server/partner-clients';
import { PartnerDashboardClient } from './PartnerDashboardClient';
import { PartnerDocumentRequestsPanel } from './PartnerDocumentRequestsPanel';
import { PartnerTeamPanel } from './PartnerTeamPanel';
import { PartnerBillingPanel } from './PartnerBillingPanel';
import { PartnerAuditPanel } from './PartnerAuditPanel';
import { PartnerOnboardingClient } from './PartnerOnboardingClient';

export const dynamic = 'force-dynamic';

export default async function PartnerPage() {
  const supabase = createClient(cookies());
  const { data } = await supabase.auth.getUser();
  const user = data.user ?? null;

  if (!user) {
    return (
      <main className="min-h-screen bg-[linear-gradient(180deg,#eef4ff_0%,#f8fbff_100%)] px-4 py-16">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">For Bankers, Brokers, CPAs &amp; Advisors</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">
            Every client. Every document. One dashboard.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600">
            Stop chasing borrowers over email. The Partner Portal gives your firm a single place to add clients,
            track their loan-readiness progress, see DSCR and package status at a glance, and drill into exactly
            what each borrower sees — so deals move from scattered documents to lender-ready files faster.
          </p>
          <div className="mt-8 grid gap-4 text-left sm:grid-cols-3">
            <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
              <p className="font-black text-slate-950">Multi-client visibility</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">DSCR, service level, package status, and last activity for every borrower you manage.</p>
            </div>
            <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
              <p className="font-black text-slate-950">Client workspaces included</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">Your clients get guided templates, document uploads, and cash-flow analysis — no extra cost to them.</p>
            </div>
            <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
              <p className="font-black text-slate-950">Drill down anytime</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">Preview exactly what each client sees and spot what is blocking their file.</p>
            </div>
          </div>
          <div className="mt-10">
            <a
              href="/login?redirectTo=%2Fpartner"
              className="inline-flex items-center rounded-2xl bg-blue-700 px-8 py-4 text-base font-bold text-white shadow-lg transition hover:bg-blue-800"
            >
              Create Your Partner Account
            </a>
            <p className="mt-3 text-xs text-slate-500">Free during the pilot program · no credit card required</p>
          </div>
        </div>
      </main>
    );
  }

  const access = await resolvePartnerAccessForUser(user);

  if (!access.isPartner || !access.primaryOrganization) {
    return (
      <main className="min-h-screen bg-[linear-gradient(180deg,#eef4ff_0%,#f8fbff_100%)] px-4 py-10">
        <div className="mx-auto max-w-xl">
          <h1 className="text-3xl font-black tracking-tight text-slate-950">Partner Portal</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Create your organization to manage borrower clients, track their loan-readiness progress,
            and collaborate on document collection — all in one place.
          </p>
          <PartnerOnboardingClient />
        </div>
      </main>
    );
  }

  const organization = access.primaryOrganization;
  const clients = await listPartnerClients(organization.id);

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,#dbeafe,transparent_32%),linear-gradient(180deg,#f8fafc,#eef2ff)] px-4 py-8">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Partner Portal</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">{organization.name}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {clients.length} client{clients.length === 1 ? '' : 's'} · {organization.plan} plan · your role: {access.primaryOrganization.role}
            </p>
          </div>
        </div>

        {organization.entitlement.accessLevel === 'read_only' ? (
          <div className="mt-5 rounded-3xl border border-amber-300 bg-amber-50 p-4 shadow-sm">
            <p className="font-bold text-amber-950">Partner workspace is read-only</p>
            <p className="mt-1 text-sm leading-6 text-amber-900">
              {organization.entitlement.reason}. Existing clients and evidence remain visible, but new client and document-request changes are paused until billing is updated.
            </p>
          </div>
        ) : organization.entitlement.trialDaysRemaining != null ? (
          <div className="mt-5 rounded-3xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
            <p className="text-sm font-semibold text-blue-950">
              Trial active · {organization.entitlement.trialDaysRemaining} day{organization.entitlement.trialDaysRemaining === 1 ? '' : 's'} remaining
            </p>
          </div>
        ) : null}

        <PartnerDashboardClient
          organizationId={organization.id}
          organizationName={organization.name}
          initialClients={clients}
        />
        <PartnerDocumentRequestsPanel organizationId={organization.id} clients={clients} />
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <PartnerTeamPanel organizationId={organization.id} canManage={access.canManageMembers} />
          <PartnerBillingPanel organizationId={organization.id} canManage={access.canManageMembers} />
        </div>
        <PartnerAuditPanel organizationId={organization.id} />
      </div>
    </main>
  );
}
