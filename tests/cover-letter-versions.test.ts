import { describe, expect, it } from 'vitest';
import {
  coverLetterReviewStatusLabel,
  deriveCoverLetterReviewSummary,
  mapCoverLetterVersion,
  nextCoverLetterVersionNumber,
} from '@/lib/loan-packaging/cover-letter-versions';

describe('cover letter version helpers', () => {
  it('maps snake-case version rows into a safe client shape', () => {
    const version = mapCoverLetterVersion({
      id: 'version-1',
      loan_request_id: 'loan-1',
      user_id: 'user-1',
      version_number: 3,
      content: 'Lender letter',
      inputs: { industry: 'Manufacturing' },
      generation_spec_version: 'lender_cover_letter_v2',
      source: 'ai',
      review_status: 'in_review',
      submitted_at: '2026-11-27T10:00:00Z',
      submitted_by: 'user-1',
      created_by: 'user-1',
      created_at: '2026-11-27T09:00:00Z',
    });

    expect(version).toMatchObject({
      id: 'version-1',
      loanRequestId: 'loan-1',
      userId: 'user-1',
      versionNumber: 3,
      reviewStatus: 'in_review',
      inputs: { industry: 'Manufacturing' },
    });
  });

  it('uses the highest version as current and derives review state', () => {
    const versions = [
      mapCoverLetterVersion({ id: 'v1', version_number: 1, content: 'old', review_status: 'approved' }),
      mapCoverLetterVersion({ id: 'v2', version_number: 2, content: 'new', review_status: 'changes_requested', review_notes: 'Tighten repayment source.' }),
    ];

    const summary = deriveCoverLetterReviewSummary(versions);
    expect(summary.latest?.id).toBe('v2');
    expect(summary.latestApproved?.id).toBe('v1');
    expect(summary.hasRequestedChanges).toBe(true);
    expect(summary.isPendingPartnerReview).toBe(false);
    expect(summary.currentVersionIsApproved).toBe(false);
  });

  it('computes the next immutable version number', () => {
    expect(nextCoverLetterVersionNumber([])).toBe(1);
    expect(nextCoverLetterVersionNumber([{ versionNumber: 2 }, { versionNumber: 5 }])).toBe(6);
  });

  it('provides borrower/partner-safe review labels', () => {
    expect(coverLetterReviewStatusLabel('draft')).toBe('Draft');
    expect(coverLetterReviewStatusLabel('in_review')).toBe('In partner review');
    expect(coverLetterReviewStatusLabel('changes_requested')).toBe('Changes requested');
    expect(coverLetterReviewStatusLabel('approved')).toBe('Approved');
  });
});
