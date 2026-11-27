import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/supabase/helpers/server';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { listPartnerClients } from '@/lib/server/partner-clients';
import { PartnerDashboardClient } from './PartnerDashboardClient';
import { PartnerOnboardingClient } from './PartnerOnboardingClient';

export const dynamic = 'force-dynamic';

export default async function PartnerPage() {
  const supabase = createClient(cookies());
  const { data } = await supabase.auth.getUser();
  const user = data.user ?? null;

  if (!user) {
    redirect('/login?redirectTo=%2Fpartner');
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

        <PartnerDashboardClient
          organizationId={organization.id}
          organizationName={organization.name}
          initialClients={clients}
        />
      </div>
    </main>
  );
}
