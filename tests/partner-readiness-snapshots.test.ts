import { describe, expect, it } from 'vitest';
import { buildReadinessSnapshotRows } from '@/lib/server/partner-readiness-snapshots';
import type { PartnerClientSummary } from '@/lib/server/partner-clients';

function client(overrides: Partial<PartnerClientSummary>): PartnerClientSummary {
  return {
    clientAccountId: 'client-1',
    userId: 'user-1',
    email: 'client@example.com',
    fullName: 'Client',
    businessName: 'Business',
    serviceLevel: 'loan_packaging',
    hasSignedUp: true,
    invitationPending: false,
    workspaceConnected: true,
    dscr: 1.3,
    packageStatus: 'in_progress',
    packageProgressPct: 80,
    lastActivityAt: '2026-11-27T12:00:00Z',
    waitingRequestCount: 0,
    submittedRequestCount: 0,
    overdueRequestCount: 0,
    isStale: false,
    nextAction: 'No immediate action',
    missingEvidenceCount: 1,
    missingEvidenceUrgentCount: 0,
    missingEvidenceTop: 'Cover letter is not approved',
    consistencyIssueCount: 2,
    consistencyUrgentCount: 1,
    consistencyTop: 'Cash-flow analysis and loan request amounts differ',
    readiness: {
      score: 72,
      band: 'nearly_ready',
      label: 'Nearly ready',
      componentScores: { evidenceCompleteness: 32, financialCoverage: 20, workflowHealth: 10, engagement: 10 },
      componentMaxScores: { evidenceCompleteness: 40, financialCoverage: 25, workflowHealth: 20, engagement: 15 },
      blockers: ['Cover letter is not approved'],
      strengths: ['Configured financial periods are complete'],
    },
    ...overrides,
  };
}

describe('readiness snapshot rows', () => {
  it('captures score, explainability, missing evidence, and consistency signals without borrower PII', () => {
    const rows = buildReadinessSnapshotRows({
      organizationId: 'org-1',
      clients: [client({ clientAccountId: 'client-1' })],
      snapshotDate: '2026-11-27',
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      organization_id: 'org-1',
      client_account_id: 'client-1',
      snapshot_date: '2026-11-27',
      source: 'daily_cron',
      score: 72,
      band: 'nearly_ready',
      missing_evidence_count: 1,
      missing_evidence_urgent_count: 0,
      consistency_issue_count: 2,
      consistency_urgent_count: 1,
    });
    expect(rows[0]).not.toHaveProperty('email');
    expect(rows[0]?.component_scores).toMatchObject({ evidenceCompleteness: 32 });
    expect(rows[0]?.blockers).toEqual(['Cover letter is not approved']);
  });
});
