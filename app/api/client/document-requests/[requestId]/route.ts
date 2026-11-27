import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  canBorrowerStartRequest,
  canBorrowerSubmitRequest,
  serializeDocumentRequest,
} from '@/lib/partner/document-requests';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { sendDocumentRequestSubmittedEmail } from '@/lib/server/partner-notifications';
import { findLatestEvidenceDocumentForRequirement } from '@/lib/server/partner-document-requests';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const updateSchema = z.object({
  action: z.enum(['start', 'submit']),
  note: z.string().trim().max(2000).optional(),
});

async function getOwnedRequest(userId: string, requestId: string) {
  const admin = getSupabaseAdmin();
  const { data: requestRow } = await admin
    .from('partner_document_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle();

  if (!requestRow) return null;

  const { data: account } = await admin
    .from('client_accounts')
    .select('id')
    .eq('id', String((requestRow as AnyRow).client_account_id ?? ''))
    .eq('user_id', userId)
    .maybeSingle();

  return account ? (requestRow as AnyRow) : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request update', details: parsed.error.flatten() }, { status: 400 });
  }

  const { requestId } = await context.params;
  if (!z.string().uuid().safeParse(requestId).success) {
    return NextResponse.json({ error: 'Invalid request id' }, { status: 400 });
  }

  const existing = await getOwnedRequest(auth.user.id, requestId);
  if (!existing) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const current = serializeDocumentRequest(existing);
  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  let updates: Record<string, unknown>;

  if (parsed.data.action === 'start') {
    if (!canBorrowerStartRequest(current.status)) {
      return NextResponse.json({ error: 'This request cannot be started in its current state' }, { status: 409 });
    }
    updates = { status: 'in_progress' };
  } else {
    if (!canBorrowerSubmitRequest(current.status)) {
      return NextResponse.json({ error: 'This request cannot be submitted in its current state' }, { status: 409 });
    }

    let evidenceDocumentId = current.evidenceDocumentId;
    if (current.requirementKey) {
      evidenceDocumentId ??= await findLatestEvidenceDocumentForRequirement({
        admin,
        userId: auth.user.id,
        loanRequestId: current.loanRequestId,
        requirementKey: current.requirementKey,
      });
      if (!evidenceDocumentId) {
        return NextResponse.json(
          { error: 'Upload the matching document in your loan package before submitting this request' },
          { status: 409 },
        );
      }
    }

    updates = {
      status: 'submitted',
      evidence_document_id: evidenceDocumentId,
      submitted_at: nowIso,
      submission_note: parsed.data.note ?? null,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
    };
  }

  const { data: updated, error } = await admin
    .from('partner_document_requests')
    .update(updates)
    .eq('id', requestId)
    .select('*')
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: 'Failed to update document request' }, { status: 500 });
  }

  await admin.from('partner_document_request_events').insert({
    request_id: requestId,
    organization_id: current.organizationId,
    actor_user_id: auth.user.id,
    actor_role: 'borrower',
    event_type: 'status_changed',
    body: parsed.data.note ?? (parsed.data.action === 'start' ? 'Borrower started the request' : 'Borrower submitted the requested document'),
  });

  await recordPartnerAuditEvent({
    organizationId: current.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'borrower',
    action: parsed.data.action === 'submit' ? 'document_request_submitted' : 'document_request_started',
    entityType: 'document_request',
    entityId: requestId,
    clientAccountId: current.clientAccountId,
    metadata: { previousStatus: current.status, evidenceDocumentId: serializeDocumentRequest(updated as AnyRow).evidenceDocumentId },
  });

  let emailSent = false;
  if (parsed.data.action === 'submit') {
    try {
      emailSent = await sendDocumentRequestSubmittedEmail(requestId);
    } catch {
      emailSent = false;
    }
  }

  return NextResponse.json({ request: serializeDocumentRequest(updated as AnyRow), emailSent });
}
