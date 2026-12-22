import { resolveDraftOwner } from '@/lib/server/admin-client-preview';
import { randomUUID } from 'crypto';
import { after, NextRequest, NextResponse } from 'next/server';
import {
  requirementMatchesAnyPurpose,
  resolveApplicableLoanPurposes,
} from '@/lib/loan-packaging/requirement-resolution';
import { resolveServiceAccessForUser } from '@/lib/server/service-access';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { syncPartnerDocumentRequestsForUploadedDocument } from '@/lib/server/partner-document-requests';
import { sendDocumentRequestSubmittedEmail } from '@/lib/server/partner-notifications';
import { isFinancialExtractionFile, isFinancialExtractionRequirementKey, runPartnerFinancialExtraction } from '@/lib/server/partner-financial-extraction';
import { getPartnerWorkspaceSettingsForBorrower } from '@/lib/server/partner-workspace-settings';
import { hashUploadFileContent, validateUploadFileContent } from '@/lib/server/upload-validation';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

async function ensureLoanPackagingApiAccess(user: { id: string; email?: string | null }) {
  const access = await resolveServiceAccessForUser({
    id: user.id,
    email: user.email ?? undefined,
  });

  return access.canAccessLoanPackaging;
}

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function slugifyCustomDocumentName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72) || 'custom_document';
}

const CUSTOM_UPLOAD_REQUIREMENT_KEY = '__custom__';
const CUSTOM_UPLOAD_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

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

