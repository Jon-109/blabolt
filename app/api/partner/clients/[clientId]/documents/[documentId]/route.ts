import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { AnyRow, getOrganizationClient, partnerApiErrorResponse, requirePartnerOrganizationMembership } from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

type Context = { params: Promise<{ clientId: string; documentId: string }> };

export async function GET(req: NextRequest, context: Context) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId, documentId } = await context.params;
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationMembership(auth.user, organizationId);
    const client = await getOrganizationClient(clientId, organizationId);
    const borrowerUserId = typeof client.user_id === 'string' ? client.user_id : null;
    if (!borrowerUserId) return NextResponse.json({ error: 'Client workspace is not connected.' }, { status: 409 });

    const admin = getSupabaseAdmin();
    const { data: document } = await admin
      .from('loan_request_documents')
      .select('id,user_id,file_path,mime_type,metadata,requirement_key')
      .eq('id', documentId)
      .eq('user_id', borrowerUserId)
      .maybeSingle();
    if (!document) return NextResponse.json({ error: 'Document not found for this client.' }, { status: 404 });
    const row = document as AnyRow;
    const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata as AnyRow : {};
    const bucket = typeof metadata.bucket === 'string' ? metadata.bucket : 'loan-package-documents';
    const filePath = typeof row.file_path === 'string' ? row.file_path : '';
    if (!filePath) return NextResponse.json({ error: 'Document file is unavailable.' }, { status: 404 });
    const { data, error } = await admin.storage.from(bucket).createSignedUrl(filePath, 60 * 5);
    if (error || !data?.signedUrl) return NextResponse.json({ error: 'Could not create a secure document preview link.' }, { status: 500 });

    await recordPartnerAuditEvent({
      organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_source_document_viewed',
      entityType: 'loan_request_document',
      entityId: documentId,
      clientAccountId: clientId,
      metadata: { requirementKey: row.requirement_key ?? null, bucket },
    }).catch(() => undefined);

    return NextResponse.json({ signedUrl: data.signedUrl, mimeType: row.mime_type ?? null });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
