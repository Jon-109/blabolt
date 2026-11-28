import type { SupabaseClient } from '@supabase/supabase-js';
import { mergeWorkspaceSettings, type WorkspaceSettings } from '@/lib/partner/portfolio-os';
import type { AnyRow } from '@/lib/server/partner-portfolio';

type SupabaseAdminLike = Pick<SupabaseClient, 'from'>;

function mapWorkspaceRow(row: AnyRow): WorkspaceSettings {
  return mergeWorkspaceSettings({
    enabledTemplateTypes: Array.isArray(row.enabled_template_types) ? row.enabled_template_types as string[] : undefined,
    cashFlowRequired: row.cash_flow_required !== false,
    loanPackagingEnabled: row.loan_packaging_enabled !== false,
    coverLetterEnabled: row.cover_letter_enabled !== false,
    coverLetterReviewRequired: row.cover_letter_review_required === true,
    borrowerCanUpload: row.borrower_can_upload !== false,
    partnerCanAssistTemplates: row.partner_can_assist_templates !== false,
    aiExtractionEnabled: row.ai_extraction_enabled === true,
    documentRequirementOverrides:
      row.document_requirement_overrides && typeof row.document_requirement_overrides === 'object'
        ? row.document_requirement_overrides as WorkspaceSettings['documentRequirementOverrides']
        : {},
    financialPeriodConfig: row.financial_period_config as never,
    portalMessage: typeof row.portal_message === 'string' ? row.portal_message : null,
    internalNotes: typeof row.internal_notes === 'string' ? row.internal_notes : null,
  });
}

export async function getPartnerWorkspaceSettingsForClient(
  admin: SupabaseAdminLike,
  organizationId: string,
  clientAccountId: string,
): Promise<WorkspaceSettings | null> {
  const db = admin;
  const { data: row } = await db
    .from('partner_client_workspace_settings')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('client_account_id', clientAccountId)
    .maybeSingle();
  return row ? mapWorkspaceRow(row as AnyRow) : null;
}

export async function getPartnerWorkspaceSettingsForBorrower(
  admin: SupabaseAdminLike,
  borrowerUserId: string | null | undefined,
): Promise<WorkspaceSettings | null> {
  if (!borrowerUserId) return null;
  const db = admin;
  const { data: account } = await db
    .from('client_accounts')
    .select('id,organization_id')
    .eq('user_id', borrowerUserId)
    .not('organization_id', 'is', null)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!account?.id || !account.organization_id) return null;
  return getPartnerWorkspaceSettingsForClient(db, String(account.organization_id), String(account.id));
}
