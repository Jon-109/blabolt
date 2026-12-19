import type { PostgrestError } from '@supabase/supabase-js';

import type { getSupabaseAdmin } from '@/lib/server/supabase-admin';

type AdminClient = ReturnType<typeof getSupabaseAdmin>;

type ClientAccountLookupRow = {
  id?: string;
  user_id?: string | null;
  email?: string | null;
  full_name?: string | null;
  organization_id?: string | null;
  [key: string]: unknown;
};

type ClientAccountLookupResult = {
  data: ClientAccountLookupRow | null;
  error: PostgrestError | null;
};

export async function findClientAccountByIdOrUserId(
  admin: AdminClient,
  accountOrUserId: string,
  selectFields = '*',
): Promise<ClientAccountLookupResult> {
  const byAccountId = await admin
    .from('client_accounts')
    .select(selectFields)
    .eq('id', accountOrUserId)
    .maybeSingle();

  if (byAccountId.data) {
    return byAccountId as ClientAccountLookupResult;
  }

  return await admin
    .from('client_accounts')
    .select(selectFields)
    .eq('user_id', accountOrUserId)
    .maybeSingle() as ClientAccountLookupResult;
}
