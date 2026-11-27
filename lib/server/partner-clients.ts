import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { deriveClientPortfolioInsight } from '@/lib/partner/portfolio';
import type { PartnerDocumentRequestStatus } from '@/lib/partner/document-requests';

export type PartnerClientSummary = {
  clientAccountId: string;
  userId: string | null;
  email: string;
  fullName: string;
  businessName: string;
  serviceLevel: string;
  hasSignedUp: boolean;
  dscr: number | null;
  packageStatus: string | null;
  packageProgressPct: number | null;
  lastActivityAt: string | null;
  waitingRequestCount: number;
  submittedRequestCount: number;
  overdueRequestCount: number;
  isStale: boolean;
  nextAction: string;
};

type AnyRow = Record<string, unknown>;

function coerceNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function extractCurrentDscr(dscr: unknown): number | null {
  if (!dscr || typeof dscr !== 'object' || Array.isArray(dscr)) return null;
  const record = dscr as Record<string, unknown>;
  return (
    coerceNumber(record['2026YTD']) ??
    coerceNumber(record['2025']) ??
    coerceNumber(record['2024']) ??
    coerceNumber(record.current) ??
    null
  );
}

export async function listPartnerClients(organizationId: string): Promise<PartnerClientSummary[]> {
  const admin = getSupabaseAdmin();

  const { data: clientRows } = await admin
    .from('client_accounts')
    .select('id,user_id,email,full_name,business_name,service_level,last_activity_at,updated_at')
    .eq('organization_id', organizationId)
    .order('updated_at', { ascending: false })
    .limit(200);

  const clients = (clientRows ?? []) as AnyRow[];
  const userIds = clients.map((row) => String(row.user_id ?? '')).filter(Boolean);

  const cashFlowByUser = new Map<string, AnyRow>();
  const loanRequestByUser = new Map<string, AnyRow>();

  if (userIds.length > 0) {
    const [cashFlowResult, loanRequestResult] = await Promise.all([
      admin
        .from('cash_flow_analyses')
        .select('user_id,dscr,status,updated_at')
        .in('user_id', userIds)
        .order('updated_at', { ascending: false })
        .limit(500),
      admin
        .from('loan_requests')
        .select('user_id,status,updated_at')
        .in('user_id', userIds)
        .in('status', ['draft', 'in_progress', 'submitted', 'completed'])
        .order('updated_at', { ascending: false })
        .limit(200),
    ]);

    for (const row of (cashFlowResult.data ?? []) as AnyRow[]) {
      const userId = String(row.user_id ?? '');
      if (userId && !cashFlowByUser.has(userId)) {
        cashFlowByUser.set(userId, row);
      }
    }
    for (const row of (loanRequestResult.data ?? []) as AnyRow[]) {
      const userId = String(row.user_id ?? '');
      if (userId && !loanRequestByUser.has(userId)) {
        loanRequestByUser.set(userId, row);
      }
    }
  }

  const clientIds = clients.map((row) => String(row.id ?? '')).filter(Boolean);
  const requestsByClient = new Map<string, Array<{ status: PartnerDocumentRequestStatus; dueDate: string | null }>>();
  const latestRequestActivityByClient = new Map<string, string>();
  if (clientIds.length > 0) {
    const { data: requestRows } = await admin
      .from('partner_document_requests')
      .select('client_account_id,status,due_date,updated_at')
      .in('client_account_id', clientIds)
      .neq('status', 'cancelled')
      .limit(1000);

    for (const requestRow of (requestRows ?? []) as AnyRow[]) {
      const clientAccountId = String(requestRow.client_account_id ?? '');
      if (!clientAccountId) continue;
      const list = requestsByClient.get(clientAccountId) ?? [];
      list.push({
        status: requestRow.status as PartnerDocumentRequestStatus,
        dueDate: typeof requestRow.due_date === 'string' ? requestRow.due_date : null,
      });
      requestsByClient.set(clientAccountId, list);
      const updatedAt = typeof requestRow.updated_at === 'string' ? requestRow.updated_at : null;
      const currentLatest = latestRequestActivityByClient.get(clientAccountId);
      if (updatedAt && (!currentLatest || new Date(updatedAt).getTime() > new Date(currentLatest).getTime())) {
        latestRequestActivityByClient.set(clientAccountId, updatedAt);
      }
    }
  }

  return clients.map((row) => {
    const userId = row.user_id ? String(row.user_id) : null;
    const cashFlow = userId ? cashFlowByUser.get(userId) : undefined;
    const loanRequest = userId ? loanRequestByUser.get(userId) : undefined;
    const clientAccountId = String(row.id);
    const baseLastActivityAt = (row.last_activity_at as string | null) ?? (row.updated_at as string | null) ?? null;
    const requestActivityAt = latestRequestActivityByClient.get(clientAccountId) ?? null;
    const lastActivityAt = baseLastActivityAt && requestActivityAt
      ? (new Date(requestActivityAt).getTime() > new Date(baseLastActivityAt).getTime() ? requestActivityAt : baseLastActivityAt)
      : requestActivityAt ?? baseLastActivityAt;
    const insight = deriveClientPortfolioInsight({
      requests: requestsByClient.get(clientAccountId) ?? [],
      lastActivityAt,
    });

    return {
      clientAccountId,
      userId,
      email: String(row.email ?? ''),
      fullName: String(row.full_name ?? ''),
      businessName: String(row.business_name ?? ''),
      serviceLevel: String(row.service_level ?? 'none'),
      hasSignedUp: Boolean(userId),
      dscr: cashFlow ? extractCurrentDscr(cashFlow.dscr) : null,
      packageStatus: loanRequest ? String(loanRequest.status ?? '') : null,
      packageProgressPct: null,
      lastActivityAt,
      waitingRequestCount: insight.waitingRequestCount,
      submittedRequestCount: insight.submittedRequestCount,
      overdueRequestCount: insight.overdueRequestCount,
      isStale: insight.isStale,
      nextAction: insight.nextAction,
    };
  });
}
