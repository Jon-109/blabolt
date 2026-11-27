import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { getOrganizationClient, maybeNotifyLoanMaturity, partnerApiErrorResponse, requirePartnerOrganizationWriteAccess } from '@/lib/server/partner-portfolio';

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

const patchSchema = z.object({
  organizationId: z.string().uuid(),
  facilityType: z.enum(['term_loan','line_of_credit','sba_7a','sba_504','equipment','commercial_real_estate','business_acquisition','credit_card','other']).optional(),
  status: z.enum(['proposed','application','underwriting','approved','closing','active','watch','renewed','paid_off','declined','charged_off']).optional(),
  loanName: z.string().trim().max(2000).nullable().optional(),
  lenderName: z.string().trim().max(2000).nullable().optional(),
  originalAmount: nullableNumber,
  currentBalance: nullableNumber,
  interestRate: nullableNumber,
  paymentAmount: nullableNumber,
  paymentFrequency: z.enum(['weekly','biweekly','monthly','quarterly','annually','interest_only','other']).optional(),
  openedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  maturityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  closedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  collateral: z.string().trim().max(2000).nullable().optional(),
  guarantors: z.string().trim().max(2000).nullable().optional(),
  covenants: z.string().trim().max(2000).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  externalReference: z.string().trim().max(200).nullable().optional(),
});

type RouteContext = { params: Promise<{ clientId: string; loanId: string }> };

const snakeMap = {
  facilityType: 'facility_type', status: 'status', loanName: 'loan_name', lenderName: 'lender_name',
  originalAmount: 'original_amount', currentBalance: 'current_balance', interestRate: 'interest_rate',
  paymentAmount: 'payment_amount', paymentFrequency: 'payment_frequency', openedOn: 'opened_on',
  maturityDate: 'maturity_date', closedOn: 'closed_on', collateral: 'collateral', guarantors: 'guarantors',
  covenants: 'covenants', notes: 'notes', externalReference: 'external_reference',
} as const;

export async function PATCH(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId, loanId } = await context.params;
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid loan update' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    await getOrganizationClient(clientId, parsed.data.organizationId);

    const update: Record<string, unknown> = { updated_by: auth.user.id, updated_at: new Date().toISOString() };
    for (const [key, column] of Object.entries(snakeMap)) {
      if (key in parsed.data) update[column] = (parsed.data as Record<string, unknown>)[key] ?? null;
    }

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('partner_client_loans')
      .update(update)
      .eq('id', loanId)
      .eq('client_account_id', clientId)
      .eq('organization_id', parsed.data.organizationId)
      .select('*')
      .maybeSingle();
    if (error) return NextResponse.json({ error: 'Failed to update loan' }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Loan not found' }, { status: 404 });

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_loan_updated',
      entityType: 'partner_client_loan',
      entityId: loanId,
      clientAccountId: clientId,
      metadata: { fields: Object.keys(parsed.data).filter((key) => key !== 'organizationId') },
    });

    const row = data as Record<string, unknown>;
    await maybeNotifyLoanMaturity({
      organizationId: parsed.data.organizationId,
      clientAccountId: clientId,
      loanId,
      status: String(row.status ?? ''),
      maturityDate: typeof row.maturity_date === 'string' ? row.maturity_date : null,
      loanName: typeof row.loan_name === 'string' ? row.loan_name : null,
    });
    return NextResponse.json({ loan: data });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId, loanId } = await context.params;
    const organizationId = new URL(req.url).searchParams.get('organizationId') ?? '';
    await requirePartnerOrganizationWriteAccess(auth.user, organizationId);
    await getOrganizationClient(clientId, organizationId);
    const admin = getSupabaseAdmin();
    const { error } = await admin
      .from('partner_client_loans')
      .delete()
      .eq('id', loanId)
      .eq('client_account_id', clientId)
      .eq('organization_id', organizationId);
    if (error) return NextResponse.json({ error: 'Failed to delete loan' }, { status: 500 });
    await recordPartnerAuditEvent({
      organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_loan_deleted',
      entityType: 'partner_client_loan',
      entityId: loanId,
      clientAccountId: clientId,
      metadata: {},
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
