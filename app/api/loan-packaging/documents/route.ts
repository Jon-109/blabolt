import { resolveDraftOwner } from '@/lib/server/admin-client-preview';
import { randomUUID } from 'node:crypto';
import { debtScheduleVersion } from '@/lib/server/cash-flow-debt';
import { renderCashFlowDebtPdf } from '@/lib/templates/pdf';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { buildPackagingProgress } from '@/lib/admin/client-dashboard';
import {
  requirementMatchesAnyPurpose,
  resolveApplicableLoanPurposes,
} from '@/lib/loan-packaging/requirement-resolution';
import { resolveServiceAccessForUser } from '@/lib/server/service-access';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getPartnerWorkspaceSettingsForBorrower } from '@/lib/server/partner-workspace-settings';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const patchDocumentSchema = z.object({
  loanRequestId: z.string().uuid(),
  requirementKey: z.string().trim().min(1).max(120),
  excludedFromPackage: z.boolean(),
});

async function ensureLoanPackagingApiAccess(user: { id: string; email?: string | null }) {
  const access = await resolveServiceAccessForUser({
    id: user.id,
    email: user.email ?? undefined,
  });

  return access.canAccessLoanPackaging;
}

function getDocumentSource(requirementKey: string, templateKey: unknown): 'upload' | 'template' | 'generated' {
  if (requirementKey === 'cover_letter' || requirementKey === 'broker_fee_agreement') {
    return 'generated';
  }

  return typeof templateKey === 'string' && templateKey.trim().length > 0 ? 'template' : 'upload';
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;
  if (!(await ensureLoanPackagingApiAccess(auth.user))) {
    return NextResponse.json({ error: 'Loan packaging access is required' }, { status: 403 });
  }
  const scope = await resolveDraftOwner(req, auth.user.id);
  if (!scope.ok) return scope.response;
  const parsed = z.object({ loanRequestId: z.string().uuid(), analysisId: z.string().uuid() })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid report request' }, { status: 400 });
  const { loanRequestId, analysisId } = parsed.data;
  const admin = getSupabaseAdmin();
  const userId = scope.userId;
  const requirementKey = 'business_debt_summary';
  const readAnalysis = () => admin.from('cash_flow_analyses').select('id,status,business_name,debts')
    .eq('user_id', userId).eq('id', analysisId).maybeSingle();
  const [settings, loan, analysis, existing] = await Promise.all([
    getPartnerWorkspaceSettingsForBorrower(admin, userId),
    admin.from('loan_requests').select('id,status').eq('id', loanRequestId).eq('user_id', userId).maybeSingle(),
    readAnalysis(),
    admin.from('loan_request_documents').select('id,file_path,metadata,excluded_from_package')
      .eq('user_id', userId).eq('loan_request_id', loanRequestId).eq('requirement_key', requirementKey).maybeSingle(),
  ]);
  if (settings && !settings.loanPackagingEnabled) {
    return NextResponse.json({ error: 'Loan packaging is disabled' }, { status: 403 });
  }
  const version = debtScheduleVersion(analysis.data);
  if (!loan.data || !version || existing.error || !['in_progress', 'draft'].includes(String(loan.data.status))) {
    return NextResponse.json({ error: 'A saved report and active loan request are required.' }, { status: 409 });
  }
  const previous = existing.data;
  const attached = (previous?.metadata as AnyRow | null)?.cash_flow_debt_version;
  if (previous?.excluded_from_package || (previous?.file_path && (!attached || attached === version))) {
    return NextResponse.json({ changed: false });
  }
  try {
    const pdf = await renderCashFlowDebtPdf(req, analysisId);
    if (debtScheduleVersion((await readAnalysis()).data) !== version) {
      return NextResponse.json({ error: 'Report changed during generation. Please retry.' }, { status: 409 });
    }
    const bucket = 'loan-package-documents';
    const path = `${userId}/${loanRequestId}/${requirementKey}/${randomUUID()}.pdf`;
    const stored = await admin.storage.from(bucket).upload(path, pdf, { contentType: 'application/pdf' });
    if (stored.error) throw stored.error;
    const row = {
      loan_request_id: loanRequestId, user_id: userId, requirement_key: requirementKey,
      status: 'generated', source: 'generated', file_path: path, mime_type: 'application/pdf',
      file_size_bytes: pdf.length, uploaded_at: new Date().toISOString(),
      metadata: { bucket, cash_flow_analysis_id: analysisId, cash_flow_debt_version: version, original_file_name: 'Business Debt Summary.pdf' },
    };
    // Do not overwrite an upload or skip made while the PDF was rendering.
    const table = admin.from('loan_request_documents');
    const write = previous
      ? table.update(row).eq('id', String(previous.id)).eq('excluded_from_package', false)
      : table.insert(row);
    if (previous?.file_path) write.eq('file_path', previous.file_path);
    else if (previous) write.is('file_path', null);
    const saved = await write.select('id').single();
    if (saved.error) throw saved.error;
    await admin.from('loan_requests').update({ package_zip_path: null, package_zip_generated_at: null })
      .eq('id', loanRequestId).eq('user_id', userId);
    return NextResponse.json({ changed: true });
  } catch {
    return NextResponse.json({ error: 'Could not attach the business debt summary. Retry or upload a file.' }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) {
    return auth.response;
  }
  if (!(await ensureLoanPackagingApiAccess(auth.user))) {
    return NextResponse.json({ error: 'Loan packaging access is required' }, { status: 403 });
  }
  const scope = await resolveDraftOwner(req, auth.user.id);
  if (!scope.ok) return scope.response;


  const parsed = patchDocumentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid request payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { loanRequestId, requirementKey, excludedFromPackage } = parsed.data;
  const admin = getSupabaseAdmin();
  const workspaceSettings = await getPartnerWorkspaceSettingsForBorrower(admin, scope.userId);
  if (workspaceSettings && !workspaceSettings.loanPackagingEnabled) {
    return NextResponse.json({ error: 'Loan packaging is not currently enabled for this workspace.' }, { status: 403 });
  }

  const loanRequestResult = await admin
    .from('loan_requests')
    .select('id,user_id,service_type,loan_purpose')
    .eq('id', loanRequestId)
    .eq('user_id', scope.userId)
    .maybeSingle();

  const loanRequest = (loanRequestResult.data as AnyRow | null) ?? null;
  if (!loanRequest) {
    return NextResponse.json({ error: 'Loan request not found' }, { status: 404 });
  }

  const serviceTypes =
    String(loanRequest.service_type) === 'loan_brokering'
      ? ['loan_packaging', 'loan_brokering']
      : [String(loanRequest.service_type)];

  const requirementsResult = await admin
    .from('document_requirements')
    .select('*')
    .in('service_type', serviceTypes)
    .eq('is_active', true);

  if (requirementsResult.error) {
    return NextResponse.json(
      { error: requirementsResult.error.message || 'Failed to load document requirements.' },
      { status: 500 },
    );
  }

  const applicablePurposes = resolveApplicableLoanPurposes(loanRequest as AnyRow);
  const applicableRequirements = ((requirementsResult.data ?? []) as AnyRow[]).filter((requirement) =>
    requirementMatchesAnyPurpose(requirement.loan_purpose, applicablePurposes),
  );

  const requirement = applicableRequirements.find(
    (entry) => String(entry.requirement_key ?? '') === requirementKey,
  );

  if (!requirement || requirementKey === 'cover_letter') {
    return NextResponse.json({ error: 'Document requirement not found' }, { status: 404 });
  }

  if (!requirement.required) {
    return NextResponse.json(
      { error: 'Only required checklist documents can be skipped.' },
      { status: 400 },
    );
  }

  const existingDocumentResult = await admin
    .from('loan_request_documents')
    .select('*')
    .eq('loan_request_id', loanRequestId)
    .eq('user_id', scope.userId)
    .eq('requirement_key', requirementKey)
    .maybeSingle();

  if (existingDocumentResult.error) {
    return NextResponse.json(
      { error: existingDocumentResult.error.message || 'Failed to load document state.' },
      { status: 500 },
    );
  }

  const existingDocument = (existingDocumentResult.data as AnyRow | null) ?? null;
  const nowIso = new Date().toISOString();

  const nextRow = existingDocument
    ? {
        excluded_from_package: excludedFromPackage,
        excluded_at: excludedFromPackage ? nowIso : null,
      }
    : {
        loan_request_id: loanRequestId,
        user_id: scope.userId,
        requirement_key: requirementKey,
        status: 'not_started',
        source: getDocumentSource(requirementKey, requirement.template_key),
        excluded_from_package: excludedFromPackage,
        excluded_at: excludedFromPackage ? nowIso : null,
      };

  const mutation = existingDocument
    ? admin
        .from('loan_request_documents')
        .update(nextRow)
        .eq('id', String(existingDocument.id))
        .eq('loan_request_id', loanRequestId)
        .eq('user_id', scope.userId)
    : admin
        .from('loan_request_documents')
        .insert(nextRow);

  const documentResult = await mutation.select('*').single();

  if (documentResult.error || !documentResult.data) {
    return NextResponse.json(
      { error: documentResult.error?.message ?? 'Failed to update document package status.' },
      { status: 500 },
    );
  }

  await admin
    .from('loan_requests')
    .update({
      updated_at: nowIso,
      package_zip_path: null,
      package_zip_generated_at: null,
    })
    .eq('id', loanRequestId)
    .eq('user_id', scope.userId);

  const documentsResult = await admin
    .from('loan_request_documents')
    .select('*')
    .eq('loan_request_id', loanRequestId)
    .eq('user_id', scope.userId);

  if (documentsResult.error) {
    return NextResponse.json(
      { error: documentsResult.error.message || 'Failed to refresh document checklist state.' },
      { status: 500 },
    );
  }

  return NextResponse.json({
    document: documentResult.data,
    progress: buildPackagingProgress(applicableRequirements, (documentsResult.data ?? []) as AnyRow[]),
  });
}
