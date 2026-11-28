export const LENDER_OUTREACH_OUTCOMES = [
  'no_response',
  'requested_more_info',
  'interested',
  'term_sheet_received',
  'declined',
  'funded',
] as const;

export type LenderOutreachOutcome = (typeof LENDER_OUTREACH_OUTCOMES)[number];

export const LENDER_OUTCOME_ACTIVITY_TYPES = new Set([
  'lender_response',
  'lender_interested',
  'lender_declined',
  'connected_to_borrower',
  'funded',
]);

export const LENDER_REQUIRED_ACTIVITY_TYPES = new Set([
  'feeler_sent',
  'follow_up_scheduled',
  ...LENDER_OUTCOME_ACTIVITY_TYPES,
]);

export type OutreachFollowUpLike = {
  follow_up_due_at?: string | null;
  follow_up_completed_at?: string | null;
  follow_up_reminder_sent_at?: string | null;
};

export type OutreachActivityMetricLike = {
  id?: string | null;
  submission_id?: string | null;
  lender_id?: string | null;
  activity_type?: string | null;
  lender_outcome?: string | null;
  occurred_at?: string | null;
};

export function isLenderOutreachOutcome(value: unknown): value is LenderOutreachOutcome {
  return typeof value === 'string' && (LENDER_OUTREACH_OUTCOMES as readonly string[]).includes(value);
}

export function lenderOutcomeLabel(value: unknown): string {
  switch (value) {
    case 'no_response':
      return 'No response';
    case 'requested_more_info':
      return 'Requested more info';
    case 'interested':
      return 'Interested';
    case 'term_sheet_received':
      return 'Term sheet received';
    case 'declined':
      return 'Declined';
    case 'funded':
      return 'Funded';
    default:
      return 'Outcome not recorded';
  }
}

export function activityTypeForLenderOutcome(outcome: LenderOutreachOutcome): string {
  if (outcome === 'interested' || outcome === 'term_sheet_received') return 'lender_interested';
  if (outcome === 'declined') return 'lender_declined';
  if (outcome === 'funded') return 'funded';
  return 'lender_response';
}

export type PositiveOutreachSubmissionStatus = 'lender_interested' | 'connected' | 'funded';

export function submissionStatusForLenderOutcome(outcome: LenderOutreachOutcome): PositiveOutreachSubmissionStatus | null {
  if (outcome === 'interested' || outcome === 'term_sheet_received') return 'lender_interested';
  if (outcome === 'funded') return 'funded';
  return null;
}

export function submissionStatusForActivityType(activityType: unknown): PositiveOutreachSubmissionStatus | null {
  if (activityType === 'lender_interested') return 'lender_interested';
  if (activityType === 'connected_to_borrower') return 'connected';
  if (activityType === 'funded') return 'funded';
  return null;
}

export function positiveSubmissionStatus(
  outcome?: LenderOutreachOutcome | null,
  activityType?: unknown,
): PositiveOutreachSubmissionStatus | null {
  if (outcome) return submissionStatusForLenderOutcome(outcome);
  return submissionStatusForActivityType(activityType);
}

function submissionStatusRank(status: unknown): number {
  switch (status) {
    case 'outreach_in_progress':
      return 1;
    case 'lender_interested':
      return 2;
    case 'connected':
      return 3;
    case 'funded':
      return 4;
    default:
      return 0;
  }
}

export function shouldAdvanceSubmissionStatus(
  currentStatus: unknown,
  outcome?: LenderOutreachOutcome | null,
  activityType?: unknown,
): boolean {
  const targetStatus = positiveSubmissionStatus(outcome, activityType);
  if (!targetStatus || currentStatus === 'closed_lost') return false;
  return submissionStatusRank(targetStatus) > submissionStatusRank(currentStatus);
}

function timestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

export function isOpenFollowUp(activity: OutreachFollowUpLike): boolean {
  return Boolean(activity.follow_up_due_at && !activity.follow_up_completed_at);
}

