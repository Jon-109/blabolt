import type { getSupabaseAdmin } from '@/lib/server/supabase-admin';

type AdminClient = ReturnType<typeof getSupabaseAdmin>;
type ClientAccountLookupResult = {
  data: any;
  error: any;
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
