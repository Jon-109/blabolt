import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/supabase/helpers/server';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { isAllowedAdminEmail } from '@/lib/server/admin-access';
import { deriveServiceAccess, baseAnonymousAccess, type ServiceAccess } from '@/lib/server/service-access-derive';

export type { ServiceAccess };

async function findClientAccountForUser(
  admin: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  normalizedEmail: string | null,
) {
  const selectFields = 'id,user_id,service_level,access_comprehensive,access_templates,access_packaging,granted_template_types,pending_cash_flow_analysis';
  const byUserId = await admin
    .from('client_accounts')
    .select(selectFields)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (byUserId.data) {
    return byUserId;
  }

  if (!normalizedEmail) {
    return byUserId;
  }

  return admin
    .from('client_accounts')
    .select(selectFields)
    .eq('email', normalizedEmail)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
}

export async function resolveServiceAccessForUser(user: Pick<User, 'id' | 'email'> | null): Promise<ServiceAccess> {
  if (!user?.id) {
    return baseAnonymousAccess();
  }

  const admin = getSupabaseAdmin();
  const normalizedEmail = user.email?.toLowerCase() ?? null;

  const [adminMatch, purchasesResult, clientAccountResult, brokerAgreementResult] = await Promise.all([
    isAllowedAdminEmail(normalizedEmail)
      ? (async () => {
          const byUserId = await admin
            .from('admin_users')
            .select('id')
            .eq('is_active', true)
            .eq('user_id', user.id)
            .limit(1)
            .maybeSingle();
          if (byUserId.data || !normalizedEmail) return byUserId;
          return admin
            .from('admin_users')
            .select('id')
            .eq('is_active', true)
            .eq('email', normalizedEmail)
            .limit(1)
            .maybeSingle();
        })()
      : Promise.resolve({ data: null } as { data: { id: number } | null }),
    admin
      .from('purchases')
      .select('product_type,paid')
      .eq('user_id', user.id)
      .eq('paid', true),
    findClientAccountForUser(admin, user.id, normalizedEmail),
    admin
      .from('broker_fee_agreements')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'signed')
      .limit(1)
      .maybeSingle(),
  ]);

  const purchaseTypes = new Set(
    (purchasesResult.data ?? [])
      .map((row) => String(row.product_type ?? '').trim())
      .filter(Boolean),
  );
  const hasSignedBrokerAgreement = Boolean(brokerAgreementResult.data?.id);
  const isAdmin = Boolean(adminMatch.data?.id);
  const clientAccount = clientAccountResult.data;
  if (clientAccount?.id && !clientAccount.user_id) {
    await admin
      .from('client_accounts')
      .update({ user_id: user.id, updated_at: new Date().toISOString() })
      .eq('id', clientAccount.id);
  }

  const pendingCashFlow = clientAccount?.pending_cash_flow_analysis;
  if (pendingCashFlow && typeof pendingCashFlow === 'object' && !Array.isArray(pendingCashFlow)) {
    const existingDraft = await admin
      .from('cash_flow_analyses')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'inprogress')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!existingDraft.data?.id) {
      const payload = pendingCashFlow as Record<string, unknown>;
      const loanInfo = payload.loanInfo && typeof payload.loanInfo === 'object' ? payload.loanInfo as Record<string, unknown> : {};
      await admin
        .from('cash_flow_analyses')
        .insert({
          user_id: user.id,
          status: payload.status === 'submitted' ? 'submitted' : 'inprogress',
          first_name: loanInfo.firstName ?? null,
          last_name: loanInfo.lastName ?? null,
          business_name: loanInfo.businessName ?? '',
          loan_purpose: loanInfo.loanPurpose ?? null,
          desired_amount: loanInfo.desiredAmount ?? null,
          estimated_payment: loanInfo.estimatedPayment ?? null,
          annualized_loan: loanInfo.annualizedLoan ?? null,
          term: loanInfo.term ?? null,
          interest_rate: loanInfo.interestRate ?? null,
          down_payment: loanInfo.downPayment ?? null,
          down_payment293: loanInfo.downPayment293 ?? null,
          proposed_loan: loanInfo.proposedLoan ?? null,
          financials: payload.financials ?? null,
          debts: payload.debts ?? [],
          dscr: payload.dscr ?? null,
        });
    }
  }
  return deriveServiceAccess({
    purchaseProductTypes: Array.from(purchaseTypes),
    hasSignedBrokerAgreement,
    clientAccount,
    isAdmin,
  });
}

export async function getServiceAccessFromSession(): Promise<ServiceAccess> {
  const supabase = createClient(cookies());
  const { data } = await supabase.auth.getUser();
  return resolveServiceAccessForUser(data.user ?? null);
}

export async function requirePageServiceAccess(
  service: 'loan_packaging' | 'templates' | 'comprehensive',
): Promise<ServiceAccess> {
  const access = await getServiceAccessFromSession();
  const loginRedirect =
    service === 'loan_packaging'
      ? '/login?redirectTo=/loan-packaging'
      : service === 'templates'
        ? '/login?redirectTo=/templates'
        : '/login?redirectTo=/comprehensive-cash-flow-analysis';

  if (!access.isAuthenticated) {
    redirect(loginRedirect);
  }

  const allowed =
    service === 'loan_packaging'
      ? access.canAccessLoanPackaging
      : service === 'templates'
        ? access.canAccessTemplates
        : access.canAccessComprehensive;

  if (!allowed) {
    redirect('/cash-flow-analysis');
  }

  return access;
}
