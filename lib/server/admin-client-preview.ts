import { NextRequest, NextResponse } from 'next/server';

import { requireAdminApiIdentity } from '@/lib/server/admin-api-auth';
import { findClientAccountByIdOrUserId } from '@/lib/server/client-account-lookup';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export type AdminClientPreviewTarget = {
  clientId: string;
  userId: string;
  label: string;
  email: string | null;
  fullName: string;
  businessName: string;
};

export async function resolveAdminClientPreviewTarget(
  req: NextRequest,
  previewClientId: string,
) {
  const result = await resolveAdminWorkspace(req, previewClientId);
  if (!result.ok) return result;
  if (result.pending) {
    return { ok: false as const, response: NextResponse.json({ error: 'Link a borrower account before working on this step.' }, { status: 409 }) };
  }
  return result;
}

export async function resolveDraftOwner(req: NextRequest, actorId: string) {
  const clientId = req.nextUrl.searchParams.get('adminClientId');
  if (clientId === null) return { ok: true as const, userId: actorId, delegated: false };
  const result = await resolveAdminClientPreviewTarget(req, clientId);
  if (!result.ok) return result;
  return { ok: true as const, userId: result.target.userId, delegated: true };
}

export async function resolveAdminWorkspace(req: NextRequest, previewClientId: string): Promise<
  | { ok: true; pending: false; target: AdminClientPreviewTarget }
  | { ok: true; pending: true; account: Record<string, unknown> }
  | { ok: false; response: NextResponse }
> {
  const adminIdentity = await requireAdminApiIdentity(req);
  if (!adminIdentity.ok) return { ok: false, response: adminIdentity.response };

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(previewClientId)) {
    return { ok: false, response: NextResponse.json({ error: 'Invalid preview client id' }, { status: 400 }) };
  }

  const admin = getSupabaseAdmin();
  const accountResult = await findClientAccountByIdOrUserId(
    admin,
    previewClientId,
    'id,user_id,email,full_name,business_name,pending_shared_profile',
  );

  if (accountResult.error) {
    return { ok: false, response: NextResponse.json({ error: accountResult.error.message }, { status: 500 }) };
  }

  const account = accountResult.data;
  if (account && !account.user_id) return { ok: true, pending: true, account };
  const targetUserId = account?.user_id ? String(account.user_id) : previewClientId;

  const { data: authUserData, error: authUserError } = await admin.auth.admin.getUserById(targetUserId);
  if (authUserError || !authUserData.user?.id) {
    return { ok: false, response: NextResponse.json({ error: 'Preview user not found' }, { status: 404 }) };
  }

  const email = String(account?.email ?? authUserData.user.email ?? '').toLowerCase() || null;
  const fullName =
    (typeof account?.full_name === 'string' && account.full_name) ||
    (typeof authUserData.user.user_metadata?.full_name === 'string' && authUserData.user.user_metadata.full_name) ||
    (typeof authUserData.user.user_metadata?.name === 'string' && authUserData.user.user_metadata.name) ||
    '';
  const businessName = typeof account?.business_name === 'string' ? account.business_name : '';
  const label = [businessName || fullName || email || 'Client', businessName && fullName ? fullName : null]
    .filter(Boolean)
    .join(' · ');

  return {
    ok: true,
    pending: false,
    target: {
      fullName,
      businessName,
      clientId: previewClientId,
      userId: targetUserId,
      label,
      email,
    },
  };
}
