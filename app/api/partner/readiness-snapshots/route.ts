import { NextRequest, NextResponse } from 'next/server';
import { captureReadinessSnapshotsForOrganization } from '@/lib/server/partner-readiness-snapshots';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.PARTNER_SNAPSHOT_CRON_SECRET ?? process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get('authorization') === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('organizations')
    .select('id')
    .eq('status', 'active')
    .order('created_at', { ascending: true })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: 'Failed to load active organizations' }, { status: 500 });
  }

  const results: Array<{ organizationId: string; clientCount: number; upsertedCount: number; error?: string }> = [];
  const organizationIds = ((data ?? []) as AnyRow[]).map((row) => String(row.id ?? '')).filter(Boolean);
  for (let index = 0; index < organizationIds.length; index += 5) {
    const batch = organizationIds.slice(index, index + 5);
    const batchResults = await Promise.all(batch.map(async (organizationId) => {
      try {
        const result = await captureReadinessSnapshotsForOrganization(organizationId);
        return { organizationId, ...result };
      } catch (snapshotError) {
        return {
          organizationId,
          clientCount: 0,
          upsertedCount: 0,
          error: snapshotError instanceof Error ? snapshotError.message : 'Snapshot capture failed',
        };
      }
    }));
    results.push(...batchResults);
  }

  return NextResponse.json({
    organizationsScanned: results.length,
    snapshotsUpserted: results.reduce((sum, result) => sum + result.upsertedCount, 0),
    failures: results.filter((result) => result.error).length,
    results,
  });
}
