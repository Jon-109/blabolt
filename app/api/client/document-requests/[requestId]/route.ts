import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  canBorrowerStartRequest,
  canBorrowerSubmitRequest,
  serializeDocumentRequest,
} from '@/lib/partner/document-requests';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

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
    updates = {
      status: 'submitted',
      submitted_at: nowIso,
      submission_note: parsed.data.note ?? null,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
    };
  }

  const admin = getSupabaseAdmin();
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

  return NextResponse.json({ request: serializeDocumentRequest(updated as AnyRow) });
}