export function isFollowUpOverdue(activity: OutreachFollowUpLike, now = new Date()): boolean {
  const dueAt = timestamp(activity.follow_up_due_at);
  return Boolean(isOpenFollowUp(activity) && dueAt != null && dueAt < now.getTime());
}

export function shouldSendFollowUpReminder(
  activity: OutreachFollowUpLike,
  now = new Date(),
  options: { horizonHours?: number; repeatHours?: number } = {},
): boolean {
  if (!isOpenFollowUp(activity)) return false;
  const dueAt = timestamp(activity.follow_up_due_at);
  if (dueAt == null) return false;

  const horizonMs = (options.horizonHours ?? 24) * 60 * 60 * 1000;
  if (dueAt > now.getTime() + horizonMs) return false;

  const lastReminderAt = timestamp(activity.follow_up_reminder_sent_at);
  if (lastReminderAt == null) return true;

  const repeatMs = (options.repeatHours ?? 20) * 60 * 60 * 1000;
  return now.getTime() - lastReminderAt >= repeatMs;
}

function outreachLenderKey(activity: OutreachActivityMetricLike): string | null {
  if (!activity.submission_id || !activity.lender_id) return null;
  return `${activity.submission_id}:${activity.lender_id}`;
}

export function isLenderResponseActivity(activity: OutreachActivityMetricLike): boolean {
  if (activity.lender_outcome) return activity.lender_outcome !== 'no_response';
  return ['lender_response', 'lender_interested', 'lender_declined', 'connected_to_borrower', 'funded'].includes(String(activity.activity_type ?? ''));
}

export function deriveLenderResponseRate(activities: OutreachActivityMetricLike[]): number {
  const feelerKeys = new Set(
    activities
      .filter((activity) => activity.activity_type === 'feeler_sent')
      .map(outreachLenderKey)
      .filter((key): key is string => Boolean(key)),
  );
  if (feelerKeys.size === 0) return 0;

  const responseKeys = new Set(
    activities
      .filter(isLenderResponseActivity)
      .map(outreachLenderKey)
      .filter((key): key is string => Boolean(key && feelerKeys.has(key))),
  );
  return Math.round((responseKeys.size / feelerKeys.size) * 100);
}


export function deriveAverageHoursToFirstLenderResponse(activities: OutreachActivityMetricLike[]): number | null {
  const firstFeelerAtByKey = new Map<string, number>();
  for (const activity of activities) {
    if (activity.activity_type !== 'feeler_sent') continue;
    const key = outreachLenderKey(activity);
    const occurredAt = timestamp(activity.occurred_at);
    if (!key || occurredAt == null) continue;
    const current = firstFeelerAtByKey.get(key);
    if (current == null || occurredAt < current) firstFeelerAtByKey.set(key, occurredAt);
  }
  if (firstFeelerAtByKey.size === 0) return null;

  const firstResponseAtByKey = new Map<string, number>();
  for (const activity of activities) {
    if (!isLenderResponseActivity(activity)) continue;
    const key = outreachLenderKey(activity);
    const occurredAt = timestamp(activity.occurred_at);
    if (!key || occurredAt == null || !firstFeelerAtByKey.has(key)) continue;
    const current = firstResponseAtByKey.get(key);
    if (current == null || occurredAt < current) firstResponseAtByKey.set(key, occurredAt);
  }

  const responseHours: number[] = [];
  for (const [key, responseAt] of firstResponseAtByKey) {
    const feelerAt = firstFeelerAtByKey.get(key);
    if (feelerAt == null || responseAt < feelerAt) continue;
    responseHours.push((responseAt - feelerAt) / 36e5);
  }
  if (responseHours.length === 0) return null;
  return Math.round((responseHours.reduce((sum, value) => sum + value, 0) / responseHours.length) * 10) / 10;
}
