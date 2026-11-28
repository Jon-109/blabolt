import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { calculateFinancialMetrics } from '@/lib/partner/portfolio-os';
import {
  getOrganizationClient,
  listClientFinancialPeriods,
  partnerApiErrorResponse,
  requirePartnerOrganizationMembership,
  requirePartnerOrganizationWriteAccess,
} from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';

const nullableNumber = z.preprocess((value) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}, z.number().finite().nullable().optional());

const periodSchema = z.object({
  periodKind: z.enum(['annual', 'ytd']),
  periodYear: z.number().int().min(1900).max(2200),
  periodEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  revenue: nullableNumber,
  costOfGoodsSold: nullableNumber,
  operatingExpenses: nullableNumber,
  otherIncome: nullableNumber,
  interestIncome: nullableNumber,
  nonRecurringIncome: nullableNumber,
  nonRecurringExpenses: nullableNumber,
  taxes: nullableNumber,
  rentExpense: nullableNumber,
  payrollExpense: nullableNumber,
  depreciation: nullableNumber,
  amortization: nullableNumber,
  interestExpense: nullableNumber,
  ownerCompensation: nullableNumber,
  netIncome: nullableNumber,
  annualDebtService: nullableNumber,
  ebitda: nullableNumber,
  dscr: nullableNumber,
  notes: z.string().trim().max(3000).nullable().optional(),
});

const putSchema = z.object({
  organizationId: z.string().uuid(),
  periods: z.array(periodSchema).min(1).max(8),
});

type RouteContext = { params: Promise<{ clientId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationMembership(auth.user, organizationId);
    await getOrganizationClient(clientId, organizationId);
    return NextResponse.json({ periods: await listClientFinancialPeriods(organizationId, clientId) });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const parsed = putSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid financial periods' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    await getOrganizationClient(clientId, parsed.data.organizationId);

    const rows = parsed.data.periods.map((period) => {
      const derived = calculateFinancialMetrics({
        periodKind: period.periodKind,
        periodYear: period.periodYear,
        periodEndDate: period.periodEndDate ?? null,
        revenue: period.revenue ?? null,
        costOfGoodsSold: period.costOfGoodsSold ?? null,
        operatingExpenses: period.operatingExpenses ?? null,
        otherIncome: period.otherIncome ?? null,
        interestIncome: period.interestIncome ?? null,
        nonRecurringIncome: period.nonRecurringIncome ?? null,
        nonRecurringExpenses: period.nonRecurringExpenses ?? null,
        taxes: period.taxes ?? null,
        depreciation: period.depreciation ?? null,
        amortization: period.amortization ?? null,
        interestExpense: period.interestExpense ?? null,
        ownerCompensation: period.ownerCompensation ?? null,
        netIncome: period.netIncome ?? null,
        annualDebtService: period.annualDebtService ?? null,
        ebitda: null,
        adjustedEbitda: null,
        dscr: null,
      });
      return {
        organization_id: parsed.data.organizationId,
        client_account_id: clientId,
        period_kind: period.periodKind,
        period_year: period.periodYear,
        period_end_date: period.periodEndDate ?? null,
        revenue: period.revenue ?? null,
        cost_of_goods_sold: period.costOfGoodsSold ?? null,
        operating_expenses: period.operatingExpenses ?? null,
        other_income: period.otherIncome ?? null,
        interest_income: period.interestIncome ?? null,
        non_recurring_income: period.nonRecurringIncome ?? null,
        non_recurring_expenses: period.nonRecurringExpenses ?? null,
        taxes: period.taxes ?? null,
        rent_expense: period.rentExpense ?? null,
        payroll_expense: period.payrollExpense ?? null,
        depreciation: period.depreciation ?? null,
        amortization: period.amortization ?? null,
        interest_expense: period.interestExpense ?? null,
        owner_compensation: period.ownerCompensation ?? null,
        net_income: period.netIncome ?? null,
        annual_debt_service: period.annualDebtService ?? null,
        ebitda: derived.ebitda,
        adjusted_ebitda: derived.adjustedEbitda,
        dscr: derived.dscr,
        source: 'manual',
        source_document_id: null,
        confidence: null,
        review_status: 'not_required',
        reviewed_by: null,
        reviewed_at: null,
        review_notes: null,
        extraction_consistency: {},
        data: {},
        updated_by: auth.user.id,
        notes: period.notes ?? null,
        updated_at: new Date().toISOString(),
      };
    });

    const admin = getSupabaseAdmin();
    const { error } = await admin
      .from('partner_client_financial_periods')
      .upsert(rows, { onConflict: 'client_account_id,period_kind,period_year' });
    if (error) return NextResponse.json({ error: 'Failed to save financial periods' }, { status: 500 });

    await Promise.all(rows.map((row) => admin
      .from('partner_ai_insights')
      .update({ status: 'resolved', updated_at: new Date().toISOString() })
      .eq('organization_id', parsed.data.organizationId)
      .eq('client_account_id', clientId)
      .eq('status', 'active')
      .like('dedupe_key', `financial-extraction:${row.period_kind}:${row.period_year}:%`)));

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_financial_periods_updated',
      entityType: 'client_account',
      entityId: clientId,
      clientAccountId: clientId,
      metadata: { periods: rows.map((row) => `${row.period_kind}:${row.period_year}`) },
    });

    return NextResponse.json({ periods: await listClientFinancialPeriods(parsed.data.organizationId, clientId) });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
