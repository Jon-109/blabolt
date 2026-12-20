import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  calculateBorrowerReadiness,
  calculateYearsInBusinessFromStartDate,
  type BorrowerReadinessInput,
} from '@/lib/borrower-readiness';
import { normalizeDscrSnapshot } from '@/lib/admin/client-dashboard';
import { normalizeFinancialsPayload, selectPreferredCashFlowAnalysis, selectValidatedEbitda } from '@/lib/financial/calculations';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { upsertSharedProfileAndSync } from '@/lib/server/shared-profile';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { resolveAdminClientPreviewTarget } from '@/lib/server/admin-client-preview';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const nullableDscr = z.number().finite().min(-1000).max(1000).nullable().optional();
const readinessSchema = z.object({
  firstName: z.string().trim().max(100).nullable().optional(),
  businessName: z.string().trim().max(200).nullable().optional(),
  loanPurpose: z.string().trim().max(160).nullable().optional(),
  loanAmount: z.number().finite().min(0).max(10_000_000).nullable().optional(),
  monthlyNetIncome: z.number().finite().min(-10_000_000).max(10_000_000).nullable().optional(),
  currentMonthlyDebtService: z.number().finite().min(0).max(10_000_000).nullable().optional(),
  currentMonthlyDebtBreakdown: z.object({
    realEstateDebt: z.number().finite().min(0).max(10_000_000).nullable().optional(),
    creditCards: z.number().finite().min(0).max(10_000_000).nullable().optional(),
    vehicleEquipment: z.number().finite().min(0).max(10_000_000).nullable().optional(),
    linesOfCredit: z.number().finite().min(0).max(10_000_000).nullable().optional(),
    otherDebt: z.number().finite().min(0).max(10_000_000).nullable().optional(),
  }).nullable().optional(),
  creditScore: z.number().int().min(300).max(850).nullable().optional(),
  creditScoreKnown: z.boolean().optional(),
  yearsInBusiness: z.number().finite().min(0).max(200).nullable().optional(),
  businessStartDate: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable().optional(),
  sbaInterest: z.enum(['yes', 'no', 'not_sure']).nullable().optional(),
  termMonths: z.number().int().min(1).max(600).nullable().optional(),
  interestRatePct: z.number().finite().min(0).max(100).nullable().optional(),
  downPaymentPct: z.number().finite().min(0).max(95).nullable().optional(),
  validatedDscr: nullableDscr,
  validatedEbitda: z.number().finite().min(-999_999_999).max(999_999_999).nullable().optional(),
  skipped: z.boolean().optional(),
}).superRefine((input, context) => {
  if (!input.businessStartDate) return;
  const [year = 0, month = 0] = input.businessStartDate.split('-').map(Number);
  const now = new Date();
  const startMonthNumber = year * 12 + month - 1;
  const currentMonthNumber = now.getFullYear() * 12 + now.getMonth();
  if (year < 1800 || startMonthNumber > currentMonthNumber) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['businessStartDate'],
      message: 'Business start date must be a valid past or current month.',
    });
  }
});

function dscrForStorage(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.min(Math.max(value, -999999.9999), 999999.9999);
}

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

