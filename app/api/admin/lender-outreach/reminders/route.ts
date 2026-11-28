import { NextRequest, NextResponse } from 'next/server';
import { escapeEmailHtml, getEmailConfig, getPublicSiteUrl, getResendClient } from '@/lib/email';
import { shouldSendFollowUpReminder } from '@/lib/lender-outreach/operations';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function authorized(req: NextRequest): boolean {
  const secret = process.env.LENDER_OUTREACH_CRON_SECRET ?? process.env.CRON_SECRET;
  return Boolean(secret && req.headers.get('authorization') === `Bearer ${secret}`);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function businessName(submission: AnyRow | undefined): string {
  const snapshot = submission?.package_snapshot && typeof submission.package_snapshot === 'object' && !Array.isArray(submission.package_snapshot)
    ? submission.package_snapshot as AnyRow
    : {};
  const loanRequest = snapshot.loanRequest && typeof snapshot.loanRequest === 'object' && !Array.isArray(snapshot.loanRequest)
    ? snapshot.loanRequest as AnyRow
    : {};
  return text(loanRequest.businessName) ?? 'Unknown business';
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const now = new Date();
  const horizon = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await admin
    .from('lender_outreach_activities')
    .select('*')
    .not('follow_up_due_at', 'is', null)
    .is('follow_up_completed_at', null)
    .lte('follow_up_due_at', horizon)
    .order('follow_up_due_at', { ascending: true })
    .limit(200);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const candidates = (data ?? []) as AnyRow[];
  const activities = candidates.filter((activity) => shouldSendFollowUpReminder(activity, now)).slice(0, 100);
  if (activities.length === 0) {
    return NextResponse.json({ scanned: candidates.length, reminded: 0, suppressed: candidates.length });
  }

  const submissionIds = [...new Set(activities.map((activity) => String(activity.submission_id)).filter(Boolean))];
  const lenderIds = [...new Set(activities.map((activity) => text(activity.lender_id)).filter((value): value is string => Boolean(value)))];
  const [{ data: submissionsData }, { data: lendersData }] = await Promise.all([
    admin
      .from('loan_package_submissions')
      .select('id,package_snapshot,status')
      .in('id', submissionIds),
    lenderIds.length
      ? admin
        .from('lender_outreach_lenders')
        .select('id,name,contact_name,contact_email')
        .in('id', lenderIds)
      : Promise.resolve({ data: [] as AnyRow[] }),
  ]);
  const submissionById = new Map(((submissionsData ?? []) as AnyRow[]).map((submission) => [String(submission.id), submission]));
  const lenderById = new Map(((lendersData ?? []) as AnyRow[]).map((lender) => [String(lender.id), lender]));
  const actionableActivities = activities.filter((activity) => {
    const status = text(submissionById.get(String(activity.submission_id))?.status);
    return status !== 'funded' && status !== 'closed_lost';
  });

  if (actionableActivities.length === 0) {
    return NextResponse.json({ scanned: candidates.length, reminded: 0, suppressed: candidates.length });
  }

  const items = actionableActivities.map((activity) => {
    const submission = submissionById.get(String(activity.submission_id));
    const lender = lenderById.get(String(activity.lender_id ?? ''));
    const lenderName = text(lender?.name);
    const dueAt = text(activity.follow_up_due_at);
    const overdue = dueAt ? new Date(dueAt).getTime() < now.getTime() : false;
    const lenderText = lenderName ? ` · ${escapeEmailHtml(lenderName)}` : '';
    const submissionUrl = `${getPublicSiteUrl()}/admin/lender-outreach?submission=${encodeURIComponent(String(activity.submission_id ?? ''))}`;
    return `<li><strong>${escapeEmailHtml(businessName(submission))}</strong>${lenderText} — ${escapeEmailHtml(text(activity.subject) ?? 'Lender follow-up')}<br><span style="color:${overdue ? '#be123c' : '#92400e'}">${overdue ? 'Overdue' : 'Due'}: ${escapeEmailHtml(dueAt ? new Date(dueAt).toLocaleString('en-US') : 'unknown')}</span><br><a href="${escapeEmailHtml(submissionUrl)}">Open this outreach file</a></li>`;
  }).join('');

  const config = getEmailConfig();
  const dashboardUrl = `${getPublicSiteUrl()}/admin/lender-outreach`;
  const result = await getResendClient().emails.send({
    from: config.from,
    to: config.internalTo,
    replyTo: config.replyTo,
    subject: `${actionableActivities.length} lender-outreach follow-up${actionableActivities.length === 1 ? '' : 's'} need attention`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a"><h2>Lender outreach follow-ups</h2><p>The following follow-ups are due in the next 24 hours or already overdue:</p><ul>${items}</ul><p><a href="${escapeEmailHtml(dashboardUrl)}">Open the lender outreach queue</a></p></div>`,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: 502 });
  }

  const nowIso = now.toISOString();
  await admin
    .from('lender_outreach_activities')
    .update({ follow_up_reminder_sent_at: nowIso })
    .in('id', actionableActivities.map((activity) => String(activity.id)));

  return NextResponse.json({ scanned: candidates.length, reminded: actionableActivities.length, suppressed: candidates.length - actionableActivities.length });
}
