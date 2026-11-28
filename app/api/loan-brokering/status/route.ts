import { NextRequest, NextResponse } from 'next/server';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function normalizeText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function label(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function publicMilestone(activity: AnyRow) {
  const type = normalizeText(activity.activity_type) ?? 'note';
  const milestoneByType: Record<string, string> = {
    submission_created: 'Package received',
    stage_changed: 'Outreach stage updated',
    feeler_sent: 'Lender feeler sent',
    lender_interested: 'Lender interest received',
    connected_to_borrower: 'Lender connection made',
    funded: 'Financing funded',
    closed_lost: 'Outreach closed',
  };
  const title = milestoneByType[type];
  if (!title) return null;

  const outcome = normalizeText(activity.outcome);
  return {
    id: String(activity.id),
    type,
    title,
    detail: type === 'stage_changed' && outcome ? `Current stage: ${label(outcome)}` : null,
    occurredAt: normalizeText(activity.occurred_at),
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const loanRequestId = req.nextUrl.searchParams.get('loanRequestId');
  if (!loanRequestId) {
    return NextResponse.json({ error: 'loanRequestId is required.' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const loanRequestResult = await admin
    .from('loan_requests')
    .select('id,user_id,service_type,status,submitted_at')
    .eq('id', loanRequestId)
    .eq('user_id', auth.user.id)
    .maybeSingle();

  const loanRequest = loanRequestResult.data as AnyRow | null;
  if (!loanRequest) {
    return NextResponse.json({ error: 'Loan request not found.' }, { status: 404 });
  }
  if (normalizeText(loanRequest.service_type) !== 'loan_brokering') {
    return NextResponse.json({ error: 'Outreach status is only available for loan brokering requests.' }, { status: 400 });
  }

  const submissionResult = await admin
    .from('loan_package_submissions')
    .select('id,status,submitted_at,updated_at')
    .eq('loan_request_id', loanRequestId)
    .maybeSingle();

  const submission = submissionResult.data as AnyRow | null;
  if (!submission) {
    return NextResponse.json({
      submission: null,
      milestones: [],
      lenderFeelersSent: 0,
      lenderInterestedCount: 0,
    });
  }

  const activitiesResult = await admin
    .from('lender_outreach_activities')
    .select('id,lender_id,activity_type,outcome,occurred_at')
    .eq('submission_id', String(submission.id))
    .order('occurred_at', { ascending: false })
    .limit(200);

  const activities = (activitiesResult.data ?? []) as AnyRow[];
  const milestones = activities.map(publicMilestone).filter(Boolean).slice(0, 20);
  const lenderIdsInterested = new Set(
    activities
      .filter((activity) => normalizeText(activity.activity_type) === 'lender_interested')
      .map((activity) => normalizeText(activity.lender_id) ?? String(activity.id)),
  );

  return NextResponse.json({
    submission: {
      status: normalizeText(submission.status) ?? 'submitted',
      statusLabel: label(normalizeText(submission.status) ?? 'submitted'),
      submittedAt: normalizeText(submission.submitted_at),
      updatedAt: normalizeText(submission.updated_at),
    },
    milestones,
    lenderFeelersSent: activities.filter((activity) => normalizeText(activity.activity_type) === 'feeler_sent').length,
    lenderInterestedCount: lenderIdsInterested.size,
  });
}
