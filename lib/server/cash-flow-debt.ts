import { createHash } from 'node:crypto';

export function debtScheduleVersion(analysis: Record<string, unknown> | null) {
  if (!analysis?.id || !analysis.debts) return null;
  const debts = analysis.debts as { entries?: unknown[]; reportGenerated?: boolean };
  const entries = Array.isArray(debts) ? debts : debts.entries;
  const generated = debts.reportGenerated === true || (debts.reportGenerated == null && analysis.status === 'submitted');
  if (!Array.isArray(entries) || !generated) return null;

  // Autosaves change updated_at even if the report's debt schedule is unchanged.
  return createHash('sha256')
    .update(JSON.stringify([analysis.id, analysis.business_name, entries]))
    .digest('hex');
}
