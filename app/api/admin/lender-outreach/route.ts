import OpenAI from 'openai';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminApiIdentity } from '@/lib/server/admin-api-auth';
import { sendBrokerOutreachStageEmail } from '@/lib/server/broker-outreach-notifications';
import { getEmailConfig, getResendClient } from '@/lib/email';
import { activityTypeForLenderOutcome, lenderOutcomeLabel, LENDER_OUTREACH_OUTCOMES, LENDER_REQUIRED_ACTIVITY_TYPES, positiveSubmissionStatus, shouldAdvanceSubmissionStatus } from '@/lib/lender-outreach/operations';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const submissionStatusSchema = z.enum([
  'submitted',
  'in_review',
  'ready_for_outreach',
  'outreach_in_progress',
  'lender_interested',
  'connected',
  'funded',
  'closed_lost',
]);

const activityTypeSchema = z.enum([
  'stage_changed',
  'note',
  'feeler_drafted',
  'feeler_sent',
  'follow_up_scheduled',
  'lender_response',
  'lender_interested',
  'lender_declined',
  'connected_to_borrower',
  'funded',
  'closed_lost',
]);

const outreachActionSchema = z.object({
  action: z.enum(['update_stage', 'log_activity', 'create_lender', 'generate_feeler', 'complete_follow_up', 'send_feeler']),
  submissionId: z.string().uuid().optional(),
  activityId: z.string().uuid().optional(),
  status: submissionStatusSchema.optional(),
  note: z.string().trim().max(2000).optional(),
  lenderId: z.string().uuid().nullable().optional(),
  activityType: activityTypeSchema.optional(),
  subject: z.string().trim().max(240).optional(),
  body: z.string().trim().max(4000).optional(),
  outcome: z.string().trim().max(160).optional(),
  lenderOutcome: z.enum(LENDER_OUTREACH_OUTCOMES).optional(),
  completionNote: z.string().trim().max(1000).optional(),
  followUpDueAt: z.string().datetime({ offset: true }).optional(),
  lender: z.object({
    name: z.string().trim().min(2).max(180),
    lenderType: z.string().trim().max(100).optional().default(''),
    website: z.string().trim().max(400).optional().default(''),
    contactName: z.string().trim().max(180).optional().default(''),
    contactEmail: z.string().trim().email().max(240).optional().or(z.literal('')),
    contactPhone: z.string().trim().max(80).optional().default(''),
    minLoanAmount: z.number().finite().nonnegative().nullable().optional(),
    maxLoanAmount: z.number().finite().nonnegative().nullable().optional(),
    loanPurposes: z.array(z.string().trim().min(1).max(160)).max(20).optional().default([]),
    industries: z.array(z.string().trim().min(1).max(160)).max(20).optional().default([]),
    geographies: z.array(z.string().trim().min(1).max(160)).max(20).optional().default([]),
    creditBoxNotes: z.string().trim().max(3000).optional().default(''),
    notes: z.string().trim().max(3000).optional().default(''),
  }).optional(),
});

function normalizeText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function stageCrmFields(status: z.infer<typeof submissionStatusSchema>) {
  switch (status) {
    case 'outreach_in_progress':
      return { dealStage: 'lender_feeler_sent', lenderStatus: 'feeler_sent', nextStep: 'Follow up with lenders and record responses.' };
    case 'lender_interested':
      return { dealStage: 'lender_interested', lenderStatus: 'interested', nextStep: 'Compare lender interest and coordinate the borrower handoff.' };
    case 'connected':
      return { dealStage: 'connected_to_lender', lenderStatus: 'connected', nextStep: 'Support lender underwriting, conditions, and closing coordination.' };
    case 'funded':
      return { dealStage: 'funded', lenderStatus: 'funded', nextStep: 'Confirm funded amount, collect success-fee details, and document final terms.' };
    case 'closed_lost':
      return { dealStage: 'closed_lost', lenderStatus: 'declined', nextStep: 'Document the decline reason and decide whether the borrower needs a revised package.' };
    default:
      return { dealStage: 'lender_feeler_ready', lenderStatus: 'ready_for_feeler', nextStep: 'Review the submitted broker package and prepare lender feelers.' };
  }
}

