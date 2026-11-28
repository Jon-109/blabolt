import { cookies } from 'next/headers';
import { createClient } from '@/supabase/helpers/server';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { listPartnerClients } from '@/lib/server/partner-clients';
import { PartnerPortfolioDashboard } from './PartnerPortfolioDashboard';
import { PartnerDocumentRequestsPanel } from './PartnerDocumentRequestsPanel';
import { PartnerTeamPanel } from './PartnerTeamPanel';
import { PartnerBillingPanel } from './PartnerBillingPanel';
import { PartnerAuditPanel } from './PartnerAuditPanel';
import { PartnerOnboardingClient } from './PartnerOnboardingClient';
import { PartnerNotificationsPanel } from './PartnerNotificationsPanel';
import { listClientLoans } from '@/lib/server/partner-portfolio';
import { deriveLoanPortfolioMetrics, type PartnerClientLoan } from '@/lib/partner/portfolio-os';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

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
  const [clients, loans] = await Promise.all([
    listPartnerClients(organization.id),
    listClientLoans(organization.id),
  ]);
  const admin = getSupabaseAdmin();
  const [{ data: dashboardPreferenceRow }, { data: extractionReviewRows }] = await Promise.all([
    admin
      .from('partner_dashboard_preferences')
      .select('visible_columns,sort_key,sort_direction')
      .eq('organization_id', organization.id)
      .eq('user_id', user.id)
      .maybeSingle(),
    admin
      .from('partner_client_financial_periods')
      .select('client_account_id')
      .eq('organization_id', organization.id)
      .eq('source', 'ai_extraction')
      .in('review_status', ['pending_review', 'needs_review', 'rejected'])
      .limit(1000),
  ]);
  const extractionReviewCountByClient: Record<string, number> = {};
  for (const row of extractionReviewRows ?? []) {
    const clientAccountId = String((row as { client_account_id?: unknown }).client_account_id ?? '');
    if (clientAccountId) extractionReviewCountByClient[clientAccountId] = (extractionReviewCountByClient[clientAccountId] ?? 0) + 1;
  }
  const loansByClient = new Map<string, PartnerClientLoan[]>();
  for (const loan of loans) {
    const list = loansByClient.get(loan.clientAccountId) ?? [];
    list.push(loan);
    loansByClient.set(loan.clientAccountId, list);
  }
  const loanMetricsByClient = Object.fromEntries(
    clients.map((client) => [client.clientAccountId, deriveLoanPortfolioMetrics(loansByClient.get(client.clientAccountId) ?? [])]),
  );
  const validColumns = ['client','readiness','exposure','dscr','package','requests','maturity','status','activity'];
  const visibleColumns = Array.isArray(dashboardPreferenceRow?.visible_columns)
    ? dashboardPreferenceRow.visible_columns.map(String).filter((column) => validColumns.includes(column))
    : validColumns;
  const sortKey = validColumns.includes(String(dashboardPreferenceRow?.sort_key ?? '')) ? String(dashboardPreferenceRow?.sort_key) : 'readiness';
  const normalizedSortKey = validColumns.includes(sortKey) ? sortKey : 'client';
  const sortDirection = dashboardPreferenceRow?.sort_direction === 'desc' ? 'desc' : 'asc';

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-5 sm:px-5 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-[2rem] bg-[linear-gradient(135deg,#0f172a,#1d4ed8)] px-5 py-6 text-white shadow-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-200">Portfolio operating system</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight">{organization.name}</h1>
            <p className="mt-1 text-sm text-blue-100">
              {clients.length} client{clients.length === 1 ? '' : 's'} · {organization.plan} plan · your role: {access.primaryOrganization.role}
            </p>
          </div>
          <div className="text-right text-sm text-blue-100">
            <p className="font-bold text-white">Banker workspace</p>
            <p>Loans, evidence, financials, templates, and copilot in one place.</p>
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

        <div className="mt-5 grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="h-fit rounded-3xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-4">
            <nav className="flex overflow-x-auto lg:block">
              {[
                ['#portfolio', 'Portfolio'],
                ['#notifications', 'Action Center'],
                ['#requests', 'Document Requests'],
                ['#team', 'Team'],
                ['#billing', 'Billing'],
                ['#audit', 'Audit'],
              ].map(([href, label]) => (
                <a key={href} href={href} className="min-w-max rounded-2xl px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 lg:block">
                  {label}
                </a>
              ))}
            </nav>
          </aside>
          <div className="min-w-0 space-y-6">
            <PartnerPortfolioDashboard
              organizationId={organization.id}
              initialClients={clients}
              loanMetricsByClient={loanMetricsByClient}
              extractionReviewCountByClient={extractionReviewCountByClient}
              initialVisibleColumns={visibleColumns as Array<'client' | 'readiness' | 'exposure' | 'dscr' | 'package' | 'requests' | 'maturity' | 'status' | 'activity'>}
              initialSortKey={normalizedSortKey as 'client' | 'readiness' | 'exposure' | 'dscr' | 'package' | 'requests' | 'maturity' | 'status' | 'activity'}
              initialSortDirection={sortDirection}
            />
            <PartnerNotificationsPanel organizationId={organization.id} />
            <div id="requests"><PartnerDocumentRequestsPanel organizationId={organization.id} clients={clients} /></div>
            <div className="grid gap-6 xl:grid-cols-2">
              <div id="team"><PartnerTeamPanel organizationId={organization.id} canManage={access.canManageMembers} /></div>
              <div id="billing"><PartnerBillingPanel organizationId={organization.id} canManage={access.canManageMembers} /></div>
            </div>
            <div id="audit"><PartnerAuditPanel organizationId={organization.id} /></div>
          </div>
        </div>
      </div>
    </main>
  );
}
