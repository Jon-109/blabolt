import { NextRequest, NextResponse } from 'next/server';
import {
  deriveDocumentRequestSummary,
  serializeDocumentRequest,
  serializeDocumentRequestEvent,
} from '@/lib/partner/document-requests';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const admin = getSupabaseAdmin();
  const { data: accountRows, error: accountError } = await admin
    .from('client_accounts')
    .select('id')
    .eq('user_id', auth.user.id)
    .limit(50);

  if (accountError) {
    return NextResponse.json({ error: 'Failed to load client account' }, { status: 500 });
  }

  const accountIds = ((accountRows ?? []) as AnyRow[]).map((row) => String(row.id ?? '')).filter(Boolean);
  if (accountIds.length === 0) {
    return NextResponse.json({ requests: [], summary: deriveDocumentRequestSummary([]) });
  }

  const { data, error } = await admin
    .from('partner_document_requests')
    .select('*')
    .in('client_account_id', accountIds)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: 'Failed to load document requests' }, { status: 500 });
  }

  const rows = (data ?? []) as AnyRow[];
  const requestIds = rows.map((row) => String(row.id ?? '')).filter(Boolean);
  const { data: eventRows } = requestIds.length
    ? await admin
        .from('partner_document_request_events')
        .select('*')
        .in('request_id', requestIds)
        .order('created_at', { ascending: true })
        .limit(1000)
    : { data: [] };

  const eventsByRequest = new Map<string, ReturnType<typeof serializeDocumentRequestEvent>[]>();
  for (const row of (eventRows ?? []) as AnyRow[]) {
    const event = serializeDocumentRequestEvent(row);
    eventsByRequest.set(event.requestId, [...(eventsByRequest.get(event.requestId) ?? []), event]);
  }

  const requests = rows.map((row) => {
    const request = serializeDocumentRequest(row);
    return { ...request, events: eventsByRequest.get(request.id) ?? [] };
  });

  return NextResponse.json({ requests, summary: deriveDocumentRequestSummary(requests) });
}
