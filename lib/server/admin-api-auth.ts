import { NextRequest, NextResponse } from 'next/server';
import { getAdminIdentityOrNull, isAllowedAdminEmail } from '@/lib/server/admin-access';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';

export type AdminApiIdentity = {
  id: string;
  email: string;
};

export async function requireAdminApiIdentity(req: NextRequest): Promise<
  | { ok: true; identity: AdminApiIdentity }
  | { ok: false; response: NextResponse }
> {
  const cookieIdentity = await getAdminIdentityOrNull();
  if (cookieIdentity) {
    return { ok: true, identity: cookieIdentity };
  }

  const apiUser = await requireApiUser(req);
  if (isApiUserFailure(apiUser)) {
    return { ok: false, response: apiUser.response };
  }

  const email = apiUser.user.email?.toLowerCase() ?? '';
  if (!isAllowedAdminEmail(email)) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const admin = getSupabaseAdmin();
  const byUserId = await admin
    .from('admin_users')
    .select('id')
    .eq('is_active', true)
    .eq('user_id', apiUser.user.id)
    .limit(1)
    .maybeSingle();
  const { data } = byUserId.data
    ? byUserId
    : await admin
        .from('admin_users')
        .select('id')
        .eq('is_active', true)
        .eq('email', email)
        .limit(1)
        .maybeSingle();

  if (!data?.id) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  return {
    ok: true,
    identity: {
      id: apiUser.user.id,
      email,
    },
  };
}