function snapshotLoanRequest(row: AnyRow): AnyRow {
  const snapshot = row.package_snapshot && typeof row.package_snapshot === 'object' && !Array.isArray(row.package_snapshot)
    ? row.package_snapshot as AnyRow
    : {};
  return snapshot.loanRequest && typeof snapshot.loanRequest === 'object' && !Array.isArray(snapshot.loanRequest)
    ? snapshot.loanRequest as AnyRow
    : {};
}

function currency(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'not disclosed';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function fallbackFeeler({ submission, lender }: { submission: AnyRow; lender: AnyRow }) {
  const loanRequest = snapshotLoanRequest(submission);
  const businessName = normalizeText(loanRequest.businessName) ?? 'the business';
  const purpose = normalizeText(loanRequest.loanPurpose) ?? 'business financing';
  const years = typeof loanRequest.yearsInBusiness === 'number' ? `${loanRequest.yearsInBusiness} years in business` : 'operating history available in package';
  const subject = `Feeler: ${currency(loanRequest.loanAmount)} ${purpose} request`;
  const body = [
    `Hi${normalizeText(lender.contact_name) ? ` ${normalizeText(lender.contact_name)}` : ''},`,
    '',
    `We are reviewing a lender-ready financing request for ${businessName}. High-level summary:`,
    '',
    `• Request: ${currency(loanRequest.loanAmount)}`,
    `• Purpose: ${purpose}`,
    `• Annual revenue: ${currency(loanRequest.annualRevenue)}`,
    `• Profile: ${years}`,
    '',
    'The borrower has completed a structured loan package with financial documentation and a lender-facing narrative. Before sharing the full package, we are checking whether this fits your current credit appetite.',
    '',
    'Would this be worth a preliminary look? If yes, I can send the complete package and coordinate next steps.',
    '',
    'Best,',
    'Business Lending Advocate',
  ].join('\n');
  return { subject, body, generatedBy: 'template' };
}

async function generateLenderFeeler({ submission, lender }: { submission: AnyRow; lender: AnyRow }) {
  const fallback = fallbackFeeler({ submission, lender });
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return fallback;

  try {
    const loanRequest = snapshotLoanRequest(submission);
    const client = new OpenAI({ apiKey });
    const response = await client.responses.create({
      model: process.env.OPENAI_OUTREACH_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      temperature: 0.2,
      max_output_tokens: 650,
      store: false,
      input: [
        {
          role: 'system',
          content: 'You write concise, professional lender-feeler emails for small-business loan brokers. Do not invent facts. Do not include confidential document contents. Make the email easy for a lender to answer with a yes/no expression of interest.',
        },
        {
          role: 'user',
          content: [
            `Borrower business: ${normalizeText(loanRequest.businessName) ?? 'Not provided'}`,
            `Loan amount: ${currency(loanRequest.loanAmount)}`,
            `Loan purpose: ${normalizeText(loanRequest.loanPurpose) ?? 'Not provided'}`,
            `Annual revenue: ${currency(loanRequest.annualRevenue)}`,
            `Years in business: ${typeof loanRequest.yearsInBusiness === 'number' ? loanRequest.yearsInBusiness : 'Not provided'}`,
            `Business description: ${normalizeText(loanRequest.businessDescription) ?? 'Not provided'}`,
            `Lender name: ${normalizeText(lender.name) ?? 'Lender'}`,
            `Lender contact: ${normalizeText(lender.contact_name) ?? 'Not provided'}`,
            `Lender credit-box notes: ${normalizeText(lender.credit_box_notes) ?? 'Not provided'}`,
            '',
            'Return plain text only in this format:',
            'Subject: <subject>',
            '',
            '<email body>',
          ].join('\n'),
        },
      ],
    });

    const output = typeof response.output_text === 'string' ? response.output_text.trim() : '';
    if (!output) return fallback;
    const subjectMatch = output.match(/^Subject:\s*(.+)$/im);
    const subject = subjectMatch?.[1]?.trim() || fallback.subject;
    const body = output.replace(/^Subject:\s*.+(?:\r?\n)+/i, '').trim() || fallback.body;
    return { subject, body, generatedBy: 'openai' };
  } catch (error) {
    console.error('[lender-outreach] AI feeler generation failed; using template fallback:', error);
    return fallback;
  }
}

function normalizeSubmission(row: AnyRow) {
  const snapshot = row.package_snapshot && typeof row.package_snapshot === 'object' && !Array.isArray(row.package_snapshot)
    ? row.package_snapshot as AnyRow
    : {};
  const loanRequest = snapshot.loanRequest && typeof snapshot.loanRequest === 'object' && !Array.isArray(snapshot.loanRequest)
    ? snapshot.loanRequest as AnyRow
    : {};

  return {
    id: String(row.id),
    loanRequestId: String(row.loan_request_id),
    clientAccountId: normalizeText(row.client_account_id),
    status: String(row.status ?? 'submitted'),
    submittedAt: normalizeText(row.submitted_at),
    updatedAt: normalizeText(row.updated_at),
    businessName: normalizeText(loanRequest.businessName) ?? 'Unknown business',
    loanPurpose: normalizeText(loanRequest.loanPurpose),
    loanAmount: typeof loanRequest.loanAmount === 'number' ? loanRequest.loanAmount : null,
    annualRevenue: typeof loanRequest.annualRevenue === 'number' ? loanRequest.annualRevenue : null,
    documentManifest: Array.isArray(row.document_manifest) ? row.document_manifest : [],
    packageSnapshot: snapshot,
    coverLetterSnapshot: normalizeText(row.cover_letter_snapshot),
    coverLetterInputs: row.cover_letter_inputs && typeof row.cover_letter_inputs === 'object' ? row.cover_letter_inputs : {},
    brokerFeeAgreement: row.broker_fee_agreement && typeof row.broker_fee_agreement === 'object' ? row.broker_fee_agreement : {},
  };
}

async function sendBorrowerStageEmail({
  admin,
  submission,
  status,
  note,
}: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  submission: AnyRow;
  status: z.infer<typeof submissionStatusSchema>;
  note?: string | null;
}) {
  if (!submission.client_account_id) return;
  try {
    const { data: account } = await admin
      .from('client_accounts')
      .select('email,business_name,full_name')
      .eq('id', String(submission.client_account_id))
      .maybeSingle();
    const email = normalizeText((account as AnyRow | null)?.email);
    if (!email) return;
    const loanRequest = snapshotLoanRequest(submission);
    await sendBrokerOutreachStageEmail({
      to: email,
      businessName: normalizeText((account as AnyRow | null)?.business_name) ?? normalizeText(loanRequest.businessName) ?? 'your business',
      status,
      note,
    });
  } catch (emailError) {
    console.error('[lender-outreach] Failed to send borrower stage update email:', emailError);
  }
}

