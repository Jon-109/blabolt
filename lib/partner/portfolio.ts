import { isDocumentRequestOverdue, type PartnerDocumentRequestStatus } from '@/lib/partner/document-requests';

export type PortfolioRequestSnapshot = {
  status: PartnerDocumentRequestStatus;
  dueDate: string | null;
};

export type ClientPortfolioInsight = {
  waitingRequestCount: number;
  submittedRequestCount: number;
  overdueRequestCount: number;
  isStale: boolean;
  daysSinceActivity: number | null;
  nextAction: string;
};

export function deriveClientPortfolioInsight(input: {
  requests: PortfolioRequestSnapshot[];
  lastActivityAt: string | null;
  staleAfterDays?: number;
}, now = new Date()): ClientPortfolioInsight {
  const staleAfterDays = input.staleAfterDays ?? 14;
  const waitingRequestCount = input.requests.filter((request) =>
    request.status === 'open' || request.status === 'in_progress' || request.status === 'rejected',
  ).length;
  const submittedRequestCount = input.requests.filter((request) => request.status === 'submitted').length;
  const overdueRequestCount = input.requests.filter((request) => isDocumentRequestOverdue(request, now)).length;

  let daysSinceActivity: number | null = null;
  if (input.lastActivityAt) {
    const lastActivity = new Date(input.lastActivityAt);
    if (Number.isFinite(lastActivity.getTime())) {
      daysSinceActivity = Math.max(0, Math.floor((now.getTime() - lastActivity.getTime()) / (24 * 60 * 60 * 1000)));
    }
  }

  const isStale = daysSinceActivity === null || daysSinceActivity >= staleAfterDays;
  let nextAction = 'No immediate action';
  if (submittedRequestCount > 0) {
    nextAction = `Review ${submittedRequestCount} submitted item${submittedRequestCount === 1 ? '' : 's'}`;
  } else if (overdueRequestCount > 0) {
    nextAction = `Follow up on ${overdueRequestCount} overdue request${overdueRequestCount === 1 ? '' : 's'}`;
  } else if (waitingRequestCount > 0) {
    nextAction = `Waiting on ${waitingRequestCount} requested item${waitingRequestCount === 1 ? '' : 's'}`;
  } else if (isStale) {
    nextAction = 'Re-engage stale file';
  }

  return {
    waitingRequestCount,
    submittedRequestCount,
    overdueRequestCount,
    isStale,
    daysSinceActivity,
    nextAction,
  };
}
