import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import {
  getOrganizationClient,
  listClientFinancialPeriods,
  partnerApiErrorResponse,
  requirePartnerOrganizationWriteAccess,
} from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

const schema = z.object({
  organizationId: z.string().uuid(),
  periodKind: z.enum(['annual', 'ytd']),
  periodYear: z.number().int().min(1900).max(2200),
  action: z.enum(['approve', 'reject', 'needs_review']),
  reviewNotes: z.string().trim().max(2000).optional(),
});

type Context = { params: Promise<{ clientId: string }> };

export async function POST(req: NextRequest, context: Context) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid extraction review request' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    await getOrganizationClient(clientId, parsed.data.organizationId);

    const reviewStatus = parsed.data.action === 'approve' ? 'approved' : parsed.data.action === 'reject' ? 'rejected' : 'needs_review';
    const nowIso = new Date().toISOString();
    const admin = getSupabaseAdmin();
    const { data: updated, error } = await admin
      .from('partner_client_financial_periods')
      .update({
        review_status: reviewStatus,
        reviewed_by: auth.user.id,
        reviewed_at: nowIso,
        review_notes: parsed.data.reviewNotes ?? null,
        ...(parsed.data.action === 'approve' ? { extraction_consistency: {} } : {}),
        updated_at: nowIso,
      })
      .eq('organization_id', parsed.data.organizationId)
      .eq('client_account_id', clientId)
      .eq('period_kind', parsed.data.periodKind)
      .eq('period_year', parsed.data.periodYear)
      .eq('source', 'ai_extraction')
      .select('id')
      .maybeSingle();

    if (error) return NextResponse.json({ error: 'Failed to update extraction review status' }, { status: 500 });
    if (!updated) return NextResponse.json({ error: 'AI-extracted financial period not found' }, { status: 404 });

    if (parsed.data.action === 'approve') {
      await admin
        .from('partner_ai_insights')
        .update({ status: 'resolved', updated_at: nowIso })
        .eq('organization_id', parsed.data.organizationId)
        .eq('client_account_id', clientId)
        .eq('status', 'active')
        .like('dedupe_key', `financial-extraction:${parsed.data.periodKind}:${parsed.data.periodYear}:%`);
    }

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: `ai_extraction_${parsed.data.action}`,
      entityType: 'client_financial_period',
      entityId: String(updated.id),
      clientAccountId: clientId,
      metadata: {
        periodKind: parsed.data.periodKind,
        periodYear: parsed.data.periodYear,
        reviewStatus,
      },
    });

    return NextResponse.json({ periods: await listClientFinancialPeriods(parsed.data.organizationId, clientId) });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
