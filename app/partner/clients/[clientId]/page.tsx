import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createClient } from '@/supabase/helpers/server';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { loadPartnerClientWorkspace, type AnyRow } from '@/lib/server/partner-portfolio';
import { deriveLoanPortfolioMetrics } from '@/lib/partner/portfolio-os';
import { PartnerClientWorkspace } from './PartnerClientWorkspace';

export const dynamic = 'force-dynamic';

type PageProps = { params: Promise<{ clientId: string }> };

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function currentDscr(value: unknown): number | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return numberOrNull(row['2026YTD']) ?? numberOrNull(row.current) ?? numberOrNull(row['2025']) ?? null;
}

export default async function PartnerClientPage({ params }: PageProps) {
  const { clientId } = await params;
  const supabase = createClient(cookies());
  const { data } = await supabase.auth.getUser();
  const user = data.user ?? null;
  if (!user) redirect(`/login?redirectTo=${encodeURIComponent(`/partner/clients/${clientId}`)}`);

  const access = await resolvePartnerAccessForUser(user);
  if (!access.primaryOrganization) redirect('/partner');
  const organization = access.primaryOrganization;

  const workspace = await loadPartnerClientWorkspace(organization.id, clientId).catch(() => null);
  if (!workspace) redirect('/partner');

  const admin = getSupabaseAdmin();
  const borrowerUserId = typeof workspace.client.user_id === 'string' ? workspace.client.user_id : null;
  const [requestsResult, cashFlowResult, loanRequestResult, requirementsResult, insightsResult] = await Promise.all([
    admin
      .from('partner_document_requests')
      .select('id,status,due_date,title,priority,updated_at')
      .eq('organization_id', organization.id)
      .eq('client_account_id', clientId)
      .neq('status', 'cancelled')
      .order('updated_at', { ascending: false })
      .limit(100),
    borrowerUserId
      ? admin.from('cash_flow_analyses').select('id,dscr,status,updated_at').eq('user_id', borrowerUserId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    borrowerUserId
      ? admin.from('loan_requests').select('id,status,loan_purpose,loan_amount,cover_letter_status,updated_at').eq('user_id', borrowerUserId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('document_requirements')
      .select('requirement_key,display_name,description,required,category,sort_order,template_key')
      .eq('service_type', 'loan_packaging')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .limit(200),
    admin
      .from('partner_ai_insights')
      .select('*')
      .eq('organization_id', organization.id)
      .eq('client_account_id', clientId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const documentRequests = (requestsResult.data ?? []) as AnyRow[];
  const today = new Date().toISOString().slice(0, 10);
  const waitingCount = documentRequests.filter((row) => ['open', 'in_progress', 'rejected'].includes(String(row.status))).length;
  const submittedCount = documentRequests.filter((row) => String(row.status) === 'submitted').length;
  const overdueCount = documentRequests.filter((row) => typeof row.due_date === 'string' && row.due_date < today && ['open', 'in_progress', 'rejected'].includes(String(row.status))).length;
  const cashFlowDscr = currentDscr((cashFlowResult.data as AnyRow | null)?.dscr ?? null);
  const latestFinancialDscr = workspace.financialPeriods.find((period) => period.dscr != null)?.dscr ?? null;

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-4 text-slate-950 sm:px-5 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <Link href="/partner" className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-blue-900">
          <ArrowLeft className="h-4 w-4" /> Back to portfolio
        </Link>
        <PartnerClientWorkspace
          organizationId={organization.id}
          organizationReadOnly={organization.entitlement.accessLevel === 'read_only'}
          client={workspace.client}
          settings={workspace.settings}
          initialLoans={workspace.loans}
          initialFinancialPeriods={workspace.financialPeriods}
          initialInsights={(insightsResult.data ?? []) as AnyRow[]}
          requirements={(requirementsResult.data ?? []) as AnyRow[]}
          documentRequests={documentRequests}
          metrics={{
            loanMetrics: deriveLoanPortfolioMetrics(workspace.loans),
            dscr: latestFinancialDscr ?? cashFlowDscr,
            waitingCount,
            submittedCount,
            overdueCount,
          }}
          loanRequest={(loanRequestResult.data as AnyRow | null) ?? null}
        />
      </div>
    </main>
  );
}
