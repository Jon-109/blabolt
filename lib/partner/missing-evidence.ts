export type EvidenceGapSeverity = 'urgent' | 'warning' | 'info';
export type EvidenceGap = { id: string; severity: EvidenceGapSeverity; title: string; recommendation: string };

const severityRank: Record<EvidenceGapSeverity, number> = { urgent: 0, warning: 1, info: 2 };

export function prioritizeMissingEvidence(gaps: EvidenceGap[]): EvidenceGap[] {
  return [...gaps].sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
}

export function deriveMissingEvidence(input: {
  workspaceConnected: boolean;
  packagingEnabled?: boolean;
  coverLetterEnabled?: boolean;
  packageStatus?: string | null;
  packageProgressPct?: number | null;
  nextRequirementName?: string | null;
  missingFinancialPeriods: number;
  cashFlowRequired?: boolean;
  dscr?: number | null;
  overdueRequestCount: number;
  waitingRequestCount: number;
  submittedRequestCount: number;
  coverLetterStatus?: string | null;
}): EvidenceGap[] {
  const gaps: EvidenceGap[] = [];
  const add = (id: string, severity: EvidenceGapSeverity, title: string, recommendation: string) => gaps.push({ id, severity, title, recommendation });
  if (!input.workspaceConnected) add('workspace-disconnected', 'urgent', 'Borrower workspace is not connected', 'Confirm invitation acceptance before expecting borrower-driven evidence collection.');
  if (input.packagingEnabled !== false) {
    if (!input.packageStatus) add('package-not-started', 'warning', 'Loan package has not been started', 'Have the borrower begin the packaging workflow or create the initial request.');
    else if ((input.packageProgressPct ?? 0) < 100) add('package-incomplete', 'warning', `Loan package is ${Math.round(input.packageProgressPct ?? 0)}% complete`, input.nextRequirementName ? `Next required evidence: ${input.nextRequirementName}.` : 'Review the remaining required package items.');
  }
  if (input.missingFinancialPeriods > 0) add('financial-periods-missing', 'warning', `${input.missingFinancialPeriods} configured financial period${input.missingFinancialPeriods === 1 ? ' is' : 's are'} missing`, 'Collect or manually enter the missing annual/YTD structured financial data.');
  if (input.cashFlowRequired !== false && input.dscr == null) add('dscr-missing', 'warning', 'No current DSCR evidence is available', 'Complete or sync a cash-flow analysis before lender review.');
  if (input.overdueRequestCount > 0) add('overdue-requests', 'urgent', `${input.overdueRequestCount} evidence request${input.overdueRequestCount === 1 ? ' is' : 's are'} overdue`, 'Send a targeted borrower reminder or reset expectations and due dates.');
  if (input.waitingRequestCount > 0) add('waiting-on-borrower', 'info', `${input.waitingRequestCount} evidence request${input.waitingRequestCount === 1 ? ' is' : 's are'} waiting on the borrower`, 'Confirm the borrower knows exactly which files or explanations are needed.');
  if (input.submittedRequestCount > 0) add('review-backlog', 'warning', `${input.submittedRequestCount} submitted item${input.submittedRequestCount === 1 ? ' is' : 's are'} awaiting partner review`, 'Review submitted evidence so the borrower is not blocked by partner backlog.');
  if (input.coverLetterEnabled !== false && input.packageStatus && input.coverLetterStatus !== 'approved') add('cover-letter-unapproved', 'info', 'Cover letter is not approved', input.coverLetterStatus === 'in_review' ? 'Complete the partner review decision.' : 'Generate, review, and approve the lender narrative before packaging.');
  return prioritizeMissingEvidence(gaps);
}
