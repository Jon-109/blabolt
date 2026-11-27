import { describe, expect, it } from 'vitest';
import { deriveClientPortfolioInsight } from '@/lib/partner/portfolio';

const now = new Date('2026-02-15T12:00:00Z');

describe('partner portfolio insight derivation', () => {
  it('prioritizes submitted evidence review over other work', () => {
    const insight = deriveClientPortfolioInsight({
      requests: [
        { status: 'submitted', dueDate: null },
        { status: 'open', dueDate: '2026-02-01' },
      ],
      lastActivityAt: '2026-02-14T12:00:00Z',
    }, now);

    expect(insight.submittedRequestCount).toBe(1);
    expect(insight.overdueRequestCount).toBe(1);
    expect(insight.nextAction).toBe('Review 1 submitted item');
  });

  it('surfaces overdue follow-up when nothing needs review', () => {
    const insight = deriveClientPortfolioInsight({
      requests: [{ status: 'open', dueDate: '2026-02-01' }],
      lastActivityAt: '2026-02-14T12:00:00Z',
    }, now);

    expect(insight.waitingRequestCount).toBe(1);
    expect(insight.nextAction).toBe('Follow up on 1 overdue request');
  });

  it('marks missing or old activity as stale', () => {
    expect(deriveClientPortfolioInsight({ requests: [], lastActivityAt: null }, now).isStale).toBe(true);
    expect(deriveClientPortfolioInsight({ requests: [], lastActivityAt: '2026-02-01T12:00:00Z' }, now).isStale).toBe(true);
    expect(deriveClientPortfolioInsight({ requests: [], lastActivityAt: '2026-02-14T12:00:00Z' }, now).isStale).toBe(false);
  });

  it('uses waiting count for non-overdue outstanding requests', () => {
    const insight = deriveClientPortfolioInsight({
      requests: [
        { status: 'open', dueDate: '2026-03-01' },
        { status: 'rejected', dueDate: null },
      ],
      lastActivityAt: '2026-02-14T12:00:00Z',
    }, now);

    expect(insight.waitingRequestCount).toBe(2);
    expect(insight.nextAction).toBe('Waiting on 2 requested items');
  });
});