function buildRequirementSlotMetadata(requirementKey: string) {
  const nowYear = new Date().getFullYear();

  if (requirementKey === 'business_tax_return_year_1') {
    return {
      slot_type: 'tax_return',
      slot_label: `Business Tax Return (${nowYear - 1})`,
      target_year: nowYear - 1,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'business_tax_return_year_2') {
    return {
      slot_type: 'tax_return',
      slot_label: `Business Tax Return (${nowYear - 2})`,
      target_year: nowYear - 2,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'business_tax_return_year_3') {
    return {
      slot_type: 'tax_return',
      slot_label: `Business Tax Return (${nowYear - 3})`,
      target_year: nowYear - 3,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'personal_tax_return_year_1') {
    return {
      slot_type: 'tax_return',
      slot_label: `Personal Tax Return (${nowYear - 1})`,
      target_year: nowYear - 1,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'personal_tax_return_year_2') {
    return {
      slot_type: 'tax_return',
      slot_label: `Personal Tax Return (${nowYear - 2})`,
      target_year: nowYear - 2,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'income_statement_annual_year_1') {
    return {
      slot_type: 'income_statement',
      slot_label: `Income Statement (${nowYear - 1} Annual)`,
      target_year: nowYear - 1,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'income_statement_annual_year_2') {
    return {
      slot_type: 'income_statement',
      slot_label: `Income Statement (${nowYear - 2} Annual)`,
      target_year: nowYear - 2,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'income_statement_annual_year_3') {
    return {
      slot_type: 'income_statement',
      slot_label: `Income Statement (${nowYear - 3} Annual)`,
      target_year: nowYear - 3,
      period_kind: 'annual',
    };
  }

  if (requirementKey === 'income_statement_ytd') {
    return {
      slot_type: 'income_statement',
      slot_label: `Income Statement (${nowYear} YTD)`,
      target_year: nowYear,
      period_kind: 'ytd',
    };
  }

  return {
    slot_type: null,
    slot_label: null,
    target_year: null,
    period_kind: null,
  };
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) {
    return auth.response;
  }
  if (!(await ensureLoanPackagingApiAccess(auth.user))) {
    return NextResponse.json({ error: 'Loan packaging access is required' }, { status: 403 });
  }

  const scope = await resolveDraftOwner(req, auth.user.id);
  if (!scope.ok) return scope.response;
  const formData = await req.formData();

  const loanRequestId = String(formData.get('loanRequestId') || '');
  const requestedRequirementKey = String(formData.get('requirementKey') || '');
  const customDisplayName = String(formData.get('customDisplayName') || '').trim();
  const file = formData.get('file');

  if (!loanRequestId || !requestedRequirementKey || !(file instanceof File)) {
    return NextResponse.json(
      { error: 'loanRequestId, requirementKey, and file are required' },
      { status: 400 },
    );
  }
  if (requestedRequirementKey === CUSTOM_UPLOAD_REQUIREMENT_KEY && (customDisplayName.length < 2 || customDisplayName.length > 180)) {
    return NextResponse.json(
      { error: 'Enter a custom document name between 2 and 180 characters.' },
      { status: 400 },
    );
  }

  const admin = getSupabaseAdmin();

  const loanRequestResult = await admin
    .from('loan_requests')
    .select('id,user_id,service_type,loan_purpose,status')
    .eq('id', loanRequestId)
    .eq('user_id', scope.userId)
    .maybeSingle();

  const loanRequest = (loanRequestResult.data as AnyRow | null) ?? null;

  if (!loanRequest) {
    return NextResponse.json({ error: 'Loan request not found' }, { status: 404 });
  }

  if (requestedRequirementKey === CUSTOM_UPLOAD_REQUIREMENT_KEY) {
    const normalizedCustomDisplayName = customDisplayName.replace(/\s+/g, ' ').trim().toLowerCase();
    const { data: existingCustomRequirements, error: existingCustomError } = await admin
      .from('loan_request_document_customizations')
      .select('display_name')
      .eq('loan_request_id', loanRequestId)
      .eq('user_id', scope.userId)
      .eq('is_active', true);

    if (existingCustomError) {
      return NextResponse.json({ error: existingCustomError.message }, { status: 500 });
    }

    const duplicateCustomName = (existingCustomRequirements as Array<{ display_name?: unknown }> | null)?.some((row) => (
      typeof row.display_name === 'string' && row.display_name.replace(/\s+/g, ' ').trim().toLowerCase() === normalizedCustomDisplayName
    ));
    if (duplicateCustomName) {
      return NextResponse.json(
        { error: 'A custom supporting document with this name already exists. Upload the new file to that checklist item instead.' },
        { status: 400 },
      );
    }
  }

  const { data: partnerAccount } = await admin
    .from('client_accounts')
    .select('id,organization_id')
    .eq('user_id', scope.userId)
    .not('organization_id', 'is', null)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  let workspaceSettings: AnyRow | null = null;
  if (partnerAccount?.id && partnerAccount.organization_id) {
    const { data } = await admin
      .from('partner_client_workspace_settings')
      .select('borrower_can_upload,document_requirement_overrides,ai_extraction_enabled,loan_packaging_enabled')
      .eq('organization_id', String(partnerAccount.organization_id))
      .eq('client_account_id', String(partnerAccount.id))
      .maybeSingle();
    workspaceSettings = (data as AnyRow | null) ?? null;
  }

  const borrowerWorkspaceSettings = await getPartnerWorkspaceSettingsForBorrower(admin, scope.userId);
  if ((borrowerWorkspaceSettings && !borrowerWorkspaceSettings.loanPackagingEnabled) || workspaceSettings?.loan_packaging_enabled === false) {
    return NextResponse.json({ error: 'Loan packaging is not currently enabled for this workspace.' }, { status: 403 });
  }

  if (workspaceSettings?.borrower_can_upload === false) {
    return NextResponse.json(
      { error: 'Your partner has paused borrower uploads for this workspace. Contact them for assistance.' },
      { status: 403 },
    );
  }

  const overrides = workspaceSettings?.document_requirement_overrides;
  const requirementOverride = overrides && typeof overrides === 'object' && !Array.isArray(overrides)
    ? (overrides as Record<string, { hidden?: boolean }>)[requestedRequirementKey]
    : undefined;
  if (requirementOverride?.hidden) {
    return NextResponse.json(
      { error: 'This document requirement is not currently enabled for your workspace.' },
      { status: 400 },
    );
  }

  let requirementKey = requestedRequirementKey;
  let requirement: AnyRow | null = null;

  if (requestedRequirementKey === CUSTOM_UPLOAD_REQUIREMENT_KEY) {
    requirementKey = `custom_${slugifyCustomDocumentName(customDisplayName)}_${randomUUID().slice(0, 8)}`;
    requirement = {
      requirement_key: requirementKey,
      display_name: customDisplayName,
      description: 'Borrower-added supporting document.',
      category: 'other',
      required: false,
      sort_order: 1000,
      is_active: true,
      loan_purpose: null,
      allowed_mime_types: CUSTOM_UPLOAD_ALLOWED_MIME_TYPES,
      max_size_mb: 50,
    };
  } else if (requestedRequirementKey.startsWith('custom_')) {
    const customRequirementResult = await admin
      .from('loan_request_document_customizations')
      .select('*')
      .eq('loan_request_id', loanRequestId)
      .eq('user_id', scope.userId)
      .eq('requirement_key', requestedRequirementKey)
      .eq('is_active', true)
      .maybeSingle();

    if (!customRequirementResult.data) {
      return NextResponse.json({ error: 'Document requirement not found' }, { status: 404 });
    }

    requirement = {
      ...(customRequirementResult.data as AnyRow),
      loan_purpose: null,
      allowed_mime_types: CUSTOM_UPLOAD_ALLOWED_MIME_TYPES,
      max_size_mb: 50,
    };
  } else {
    const serviceTypes = String(loanRequest.service_type) === 'loan_brokering'
      ? ['loan_packaging', 'loan_brokering']
      : [String(loanRequest.service_type)];
    const requirementResult = await admin
      .from('document_requirements')
      .select('*')
      .eq('requirement_key', requirementKey)
      .in('service_type', serviceTypes)
      .eq('is_active', true)
      .maybeSingle();

    requirement = (requirementResult.data as AnyRow | null) ?? null;

    if (!requirement) {
      return NextResponse.json({ error: 'Document requirement not found' }, { status: 404 });
    }

    if (!requirementMatchesAnyPurpose(requirement.loan_purpose, resolveApplicableLoanPurposes(loanRequest as AnyRow))) {
      return NextResponse.json(
        { error: 'Document requirement does not apply to the current loan purpose' },
        { status: 400 },
      );
    }
  }

  const existingDocumentResult = await admin
    .from('loan_request_documents')
    .select('file_path')
    .eq('loan_request_id', loanRequestId)
    .eq('user_id', scope.userId)
    .eq('requirement_key', requirementKey)
    .maybeSingle();

  if (existingDocumentResult.error) {
    return NextResponse.json({ error: existingDocumentResult.error.message }, { status: 500 });
  }

  const previousFilePath = typeof existingDocumentResult.data?.file_path === 'string'
    ? existingDocumentResult.data.file_path
    : null;
  const allowedMimeTypes = Array.isArray(requirement.allowed_mime_types)
    ? (requirement.allowed_mime_types as string[])
    : [];
  const effectiveMimeType = getEffectiveMimeType(file);

  if (allowedMimeTypes.length > 0 && !allowedMimeTypes.includes(effectiveMimeType)) {
    return NextResponse.json(
      {
        error: `Invalid file type. Allowed types: ${allowedMimeTypes.join(', ')}`,
      },
      { status: 400 },
    );
  }

  const maxSizeMb = Number(requirement.max_size_mb ?? 25);
  const maxSizeBytes = maxSizeMb * 1024 * 1024;

  if (file.size > maxSizeBytes) {
    return NextResponse.json(
      {
        error: `File too large. Max size is ${maxSizeMb}MB`,
      },
      { status: 400 },
    );
  }

  const fileName = sanitizeFileName(file.name || 'upload.bin');
  const objectPath = `${scope.userId}/${loanRequestId}/${requirementKey}/${Date.now()}-${randomUUID()}-${fileName}`;
  const fileBuffer = Buffer.from(await file.arrayBuffer());
  const contentValidationError = validateUploadFileContent(fileBuffer, effectiveMimeType);
  if (contentValidationError) {
    return NextResponse.json({ error: contentValidationError }, { status: 400 });
  }
  const fileSha256 = hashUploadFileContent(fileBuffer);

  const uploadResult = await admin.storage
    .from('loan-package-documents')
    .upload(objectPath, fileBuffer, {
      contentType: effectiveMimeType,
      upsert: false,
    });

  if (uploadResult.error) {
    return NextResponse.json({ error: uploadResult.error.message }, { status: 500 });
  }

  if (requestedRequirementKey === CUSTOM_UPLOAD_REQUIREMENT_KEY) {
    const customInsert = await admin
      .from('loan_request_document_customizations')
      .insert({
        loan_request_id: loanRequestId,
        user_id: scope.userId,
        requirement_key: requirementKey,
        display_name: customDisplayName,
        description: 'Borrower-added supporting document.',
        category: 'other',
        required: false,
        sort_order: 1000,
        is_active: true,
      })
      .select('id')
      .single();

    if (customInsert.error) {
      await admin.storage.from('loan-package-documents').remove([objectPath]);
      return NextResponse.json({ error: customInsert.error.message || 'Failed to add the custom document requirement.' }, { status: 500 });
    }
  }

  const nowIso = new Date().toISOString();

  const documentResult = await admin
    .from('loan_request_documents')
    .upsert(
      {
        loan_request_id: loanRequestId,
        user_id: scope.userId,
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
          uploaded_by: auth.user.id,
          bucket: 'loan-package-documents',
          original_file_name: file.name,
          sha256: fileSha256,
          content_validation: 'magic_bytes_v1_passed',
          ...buildRequirementSlotMetadata(requirementKey),
        },
      },
      {
        onConflict: 'loan_request_id,requirement_key',
      },
    )
    .select('*')
    .single();

  if (documentResult.error || !documentResult.data) {
    await admin.storage.from('loan-package-documents').remove([objectPath]);
    if (requestedRequirementKey === CUSTOM_UPLOAD_REQUIREMENT_KEY) {
      await admin
        .from('loan_request_document_customizations')
        .delete()
        .eq('loan_request_id', loanRequestId)
        .eq('user_id', scope.userId)
        .eq('requirement_key', requirementKey);
    }
    return NextResponse.json({ error: documentResult.error?.message || 'Failed to persist document metadata' }, { status: 500 });
  }

  if (previousFilePath && previousFilePath !== objectPath) {
    const cleanupResult = await admin.storage.from('loan-package-documents').remove([previousFilePath]);
    if (cleanupResult.error) {
      console.error('[loan-document-upload] Failed to remove replaced file:', cleanupResult.error);
    }
  }

  const loanRequestUpdate = await admin
    .from('loan_requests')
    .update({
      updated_at: nowIso,
      package_zip_path: null,
      package_zip_generated_at: null,
    })
    .eq('id', loanRequestId)
    .eq('user_id', scope.userId);

  if (loanRequestUpdate.error) {
    console.error('[loan-document-upload] Failed to invalidate existing package:', loanRequestUpdate.error);
  }

  try {
    const syncedRequests = await syncPartnerDocumentRequestsForUploadedDocument({
      admin,
      userId: scope.userId,
      loanRequestId,
      requirementKey,
      evidenceDocumentId: String((documentResult.data as AnyRow).id ?? ''),
    });
    await Promise.all(syncedRequests.map(async (request) => {
      try {
        await sendDocumentRequestSubmittedEmail(request.id);
      } catch (emailError) {
        console.error('[loan-document-upload] Failed to send submission notification:', emailError);
      }
    }));
  } catch (syncError) {
    console.error('[loan-document-upload] Failed to sync partner document requests:', syncError);
  }

  const evidenceDocumentId = String((documentResult.data as AnyRow).id ?? '');
  const partnerOrganizationId = typeof partnerAccount?.organization_id === 'string' ? partnerAccount.organization_id : null;
  const partnerClientAccountId = typeof partnerAccount?.id === 'string' ? partnerAccount.id : null;
  const canAutoExtract = Boolean(
    evidenceDocumentId
    && partnerOrganizationId
    && partnerClientAccountId
    && isFinancialExtractionFile(effectiveMimeType)
    && workspaceSettings?.ai_extraction_enabled === true
    && isFinancialExtractionRequirementKey(requirementKey),
  );

  if (canAutoExtract && partnerOrganizationId && partnerClientAccountId) {
    const organizationId = partnerOrganizationId;
    const clientAccountId = partnerClientAccountId;
    after(async () => {
      try {
        await runPartnerFinancialExtraction({
          organizationId,
          clientAccountId,
          borrowerUserId: scope.userId,
          actorUserId: auth.user.id,
          actorRole: 'borrower',
          overwriteManual: false,
          limit: 1,
          documentIds: [evidenceDocumentId],
          trigger: 'borrower_upload',
        });
      } catch (extractionError) {
        console.error('[loan-document-upload] Automatic financial extraction failed:', extractionError);
      }
    });
  }

  const signedUrlResult = await admin.storage
    .from('loan-package-documents')
    .createSignedUrl(objectPath, 60 * 60 * 24 * 7);

  return NextResponse.json({
    document: documentResult.data,
    signedUrl: signedUrlResult.data?.signedUrl ?? null,
    aiExtractionQueued: canAutoExtract,
  });
}
