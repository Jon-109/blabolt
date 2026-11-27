import { describe, expect, it } from 'vitest';
import {
  canBorrowerStartRequest,
  canBorrowerSubmitRequest,
  canPartnerCancelRequest,
  canPartnerReviewRequest,
  deriveDocumentRequestNextAction,
  deriveDocumentRequestSummary,
  isDocumentRequestOverdue,
  serializeDocumentRequest,
} from '@/lib/partner/document-requests';

describe('partner document request derivation', () => {
  it('serializes snake_case rows and normalizes unknown values', () => {
    const request = serializeDocumentRequest({
      id: 'req-1',
      organization_id: 'org-1',
      client_account_id: 'client-1',
      title: '2025 business tax return',
      status: 'unexpected',
      priority: 'critical',
      due_date: '2026-01-15',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });

    expect(request.status).toBe('open');
    expect(request.priority).toBe('normal');
    expect(request.description).toBeNull();
  });

  it('marks only incomplete requests past their due date as overdue', () => {
    const now = new Date('2026-02-02T12:00:00Z');
    expect(isDocumentRequestOverdue({ dueDate: '2026-02-01', status: 'open' }, now)).toBe(true);
    expect(isDocumentRequestOverdue({ dueDate: '2026-02-03', status: 'open' }, now)).toBe(false);
    expect(isDocumentRequestOverdue({ dueDate: '2026-02-01', status: 'approved' }, now)).toBe(false);
    expect(isDocumentRequestOverdue({ dueDate: null, status: 'open' }, now)).toBe(false);
  });

  it('enforces borrower lifecycle transitions', () => {
    expect(canBorrowerStartRequest('open')).toBe(true);
    expect(canBorrowerStartRequest('rejected')).toBe(true);
    expect(canBorrowerStartRequest('submitted')).toBe(false);
    expect(canBorrowerSubmitRequest('in_progress')).toBe(true);
    expect(canBorrowerSubmitRequest('approved')).toBe(false);
  });

  it('enforces partner review lifecycle transitions', () => {
    expect(canPartnerReviewRequest('submitted')).toBe(true);
    expect(canPartnerReviewRequest('open')).toBe(false);
    expect(canPartnerCancelRequest('open')).toBe(true);
    expect(canPartnerCancelRequest('approved')).toBe(false);
  });

  it('derives useful next actions for both perspectives', () => {
    expect(deriveDocumentRequestNextAction({ status: 'submitted', dueDate: null }, 'partner')).toBe('Review submission');
    expect(deriveDocumentRequestNextAction({ status: 'submitted', dueDate: null }, 'borrower')).toBe('Waiting for partner review');
    expect(deriveDocumentRequestNextAction({ status: 'rejected', dueDate: null }, 'borrower')).toBe('Correct and resubmit');
  });

  it('summarizes portfolio workload', () => {
    const summary = deriveDocumentRequestSummary(
      [
        { status: 'open', dueDate: '2026-01-01' },
        { status: 'in_progress', dueDate: null },
        { status: 'submitted', dueDate: null },
        { status: 'approved', dueDate: '2026-01-01' },
        { status: 'rejected', dueDate: null },
      ],
      new Date('2026-01-02T00:00:00Z'),
    );

    expect(summary).toEqual({ total: 5, open: 1, inProgress: 1, submitted: 1, approved: 1, rejected: 1, overdue: 1 });
  });
});