async function completeOpenFollowUpsForTerminalStage({
  admin,
  submissionId,
  status,
  nowIso,
}: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  submissionId: string;
  status: z.infer<typeof submissionStatusSchema>;
  nowIso: string;
}) {
  if (!['funded', 'closed_lost'].includes(status)) return;
  await admin
    .from('lender_outreach_activities')
    .update({
      follow_up_completed_at: nowIso,
      follow_up_completion_note: `Automatically closed when outreach moved to ${status.replace(/_/g, ' ')}.`,
    })
    .eq('submission_id', submissionId)
    .not('follow_up_due_at', 'is', null)
    .is('follow_up_completed_at', null);
}

async function advanceSubmissionForPositiveOutcome({
  admin,
  submission,
  lenderOutcome,
  activityType,
  note,
  nowIso,
}: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  submission: AnyRow;
  lenderOutcome: z.infer<typeof outreachActionSchema>['lenderOutcome'];
  activityType?: string | null;
  note?: string | null;
  nowIso: string;
}) {
  if (!shouldAdvanceSubmissionStatus(submission.status, lenderOutcome, activityType)) return null;
  const targetStatus = positiveSubmissionStatus(lenderOutcome, activityType);
  if (!targetStatus) return null;

  const { error: submissionUpdateError } = await admin
    .from('loan_package_submissions')
    .update({ status: targetStatus, updated_at: nowIso })
    .eq('id', String(submission.id));
  if (submissionUpdateError) return submissionUpdateError.message;

  if (submission.client_account_id) {
    const crm = stageCrmFields(targetStatus);
    await admin
      .from('client_accounts')
      .update({
        deal_stage: crm.dealStage,
        lender_status: crm.lenderStatus,
        next_step: crm.nextStep,
        last_activity_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', String(submission.client_account_id));
  }

  await completeOpenFollowUpsForTerminalStage({ admin, submissionId: String(submission.id), status: targetStatus, nowIso });
  await sendBorrowerStageEmail({ admin, submission, status: targetStatus, note });
  return null;
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiIdentity(req);
  if (!auth.ok) return auth.response;

  const admin = getSupabaseAdmin();
  const [submissionsResult, lendersResult, activitiesResult, accountsResult] = await Promise.all([
    admin
      .from('loan_package_submissions')
      .select('id,loan_request_id,client_account_id,status,submitted_at,updated_at,package_snapshot,document_manifest,cover_letter_snapshot,cover_letter_inputs,broker_fee_agreement')
      .order('submitted_at', { ascending: false })
      .limit(100),
    admin
      .from('lender_outreach_lenders')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .limit(200),
    admin
      .from('lender_outreach_activities')
      .select('*')
      .order('occurred_at', { ascending: false })
      .limit(500),
    admin
      .from('client_accounts')
      .select('id,business_name,full_name,email,deal_stage,lender_status,next_step,estimated_broker_fee')
      .order('updated_at', { ascending: false })
      .limit(500),
  ]);

  if (submissionsResult.error) return NextResponse.json({ error: submissionsResult.error.message }, { status: 500 });
  if (lendersResult.error) return NextResponse.json({ error: lendersResult.error.message }, { status: 500 });
  if (activitiesResult.error) return NextResponse.json({ error: activitiesResult.error.message }, { status: 500 });

  const accountById = new Map(
    ((accountsResult.data ?? []) as AnyRow[]).map((account) => [String(account.id), account]),
  );
  const submissions = ((submissionsResult.data ?? []) as AnyRow[]).map((row) => ({
    ...normalizeSubmission(row),
    clientAccount: row.client_account_id ? accountById.get(String(row.client_account_id)) ?? null : null,
  }));

  return NextResponse.json({
    submissions,
    lenders: lendersResult.data ?? [],
    activities: activitiesResult.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiIdentity(req);
  if (!auth.ok) return auth.response;

  const parsed = outreachActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const payload = parsed.data;
  const nowIso = new Date().toISOString();

  if (payload.action === 'create_lender') {
    if (!payload.lender) {
      return NextResponse.json({ error: 'Lender details are required.' }, { status: 400 });
    }

    if (payload.lender.minLoanAmount != null && payload.lender.maxLoanAmount != null && payload.lender.minLoanAmount > payload.lender.maxLoanAmount) {
      return NextResponse.json({ error: 'Minimum loan amount cannot exceed maximum loan amount.' }, { status: 400 });
    }

    const { data, error } = await admin
      .from('lender_outreach_lenders')
      .insert({
        name: payload.lender.name,
        lender_type: payload.lender.lenderType || null,
        website: payload.lender.website || null,
        contact_name: payload.lender.contactName || null,
        contact_email: payload.lender.contactEmail || null,
        contact_phone: payload.lender.contactPhone || null,
        min_loan_amount: payload.lender.minLoanAmount ?? null,
        max_loan_amount: payload.lender.maxLoanAmount ?? null,
        loan_purposes: payload.lender.loanPurposes,
        industries: payload.lender.industries,
        geographies: payload.lender.geographies,
        credit_box_notes: payload.lender.creditBoxNotes || null,
        notes: payload.lender.notes || null,
        created_by: auth.identity.id,
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ lender: data });
  }

  if (!payload.submissionId) {
    return NextResponse.json({ error: 'submissionId is required.' }, { status: 400 });
  }

  const submissionResult = await admin
    .from('loan_package_submissions')
    .select('*')
    .eq('id', payload.submissionId)
    .maybeSingle();
  const submission = (submissionResult.data as AnyRow | null) ?? null;
  if (!submission) {
    return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });
  }

  if (payload.action === 'generate_feeler') {
    if (['funded', 'closed_lost'].includes(String(submission.status ?? ''))) {
      return NextResponse.json({ error: 'This outreach file is already terminal. Move it back to an active stage before generating more lender outreach.' }, { status: 409 });
    }
    if (!payload.lenderId) {
      return NextResponse.json({ error: 'lenderId is required to generate a feeler.' }, { status: 400 });
    }

    const lenderResult = await admin
      .from('lender_outreach_lenders')
      .select('*')
      .eq('id', payload.lenderId)
      .eq('is_active', true)
      .maybeSingle();
    const lender = (lenderResult.data as AnyRow | null) ?? null;
    if (!lender) {
      return NextResponse.json({ error: 'Lender not found.' }, { status: 404 });
    }

    const feeler = await generateLenderFeeler({ submission, lender });
    const { data: activity, error: activityError } = await admin
      .from('lender_outreach_activities')
      .insert({
        submission_id: payload.submissionId,
        lender_id: payload.lenderId,
        actor_user_id: auth.identity.id,
        activity_type: 'feeler_drafted',
        subject: feeler.subject,
        body: feeler.body,
        metadata: { generatedBy: feeler.generatedBy },
      })
      .select('*')
      .single();

    if (activityError) return NextResponse.json({ error: activityError.message }, { status: 500 });
    return NextResponse.json({ feeler, activity });
  }

  if (payload.action === 'send_feeler') {
    if (['funded', 'closed_lost'].includes(String(submission.status ?? ''))) {
      return NextResponse.json({ error: 'This outreach file is already terminal. Move it back to an active stage before sending more lender outreach.' }, { status: 409 });
    }
    if (!payload.lenderId) return NextResponse.json({ error: 'lenderId is required to send a feeler.' }, { status: 400 });
    if (!payload.subject?.trim() || !payload.body?.trim()) return NextResponse.json({ error: 'Subject and body are required to send a feeler.' }, { status: 400 });

    const lenderResult = await admin.from('lender_outreach_lenders').select('*').eq('id', payload.lenderId).eq('is_active', true).maybeSingle();
    const lender = (lenderResult.data as AnyRow | null) ?? null;
    const recipient = normalizeText(lender?.contact_email);
    if (!lender || !recipient) return NextResponse.json({ error: 'The selected lender needs a contact email before outreach can be sent.' }, { status: 400 });

    const config = getEmailConfig();
    const emailResult = await getResendClient().emails.send({
      from: config.from,
      to: recipient,
      replyTo: config.replyTo,
      subject: payload.subject.trim(),
      text: payload.body.trim(),
    });
    if (emailResult.error) return NextResponse.json({ error: emailResult.error.message }, { status: 502 });

    const { data: activity, error: activityError } = await admin
      .from('lender_outreach_activities')
      .insert({
        submission_id: payload.submissionId,
        lender_id: payload.lenderId,
        actor_user_id: auth.identity.id,
        activity_type: 'feeler_sent',
        subject: payload.subject.trim(),
        body: payload.body.trim(),
        follow_up_due_at: payload.followUpDueAt || null,
        metadata: { emailId: emailResult.data?.id ?? null, recipient },
      })
      .select('*')
      .single();
    if (activityError) return NextResponse.json({ error: activityError.message }, { status: 500 });

    if (!['outreach_in_progress', 'lender_interested', 'connected', 'funded', 'closed_lost'].includes(String(submission.status ?? ''))) {
      await admin.from('loan_package_submissions').update({ status: 'outreach_in_progress', updated_at: nowIso }).eq('id', payload.submissionId);
      if (submission.client_account_id) {
        await admin.from('client_accounts').update({
          deal_stage: 'lender_feeler_sent',
          lender_status: 'feeler_sent',
          next_step: 'Follow up with lenders and record responses.',
          last_activity_at: nowIso,
          updated_at: nowIso,
        }).eq('id', String(submission.client_account_id));
      }
      await sendBorrowerStageEmail({ admin, submission, status: 'outreach_in_progress', note: 'Initial lender feeler sent.' });
    }

    return NextResponse.json({ activity });
  }

  if (payload.action === 'complete_follow_up') {
    if (!payload.activityId) {
      return NextResponse.json({ error: 'activityId is required to complete a follow-up.' }, { status: 400 });
    }
    const { data: existingActivityData, error: existingActivityError } = await admin
      .from('lender_outreach_activities')
      .select('*')
      .eq('id', payload.activityId)
      .eq('submission_id', payload.submissionId)
      .maybeSingle();
    const existingActivity = (existingActivityData as AnyRow | null) ?? null;
    if (existingActivityError) return NextResponse.json({ error: existingActivityError.message }, { status: 500 });
    if (!existingActivity) return NextResponse.json({ error: 'Follow-up activity not found.' }, { status: 404 });
    if (!existingActivity.follow_up_due_at) return NextResponse.json({ error: 'This activity does not have a follow-up due date.' }, { status: 400 });
    if (payload.lenderOutcome && !existingActivity.lender_id) {
      return NextResponse.json({ error: 'A lender-specific outcome requires the follow-up to be attached to a lender.' }, { status: 400 });
    }

    const completionUpdate: AnyRow = { follow_up_completed_at: normalizeText(existingActivity.follow_up_completed_at) ?? nowIso };
    if (payload.lenderOutcome) completionUpdate.lender_outcome = payload.lenderOutcome;
    if (payload.completionNote?.trim()) completionUpdate.follow_up_completion_note = payload.completionNote.trim();

    const { data: completedActivity, error: completeError } = await admin
      .from('lender_outreach_activities')
      .update(completionUpdate)
      .eq('id', payload.activityId)
      .eq('submission_id', payload.submissionId)
      .select('*')
      .single();
    if (completeError) return NextResponse.json({ error: completeError.message }, { status: 500 });

    let outcomeActivity: AnyRow | null = null;
    if (payload.lenderOutcome) {
      const { data: insertedOutcome, error: outcomeError } = await admin
        .from('lender_outreach_activities')
        .insert({
          submission_id: payload.submissionId,
          lender_id: existingActivity.lender_id,
          actor_user_id: auth.identity.id,
          activity_type: activityTypeForLenderOutcome(payload.lenderOutcome),
          lender_outcome: payload.lenderOutcome,
          subject: `Follow-up outcome: ${lenderOutcomeLabel(payload.lenderOutcome)}`,
          body: payload.completionNote?.trim() || null,
          metadata: { sourceFollowUpActivityId: payload.activityId },
        })
        .select('*')
        .single();
      if (outcomeError) return NextResponse.json({ error: outcomeError.message }, { status: 500 });
      outcomeActivity = (insertedOutcome as AnyRow | null) ?? null;

      const advancementError = await advanceSubmissionForPositiveOutcome({
        admin,
        submission,
        lenderOutcome: payload.lenderOutcome,
        activityType: activityTypeForLenderOutcome(payload.lenderOutcome),
        note: payload.completionNote,
        nowIso,
      });
      if (advancementError) return NextResponse.json({ error: advancementError }, { status: 500 });
    }

    return NextResponse.json({ activity: completedActivity, outcomeActivity });
  }

  if (payload.action === 'log_activity') {
    const activityType = payload.activityType ?? 'note';
    if (activityType === 'follow_up_scheduled' && !payload.followUpDueAt) {
      return NextResponse.json({ error: 'Choose a follow-up due date before scheduling the follow-up.' }, { status: 400 });
    }
    if ((LENDER_REQUIRED_ACTIVITY_TYPES.has(activityType) || payload.lenderOutcome) && !payload.lenderId) {
      return NextResponse.json({ error: 'Choose a lender before recording this outreach activity.' }, { status: 400 });
    }
    const { data, error } = await admin
      .from('lender_outreach_activities')
      .insert({
        submission_id: payload.submissionId,
        lender_id: payload.lenderId ?? null,
        actor_user_id: auth.identity.id,
        activity_type: activityType,
        outcome: payload.outcome || null,
        lender_outcome: payload.lenderOutcome ?? null,
        follow_up_due_at: payload.followUpDueAt || null,
        subject: payload.subject || null,
        body: payload.body || payload.note || null,
        metadata: {},
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const advancementError = await advanceSubmissionForPositiveOutcome({
      admin,
      submission,
      lenderOutcome: payload.lenderOutcome,
      activityType,
      note: payload.body || payload.note,
      nowIso,
    });
    if (advancementError) return NextResponse.json({ error: advancementError }, { status: 500 });
    return NextResponse.json({ activity: data });
  }

  if (!payload.status) {
    return NextResponse.json({ error: 'status is required when updating the stage.' }, { status: 400 });
  }

  if (normalizeText(submission.status) === payload.status && !payload.note?.trim()) {
    return NextResponse.json({ error: 'Choose a different stage or add a note before updating.' }, { status: 409 });
  }

  const { data: updatedSubmission, error: updateError } = await admin
    .from('loan_package_submissions')
    .update({ status: payload.status, updated_at: nowIso })
    .eq('id', payload.submissionId)
    .select('*')
    .single();

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  const { data: activity, error: activityError } = await admin
    .from('lender_outreach_activities')
    .insert({
      submission_id: payload.submissionId,
      lender_id: payload.lenderId ?? null,
      actor_user_id: auth.identity.id,
      activity_type: 'stage_changed',
      outcome: payload.status,
      subject: `Stage changed to ${payload.status.replace(/_/g, ' ')}`,
      body: payload.note || null,
      metadata: {
        previousStatus: normalizeText(submission.status),
        nextStatus: payload.status,
      },
    })
    .select('*')
    .single();

  if (activityError) return NextResponse.json({ error: activityError.message }, { status: 500 });

  if (submission.client_account_id) {
    const crm = stageCrmFields(payload.status);
    await admin
      .from('client_accounts')
      .update({
        deal_stage: crm.dealStage,
        lender_status: crm.lenderStatus,
        next_step: crm.nextStep,
        last_activity_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', String(submission.client_account_id));

    await sendBorrowerStageEmail({ admin, submission, status: payload.status, note: payload.note });
  }
  await completeOpenFollowUpsForTerminalStage({ admin, submissionId: payload.submissionId, status: payload.status, nowIso });

  return NextResponse.json({ submission: updatedSubmission, activity });
}
