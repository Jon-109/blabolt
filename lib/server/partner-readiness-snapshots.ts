import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { listPartnerClients, type PartnerClientSummary } from '@/lib/server/partner-clients';

export type ReadinessSnapshotSource = 'daily_cron' | 'workspace_view' | 'manual';

export function buildReadinessSnapshotRows(input: {
  organizationId: string;
  clients: PartnerClientSummary[];
  snapshotDate: string;
  source?: ReadinessSnapshotSource;
}) {
  const source = input.source ?? 'daily_cron';
  return input.clients.map((client) => ({
    organization_id: input.organizationId,
    client_account_id: client.clientAccountId,
    snapshot_date: input.snapshotDate,
    source,
    score: client.readiness.score,
    band: client.readiness.band,
    component_scores: client.readiness.componentScores,
    blockers: client.readiness.blockers,
    strengths: client.readiness.strengths,
    missing_evidence_count: client.missingEvidenceCount,
    missing_evidence_urgent_count: client.missingEvidenceUrgentCount,
    consistency_issue_count: client.consistencyIssueCount,
    consistency_urgent_count: client.consistencyUrgentCount,
  }));
}

export async function captureReadinessSnapshotsForOrganization(
  organizationId: string,
  options: { snapshotDate?: string; source?: ReadinessSnapshotSource } = {},
) {
  const clients = await listPartnerClients(organizationId);
  const rows = buildReadinessSnapshotRows({
    organizationId,
    clients,
    snapshotDate: options.snapshotDate ?? new Date().toISOString().slice(0, 10),
    source: options.source ?? 'daily_cron',
  });
  if (!rows.length) return { clientCount: 0, upsertedCount: 0 };

  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from('partner_client_readiness_snapshots')
    .upsert(rows, { onConflict: 'organization_id,client_account_id,snapshot_date,source' });
  if (error) throw new Error(`Failed to capture readiness snapshots: ${error.message}`);
  return { clientCount: clients.length, upsertedCount: rows.length };
}
