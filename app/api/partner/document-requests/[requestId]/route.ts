import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  canPartnerCancelRequest,
  canPartnerReviewRequest,
  serializeDocumentRequest,
} from '@/lib/partner/document-requests';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { sendDocumentRequestReviewedEmail } from '@/lib/server/partner-notifications';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const updateRequestSchema = z.object({
  organizationId: z.string().uuid(),
  action: z.enum(['approve', 'reject', 'cancel', 'reopen']),
  reviewNote: z.string().trim().max(2000).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = updateRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request update', details: parsed.error.flatten() }, { status: 400 });
  }

  const { requestId } = await context.params;
  if (!z.string().uuid().safeParse(requestId).success) {
    return NextResponse.json({ error: 'Invalid request id' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, parsed.data.organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const entitlement = await getPartnerOrganizationEntitlement(parsed.data.organizationId);
  if (!entitlement) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }
  if (!entitlement.canWrite) {
    return NextResponse.json(partnerWorkspaceReadOnlyError(entitlement), { status: 402 });
  }

  const admin = getSupabaseAdmin();
  const { data: existing } = await admin
    .from('partner_document_requests')
    .select('*')
    .eq('id', requestId)
    .eq('organization_id', parsed.data.organizationId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const current = serializeDocumentRequest(existing as AnyRow);
  const action = parsed.data.action;
  const nowIso = new Date().toISOString();
  let updates: Record<string, unknown>;
  let eventType: 'status_changed' | 'reviewed' = 'status_changed';

  if (action === 'approve' || action === 'reject') {
    if (!canPartnerReviewRequest(current.status)) {
      return NextResponse.json({ error: 'Only submitted requests can be reviewed' }, { status: 409 });
    }
    if (action === 'reject' && !parsed.data.reviewNote) {
      return NextResponse.json({ error: 'A review note is required when rejecting a submission' }, { status: 400 });
    }
    eventType = 'reviewed';
    updates = {
      status: action === 'approve' ? 'approved' : 'rejected',
      reviewed_by: auth.user.id,
      reviewed_at: nowIso,
      review_note: parsed.data.reviewNote ?? null,
    };
  } else if (action === 'cancel') {
    if (!canPartnerCancelRequest(current.status)) {
      return NextResponse.json({ error: 'This request can no longer be cancelled' }, { status: 409 });
    }
    updates = { status: 'cancelled' };
  } else {
    if (current.status === 'approved') {
      return NextResponse.json({ error: 'Approved requests cannot be reopened' }, { status: 409 });
    }
    updates = {
      status: 'open',
      submitted_at: null,
      submission_note: null,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
    };
  }

  const { data: updated, error } = await admin
    .from('partner_document_requests')
    .update(updates)
    .eq('id', requestId)
    .eq('organization_id', parsed.data.organizationId)
    .select('*')
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: 'Failed to update document request' }, { status: 500 });
  }

  await admin.from('partner_document_request_events').insert({
    request_id: requestId,
    organization_id: parsed.data.organizationId,
    actor_user_id: auth.user.id,
    actor_role: 'partner',
    event_type: eventType,
    body: parsed.data.reviewNote ?? (action === 'approve' ? 'Request approved' : action === 'reject' ? 'Request rejected' : action === 'cancel' ? 'Request cancelled' : 'Request reopened'),
  });

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: `document_request_${action}`,
    entityType: 'document_request',
    entityId: requestId,
    clientAccountId: current.clientAccountId,
    metadata: { previousStatus: current.status, reviewNote: parsed.data.reviewNote ?? null },
  });

  let emailSent = false;
  if (action === 'approve' || action === 'reject') {
    try {
      emailSent = await sendDocumentRequestReviewedEmail(requestId);
    } catch {
      emailSent = false;
    }
  }

  return NextResponse.json({ request: serializeDocumentRequest(updated as AnyRow), emailSent });
}
