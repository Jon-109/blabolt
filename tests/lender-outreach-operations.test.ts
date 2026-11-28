import { describe, expect, it } from 'vitest';
import {
  activityTypeForLenderOutcome,
  deriveAverageHoursToFirstLenderResponse,
  deriveLenderResponseRate,
  isFollowUpOverdue,
  isLenderOutreachOutcome,
  isOpenFollowUp,
  lenderOutcomeLabel,
  shouldAdvanceSubmissionStatus,
  shouldSendFollowUpReminder,
  submissionStatusForLenderOutcome,
} from '@/lib/lender-outreach/operations';

describe('lender outreach follow-up operations', () => {
  const now = new Date('2026-11-27T15:00:00Z');

  it('recognizes valid structured lender outcomes and borrower-safe labels', () => {
    expect(isLenderOutreachOutcome('requested_more_info')).toBe(true);
    expect(isLenderOutreachOutcome('term_sheet_received')).toBe(true);
    expect(isLenderOutreachOutcome('random_text')).toBe(false);
    expect(lenderOutcomeLabel('requested_more_info')).toBe('Requested more info');
    expect(lenderOutcomeLabel('term_sheet_received')).toBe('Term sheet received');
  });

  it('tracks only incomplete dated follow-ups as open or overdue', () => {
    const openFuture = { follow_up_due_at: '2026-11-28T15:00:00Z', follow_up_completed_at: null };
    const openPast = { follow_up_due_at: '2026-11-27T14:00:00Z', follow_up_completed_at: null };
    const completed = { follow_up_due_at: '2026-11-27T14:00:00Z', follow_up_completed_at: '2026-11-27T14:30:00Z' };

    expect(isOpenFollowUp(openFuture)).toBe(true);
    expect(isFollowUpOverdue(openFuture, now)).toBe(false);
    expect(isFollowUpOverdue(openPast, now)).toBe(true);
    expect(isOpenFollowUp(completed)).toBe(false);
    expect(isFollowUpOverdue(completed, now)).toBe(false);
  });

  it('sends reminders for follow-ups due soon or overdue', () => {
    expect(shouldSendFollowUpReminder({
      follow_up_due_at: '2026-11-28T10:00:00Z',
      follow_up_completed_at: null,
      follow_up_reminder_sent_at: null,
    }, now)).toBe(true);

    expect(shouldSendFollowUpReminder({
      follow_up_due_at: '2026-11-26T10:00:00Z',
      follow_up_completed_at: null,
      follow_up_reminder_sent_at: null,
    }, now)).toBe(true);
  });

  it('suppresses repeat reminders inside the repeat window but allows overdue escalation later', () => {
    const activity = {
      follow_up_due_at: '2026-11-26T10:00:00Z',
      follow_up_completed_at: null,
      follow_up_reminder_sent_at: '2026-11-27T10:00:00Z',
    };

    expect(shouldSendFollowUpReminder(activity, now)).toBe(false);
    expect(shouldSendFollowUpReminder(activity, new Date('2026-11-28T07:00:00Z'))).toBe(true);
  });

  it('does not remind for completed, distant, or undated follow-ups', () => {
    expect(shouldSendFollowUpReminder({
      follow_up_due_at: '2026-11-30T15:00:00Z',
      follow_up_completed_at: null,
      follow_up_reminder_sent_at: null,
    }, now)).toBe(false);
    expect(shouldSendFollowUpReminder({
      follow_up_due_at: '2026-11-27T10:00:00Z',
      follow_up_completed_at: '2026-11-27T11:00:00Z',
      follow_up_reminder_sent_at: null,
    }, now)).toBe(false);
    expect(shouldSendFollowUpReminder({ follow_up_due_at: null, follow_up_completed_at: null }, now)).toBe(false);
  });


  it('maps structured outcomes into timeline activity types and safe stage advancement', () => {
    expect(activityTypeForLenderOutcome('requested_more_info')).toBe('lender_response');
    expect(activityTypeForLenderOutcome('term_sheet_received')).toBe('lender_interested');
    expect(activityTypeForLenderOutcome('declined')).toBe('lender_declined');
    expect(activityTypeForLenderOutcome('funded')).toBe('funded');

    expect(submissionStatusForLenderOutcome('term_sheet_received')).toBe('lender_interested');
    expect(submissionStatusForLenderOutcome('requested_more_info')).toBeNull();
    expect(shouldAdvanceSubmissionStatus('outreach_in_progress', 'interested')).toBe(true);
    expect(shouldAdvanceSubmissionStatus('connected', 'interested')).toBe(false);
    expect(shouldAdvanceSubmissionStatus('outreach_in_progress', 'funded')).toBe(true);
    expect(shouldAdvanceSubmissionStatus('closed_lost', 'funded')).toBe(false);
    expect(shouldAdvanceSubmissionStatus('outreach_in_progress', 'declined')).toBe(false);
    expect(shouldAdvanceSubmissionStatus('outreach_in_progress', null, 'connected_to_borrower')).toBe(true);
    expect(shouldAdvanceSubmissionStatus('connected', null, 'lender_interested')).toBe(false);
    expect(shouldAdvanceSubmissionStatus('submitted', null, 'funded')).toBe(true);
  });

  it('deduplicates lender response rate by submission and lender', () => {
    const activities = [
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'feeler_sent' },
      { submission_id: 'sub-1', lender_id: 'lender-2', activity_type: 'feeler_sent' },
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'follow_up_scheduled', lender_outcome: 'requested_more_info' },
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'lender_response' },
      { submission_id: 'sub-2', lender_id: 'lender-3', activity_type: 'lender_response' },
      { submission_id: 'sub-1', lender_id: 'lender-2', activity_type: 'connected_to_borrower' },
    ];

    expect(deriveLenderResponseRate(activities)).toBe(100);
  });

  it('uses structured outcomes as responses but excludes explicit no-response outcomes', () => {
    const responsive = [
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'feeler_sent' },
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'follow_up_scheduled', lender_outcome: 'requested_more_info' },
    ];
    const unresponsive = [
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'feeler_sent' },
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'follow_up_scheduled', lender_outcome: 'no_response' },
    ];

    expect(deriveLenderResponseRate(responsive)).toBe(100);
    expect(deriveLenderResponseRate(unresponsive)).toBe(0);
  });


  it('derives average time from first feeler to first lender response per lender', () => {
    const activities = [
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'feeler_sent', occurred_at: '2026-11-20T10:00:00Z' },
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'lender_response', occurred_at: '2026-11-21T10:00:00Z' },
      { submission_id: 'sub-1', lender_id: 'lender-1', activity_type: 'lender_response', occurred_at: '2026-11-22T10:00:00Z' },
      { submission_id: 'sub-1', lender_id: 'lender-2', activity_type: 'feeler_sent', occurred_at: '2026-11-20T10:00:00Z' },
      { submission_id: 'sub-1', lender_id: 'lender-2', activity_type: 'lender_interested', occurred_at: '2026-11-22T22:00:00Z' },
      { submission_id: 'sub-1', lender_id: 'lender-3', activity_type: 'feeler_sent', occurred_at: '2026-11-20T10:00:00Z' },
    ];

    expect(deriveAverageHoursToFirstLenderResponse(activities)).toBe(42);
    expect(deriveAverageHoursToFirstLenderResponse([
      { submission_id: 'sub-1', lender_id: 'lender-3', activity_type: 'feeler_sent', occurred_at: '2026-11-20T10:00:00Z' },
    ])).toBeNull();
  });
});
