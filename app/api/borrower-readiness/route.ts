import { NextRequest, NextResponse } from 'next/server';
import { readinessSchema, upsertReadinessProfile } from '@/lib/server/readiness-profile';
import {
  calculateBorrowerReadiness,
  calculateYearsInBusinessFromStartDate,
  type BorrowerReadinessInput,
} from '@/lib/borrower-readiness';
import { normalizeDscrSnapshot } from '@/lib/admin/client-dashboard';
import { normalizeFinancialsPayload, selectPreferredCashFlowAnalysis, selectValidatedEbitda } from '@/lib/financial/calculations';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getPendingSharedProfileSnapshot } from '@/lib/server/client-account-sync';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { resolveAdminWorkspace } from '@/lib/server/admin-client-preview';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const normalized = Number(value.replace(/[$,\s]/g, ''));
    return Number.isFinite(normalized) ? normalized : null;
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function inputFromRow(row: AnyRow | null): BorrowerReadinessInput {
  const stored = row?.readiness_inputs && typeof row.readiness_inputs === 'object'
    ? row.readiness_inputs as BorrowerReadinessInput
    : {};
  const creditScore = asNumber(row?.credit_score) ?? stored.creditScore ?? null;
  const businessStartDate = typeof row?.business_start_date === 'string'
    ? row.business_start_date.slice(0, 7)
    : stored.businessStartDate ?? null;

  return {
    ...stored,
    firstName: asString(row?.first_name) ?? stored.firstName ?? null,
    businessName: asString(row?.business_name) ?? stored.businessName ?? null,
    loanPurpose: asString(row?.loan_purpose) ?? stored.loanPurpose ?? null,
    loanAmount: asNumber(row?.loan_amount) ?? stored.loanAmount ?? null,
    monthlyNetIncome: asNumber(row?.monthly_net_income) ?? stored.monthlyNetIncome ?? null,
    currentMonthlyDebtService: asNumber(row?.current_monthly_debt_service) ?? stored.currentMonthlyDebtService ?? null,
    creditScore,
    creditScoreKnown: typeof row?.credit_score_known === 'boolean'
      ? row.credit_score_known
      : stored.creditScoreKnown ?? creditScore != null,
    yearsInBusiness: calculateYearsInBusinessFromStartDate(businessStartDate) ?? asNumber(row?.years_in_business) ?? stored.yearsInBusiness ?? null,
    businessStartDate,
    sbaInterest: (asString(row?.sba_interest) as BorrowerReadinessInput['sbaInterest']) ?? stored.sbaInterest ?? null,
    validatedDscr: asNumber(row?.validated_dscr) ?? stored.validatedDscr ?? null,
    skipped: Boolean(row?.skipped ?? stored.skipped),
  };
}

function mapProfileRow(row: AnyRow | null) {
  if (!row) return null;
  return {
    id: String(row.id),
    firstName: asString(row.first_name),
    businessName: asString(row.business_name),
    loanPurpose: asString(row.loan_purpose),
    loanAmount: asNumber(row.loan_amount),
    monthlyNetIncome: asNumber(row.monthly_net_income),
    currentMonthlyDebtService: asNumber(row.current_monthly_debt_service),
    creditScore: asNumber(row.credit_score),
    creditScoreKnown: typeof row.credit_score_known === 'boolean' ? row.credit_score_known : true,
    yearsInBusiness: asNumber(row.years_in_business),
    sbaInterest: asString(row.sba_interest),
    estimatedMonthlyPayment: asNumber(row.estimated_monthly_payment),
    totalMonthlyDebtService: asNumber(row.total_monthly_debt_service),
    dscr: asNumber(row.dscr),
    validatedDscr: asNumber(row.validated_dscr),
    readinessScore: asNumber(row.readiness_score) ?? 0,
    readinessBand: asString(row.readiness_band) ?? 'incomplete',
    recommendedAction: asString(row.recommended_action) ?? 'validate_cash_flow',
    input: inputFromRow(row),
    result: row.readiness_result && typeof row.readiness_result === 'object' ? row.readiness_result : null,
    skipped: Boolean(row.skipped),
    updatedAt: asString(row.updated_at),
    createdAt: asString(row.created_at),
  };
}

