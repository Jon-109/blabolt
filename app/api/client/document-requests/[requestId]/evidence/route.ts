import { randomUUID } from 'crypto';
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ADHOC_SUPPORTING_DOCUMENT_REQUIREMENT_KEYS,
  canBorrowerSubmitRequest,
  selectAdhocSupportingDocumentRequirementKey,
  serializeDocumentRequest,
} from '@/lib/partner/document-requests';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { createPartnerNotification } from '@/lib/server/partner-portfolio';
import { syncPartnerDocumentRequestsForUploadedDocument } from '@/lib/server/partner-document-requests';
import { sendDocumentRequestSubmittedEmail } from '@/lib/server/partner-notifications';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { isFinancialExtractionFile, isFinancialExtractionRequirementKey, runPartnerFinancialExtraction } from '@/lib/server/partner-financial-extraction';
import { getPartnerWorkspaceSettingsForClient } from '@/lib/server/partner-workspace-settings';
import { hashUploadFileContent, validateUploadFileContent } from '@/lib/server/upload-validation';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getEffectiveMimeType(file: File): string {
  if (file.type) {
    return file.type.toLowerCase();
  }

  const extension = file.name.split('.').pop()?.toLowerCase();
  return {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    txt: 'text/plain',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }[extension ?? ''] ?? 'application/octet-stream';
}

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
    .select('id,user_id,business_name,organization_id')
    .eq('id', String((requestRow as AnyRow).client_account_id ?? ''))
    .eq('user_id', userId)
    .maybeSingle();

  return account ? { request: requestRow as AnyRow, account: account as AnyRow } : null;
}

async function resolveLoanRequestId(input: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  userId: string;
  currentLoanRequestId: string | null;
  businessName: string | null;
}): Promise<string | null> {
  if (input.currentLoanRequestId) {
    const { data } = await input.admin
      .from('loan_requests')
      .select('id')
      .eq('id', input.currentLoanRequestId)
      .eq('user_id', input.userId)
      .maybeSingle();
    return typeof (data as AnyRow | null)?.id === 'string' ? String((data as AnyRow).id) : null;
  }

  const { data: latest } = await input.admin
    .from('loan_requests')
    .select('id')
    .eq('user_id', input.userId)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (typeof (latest as AnyRow | null)?.id === 'string') {
    return String((latest as AnyRow).id);
  }

  const { data: created, error } = await input.admin
    .from('loan_requests')
    .insert({
      user_id: input.userId,
      service_type: 'loan_packaging',
      status: 'in_progress',
      business_name: input.businessName,
    })
    .select('id')
    .single();

  if (error || !created) return null;
  return String((created as AnyRow).id);
}

async function resolveRequirementKey(input: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  current: ReturnType<typeof serializeDocumentRequest>;
  loanRequestId: string;
}): Promise<string | null> {
  if (input.current.requirementKey) return input.current.requirementKey;

  const [{ data: documentRows }, { data: requestRows }] = await Promise.all([
    input.admin
      .from('loan_request_documents')
      .select('requirement_key')
      .eq('loan_request_id', input.loanRequestId)
      .in('requirement_key', [...ADHOC_SUPPORTING_DOCUMENT_REQUIREMENT_KEYS])
      .limit(50),
    input.admin
      .from('partner_document_requests')
      .select('requirement_key')
      .eq('client_account_id', input.current.clientAccountId)
      .neq('id', input.current.id)
      .in('requirement_key', [...ADHOC_SUPPORTING_DOCUMENT_REQUIREMENT_KEYS])
      .in('status', ['open', 'in_progress', 'rejected', 'submitted'])
      .limit(100),
  ]);

  const usedKeys = [
    ...((documentRows ?? []) as AnyRow[]).map((row) => String(row.requirement_key ?? '')),
    ...((requestRows ?? []) as AnyRow[]).map((row) => String(row.requirement_key ?? '')),
  ].filter(Boolean);

  return selectAdhocSupportingDocumentRequirementKey(usedKeys);
}

