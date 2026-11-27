import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { getOrganizationClient, partnerApiErrorResponse, requirePartnerOrganizationWriteAccess } from '@/lib/server/partner-portfolio';
import { getPartnerWorkspaceSettingsForClient } from '@/lib/server/partner-workspace-settings';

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
  businessName: z.string().trim().max(180).nullable().optional(),
  businessDescription: z.string().trim().max(5000).nullable().optional(),
  loanPurpose: z.string().trim().max(240).nullable().optional(),
  loanAmount: nullableNumber,
  annualRevenue: nullableNumber,
  yearsInBusiness: nullableNumber,
  strengths: z.string().trim().max(5000).nullable().optional(),
  coverLetterInputs: z.record(z.string(), z.unknown()).optional(),
});

type RouteContext = { params: Promise<{ clientId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid loan request update' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    const client = await getOrganizationClient(clientId, parsed.data.organizationId);
    const borrowerUserId = typeof client.user_id === 'string' ? client.user_id : null;
    if (!borrowerUserId) {
      return NextResponse.json({ error: 'The client must accept their invitation before partner-assisted packaging is available.' }, { status: 409 });
    }

    const admin = getSupabaseAdmin();
    const workspaceSettings = await getPartnerWorkspaceSettingsForClient(admin, parsed.data.organizationId, clientId);
    if (workspaceSettings && !workspaceSettings.partnerCanAssistTemplates) {
      return NextResponse.json({ error: 'Partner-assisted borrower data entry is disabled for this workspace.' }, { status: 403 });
    }
    const { data: existing } = await admin
      .from('loan_requests')
      .select('id')
      .eq('user_id', borrowerUserId)
      .in('status', ['draft', 'in_progress', 'submitted', 'completed'])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let loanRequestId = typeof existing?.id === 'string' ? existing.id : null;
    if (!loanRequestId) {
      const { data: created, error: createError } = await admin
        .from('loan_requests')
        .insert({
          user_id: borrowerUserId,
          service_type: 'loan_packaging',
          status: 'draft',
          business_name: parsed.data.businessName ?? client.business_name ?? null,
        })
        .select('id')
        .single();
      if (createError || !created?.id) return NextResponse.json({ error: 'Failed to initialize loan packaging workspace' }, { status: 500 });
      loanRequestId = String(created.id);
    }

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.businessName !== undefined) update.business_name = parsed.data.businessName;
    if (parsed.data.businessDescription !== undefined) update.business_description = parsed.data.businessDescription;
    if (parsed.data.loanPurpose !== undefined) update.loan_purpose = parsed.data.loanPurpose;
    if (parsed.data.loanAmount !== undefined) update.loan_amount = parsed.data.loanAmount;
    if (parsed.data.annualRevenue !== undefined) update.annual_revenue = parsed.data.annualRevenue;
    if (parsed.data.yearsInBusiness !== undefined) update.years_in_business = parsed.data.yearsInBusiness;
    if (parsed.data.strengths !== undefined) update.strengths = parsed.data.strengths;
    if (parsed.data.coverLetterInputs !== undefined) update.cover_letter_inputs = parsed.data.coverLetterInputs;

    const { data, error } = await admin
      .from('loan_requests')
      .update(update)
      .eq('id', loanRequestId)
      .eq('user_id', borrowerUserId)
      .select('*')
      .single();
    if (error || !data) return NextResponse.json({ error: 'Failed to update loan request' }, { status: 500 });

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'partner_assisted_loan_request_updated',
      entityType: 'loan_request',
      entityId: loanRequestId,
      clientAccountId: clientId,
      metadata: { fields: Object.keys(parsed.data).filter((key) => key !== 'organizationId') },
    });

    return NextResponse.json({ loanRequest: data });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
