import {
  serializeDocumentRequest,
  shouldAutoSubmitRequestForEvidence,
  serializeDocumentRequestEvent,
  type PartnerDocumentRequest,
  type PartnerDocumentRequestEvent,
} from '@/lib/partner/document-requests';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { createPartnerNotification } from '@/lib/server/partner-portfolio';

type AnyRow = Record<string, unknown>;

export async function findLatestEvidenceDocumentForRequirement(input: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  userId: string;
  loanRequestId: string | null;
  requirementKey: string;
}): Promise<string | null> {
  let query = input.admin
    .from('loan_request_documents')
    .select('id,updated_at')
    .eq('user_id', input.userId)
    .eq('requirement_key', input.requirementKey)
    .in('status', ['uploaded', 'generated', 'approved'])
    .order('updated_at', { ascending: false })
    .limit(10);

  if (input.loanRequestId) {
    query = query.eq('loan_request_id', input.loanRequestId);
  }

  const { data } = await query;
  const first = ((data ?? []) as AnyRow[])[0];
  return typeof first?.id === 'string' ? first.id : null;
}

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

export async function syncPartnerDocumentRequestsForUploadedDocument(input: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  userId: string;
  loanRequestId: string;
  requirementKey: string;
  evidenceDocumentId: string;
}): Promise<BorrowerDocumentRequestWithEvents[]> {
  const { admin } = input;
  const { data: accountRows } = await admin
    .from('client_accounts')
    .select('id')
    .eq('user_id', input.userId)
    .limit(50);

  const clientAccountIds = ((accountRows ?? []) as AnyRow[]).map((row) => String(row.id ?? '')).filter(Boolean);
  if (clientAccountIds.length === 0) return [];

  const { data: requestRows, error } = await admin
    .from('partner_document_requests')
    .select('*')
    .in('client_account_id', clientAccountIds)
    .eq('requirement_key', input.requirementKey)
    .in('status', ['open', 'in_progress', 'rejected'])
    .or(`loan_request_id.is.null,loan_request_id.eq.${input.loanRequestId}`)
    .limit(100);

  if (error) {
    throw new Error(error.message || 'Failed to load matching document requests');
  }

  const matching = ((requestRows ?? []) as AnyRow[])
    .map(serializeDocumentRequest)
    .filter((request) => shouldAutoSubmitRequestForEvidence({
      status: request.status,
      requirementKey: request.requirementKey,
      loanRequestId: request.loanRequestId,
      uploadedRequirementKey: input.requirementKey,
      uploadedLoanRequestId: input.loanRequestId,
    }));

  if (matching.length === 0) return [];

  const nowIso = new Date().toISOString();
  const requestIds = matching.map((request) => request.id);
  const { data: updatedRows, error: updateError } = await admin
    .from('partner_document_requests')
    .update({
      status: 'submitted',
      evidence_document_id: input.evidenceDocumentId,
      submitted_at: nowIso,
      submission_note: 'Submitted automatically when matching evidence was uploaded.',
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      updated_at: nowIso,
    })
    .in('id', requestIds)
    .select('*');

  if (updateError) {
    throw new Error(updateError.message || 'Failed to sync document requests');
  }

  await admin.from('partner_document_request_events').insert(
    matching.map((request) => ({
      request_id: request.id,
      organization_id: request.organizationId,
      actor_user_id: input.userId,
      actor_role: 'borrower',
      event_type: 'status_changed',
      body: 'Matching evidence was uploaded in the loan package.',
    })),
  );

  await Promise.all(matching.map(async (request) => {
    await recordPartnerAuditEvent({
      organizationId: request.organizationId,
      actorUserId: input.userId,
      actorRole: 'borrower',
      action: 'document_request_auto_submitted',
      entityType: 'document_request',
      entityId: request.id,
      clientAccountId: request.clientAccountId,
      metadata: { evidenceDocumentId: input.evidenceDocumentId, requirementKey: input.requirementKey },
    });
    await createPartnerNotification({
      organizationId: request.organizationId,
      clientAccountId: request.clientAccountId,
      notificationType: 'document_submitted',
      severity: 'success',
      title: `Evidence submitted: ${request.title}`,
      body: 'A borrower uploaded matching evidence. Review is now needed.',
      actionUrl: `/partner/clients/${request.clientAccountId}`,
      entityType: 'document_request',
      entityId: request.id,
      dedupeKey: `document-submitted:${request.id}:${input.evidenceDocumentId}`,
      metadata: { requirementKey: input.requirementKey },
    }).catch(() => undefined);
  }));

  return ((updatedRows ?? []) as AnyRow[]).map((row) => ({ ...serializeDocumentRequest(row), events: [] }));
}
