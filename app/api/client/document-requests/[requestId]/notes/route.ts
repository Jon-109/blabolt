import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { serializeDocumentRequestEvent } from '@/lib/partner/document-requests';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { sendDocumentRequestNoteEmail } from '@/lib/server/partner-notifications';

export const runtime = 'nodejs';

const noteSchema = z.object({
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
  if (!z.string().uuid().safeParse(requestId).success) {
    return NextResponse.json({ error: 'Invalid request id' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: requestRow } = await admin
    .from('partner_document_requests')
    .select('id,organization_id,client_account_id')
    .eq('id', requestId)
    .maybeSingle();

  if (!requestRow) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const { data: account } = await admin
    .from('client_accounts')
    .select('id')
    .eq('id', String((requestRow as Record<string, unknown>).client_account_id ?? ''))
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (!account) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const { data, error } = await admin
    .from('partner_document_request_events')
    .insert({
      request_id: requestId,
      organization_id: String((requestRow as Record<string, unknown>).organization_id ?? ''),
      actor_user_id: auth.user.id,
      actor_role: 'borrower',
      event_type: 'note',
      body: parsed.data.body,
    })
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Failed to add note' }, { status: 500 });
  }

  await recordPartnerAuditEvent({
    organizationId: String((requestRow as Record<string, unknown>).organization_id ?? ''),
    actorUserId: auth.user.id,
    actorRole: 'borrower',
    action: 'document_request_note_added',
    entityType: 'document_request',
    entityId: requestId,
    clientAccountId: String((requestRow as Record<string, unknown>).client_account_id ?? ''),
    metadata: { noteLength: parsed.data.body.length },
  });

  let emailSent = false;
  try {
    emailSent = await sendDocumentRequestNoteEmail(requestId, 'borrower');
  } catch {
    emailSent = false;
  }

  return NextResponse.json({ event: serializeDocumentRequestEvent(data as Record<string, unknown>), emailSent }, { status: 201 });
}
