import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { serializeDocumentRequestEvent } from '@/lib/partner/document-requests';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { sendDocumentRequestNoteEmail } from '@/lib/server/partner-notifications';

export const runtime = 'nodejs';

const noteSchema = z.object({
  organizationId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = noteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid note', details: parsed.error.flatten() }, { status: 400 });
  }

  const { requestId } = await context.params;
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
    .select('id')
    .eq('id', requestId)
    .eq('organization_id', parsed.data.organizationId)
    .maybeSingle();

  if (!requestRow) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const { data, error } = await admin
    .from('partner_document_request_events')
    .insert({
      request_id: requestId,
      organization_id: parsed.data.organizationId,
      actor_user_id: auth.user.id,
      actor_role: 'partner',
      event_type: 'note',
      body: parsed.data.body,
    })
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Failed to add note' }, { status: 500 });
  }

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'document_request_note_added',
    entityType: 'document_request',
    entityId: requestId,
    metadata: { noteLength: parsed.data.body.length },
  });

  let emailSent = false;
  try {
    emailSent = await sendDocumentRequestNoteEmail(requestId, 'partner');
  } catch {
    emailSent = false;
  }

  return NextResponse.json({ event: serializeDocumentRequestEvent(data as Record<string, unknown>), emailSent }, { status: 201 });
}
