import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { partnerApiErrorResponse, requirePartnerOrganizationMembership, requirePartnerOrganizationWriteAccess } from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

const putSchema = z.object({
  organizationId: z.string().uuid(),
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  documentSubmitted: z.boolean().optional(),
  requestOverdue: z.boolean().optional(),
  evidenceReviewed: z.boolean().optional(),
  clientActivity: z.boolean().optional(),
  loanMaturity: z.boolean().optional(),
  aiInsights: z.boolean().optional(),
  weeklyDigest: z.boolean().optional(),
});

const defaults = {
  in_app_enabled: true,
  email_enabled: false,
  document_submitted: true,
  request_overdue: true,
  evidence_reviewed: true,
  client_activity: true,
  loan_maturity: true,
  ai_insights: true,
  weekly_digest: false,
};

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationMembership(auth.user, organizationId);
    const admin = getSupabaseAdmin();
    const { data } = await admin
      .from('partner_notification_preferences')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('user_id', auth.user.id)
      .maybeSingle();
    return NextResponse.json({ preferences: data ?? { ...defaults, organization_id: organizationId, user_id: auth.user.id } });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const parsed = putSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid notification preferences' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    const row = {
      organization_id: parsed.data.organizationId,
      user_id: auth.user.id,
      in_app_enabled: parsed.data.inAppEnabled ?? defaults.in_app_enabled,
      email_enabled: parsed.data.emailEnabled ?? defaults.email_enabled,
      document_submitted: parsed.data.documentSubmitted ?? defaults.document_submitted,
      request_overdue: parsed.data.requestOverdue ?? defaults.request_overdue,
      evidence_reviewed: parsed.data.evidenceReviewed ?? defaults.evidence_reviewed,
      client_activity: parsed.data.clientActivity ?? defaults.client_activity,
      loan_maturity: parsed.data.loanMaturity ?? defaults.loan_maturity,
      ai_insights: parsed.data.aiInsights ?? defaults.ai_insights,
      weekly_digest: parsed.data.weeklyDigest ?? defaults.weekly_digest,
      updated_at: new Date().toISOString(),
    };
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('partner_notification_preferences')
      .upsert(row, { onConflict: 'organization_id,user_id' })
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: 'Failed to save notification preferences' }, { status: 500 });
    return NextResponse.json({ preferences: data });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
