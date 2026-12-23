import { describe, expect, it } from 'vitest';
import { debtScheduleVersion } from '@/lib/server/cash-flow-debt';

describe('debt schedule attachment', () => {
  const report = { id: 'bank', debts: { reportGenerated: true, entries: [] } };

  it('accepts completed zero-debt reports but not estimates or reopened drafts', () => {
    expect(debtScheduleVersion(report)).toBeTruthy();
    expect(debtScheduleVersion({ id: 'quick', debts: { monthlyDebtService: 800 } })).toBeNull();
    expect(debtScheduleVersion({ id: 'bank', debts: { entries: [] } })).toBeNull();
    expect(debtScheduleVersion({ id: 'bank', status: 'submitted', debts: { reportGenerated: false, entries: [] } })).toBeNull();
  });

  it('refreshes the attachment for new debt data, not incidental account saves', () => {
    const version = debtScheduleVersion(report);
    expect(debtScheduleVersion({ ...report, updated_at: '2026-01-01' })).toEqual(version);
    expect(debtScheduleVersion({ ...report, debts: { ...report.debts, entries: [{ monthlyPayment: 500 }] } })).not.toEqual(version);
  });
});
