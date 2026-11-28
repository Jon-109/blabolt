import { describe, expect, it } from 'vitest';
import { deriveMissingEvidence } from '@/lib/partner/missing-evidence';

describe('missing evidence engine', () => {
  it('prioritizes disconnected workspaces and overdue evidence', () => {
    const gaps = deriveMissingEvidence({ workspaceConnected: false, missingFinancialPeriods: 0, overdueRequestCount: 2, waitingRequestCount: 0, submittedRequestCount: 0 });
    expect(gaps[0]).toMatchObject({ id: 'workspace-disconnected', severity: 'urgent' });
    expect(gaps.map((gap) => gap.id)).toContain('overdue-requests');
  });
  it('uses the next requirement as the concrete package action', () => {
    const gaps = deriveMissingEvidence({ workspaceConnected: true, packageStatus: 'in_progress', packageProgressPct: 50, nextRequirementName: '2025 business tax return', missingFinancialPeriods: 1, dscr: null, overdueRequestCount: 0, waitingRequestCount: 1, submittedRequestCount: 0, coverLetterStatus: 'generated' });
    expect(gaps.find((gap) => gap.id === 'package-incomplete')?.recommendation).toContain('2025 business tax return');
    expect(gaps.map((gap) => gap.id)).toEqual(expect.arrayContaining(['financial-periods-missing', 'dscr-missing', 'cover-letter-unapproved']));
  });
  it('orders urgent evidence before warnings and informational follow-ups', () => {
    const gaps = deriveMissingEvidence({ workspaceConnected: true, packageStatus: 'in_progress', packageProgressPct: 50, missingFinancialPeriods: 1, dscr: null, overdueRequestCount: 1, waitingRequestCount: 1, submittedRequestCount: 1, coverLetterStatus: 'generated' });
    expect(gaps[0]?.id).toBe('overdue-requests');
    expect(gaps.map((gap) => gap.severity)).toEqual(['urgent', 'warning', 'warning', 'warning', 'warning', 'info', 'info']);
  });

  it('returns no gaps for a complete file', () => {
    expect(deriveMissingEvidence({ workspaceConnected: true, packageStatus: 'completed', packageProgressPct: 100, missingFinancialPeriods: 0, dscr: 1.4, overdueRequestCount: 0, waitingRequestCount: 0, submittedRequestCount: 0, coverLetterStatus: 'approved' })).toEqual([]);
  });
});