function buildFinancialRequirementMetadata(requirementKey: string) {
  const nowYear = new Date().getFullYear();
  if (requirementKey === 'business_tax_return_year_1' || requirementKey === 'income_statement_annual_year_1') {
    return { target_year: nowYear - 1, period_kind: 'annual' };
  }
  if (requirementKey === 'business_tax_return_year_2' || requirementKey === 'income_statement_annual_year_2') {
    return { target_year: nowYear - 2, period_kind: 'annual' };
  }
  if (requirementKey === 'business_tax_return_year_3' || requirementKey === 'income_statement_annual_year_3') {
    return { target_year: nowYear - 3, period_kind: 'annual' };
  }
  if (requirementKey === 'income_statement_ytd') {
    return { target_year: nowYear, period_kind: 'ytd' };
  }
  return {};
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const { requestId } = await context.params;
  if (!z.string().uuid().safeParse(requestId).success) {
    return NextResponse.json({ error: 'Invalid request id' }, { status: 400 });
  }

  const owned = await getOwnedRequest(auth.user.id, requestId);
  if (!owned) {
    return NextResponse.json({ error: 'Document request not found' }, { status: 404 });
  }

  const current = serializeDocumentRequest(owned.request);
  if (!canBorrowerSubmitRequest(current.status)) {
    return NextResponse.json({ error: 'This request cannot accept evidence in its current state' }, { status: 409 });
  }

  const workspaceSettings = await getPartnerWorkspaceSettingsForClient(getSupabaseAdmin(), current.organizationId, current.clientAccountId);
  if (workspaceSettings && !workspaceSettings.loanPackagingEnabled) {
    return NextResponse.json({ error: 'Loan packaging is not currently enabled for this workspace.' }, { status: 403 });
  }
  if (workspaceSettings && !workspaceSettings.borrowerCanUpload) {
    return NextResponse.json({ error: 'Your partner has paused borrower uploads for this workspace. Contact them for assistance.' }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get('file');
  const noteValue = formData.get('note');
  const note = typeof noteValue === 'string' && noteValue.trim() ? noteValue.trim().slice(0, 2000) : null;
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'file is required' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const loanRequestId = await resolveLoanRequestId({
    admin,
    userId: auth.user.id,
    currentLoanRequestId: current.loanRequestId,
    businessName: typeof owned.account.business_name === 'string' ? owned.account.business_name : null,
  });
  if (!loanRequestId) {
    return NextResponse.json({ error: 'Unable to prepare a loan package workspace for this evidence' }, { status: 500 });
  }

  let requirementKey = await resolveRequirementKey({ admin, current, loanRequestId });
  if (!requirementKey) {
    return NextResponse.json(
      { error: 'All supporting-document evidence slots are currently used. Ask your partner to map this request to a specific checklist item.' },
      { status: 409 },
    );
  }

  const { data: loanRequestRow } = await admin
    .from('loan_requests')
    .select('service_type,loan_purpose')
    .eq('id', loanRequestId)
    .eq('user_id', auth.user.id)
    .maybeSingle();
  const serviceTypes = String((loanRequestRow as AnyRow | null)?.service_type ?? '') === 'loan_brokering'
    ? ['loan_packaging', 'loan_brokering']
    : ['loan_packaging'];

  const loadRequirement = async (key: string) => admin
    .from('document_requirements')
    .select('*')
    .eq('requirement_key', key)
    .in('service_type', serviceTypes)
    .eq('is_active', true)
    .maybeSingle();

  let requirementResult = await loadRequirement(requirementKey);
  if (!requirementResult.data && current.requirementKey) {
    const fallbackRequirementKey = await resolveRequirementKey({
      admin,
      current: { ...current, requirementKey: null },
      loanRequestId,
    });
    if (fallbackRequirementKey && fallbackRequirementKey !== requirementKey) {
      requirementKey = fallbackRequirementKey;
      requirementResult = await loadRequirement(requirementKey);
    }
  }

  const requirementRow = requirementResult.data;
  if (!requirementRow) {
    return NextResponse.json({ error: 'Document requirement not found' }, { status: 404 });
  }

  const requirement = requirementRow as AnyRow;
  const requirementOverride = workspaceSettings?.documentRequirementOverrides?.[requirementKey];
  if (requirementOverride?.hidden) {
    return NextResponse.json({ error: 'This document requirement is not currently enabled for your workspace.' }, { status: 400 });
  }
  const allowedMimeTypes = Array.isArray(requirement.allowed_mime_types) ? requirement.allowed_mime_types as string[] : [];
  const effectiveMimeType = getEffectiveMimeType(file);
  if (allowedMimeTypes.length > 0 && !allowedMimeTypes.includes(effectiveMimeType)) {
    return NextResponse.json({ error: `Invalid file type. Allowed types: ${allowedMimeTypes.join(', ')}` }, { status: 400 });
  }

  const maxSizeMb = Number(requirement.max_size_mb ?? 25);
  if (file.size > maxSizeMb * 1024 * 1024) {
    return NextResponse.json({ error: `File too large. Max size is ${maxSizeMb}MB` }, { status: 400 });
  }

  const { data: existingDocument } = await admin
    .from('loan_request_documents')
    .select('file_path')
    .eq('loan_request_id', loanRequestId)
    .eq('user_id', auth.user.id)
    .eq('requirement_key', requirementKey)
    .maybeSingle();
  const previousFilePath = typeof (existingDocument as AnyRow | null)?.file_path === 'string'
    ? String((existingDocument as AnyRow).file_path)
    : null;

  const fileName = sanitizeFileName(file.name || 'evidence.bin');
  const objectPath = `${auth.user.id}/${loanRequestId}/${requirementKey}/${Date.now()}-${randomUUID()}-${fileName}`;
  const fileBuffer = Buffer.from(await file.arrayBuffer());
  const contentValidationError = validateUploadFileContent(fileBuffer, effectiveMimeType);
  if (contentValidationError) {
    return NextResponse.json({ error: contentValidationError }, { status: 400 });
  }
  const fileSha256 = hashUploadFileContent(fileBuffer);
  const uploadResult = await admin.storage
    .from('loan-package-documents')
    .upload(objectPath, fileBuffer, { contentType: effectiveMimeType, upsert: false });

  if (uploadResult.error) {
    return NextResponse.json({ error: uploadResult.error.message }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  const { data: documentRow, error: documentError } = await admin
    .from('loan_request_documents')
    .upsert({
      loan_request_id: loanRequestId,
      user_id: auth.user.id,
      requirement_key: requirementKey,
      status: 'uploaded',
      source: 'upload',
      file_path: objectPath,
      mime_type: effectiveMimeType,
      file_size_bytes: file.size,
      uploaded_at: nowIso,
      excluded_from_package: false,
      excluded_at: null,
      metadata: {
        bucket: 'loan-package-documents',
        original_file_name: file.name,
        sha256: fileSha256,
        content_validation: 'magic_bytes_v1_passed',
        partner_document_request_id: requestId,
        ...buildFinancialRequirementMetadata(requirementKey),
      },
    }, { onConflict: 'loan_request_id,requirement_key' })
    .select('*')
    .single();

  if (documentError || !documentRow) {
    await admin.storage.from('loan-package-documents').remove([objectPath]);
    return NextResponse.json({ error: documentError?.message || 'Failed to persist evidence metadata' }, { status: 500 });
  }

  if (previousFilePath && previousFilePath !== objectPath) {
    const cleanupResult = await admin.storage.from('loan-package-documents').remove([previousFilePath]);
    if (cleanupResult.error) {
      console.error('[partner-evidence-upload] Failed to remove replaced file:', cleanupResult.error);
    }
  }

  await admin
    .from('loan_requests')
    .update({ updated_at: nowIso, package_zip_path: null, package_zip_generated_at: null })
    .eq('id', loanRequestId)
    .eq('user_id', auth.user.id);

  const evidenceDocumentId = String((documentRow as AnyRow).id ?? '');
  const { data: updatedRequest, error: updateError } = await admin
    .from('partner_document_requests')
    .update({
      status: 'submitted',
      loan_request_id: loanRequestId,
      requirement_key: requirementKey,
      evidence_document_id: evidenceDocumentId,
      submitted_at: nowIso,
      submission_note: note ?? 'Evidence uploaded directly for this request.',
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      updated_at: nowIso,
    })
    .eq('id', requestId)
    .select('*')
    .single();

  if (updateError || !updatedRequest) {
    return NextResponse.json({ error: 'Evidence uploaded, but the document request could not be updated' }, { status: 500 });
  }

  await admin.from('partner_document_request_events').insert({
    request_id: requestId,
    organization_id: current.organizationId,
    actor_user_id: auth.user.id,
    actor_role: 'borrower',
    event_type: 'status_changed',
    body: note ?? 'Borrower uploaded evidence directly for this request.',
  });

  await recordPartnerAuditEvent({
    organizationId: current.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'borrower',
    action: 'document_request_evidence_uploaded',
    entityType: 'document_request',
    entityId: requestId,
    clientAccountId: current.clientAccountId,
    metadata: { evidenceDocumentId, requirementKey, loanRequestId, fileSizeBytes: file.size },
  });

  await createPartnerNotification({
    organizationId: current.organizationId,
    clientAccountId: current.clientAccountId,
    notificationType: 'document_submitted',
    severity: 'success',
    title: `Evidence submitted: ${current.title}`,
    body: 'A borrower uploaded evidence directly for this request. Review is now needed.',
    actionUrl: `/partner/clients/${current.clientAccountId}`,
    entityType: 'document_request',
    entityId: requestId,
    dedupeKey: `document-submitted:${requestId}:${evidenceDocumentId}`,
    metadata: { requirementKey, loanRequestId },
  }).catch(() => undefined);

  let emailSent = false;
  try {
    emailSent = await sendDocumentRequestSubmittedEmail(requestId);
  } catch {
    emailSent = false;
  }

  try {
    const syncedRequests = await syncPartnerDocumentRequestsForUploadedDocument({
      admin,
      userId: auth.user.id,
      loanRequestId,
      requirementKey,
      evidenceDocumentId,
    });
    await Promise.all(syncedRequests.map(async (request) => {
      try {
        await sendDocumentRequestSubmittedEmail(request.id);
      } catch (emailError) {
        console.error('[partner-evidence-upload] Failed to send submission notification:', emailError);
      }
    }));
  } catch (syncError) {
    console.error('[partner-evidence-upload] Failed to sync related document requests:', syncError);
  }

  const canAutoExtract = Boolean(
    evidenceDocumentId
    && typeof owned.account.organization_id === 'string'
    && isFinancialExtractionFile(effectiveMimeType)
    && workspaceSettings?.aiExtractionEnabled === true
    && isFinancialExtractionRequirementKey(requirementKey),
  );
  if (canAutoExtract) {
    const organizationId = String(owned.account.organization_id);
    after(async () => {
      try {
        await runPartnerFinancialExtraction({
          organizationId,
          clientAccountId: current.clientAccountId,
          borrowerUserId: auth.user.id,
          actorUserId: auth.user.id,
          actorRole: 'borrower',
          overwriteManual: false,
          limit: 1,
          documentIds: [evidenceDocumentId],
          trigger: 'borrower_upload',
        });
      } catch (extractionError) {
        console.error('[partner-evidence-upload] Automatic financial extraction failed:', extractionError);
      }
    });
  }

  return NextResponse.json({
    request: serializeDocumentRequest(updatedRequest as AnyRow),
    document: documentRow,
    emailSent,
    aiExtractionQueued: canAutoExtract,
  });
}
