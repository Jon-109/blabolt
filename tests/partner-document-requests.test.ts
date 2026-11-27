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
  shouldAutoSubmitRequestForEvidence,
  shouldSendAutomaticDocumentRequestReminder,
  selectAdhocSupportingDocumentRequirementKey,
} from '@/lib/partner/document-requests';

describe('ad-hoc evidence requirement allocation', () => {
  it('uses the first available supporting-document slot', () => {
    expect(selectAdhocSupportingDocumentRequirementKey([])).toBe('additional_supporting_documents');
    expect(selectAdhocSupportingDocumentRequirementKey(['additional_supporting_documents'])).toBe('additional_supporting_documents_2');
  });

  it('returns null when every ad-hoc slot is used', () => {
    expect(selectAdhocSupportingDocumentRequirementKey([
      'additional_supporting_documents',
      'additional_supporting_documents_2',
      'additional_supporting_documents_3',
      'additional_supporting_documents_4',
      'additional_supporting_documents_5',
      'additional_supporting_documents_6',
      'additional_supporting_documents_7',
      'additional_supporting_documents_8',
      'additional_supporting_documents_9',
      'additional_supporting_documents_10',
    ])).toBeNull();
  });
});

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

  it('identifies requests that should auto-submit when matching evidence is uploaded', () => {
    expect(shouldAutoSubmitRequestForEvidence({
      status: 'open',
      requirementKey: 'business_tax_return_year_1',
      loanRequestId: null,
      uploadedRequirementKey: 'business_tax_return_year_1',
      uploadedLoanRequestId: 'loan-1',
    })).toBe(true);
    expect(shouldAutoSubmitRequestForEvidence({
      status: 'approved',
      requirementKey: 'business_tax_return_year_1',
      loanRequestId: null,
      uploadedRequirementKey: 'business_tax_return_year_1',
      uploadedLoanRequestId: 'loan-1',
    })).toBe(false);
    expect(shouldAutoSubmitRequestForEvidence({
      status: 'open',
      requirementKey: 'business_tax_return_year_1',
      loanRequestId: 'other-loan',
      uploadedRequirementKey: 'business_tax_return_year_1',
      uploadedLoanRequestId: 'loan-1',
    })).toBe(false);
  });

  it('identifies due requests eligible for automatic reminders', () => {
    const now = new Date('2026-02-15T12:00:00Z');
    expect(shouldSendAutomaticDocumentRequestReminder({
      status: 'open',
      dueDate: '2026-02-16',
      lastReminderSentAt: null,
    }, now)).toBe(true);
    expect(shouldSendAutomaticDocumentRequestReminder({
      status: 'submitted',
      dueDate: '2026-02-16',
      lastReminderSentAt: null,
    }, now)).toBe(false);
    expect(shouldSendAutomaticDocumentRequestReminder({
      status: 'open',
      dueDate: '2026-02-25',
      lastReminderSentAt: null,
    }, now)).toBe(false);
    expect(shouldSendAutomaticDocumentRequestReminder({
      status: 'open',
      dueDate: '2026-02-16',
      lastReminderSentAt: '2026-02-15T08:00:00Z',
    }, now)).toBe(false);
    expect(shouldSendAutomaticDocumentRequestReminder({
      status: 'open',
      dueDate: '2026-02-16',
      lastReminderSentAt: '2026-02-14T08:00:00Z',
    }, now)).toBe(true);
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
