import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { partnerApiErrorResponse, requirePartnerOrganizationMembership } from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

const patchSchema = z.object({
  organizationId: z.string().uuid(),
  notificationIds: z.array(z.string().uuid()).min(1).max(100).optional(),
  markAllRead: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationMembership(auth.user, organizationId);
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('partner_notifications')
      .select('*')
      .eq('organization_id', organizationId)
      .or(`user_id.is.null,user_id.eq.${auth.user.id}`)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return NextResponse.json({ error: 'Failed to load notifications' }, { status: 500 });
    return NextResponse.json({ notifications: data ?? [] });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid notification update' }, { status: 400 });
    await requirePartnerOrganizationMembership(auth.user, parsed.data.organizationId);
    const admin = getSupabaseAdmin();
    let query = admin
      .from('partner_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('organization_id', parsed.data.organizationId)
      .is('read_at', null)
      .or(`user_id.is.null,user_id.eq.${auth.user.id}`);
    if (!parsed.data.markAllRead && parsed.data.notificationIds) {
      query = query.in('id', parsed.data.notificationIds);
    }
    const { error } = await query;
    if (error) return NextResponse.json({ error: 'Failed to mark notifications read' }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
