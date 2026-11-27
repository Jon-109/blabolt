import { NextRequest, NextResponse } from 'next/server';
import {
  serializeDocumentRequest,
  shouldSendAutomaticDocumentRequestReminder,
} from '@/lib/partner/document-requests';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { sendDocumentRequestReminderEmail } from '@/lib/server/partner-notifications';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { createPartnerNotification } from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.PARTNER_REMINDER_CRON_SECRET ?? process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get('authorization') === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('partner_document_requests')
    .select('*')
    .in('status', ['open', 'in_progress', 'rejected'])
    .not('due_date', 'is', null)
    .order('due_date', { ascending: true })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: 'Failed to load reminder candidates' }, { status: 500 });
  }

  const now = new Date();
  const candidates = ((data ?? []) as AnyRow[])
    .map(serializeDocumentRequest)
    .filter((request) => shouldSendAutomaticDocumentRequestReminder(request, now))
    .slice(0, 50);

  const results: Array<{ requestId: string; emailSent: boolean; error?: string }> = [];
  for (const request of candidates) {
    try {
      const emailSent = await sendDocumentRequestReminderEmail(request.id);
      if (!emailSent) {
        results.push({ requestId: request.id, emailSent: false, error: 'Missing recipient or request context' });
        continue;
      }

      const nowIso = new Date().toISOString();
      const { data: currentRow } = await admin
        .from('partner_document_requests')
        .select('reminder_count')
        .eq('id', request.id)
        .maybeSingle();
      const reminderCount = Number((currentRow as AnyRow | null)?.reminder_count ?? request.reminderCount ?? 0) + 1;
      await admin
        .from('partner_document_requests')
        .update({ last_reminder_sent_at: nowIso, reminder_count: reminderCount, updated_at: nowIso })
        .eq('id', request.id);

      await admin.from('partner_document_request_events').insert({
        request_id: request.id,
        organization_id: request.organizationId,
        actor_user_id: null,
        actor_role: 'system',
        event_type: 'note',
        body: 'Automatic reminder email sent to borrower.',
      });
      await recordPartnerAuditEvent({
        organizationId: request.organizationId,
        actorRole: 'system',
        action: 'document_request_automatic_reminder_sent',
        entityType: 'document_request',
        entityId: request.id,
        clientAccountId: request.clientAccountId,
        metadata: { reminderCount, dueDate: request.dueDate },
      });
      const todayIso = new Date().toISOString().slice(0, 10);
      const isOverdue = Boolean(request.dueDate && request.dueDate < todayIso);
      await createPartnerNotification({
        organizationId: request.organizationId,
        clientAccountId: request.clientAccountId,
        notificationType: 'request_overdue',
        severity: isOverdue ? 'urgent' : 'warning',
        title: `${isOverdue ? 'Overdue' : 'Due soon'}: ${request.title}`,
        body: `Automatic borrower reminder ${reminderCount} was sent. Follow up if evidence is still missing.`,
        actionUrl: `/partner/clients/${request.clientAccountId}`,
        entityType: 'document_request',
        entityId: request.id,
        dedupeKey: `request-reminder:${request.id}:${request.dueDate ?? 'no-date'}:${reminderCount}`,
        metadata: { dueDate: request.dueDate, reminderCount },
      }).catch(() => undefined);
      results.push({ requestId: request.id, emailSent: true });
    } catch (reminderError) {
      results.push({
        requestId: request.id,
        emailSent: false,
        error: reminderError instanceof Error ? reminderError.message : 'Reminder failed',
      });
    }
  }

  return NextResponse.json({
    scanned: (data ?? []).length,
    eligible: candidates.length,
    sent: results.filter((result) => result.emailSent).length,
    results,
  });
}
