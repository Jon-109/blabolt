import {
  serializeDocumentRequest,
  serializeDocumentRequestEvent,
  type PartnerDocumentRequest,
  type PartnerDocumentRequestEvent,
} from '@/lib/partner/document-requests';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

type AnyRow = Record<string, unknown>;

export type BorrowerDocumentRequestWithEvents = PartnerDocumentRequest & {
  events: PartnerDocumentRequestEvent[];
};

export async function listBorrowerDocumentRequestsForClientAccount(
  clientAccountId: string | null,
): Promise<BorrowerDocumentRequestWithEvents[]> {
  if (!clientAccountId) return [];

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('partner_document_requests')
    .select('*')
    .eq('client_account_id', clientAccountId)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(error.message || 'Failed to load document requests');
  }

  const rows = (data ?? []) as AnyRow[];
  const requestIds = rows.map((row) => String(row.id ?? '')).filter(Boolean);
  const { data: eventRows } = requestIds.length
    ? await admin
        .from('partner_document_request_events')
        .select('*')
        .in('request_id', requestIds)
        .order('created_at', { ascending: true })
        .limit(500)
    : { data: [] };

  const eventsByRequest = new Map<string, PartnerDocumentRequestEvent[]>();
  for (const row of (eventRows ?? []) as AnyRow[]) {
    const event = serializeDocumentRequestEvent(row);
    eventsByRequest.set(event.requestId, [...(eventsByRequest.get(event.requestId) ?? []), event]);
  }

  return rows.map((row) => {
    const request = serializeDocumentRequest(row);
    return { ...request, events: eventsByRequest.get(request.id) ?? [] };
  });
}
