import { NextRequest, NextResponse } from 'next/server';

import { requireAdminApiIdentity } from '@/lib/server/admin-api-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

export async function GET(req: NextRequest) {
  const adminIdentity = await requireAdminApiIdentity(req);
  if (!adminIdentity.ok) return adminIdentity.response;

  const admin = getSupabaseAdmin();
  const accountsResult = await admin
    .from('client_accounts')
    .select('id,user_id,email,full_name,business_name,updated_at')
    .order('updated_at', { ascending: false })
    .limit(2000);

  if (accountsResult.error) {
    return NextResponse.json({ error: accountsResult.error.message }, { status: 500 });
  }

  const authUsers: Array<{
    id?: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
  }> = [];
  const perPage = 1000;
  for (let page = 1; page <= 10; page += 1) {
    const usersResult = await admin.auth.admin.listUsers({ page, perPage });
    if (usersResult.error) {
      return NextResponse.json({ error: usersResult.error.message }, { status: 500 });
    }
    const pageUsers = usersResult.data?.users ?? [];
    authUsers.push(...pageUsers);
    if (pageUsers.length < perPage) break;
  }

  const accountRows = (accountsResult.data ?? []) as AnyRow[];
  const accountByUserId = new Map(
    accountRows
      .filter((row) => typeof row.user_id === 'string' && row.user_id)
      .map((row) => [String(row.user_id), row]),
  );
  const accountByEmail = new Map(
    accountRows
      .filter((row) => typeof row.email === 'string')
      .map((row) => [String(row.email).toLowerCase(), row]),
  );

  const options = authUsers
    .filter((user) => Boolean(user.id && user.email))
    .map((user) => {
      const email = String(user.email).toLowerCase();
      const account = accountByUserId.get(String(user.id)) ?? accountByEmail.get(email);
      const fullName =
        (typeof account?.full_name === 'string' && account.full_name) ||
        (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
        (typeof user.user_metadata?.name === 'string' && user.user_metadata.name) ||
        '';
      const businessName = typeof account?.business_name === 'string' ? account.business_name : '';

      return {
        id: String(user.id),
        fullName,
        businessName,
        email,
        label: [businessName || fullName || email, businessName && fullName ? fullName : null].filter(Boolean).join(' · '),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));

  return NextResponse.json({ clients: options });
}
