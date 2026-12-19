import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  isDocumentCompleted,
  isDocumentExcludedFromPackage,
} from '@/lib/loan-packaging/document-state';
import { applyRequirementOverride } from '@/lib/partner/portfolio-os';
import {
  OPTIONAL_THIRD_YEAR_REQUIREMENT_KEYS,
  PARTNER_EVIDENCE_OVERFLOW_REQUIREMENT_KEYS,
  inferSecondaryLoanPurposesFromUseOfFunds,
  requirementMatchesAnyPurpose,
} from '@/lib/loan-packaging/requirement-resolution';
import { sendBrokerSubmissionConfirmationEmail } from '@/lib/server/broker-outreach-notifications';
import { createPartnerNotification } from '@/lib/server/partner-portfolio';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { getPartnerWorkspaceSettingsForBorrower } from '@/lib/server/partner-workspace-settings';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { resolveServiceAccessForUser } from '@/lib/server/service-access';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const submitSchema = z.object({
  loanRequestId: z.string().uuid(),
});

const DEAL_STAGE_ORDER = [
  'new_lead',
  'analysis_purchased',
  'analysis_complete',
  'package_started',
  'package_complete',
  'lender_feeler_ready',
  'lender_feeler_sent',
  'lender_interested',
  'connected_to_lender',
  'funded',
] as const;

const LENDER_STATUS_ORDER = [
  'not_started',
  'needs_package',
  'ready_for_feeler',
  'feeler_sent',
  'interested',
  'connected',
  'funded',
] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function normalizeText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function copyObjectToSubmissionSnapshot({
  admin,
  sourceBucket,
  sourcePath,
  destinationPath,
}: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  sourceBucket: string;
  sourcePath: string | null;
  destinationPath: string;
}) {
  if (!sourcePath) {
    return {
      snapshotBucket: null,
      snapshotFilePath: null,
      snapshotCopyError: null,
    };
  }

  const copyResult = await admin.storage
    .from(sourceBucket)
    .copy(sourcePath, destinationPath, { destinationBucket: 'broker-submission-snapshots' });

  if (copyResult.error) {
    const downloadResult = await admin.storage
      .from(sourceBucket)
      .download(sourcePath);

    if (downloadResult.error || !downloadResult.data) {
      return {
        snapshotBucket: null,
        snapshotFilePath: null,
        snapshotCopyError: copyResult.error.message,
      };
    }

    const fileBuffer = Buffer.from(await downloadResult.data.arrayBuffer());
    const uploadResult = await admin.storage
      .from('broker-submission-snapshots')
      .upload(destinationPath, fileBuffer, {
        contentType: downloadResult.data.type || 'application/octet-stream',
        upsert: false,
      });

    if (uploadResult.error) {
      return {
        snapshotBucket: null,
        snapshotFilePath: null,
        snapshotCopyError: uploadResult.error.message,
      };
    }
  }

  return {
    snapshotBucket: 'broker-submission-snapshots',
    snapshotFilePath: destinationPath,
    snapshotCopyError: null,
  };
}

function moreAdvancedStage(current: unknown, target: string, order: readonly string[]): boolean {
  const currentIndex = order.indexOf(String(current ?? ''));
  const targetIndex = order.indexOf(target);
  return currentIndex > targetIndex;
}

