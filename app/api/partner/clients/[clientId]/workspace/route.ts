import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import {
  ensureWorkspaceSettings,
  getOrganizationClient,
  mapWorkspaceSettings,
  partnerApiErrorResponse,
  requirePartnerOrganizationMembership,
  requirePartnerOrganizationWriteAccess,
} from '@/lib/server/partner-portfolio';
import { DEFAULT_TEMPLATE_TYPES } from '@/lib/partner/portfolio-os';

export const runtime = 'nodejs';

const overrideSchema = z.record(z.string().trim().min(1).max(160), z.object({
  required: z.boolean().optional(),
  hidden: z.boolean().optional(),
  displayName: z.string().trim().max(180).optional(),
  description: z.string().trim().max(1000).optional(),
}));

const patchSchema = z.object({
  organizationId: z.string().uuid(),
  enabledTemplateTypes: z.array(z.enum(DEFAULT_TEMPLATE_TYPES)).min(1).max(DEFAULT_TEMPLATE_TYPES.length).optional(),
  cashFlowRequired: z.boolean().optional(),
  loanPackagingEnabled: z.boolean().optional(),
  coverLetterEnabled: z.boolean().optional(),
  coverLetterReviewRequired: z.boolean().optional(),
  borrowerCanUpload: z.boolean().optional(),
  partnerCanAssistTemplates: z.boolean().optional(),
  aiExtractionEnabled: z.boolean().optional(),
  documentRequirementOverrides: overrideSchema.optional(),
  financialPeriodConfig: z.object({
    annualYears: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    includeYtd: z.boolean(),
  }).optional(),
  portalMessage: z.string().trim().max(2000).nullable().optional(),
  internalNotes: z.string().trim().max(4000).nullable().optional(),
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
    const { row, settings } = await ensureWorkspaceSettings(organizationId, clientId);
    return NextResponse.json({ workspace: row, settings });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid workspace settings' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    await getOrganizationClient(clientId, parsed.data.organizationId);
    await ensureWorkspaceSettings(parsed.data.organizationId, clientId);

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.enabledTemplateTypes) update.enabled_template_types = parsed.data.enabledTemplateTypes;
    if (parsed.data.cashFlowRequired !== undefined) update.cash_flow_required = parsed.data.cashFlowRequired;
    if (parsed.data.loanPackagingEnabled !== undefined) update.loan_packaging_enabled = parsed.data.loanPackagingEnabled;
    if (parsed.data.coverLetterEnabled !== undefined) update.cover_letter_enabled = parsed.data.coverLetterEnabled;
    if (parsed.data.coverLetterReviewRequired !== undefined) update.cover_letter_review_required = parsed.data.coverLetterReviewRequired;
    if (parsed.data.borrowerCanUpload !== undefined) update.borrower_can_upload = parsed.data.borrowerCanUpload;
    if (parsed.data.partnerCanAssistTemplates !== undefined) update.partner_can_assist_templates = parsed.data.partnerCanAssistTemplates;
    if (parsed.data.aiExtractionEnabled !== undefined) update.ai_extraction_enabled = parsed.data.aiExtractionEnabled;
    if (parsed.data.documentRequirementOverrides) update.document_requirement_overrides = parsed.data.documentRequirementOverrides;
    if (parsed.data.financialPeriodConfig) update.financial_period_config = parsed.data.financialPeriodConfig;
    if (parsed.data.portalMessage !== undefined) update.portal_message = parsed.data.portalMessage;
    if (parsed.data.internalNotes !== undefined) update.internal_notes = parsed.data.internalNotes;

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('partner_client_workspace_settings')
      .update(update)
      .eq('organization_id', parsed.data.organizationId)
      .eq('client_account_id', clientId)
      .select('*')
      .single();
    if (error || !data) return NextResponse.json({ error: 'Failed to save workspace settings' }, { status: 500 });

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_workspace_settings_updated',
      entityType: 'partner_client_workspace_settings',
      entityId: String((data as Record<string, unknown>).id),
      clientAccountId: clientId,
      metadata: { fields: Object.keys(parsed.data).filter((key) => key !== 'organizationId') },
    });

    return NextResponse.json({ workspace: data, settings: mapWorkspaceSettings(data as Record<string, unknown>) });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
