import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { serializeDocumentRequest } from '@/lib/partner/document-requests';
import { sendDocumentRequestReminderEmail } from '@/lib/server/partner-notifications';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const reminderSchema = z.object({
  organizationId: z.string().uuid(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = reminderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid reminder request' }, { status: 400 });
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
  const { data: requestRow } = await admin
    .from('partner_document_requests')
    .select('*')
    .eq('id', requestId)
    .eq('organization_id', parsed.data.organizationId)
    .maybeSingle();

  if (!requestRow) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const request = serializeDocumentRequest(requestRow as AnyRow);
  if (!['open', 'in_progress', 'rejected'].includes(request.status)) {
    return NextResponse.json({ error: 'Only outstanding requests can be reminded' }, { status: 409 });
  }

  const lastReminderAt = typeof (requestRow as AnyRow).last_reminder_sent_at === 'string'
    ? new Date(String((requestRow as AnyRow).last_reminder_sent_at))
    : null;
  if (lastReminderAt && Number.isFinite(lastReminderAt.getTime()) && Date.now() - lastReminderAt.getTime() < 20 * 60 * 60 * 1000) {
    return NextResponse.json({ error: 'A reminder was already sent recently' }, { status: 429 });
  }

  let emailSent = false;
  try {
    emailSent = await sendDocumentRequestReminderEmail(requestId);
  } catch {
    emailSent = false;
  }
  if (!emailSent) {
    return NextResponse.json({ error: 'Failed to send reminder email' }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  const reminderCount = Number((requestRow as AnyRow).reminder_count ?? 0) + 1;
  const { data: updated, error } = await admin
    .from('partner_document_requests')
    .update({ last_reminder_sent_at: nowIso, reminder_count: reminderCount, updated_at: nowIso })
    .eq('id', requestId)
    .select('*')
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: 'Reminder sent, but failed to record reminder state' }, { status: 500 });
  }

  await admin.from('partner_document_request_events').insert({
    request_id: requestId,
    organization_id: parsed.data.organizationId,
    actor_user_id: auth.user.id,
    actor_role: 'partner',
    event_type: 'note',
    body: 'Reminder email sent to borrower.',
  });

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'document_request_reminder_sent',
    entityType: 'document_request',
    entityId: requestId,
    clientAccountId: request.clientAccountId,
    metadata: { reminderCount },
  });

  return NextResponse.json({ request: serializeDocumentRequest(updated as AnyRow), emailSent });
}
