import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getOrganizationMembershipRole } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function serializeAuditEvent(row: AnyRow, clientsById = new Map<string, AnyRow>()) {
  const clientAccountId = typeof row.client_account_id === 'string' ? row.client_account_id : null;
  const client = clientAccountId ? clientsById.get(clientAccountId) : undefined;
  return {
    id: String(row.id ?? ''),
    organizationId: String(row.organization_id ?? ''),
    actorUserId: typeof row.actor_user_id === 'string' ? row.actor_user_id : null,
    actorRole: typeof row.actor_role === 'string' ? row.actor_role : 'system',
    action: String(row.action ?? ''),
    entityType: String(row.entity_type ?? ''),
    entityId: typeof row.entity_id === 'string' ? row.entity_id : null,
    clientAccountId,
    clientName: client ? String(client.full_name ?? client.email ?? '') : null,
    clientEmail: client ? String(client.email ?? '') : null,
    metadata: row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? row.metadata : {},
    createdAt: String(row.created_at ?? ''),
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const organizationId = req.nextUrl.searchParams.get('organizationId');
  if (!organizationId || !z.string().uuid().safeParse(organizationId).success) {
    return NextResponse.json({ error: 'A valid organizationId is required' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('partner_audit_events')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: 'Failed to load audit events' }, { status: 500 });
  }

  const rows = (data ?? []) as AnyRow[];
  const clientIds = Array.from(new Set(rows.map((row) => String(row.client_account_id ?? '')).filter(Boolean)));
  const clientsById = new Map<string, AnyRow>();
  if (clientIds.length > 0) {
    const { data: clients } = await admin
      .from('client_accounts')
      .select('id,email,full_name,business_name')
      .in('id', clientIds)
      .limit(200);
    for (const client of (clients ?? []) as AnyRow[]) {
      clientsById.set(String(client.id ?? ''), client);
    }
  }

  return NextResponse.json({ events: rows.map((row) => serializeAuditEvent(row, clientsById)) });
}