async function upsertReadinessProfile(userId: string, input: BorrowerReadinessInput) {
  const admin = getSupabaseAdmin();
  const creditScoreKnown = typeof input.creditScoreKnown === 'boolean'
    ? input.creditScoreKnown
    : input.creditScore != null;
  const normalizedInput: BorrowerReadinessInput = {
    ...input,
    creditScoreKnown,
    yearsInBusiness: calculateYearsInBusinessFromStartDate(input.businessStartDate) ?? input.yearsInBusiness ?? null,
  };
  const result = calculateBorrowerReadiness(normalizedInput);
  const nowIso = new Date().toISOString();
  const row = {
    user_id: userId,
    first_name: normalizedInput.firstName?.trim() || null,
    business_name: normalizedInput.businessName?.trim() || null,
    loan_purpose: normalizedInput.loanPurpose?.trim() || null,
    loan_amount: normalizedInput.loanAmount ?? null,
    monthly_net_income: normalizedInput.monthlyNetIncome ?? null,
    current_monthly_debt_service: normalizedInput.currentMonthlyDebtService ?? null,
    credit_score: normalizedInput.creditScoreKnown === false ? null : normalizedInput.creditScore ?? null,
    credit_score_known: normalizedInput.creditScoreKnown !== false,
    years_in_business: normalizedInput.yearsInBusiness ?? null,
    business_start_date: normalizedInput.businessStartDate ? `${normalizedInput.businessStartDate}-01` : null,
    sba_interest: normalizedInput.sbaInterest ?? null,
    estimated_monthly_payment: result.estimatedMonthlyPayment,
    total_monthly_debt_service: result.totalMonthlyDebtService,
    dscr: dscrForStorage(result.dscr),
    validated_dscr: dscrForStorage(normalizedInput.validatedDscr ?? null),
    readiness_score: result.score,
    readiness_band: result.band,
    recommended_action: result.recommendedAction,
    readiness_inputs: normalizedInput,
    readiness_result: result,
    skipped: Boolean(normalizedInput.skipped),
    updated_at: nowIso,
  };

  const { data, error } = await admin
    .from('borrower_readiness_profiles')
    .upsert(row, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  await upsertSharedProfileAndSync(admin, userId, {
    personalName: normalizedInput.firstName ?? undefined,
    businessName: normalizedInput.businessName ?? undefined,
    businessLegalName: normalizedInput.businessName ?? undefined,
    loanPurpose: normalizedInput.loanPurpose ?? undefined,
    loanAmount: normalizedInput.loanAmount ?? undefined,
    yearsInBusiness: normalizedInput.yearsInBusiness ?? undefined,
  });

  const loanRequestUpdate: Record<string, unknown> = {};
  if (normalizedInput.businessName?.trim()) loanRequestUpdate.business_name = normalizedInput.businessName.trim();
  if (normalizedInput.loanPurpose?.trim()) loanRequestUpdate.loan_purpose = normalizedInput.loanPurpose.trim();
  if (normalizedInput.loanAmount != null) loanRequestUpdate.loan_amount = normalizedInput.loanAmount;
  if (normalizedInput.yearsInBusiness != null) loanRequestUpdate.years_in_business = normalizedInput.yearsInBusiness;

  if (Object.keys(loanRequestUpdate).length > 0) {
    const { data: latestLoanRequest } = await admin
      .from('loan_requests')
      .select('id')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestLoanRequest?.id) {
      loanRequestUpdate.updated_at = nowIso;
      const { error: loanRequestSyncError } = await admin
        .from('loan_requests')
        .update(loanRequestUpdate)
        .eq('id', latestLoanRequest.id)
        .eq('user_id', userId);

      if (loanRequestSyncError) {
        throw new Error(loanRequestSyncError.message);
      }
    }
  }

  return data as AnyRow;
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
  const reportGenerated = latestAnalysis.status === 'submitted' ||
    Boolean(storedDebts && typeof storedDebts === 'object' && !Array.isArray(storedDebts) && (storedDebts as { reportGenerated?: unknown }).reportGenerated);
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
  if (previewClientId) {
    const previewTarget = await resolveAdminClientPreviewTarget(req, previewClientId);
    if (!previewTarget.ok) return previewTarget.response;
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
  return NextResponse.json({ profile: mapProfileRow(synced) });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  if (req.nextUrl.searchParams.has('adminClientId')) {
    return NextResponse.json({ error: 'Admin client preview is read-only' }, { status: 403 });
  }

  const parsed = readinessSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid readiness profile', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const row = await upsertReadinessProfile(auth.user.id, parsed.data);
    return NextResponse.json({ profile: mapProfileRow(row) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save readiness profile' },
      { status: 500 },
    );
  }
}
