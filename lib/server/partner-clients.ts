import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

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

  return clients.map((row) => {
    const userId = row.user_id ? String(row.user_id) : null;
    const cashFlow = userId ? cashFlowByUser.get(userId) : undefined;
    const loanRequest = userId ? loanRequestByUser.get(userId) : undefined;

    return {
      clientAccountId: String(row.id),
      userId,
      email: String(row.email ?? ''),
      fullName: String(row.full_name ?? ''),
      businessName: String(row.business_name ?? ''),
      serviceLevel: String(row.service_level ?? 'none'),
      hasSignedUp: Boolean(userId),
      dscr: cashFlow ? extractCurrentDscr(cashFlow.dscr) : null,
      packageStatus: loanRequest ? String(loanRequest.status ?? '') : null,
      packageProgressPct: null,
      lastActivityAt: (row.last_activity_at as string | null) ?? (row.updated_at as string | null) ?? null,
    };
  });
}
