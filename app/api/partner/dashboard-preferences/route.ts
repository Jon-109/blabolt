import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { partnerApiErrorResponse, requirePartnerOrganizationMembership, requirePartnerOrganizationWriteAccess } from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

const COLUMN_KEYS = ['client','readiness','exposure','dscr','package','requests','maturity','status','activity'] as const;

const putSchema = z.object({
  organizationId: z.string().uuid(),
  visibleColumns: z.array(z.enum(COLUMN_KEYS)).min(1).max(COLUMN_KEYS.length).optional(),
  sortKey: z.string().trim().max(80).optional(),
  sortDirection: z.enum(['asc','desc']).optional(),
  density: z.enum(['compact','comfortable']).optional(),
  filters: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationMembership(auth.user, organizationId);
    const admin = getSupabaseAdmin();
    const { data } = await admin
      .from('partner_dashboard_preferences')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('user_id', auth.user.id)
      .maybeSingle();
    return NextResponse.json({ preferences: data ?? null });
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
    if (!parsed.success) return NextResponse.json({ error: 'Invalid dashboard preferences' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    const admin = getSupabaseAdmin();
    const row = {
      organization_id: parsed.data.organizationId,
      user_id: auth.user.id,
      visible_columns: parsed.data.visibleColumns ?? ['client','readiness','exposure','dscr','package','requests','maturity','status','activity'],
      sort_key: parsed.data.sortKey ?? 'readiness',
      sort_direction: parsed.data.sortDirection ?? 'asc',
      density: parsed.data.density ?? 'comfortable',
      filters: parsed.data.filters ?? {},
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin
      .from('partner_dashboard_preferences')
      .upsert(row, { onConflict: 'organization_id,user_id' })
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: 'Failed to save dashboard preferences' }, { status: 500 });
    return NextResponse.json({ preferences: data });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
