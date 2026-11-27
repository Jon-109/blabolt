import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import {
  getOrganizationClient,
  listClientLoans,
  maybeNotifyLoanMaturity,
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
}, z.number().finite().nonnegative().nullable().optional());

const nullableText = z.string().trim().max(2000).nullable().optional();
const nullableDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();

const loanSchema = z.object({
  organizationId: z.string().uuid(),
  facilityType: z.enum(['term_loan','line_of_credit','sba_7a','sba_504','equipment','commercial_real_estate','business_acquisition','credit_card','other']).default('term_loan'),
  status: z.enum(['proposed','application','underwriting','approved','closing','active','watch','renewed','paid_off','declined','charged_off']).default('active'),
  loanName: nullableText,
  lenderName: nullableText,
  originalAmount: nullableNumber,
  currentBalance: nullableNumber,
  interestRate: nullableNumber,
  paymentAmount: nullableNumber,
  paymentFrequency: z.enum(['weekly','biweekly','monthly','quarterly','annually','interest_only','other']).default('monthly'),
  openedOn: nullableDate,
  maturityDate: nullableDate,
  closedOn: nullableDate,
  collateral: nullableText,
  guarantors: nullableText,
  covenants: nullableText,
  notes: nullableText,
  externalReference: z.string().trim().max(200).nullable().optional(),
});

type RouteContext = { params: Promise<{ clientId: string }> };

function loanInsert(parsed: z.infer<typeof loanSchema>, clientAccountId: string, userId: string) {
  return {
    organization_id: parsed.organizationId,
    client_account_id: clientAccountId,
    facility_type: parsed.facilityType,
    status: parsed.status,
    loan_name: parsed.loanName ?? null,
    lender_name: parsed.lenderName ?? null,
    original_amount: parsed.originalAmount ?? null,
    current_balance: parsed.currentBalance ?? null,
    interest_rate: parsed.interestRate ?? null,
    payment_amount: parsed.paymentAmount ?? null,
    payment_frequency: parsed.paymentFrequency,
    opened_on: parsed.openedOn ?? null,
    maturity_date: parsed.maturityDate ?? null,
    closed_on: parsed.closedOn ?? null,
    collateral: parsed.collateral ?? null,
    guarantors: parsed.guarantors ?? null,
    covenants: parsed.covenants ?? null,
    notes: parsed.notes ?? null,
    external_reference: parsed.externalReference ?? null,
    created_by: userId,
    updated_by: userId,
  };
}

export async function GET(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationMembership(auth.user, organizationId);
    await getOrganizationClient(clientId, organizationId);
    return NextResponse.json({ loans: await listClientLoans(organizationId, clientId) });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const parsed = loanSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid loan details' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    await getOrganizationClient(clientId, parsed.data.organizationId);

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('partner_client_loans')
      .insert(loanInsert(parsed.data, clientId, auth.user.id))
      .select('*')
      .single();
    if (error || !data) return NextResponse.json({ error: 'Failed to create loan' }, { status: 500 });

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_loan_created',
      entityType: 'partner_client_loan',
      entityId: String((data as Record<string, unknown>).id),
      clientAccountId: clientId,
      metadata: { facilityType: parsed.data.facilityType, status: parsed.data.status },
    });

    const row = data as Record<string, unknown>;
    await maybeNotifyLoanMaturity({
      organizationId: parsed.data.organizationId,
      clientAccountId: clientId,
      loanId: String(row.id),
      status: String(row.status ?? parsed.data.status),
      maturityDate: typeof row.maturity_date === 'string' ? row.maturity_date : null,
      loanName: typeof row.loan_name === 'string' ? row.loan_name : parsed.data.loanName ?? null,
    });
    return NextResponse.json({ loan: data }, { status: 201 });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