async function syncLatestValidatedAnalysis(userId: string, row: AnyRow | null) {
  const admin = getSupabaseAdmin();
  const { data: analysisRows } = await admin
    .from('cash_flow_analyses')
    .select('id,business_name,loan_purpose,desired_amount,financials,dscr,status,debts,updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(8);

  const latestAnalysis = selectPreferredCashFlowAnalysis((analysisRows as AnyRow[] | null) ?? []);
  if (!latestAnalysis?.id) return row;

  const storedDebts = latestAnalysis.debts;
  const reportFlag = storedDebts && typeof storedDebts === 'object' && !Array.isArray(storedDebts)
    ? (storedDebts as { reportGenerated?: boolean }).reportGenerated : undefined;
  const reportGenerated = reportFlag ?? latestAnalysis.status === 'submitted';
  if (!reportGenerated) return row;

  const validatedDscr = normalizeDscrSnapshot(latestAnalysis.dscr ?? null).currentValue;
  if (validatedDscr == null) return row;

  const financials = normalizeFinancialsPayload(latestAnalysis.financials);
  const validatedEbitda = selectValidatedEbitda(financials);

  if (row) {
    const analysisUpdatedAt = Date.parse(String(latestAnalysis.updated_at ?? ''));
    const profileUpdatedAt = Date.parse(String(row.updated_at ?? ''));
    const existingValidated = asNumber(row.validated_dscr);
    const analysisIsNewer = Number.isFinite(analysisUpdatedAt) && Number.isFinite(profileUpdatedAt)
      ? analysisUpdatedAt > profileUpdatedAt
      : true;

    const existingInput = inputFromRow(row);
    const existingEbitda = existingInput.validatedEbitda ?? null;
    const nextEbitda = validatedEbitda ?? existingEbitda;
    const dscrMatches = existingValidated != null && Math.abs(existingValidated - validatedDscr) < 0.005;
    const ebitdaMatches = existingEbitda === nextEbitda;

    if (dscrMatches && ebitdaMatches) {
      return row;
    }
    if (!analysisIsNewer && !dscrMatches) {
      return row;
    }
  }

  const existingInput = inputFromRow(row);
  const input: BorrowerReadinessInput = {
    ...existingInput,
    businessName: existingInput.businessName ?? asString(latestAnalysis.business_name),
    loanPurpose: existingInput.loanPurpose ?? asString(latestAnalysis.loan_purpose),
    loanAmount: existingInput.loanAmount ?? asNumber(latestAnalysis.desired_amount),
    validatedDscr,
    validatedEbitda: validatedEbitda ?? existingInput.validatedEbitda ?? null,
  };

  return await upsertReadinessProfile(userId, input);
}

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const previewClientId = req.nextUrl.searchParams.get('adminClientId');
  let borrowerUserId = auth.user.id;
  let defaults: BorrowerReadinessInput = { fullName: asString(auth.user.user_metadata?.full_name) };
  if (previewClientId !== null) {
    const previewTarget = await resolveAdminWorkspace(req, previewClientId);
    if (!previewTarget.ok) return previewTarget.response;
    if (previewTarget.pending) {
      const account = previewTarget.account;
      const shared = getPendingSharedProfileSnapshot(account);
      const staged = readinessSchema.safeParse((account.pending_shared_profile as AnyRow | null)?.readiness);
      const input = staged.success ? staged.data : {
        fullName: String(shared.personalName || account.full_name || ''),
        businessName: String(shared.businessName || account.business_name || ''),
        loanPurpose: shared.loanPurpose,
        loanAmount: shared.loanAmount,
        yearsInBusiness: shared.yearsInBusiness,
      };
      return NextResponse.json({ profile: { input, result: calculateBorrowerReadiness(input) } });
    }
    defaults = { fullName: previewTarget.target.fullName, businessName: previewTarget.target.businessName };
    borrowerUserId = previewTarget.target.userId;
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('borrower_readiness_profiles')
    .select('*')
    .eq('user_id', borrowerUserId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const synced = previewClientId
    ? ((data as AnyRow | null) ?? null)
    : await syncLatestValidatedAnalysis(borrowerUserId, (data as AnyRow | null) ?? null);
  const profile = mapProfileRow(synced);
  if (profile && !profile.input.fullName && defaults.fullName) profile.input.fullName = defaults.fullName;
  return NextResponse.json({ profile, defaults });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const clientId = req.nextUrl.searchParams.get('adminClientId');
  const scope = clientId === null ? null : await resolveAdminWorkspace(req, clientId);
  if (scope && !scope.ok) return scope.response;

  const parsed = readinessSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid readiness profile', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    if (scope?.pending) {
      const input = parsed.data;
      const { error } = await getSupabaseAdmin().from('client_accounts')
        .update({
          pending_shared_profile: { ...(scope.account.pending_shared_profile as AnyRow), readiness: input },
          updated_at: new Date().toISOString(),
        })
        .eq('id', String(scope.account.id)).is('user_id', null).select('id').single();
      if (error) throw new Error('Could not stage these details. Refresh the client workspace and try again.');
      return NextResponse.json({ profile: { input, result: calculateBorrowerReadiness(input) } });
    }
    const row = await upsertReadinessProfile(scope ? scope.target.userId : auth.user.id, parsed.data);
    return NextResponse.json({ profile: mapProfileRow(row) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save readiness profile' },
      { status: 500 },
    );
  }
}
