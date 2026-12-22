import { z } from 'zod';
import { calculateBorrowerReadiness, calculateYearsInBusinessFromStartDate, type BorrowerReadinessInput } from '@/lib/borrower-readiness';
import { upsertSharedProfileAndSync } from '@/lib/server/shared-profile';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

type AnyRow = Record<string, unknown>;

const nullableDscr = z.number().finite().min(-1000).max(1000).nullable().optional();
export const readinessSchema = z.object({
  fullName: z.string().trim().max(180).nullable().optional(),
  businessAddress: z.string().trim().max(180).nullable().optional(),
  businessLocation: z.string().trim().max(160).nullable().optional(),
  employeeCount: z.number().int().min(0).max(999999).nullable().optional(),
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

export async function upsertReadinessProfile(userId: string, input: BorrowerReadinessInput) {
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
    personalName: normalizedInput.fullName ?? normalizedInput.firstName ?? undefined,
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
      .in('status', ['draft', 'in_progress'])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestLoanRequest?.id) {
      loanRequestUpdate.updated_at = nowIso;
      const { error: loanRequestSyncError } = await admin
        .from('loan_requests')
        .update(loanRequestUpdate)
        .eq('id', latestLoanRequest.id)
        .in('status', ['draft', 'in_progress'])
        .eq('user_id', userId);

      if (loanRequestSyncError) {
        throw new Error(loanRequestSyncError.message);
      }
    }
  }

  return data as AnyRow;
}
