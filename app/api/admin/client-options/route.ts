import { NextRequest, NextResponse } from 'next/server';

import { requireAdminApiIdentity } from '@/lib/server/admin-api-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

export async function GET(req: NextRequest) {
  const adminIdentity = await requireAdminApiIdentity(req);
  if (!adminIdentity.ok) return adminIdentity.response;

  const admin = getSupabaseAdmin();
  const [accountsResult, loanRequestsResult, readinessResult] = await Promise.all([
    admin
      .from('client_accounts')
      .select('id,user_id,email,full_name,business_name,updated_at')
      .order('updated_at', { ascending: false })
      .limit(2000),
    admin
      .from('loan_requests')
      .select('user_id,loan_purpose,loan_amount,updated_at')
      .order('updated_at', { ascending: false })
      .limit(10000),
    admin
      .from('borrower_readiness_profiles')
      .select('user_id,loan_purpose,loan_amount,updated_at')
      .order('updated_at', { ascending: false })
      .limit(5000),
  ]);

  const queryError = accountsResult.error ?? loanRequestsResult.error ?? readinessResult.error;
  if (queryError) {
    return NextResponse.json({ error: queryError.message }, { status: 500 });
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
  const latestLoanRequestByUserId = new Map<string, AnyRow>();
  for (const row of ((loanRequestsResult.data ?? []) as AnyRow[])) {
    const userId = typeof row.user_id === 'string' ? row.user_id : '';
    if (userId && !latestLoanRequestByUserId.has(userId)) latestLoanRequestByUserId.set(userId, row);
  }
  const readinessByUserId = new Map<string, AnyRow>();
  for (const row of ((readinessResult.data ?? []) as AnyRow[])) {
    const userId = typeof row.user_id === 'string' ? row.user_id : '';
    if (userId && !readinessByUserId.has(userId)) readinessByUserId.set(userId, row);
  }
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
      const loanRequest = latestLoanRequestByUserId.get(String(user.id));
      const readiness = readinessByUserId.get(String(user.id));
      const loanPurpose =
        (typeof loanRequest?.loan_purpose === 'string' && loanRequest.loan_purpose) ||
        (typeof readiness?.loan_purpose === 'string' && readiness.loan_purpose) ||
        null;
      const rawLoanAmount = loanRequest?.loan_amount ?? readiness?.loan_amount;
      const loanAmount = typeof rawLoanAmount === 'number'
        ? rawLoanAmount
        : typeof rawLoanAmount === 'string' && Number.isFinite(Number(rawLoanAmount))
          ? Number(rawLoanAmount)
          : null;

      return {
        id: String(user.id),
        fullName,
        businessName,
        email,
        loanPurpose,
        loanAmount,
        label: [businessName || fullName || email, businessName && fullName ? fullName : null].filter(Boolean).join(' · '),
      };
    });

  const linkedEmails = new Set(options.map((option) => option.email));
  for (const row of accountRows) {
    if (row.user_id || !row.id) continue;
    const fullName = String(row.full_name || '');
    const businessName = String(row.business_name || '');
    const email = String(row.email || '');
    if (email && linkedEmails.has(email.toLowerCase())) continue;
    options.push({ id: String(row.id), fullName, businessName, email, loanPurpose: null, loanAmount: null, label: businessName || fullName || email });
  }
  return NextResponse.json({ clients: options.sort((a, b) => a.label.localeCompare(b.label)) });
}