async function ensureClientAccountSynced({
  admin,
  user,
  loanRequest,
  nowIso,
}: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> };
  loanRequest: AnyRow;
  nowIso: string;
}) {
  const normalizedEmail = user.email?.toLowerCase() ?? null;
  const existing = normalizedEmail
    ? await (async () => {
        const byUserId = await admin
          .from('client_accounts')
          .select('*')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byUserId.data) return byUserId;
        return admin
          .from('client_accounts')
          .select('*')
          .eq('email', normalizedEmail)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
      })()
    : await admin
        .from('client_accounts')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

  const account = (existing.data as AnyRow | null) ?? null;
  const loanAmount = typeof loanRequest.loan_amount === 'number' && Number.isFinite(loanRequest.loan_amount)
    ? loanRequest.loan_amount
    : null;
  const targetDealStage = 'lender_feeler_ready';
  const targetLenderStatus = 'ready_for_feeler';
  const fullName =
    normalizeText(user.user_metadata?.full_name) ??
    normalizeText(user.user_metadata?.name) ??
    normalizeText(account?.full_name);
  const businessName = normalizeText(loanRequest.business_name) ?? normalizeText(account?.business_name);

  const updates: AnyRow = {
    user_id: user.id,
    full_name: fullName,
    business_name: businessName,
    service_level: 'brokering',
    access_comprehensive: true,
    access_templates: true,
    access_packaging: true,
    selected_path: 'lender_matching',
    estimated_broker_fee: loanAmount == null ? null : Math.round(loanAmount * 0.01 * 100) / 100,
    last_activity_at: nowIso,
    updated_at: nowIso,
  };

  if (!moreAdvancedStage(account?.deal_stage, targetDealStage, DEAL_STAGE_ORDER)) {
    updates.deal_stage = targetDealStage;
    updates.next_step = 'Review the submitted broker package and prepare lender feelers.';
  }
  if (!moreAdvancedStage(account?.lender_status, targetLenderStatus, LENDER_STATUS_ORDER)) {
    updates.lender_status = targetLenderStatus;
  }

  if (account?.id) {
    const { data, error } = await admin
      .from('client_accounts')
      .update(updates)
      .eq('id', String(account.id))
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return data as AnyRow;
  }

  if (!normalizedEmail) {
    return null;
  }

  const { data, error } = await admin
    .from('client_accounts')
    .upsert(
      {
        email: normalizedEmail,
        ...updates,
      },
      { onConflict: 'email' },
    )
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data as AnyRow;
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) {
    return auth.response;
  }

  const access = await resolveServiceAccessForUser({
    id: auth.user.id,
    email: auth.user.email ?? undefined,
  });
  if (!access.canAccessLoanPackaging) {
    return NextResponse.json({ error: 'Loan brokering access is required' }, { status: 403 });
  }

  const parsed = submitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid request payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const admin = getSupabaseAdmin();
  const { loanRequestId } = parsed.data;
  const workspaceSettings = await getPartnerWorkspaceSettingsForBorrower(admin, auth.user.id);
  if (workspaceSettings && !workspaceSettings.loanPackagingEnabled) {
    return NextResponse.json({ error: 'Loan packaging is not currently enabled for this workspace.' }, { status: 403 });
  }

  const [loanRequestResult, agreementResult] = await Promise.all([
    admin
      .from('loan_requests')
      .select('*')
      .eq('id', loanRequestId)
      .eq('user_id', auth.user.id)
      .maybeSingle(),
    admin
      .from('broker_fee_agreements')
      .select('*')
      .eq('user_id', auth.user.id)
      .eq('loan_request_id', loanRequestId)
      .eq('status', 'signed')
      .limit(1)
      .maybeSingle(),
  ]);

  const loanRequest = (loanRequestResult.data as AnyRow | null) ?? null;
  if (!loanRequest) {
    return NextResponse.json({ error: 'Loan request not found' }, { status: 404 });
  }

  if (String(loanRequest.service_type ?? '') !== 'loan_brokering') {
    return NextResponse.json({ error: 'This loan request is not a loan brokering request.' }, { status: 409 });
  }

  if (!agreementResult.data?.id) {
    return NextResponse.json(
      { error: 'Sign the broker fee agreement before submitting the package for lender outreach.' },
      { status: 409 },
    );
  }

  const [documentsResult, requirementsResult, customRequirementsResult] = await Promise.all([
    admin
      .from('loan_request_documents')
      .select('*')
      .eq('loan_request_id', loanRequestId)
      .eq('user_id', auth.user.id),
    admin
      .from('document_requirements')
      .select('*')
      .in('service_type', ['loan_packaging', 'loan_brokering'])
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    admin
      .from('loan_request_document_customizations')
      .select('*')
      .eq('loan_request_id', loanRequestId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
  ]);

  const documents = (documentsResult.data ?? []) as AnyRow[];
  const primaryPurpose = normalizeText(loanRequest.loan_purpose);
  const purposes = [primaryPurpose, ...inferSecondaryLoanPurposesFromUseOfFunds(loanRequest, primaryPurpose).map((match) => match.loanPurpose)];
  const usedOnDemandEvidenceKeys = new Set(
    documents.map((document) => String(document.requirement_key ?? '')).filter(Boolean),
  );

  let requirements = ((requirementsResult.data ?? []) as AnyRow[])
    .filter((requirement) => requirementMatchesAnyPurpose(requirement.loan_purpose, purposes))
    .filter((requirement) => {
      const requirementKey = String(requirement.requirement_key ?? '');
      return !PARTNER_EVIDENCE_OVERFLOW_REQUIREMENT_KEYS.has(requirementKey) || usedOnDemandEvidenceKeys.has(requirementKey);
    });

  if (workspaceSettings) {
    requirements = requirements
      .map((requirement) => applyRequirementOverride(requirement, workspaceSettings.documentRequirementOverrides))
      .filter(Boolean) as AnyRow[];
    if (!workspaceSettings.coverLetterEnabled) {
      requirements = requirements.filter((requirement) => String(requirement.requirement_key ?? '') !== 'cover_letter');
    }
  }

  requirements = requirements.filter((requirement) => {
    const requirementKey = String(requirement.requirement_key ?? '');
    return !OPTIONAL_THIRD_YEAR_REQUIREMENT_KEYS.has(requirementKey)
      || requirement.required === true
      || usedOnDemandEvidenceKeys.has(requirementKey);
  });

  requirements = [
    ...requirements,
    ...((customRequirementsResult.data ?? []) as AnyRow[]).map((requirement) => ({
      ...requirement,
      service_type: 'loan_brokering',
      loan_purpose: primaryPurpose,
    })),
  ];

  const documentByRequirementKey = new Map(
    documents.map((document) => [String(document.requirement_key ?? ''), document]),
  );
  const missingRequirements = requirements
    .filter((requirement) => Boolean(requirement.required))
    .flatMap((requirement) => {
      const requirementKey = String(requirement.requirement_key ?? '');
      const document = documentByRequirementKey.get(requirementKey);
      if (isDocumentExcludedFromPackage(document)) {
        return [];
      }

      if (!document || !isDocumentCompleted(document)) {
        return [{
          requirementKey,
          displayName: String(requirement.display_name ?? requirementKey),
        }];
      }

      return [];
    });

  if (missingRequirements.length > 0) {
    return NextResponse.json(
      {
        error: 'Complete every required checklist item before submitting for broker review.',
        missingRequirements,
      },
      { status: 400 },
    );
  }

  const coverLetterRequired = requirements.some((requirement) => String(requirement.requirement_key ?? '') === 'cover_letter' && Boolean(requirement.required));
  if (coverLetterRequired && String(loanRequest.cover_letter_status ?? '') !== 'approved') {
    return NextResponse.json(
      { error: 'Approve the cover letter before submitting for broker review.' },
      { status: 400 },
    );
  }

  const nowIso = new Date().toISOString();
  const alreadySubmitted = ['submitted', 'completed'].includes(String(loanRequest.status ?? ''));
  const nextSubmittedAt = normalizeText(loanRequest.submitted_at) ?? nowIso;
  const { data: updatedLoanRequest, error: updateError } = await admin
    .from('loan_requests')
    .update({
      status: alreadySubmitted ? String(loanRequest.status) : 'submitted',
      submitted_at: nextSubmittedAt,
      updated_at: nowIso,
    })
    .eq('id', loanRequestId)
    .eq('user_id', auth.user.id)
    .select('*')
    .single();

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  let clientAccount: AnyRow | null = null;
  try {
    clientAccount = await ensureClientAccountSynced({
      admin,
      user: auth.user,
      loanRequest: updatedLoanRequest as AnyRow,
      nowIso,
    });
  } catch (error) {
    console.error('[loan-brokering] Failed to synchronize CRM account after submission:', error);
  }

  const requirementByKey = new Map(
    requirements.map((requirement) => [String(requirement.requirement_key ?? ''), requirement]),
  );
  const existingSubmissionResult = await admin
    .from('loan_package_submissions')
    .select('*')
    .eq('loan_request_id', loanRequestId)
    .maybeSingle();
  const existingSubmission = (existingSubmissionResult.data as AnyRow | null) ?? null;
  const submissionId = randomUUID();
  const documentManifest = existingSubmission ? [] : await Promise.all(documents.map(async (document) => {
    const requirementKey = String(document.requirement_key ?? '');
    const requirement = requirementByKey.get(requirementKey);
    const metadata = asRecord(document.metadata);
    const filePath = normalizeText(document.file_path);
    const bucket = normalizeText(metadata.bucket) ?? 'loan-package-documents';
    const fileExtensionMatch = filePath?.match(/\.([A-Za-z0-9]{1,12})$/);
    const destinationPath = `${auth.user.id}/${loanRequestId}/${submissionId}/${requirementKey.replace(/[^a-zA-Z0-9_-]/g, '-')}-${randomUUID()}${fileExtensionMatch ? `.${fileExtensionMatch[1]}` : ''}`;
    const snapshotCopy = filePath
      ? await copyObjectToSubmissionSnapshot({
          admin,
          sourceBucket: bucket,
          sourcePath: filePath,
          destinationPath,
        })
      : {
          snapshotBucket: null,
          snapshotFilePath: null,
          snapshotCopyError: null,
        };

    return {
      requirementKey,
      displayName: String(requirement?.display_name ?? requirementKey),
      required: Boolean(requirement?.required),
      status: normalizeText(document.status),
      source: normalizeText(document.source),
      filePath,
      mimeType: normalizeText(document.mime_type),
      fileSizeBytes: typeof document.file_size_bytes === 'number' ? document.file_size_bytes : null,
      uploadedAt: normalizeText(document.uploaded_at),
      excludedFromPackage: isDocumentExcludedFromPackage(document),
      originalFileName: normalizeText(metadata.original_file_name),
      bucket,
      templateSubmissionId: normalizeText(metadata.template_submission_id),
      ...snapshotCopy,
    };
  }));
  const completedRequiredCount = requirements
    .filter((requirement) => Boolean(requirement.required))
    .filter((requirement) => {
      const document = documentByRequirementKey.get(String(requirement.requirement_key ?? ''));
      return isDocumentExcludedFromPackage(document) || (document && isDocumentCompleted(document));
    }).length;
  const totalRequiredCount = requirements.filter((requirement) => Boolean(requirement.required)).length;
  const packageSnapshot = {
    schemaVersion: 'broker_submission_snapshot_v1',
    capturedAt: nowIso,
    loanRequest: {
      id: loanRequestId,
      serviceType: normalizeText(loanRequest.service_type),
      status: 'submitted',
      businessName: normalizeText(loanRequest.business_name),
      businessDescription: normalizeText(loanRequest.business_description),
      loanPurpose: normalizeText(loanRequest.loan_purpose),
      loanAmount: typeof loanRequest.loan_amount === 'number' ? loanRequest.loan_amount : null,
      annualRevenue: typeof loanRequest.annual_revenue === 'number' ? loanRequest.annual_revenue : null,
      yearsInBusiness: typeof loanRequest.years_in_business === 'number' ? loanRequest.years_in_business : null,
      coverLetterStatus: normalizeText(loanRequest.cover_letter_status),
      packageZipPath: normalizeText(loanRequest.package_zip_path),
      packageZipGeneratedAt: normalizeText(loanRequest.package_zip_generated_at),
    },
    checklist: {
      completedRequiredCount,
      totalRequiredCount,
      requirements: requirements.map((requirement) => {
        const requirementKey = String(requirement.requirement_key ?? '');
        const document = documentByRequirementKey.get(requirementKey);
        return {
          requirementKey,
          displayName: String(requirement.display_name ?? requirementKey),
          required: Boolean(requirement.required),
          status: normalizeText(document?.status) ?? 'not_started',
          completed: Boolean(document && isDocumentCompleted(document)),
          excludedFromPackage: isDocumentExcludedFromPackage(document),
        };
      }),
    },
  };

  const agreementSnapshot = asRecord(agreementResult.data);
  const agreementPdfPath = normalizeText(agreementSnapshot.pdf_path);
  const agreementSnapshotCopy = !existingSubmission && agreementPdfPath
    ? await copyObjectToSubmissionSnapshot({
        admin,
        sourceBucket: 'loan-package-documents',
        sourcePath: agreementPdfPath,
        destinationPath: `${auth.user.id}/${loanRequestId}/${submissionId}/broker-fee-agreement-${randomUUID()}.pdf`,
      })
    : {
        snapshotBucket: null,
        snapshotFilePath: null,
        snapshotCopyError: null,
      };
  const brokerAgreementSnapshot = {
    ...agreementSnapshot,
    ...agreementSnapshotCopy,
  };

  let submissionRecord: AnyRow | null = null;
  try {
    if (existingSubmission) {
      submissionRecord = existingSubmission;
    } else {
      const insertedSubmission = await admin
        .from('loan_package_submissions')
        .insert({
          id: submissionId,
          loan_request_id: loanRequestId,
          user_id: auth.user.id,
          client_account_id: clientAccount?.id ? String(clientAccount.id) : null,
          service_type: 'loan_brokering',
          status: 'submitted',
          package_snapshot: packageSnapshot,
          document_manifest: documentManifest,
          cover_letter_snapshot: typeof loanRequest.cover_letter_content === 'string' ? loanRequest.cover_letter_content : null,
          cover_letter_inputs: asRecord(loanRequest.cover_letter_inputs),
          broker_fee_agreement: brokerAgreementSnapshot,
          submitted_at: nextSubmittedAt,
        })
        .select('*')
        .single();

      if (insertedSubmission.error) {
        if (insertedSubmission.error.code === '23505') {
          const concurrentSubmission = await admin
            .from('loan_package_submissions')
            .select('*')
            .eq('loan_request_id', loanRequestId)
            .maybeSingle();
          submissionRecord = (concurrentSubmission.data as AnyRow | null) ?? null;
        } else {
          throw new Error(insertedSubmission.error.message);
        }
      } else {
        submissionRecord = insertedSubmission.data as AnyRow;
      }

      if (insertedSubmission.data) {
        await admin.from('lender_outreach_activities').insert({
          submission_id: String((insertedSubmission.data as AnyRow).id),
          actor_user_id: auth.user.id,
          activity_type: 'submission_created',
          subject: 'Broker package submitted',
          body: 'Borrower submitted the completed broker package for lender-outreach review.',
          metadata: {
            loanRequestId,
            completedRequiredCount,
            totalRequiredCount,
          },
        });

        if (auth.user.email) {
          try {
            await sendBrokerSubmissionConfirmationEmail({
              to: auth.user.email,
              businessName: normalizeText(loanRequest.business_name) ?? 'your business',
            });
          } catch (emailError) {
            console.error('[loan-brokering] Failed to send submission confirmation email:', emailError);
          }
        }
      }
    }
  } catch (snapshotError) {
    console.error('[loan-brokering] Failed to create immutable submission snapshot:', snapshotError);
  }

  if (clientAccount?.id && clientAccount.organization_id) {
    try {
      const clientName = normalizeText(clientAccount.business_name) ?? normalizeText(clientAccount.full_name) ?? auth.user.email ?? 'Borrower';
      await createPartnerNotification({
        organizationId: String(clientAccount.organization_id),
        clientAccountId: String(clientAccount.id),
        notificationType: 'client_activity',
        severity: 'info',
        title: `Broker package submitted: ${clientName}`,
        body: 'The borrower completed the broker package and submitted it for lender-outreach review.',
        actionUrl: `/partner/clients/${clientAccount.id}`,
        entityType: 'loan_request',
        entityId: loanRequestId,
        dedupeKey: `broker-package-submitted-${loanRequestId}-${nextSubmittedAt}`,
        metadata: {
          loanRequestId,
          loanAmount: loanRequest.loan_amount ?? null,
          loanPurpose: loanRequest.loan_purpose ?? null,
        },
      });
      await recordPartnerAuditEvent({
        organizationId: String(clientAccount.organization_id),
        actorUserId: auth.user.id,
        actorRole: 'borrower',
        action: 'broker_package_submitted',
        entityType: 'loan_request',
        entityId: loanRequestId,
        clientAccountId: String(clientAccount.id),
        metadata: {
          loanRequestId,
          loanAmount: loanRequest.loan_amount ?? null,
          loanPurpose: loanRequest.loan_purpose ?? null,
        },
      });
    } catch (notificationError) {
      console.error('[loan-brokering] Failed to record partner submission notification:', notificationError);
    }
  }

  return NextResponse.json({
    loanRequest: updatedLoanRequest,
    submittedAt: nextSubmittedAt,
    alreadySubmitted,
    submissionId: submissionRecord?.id ? String(submissionRecord.id) : null,
    crm: clientAccount
      ? {
          clientAccountId: String(clientAccount.id),
          dealStage: normalizeText(clientAccount.deal_stage),
          lenderStatus: normalizeText(clientAccount.lender_status),
          selectedPath: normalizeText(clientAccount.selected_path),
        }
      : null,
    message: alreadySubmitted
      ? 'Broker package is already submitted. Dashboards were refreshed with the latest state.'
      : 'Broker package submitted for review and lender outreach.',
  });
}
