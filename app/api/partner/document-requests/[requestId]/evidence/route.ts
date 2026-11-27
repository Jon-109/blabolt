import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { serializeDocumentRequest } from '@/lib/partner/document-requests';
import { getOrganizationMembershipRole } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const organizationId = req.nextUrl.searchParams.get('organizationId');
  if (!organizationId || !z.string().uuid().safeParse(organizationId).success) {
    return NextResponse.json({ error: 'A valid organizationId is required' }, { status: 400 });
  }

  const { requestId } = await context.params;
  if (!z.string().uuid().safeParse(requestId).success) {
    return NextResponse.json({ error: 'Invalid request id' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  const { data: requestRow } = await admin
    .from('partner_document_requests')
    .select('*')
    .eq('id', requestId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (!requestRow) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const request = serializeDocumentRequest(requestRow as AnyRow);
  if (!request.evidenceDocumentId) {
    return NextResponse.json({ error: 'No evidence file is linked to this request yet' }, { status: 404 });
  }

  const { data: documentRow } = await admin
    .from('loan_request_documents')
    .select('id,file_path,mime_type,file_size_bytes,metadata,uploaded_at')
    .eq('id', request.evidenceDocumentId)
    .maybeSingle();

  const filePath = (documentRow as AnyRow | null)?.file_path;
  if (!documentRow || typeof filePath !== 'string' || !filePath) {
    return NextResponse.json({ error: 'The linked evidence file is unavailable' }, { status: 404 });
  }

  const signed = await admin.storage
    .from('loan-package-documents')
    .createSignedUrl(filePath, 60 * 10);

  if (signed.error || !signed.data?.signedUrl) {
    return NextResponse.json({ error: 'Failed to create evidence access link' }, { status: 500 });
  }

  await recordPartnerAuditEvent({
    organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'document_evidence_viewed',
    entityType: 'document_request',
    entityId: requestId,
    clientAccountId: request.clientAccountId,
    metadata: { evidenceDocumentId: request.evidenceDocumentId },
  });

  const metadata = ((documentRow as AnyRow).metadata ?? {}) as Record<string, unknown>;
  return NextResponse.json({
    url: signed.data.signedUrl,
    expiresInSeconds: 600,
    file: {
      id: String((documentRow as AnyRow).id ?? ''),
      fileName: typeof metadata.original_file_name === 'string' ? metadata.original_file_name : filePath.split('/').pop(),
      mimeType: typeof (documentRow as AnyRow).mime_type === 'string' ? (documentRow as AnyRow).mime_type : null,
      fileSizeBytes: typeof (documentRow as AnyRow).file_size_bytes === 'number' ? (documentRow as AnyRow).file_size_bytes : null,
      uploadedAt: typeof (documentRow as AnyRow).uploaded_at === 'string' ? (documentRow as AnyRow).uploaded_at : null,
    },
  });
}
