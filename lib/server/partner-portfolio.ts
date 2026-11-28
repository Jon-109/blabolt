import type { User } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { mergeWorkspaceSettings, normalizeFinancialPeriodConfig, type PartnerClientLoan, type WorkspaceSettings } from '@/lib/partner/portfolio-os';

export type AnyRow = Record<string, unknown>;

export class PartnerApiError extends Error {
  status: number;
  payload: Record<string, unknown>;

  constructor(status: number, message: string, payload: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function requirePartnerOrganizationMembership(user: Pick<User, 'id'>, organizationId: string) {
  const role = await getOrganizationMembershipRole(user.id, organizationId);
  if (!role) {
    throw new PartnerApiError(403, 'Not a member of this organization');
  }
  return role;
}

export async function requirePartnerOrganizationWriteAccess(user: Pick<User, 'id'>, organizationId: string) {
  const role = await requirePartnerOrganizationMembership(user, organizationId);
  const entitlement = await getPartnerOrganizationEntitlement(organizationId);
  if (!entitlement) {
    throw new PartnerApiError(404, 'Organization not found');
  }
  if (!entitlement.canWrite) {
    throw new PartnerApiError(402, 'Partner workspace is read-only', partnerWorkspaceReadOnlyError(entitlement));
  }
  return { role, entitlement };
}

export async function getOrganizationClient(clientAccountId: string, organizationId: string) {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('client_accounts')
    .select('*')
    .eq('id', clientAccountId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (!data) {
    throw new PartnerApiError(404, 'Client not found in this organization');
  }
  return data as AnyRow;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : [];
}

export function mapWorkspaceSettings(row: AnyRow | null | undefined): WorkspaceSettings {
  return mergeWorkspaceSettings({
    enabledTemplateTypes: stringArray(row?.enabled_template_types),
    cashFlowRequired: row?.cash_flow_required !== false,
    loanPackagingEnabled: row?.loan_packaging_enabled !== false,
    coverLetterEnabled: row?.cover_letter_enabled !== false,
    coverLetterReviewRequired: row?.cover_letter_review_required === true,
    borrowerCanUpload: row?.borrower_can_upload !== false,
    partnerCanAssistTemplates: row?.partner_can_assist_templates !== false,
    aiExtractionEnabled: row?.ai_extraction_enabled === true,
    documentRequirementOverrides:
      row?.document_requirement_overrides && typeof row.document_requirement_overrides === 'object' && !Array.isArray(row.document_requirement_overrides)
        ? row.document_requirement_overrides as WorkspaceSettings['documentRequirementOverrides']
        : {},
    financialPeriodConfig: normalizeFinancialPeriodConfig(row?.financial_period_config),
    portalMessage: typeof row?.portal_message === 'string' ? row.portal_message : null,
    internalNotes: typeof row?.internal_notes === 'string' ? row.internal_notes : null,
  });
}

export async function ensureWorkspaceSettings(organizationId: string, clientAccountId: string) {
  const admin = getSupabaseAdmin();
  const { data: existing } = await admin
    .from('partner_client_workspace_settings')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('client_account_id', clientAccountId)
    .maybeSingle();

  if (existing) {
    return { row: existing as AnyRow, settings: mapWorkspaceSettings(existing as AnyRow) };
  }

  const { data, error } = await admin
    .from('partner_client_workspace_settings')
    .insert({ organization_id: organizationId, client_account_id: clientAccountId })
    .select('*')
    .single();

  if (error) {
    // Concurrent creation is fine; read the winning row.
    const { data: retry } = await admin
      .from('partner_client_workspace_settings')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('client_account_id', clientAccountId)
      .maybeSingle();
    if (retry) return { row: retry as AnyRow, settings: mapWorkspaceSettings(retry as AnyRow) };
    throw new PartnerApiError(500, 'Failed to initialize client workspace settings');
  }

  return { row: data as AnyRow, settings: mapWorkspaceSettings(data as AnyRow) };
}

export function mapLoanRow(row: AnyRow): PartnerClientLoan {
  const numberOrNull = (value: unknown) => {
    const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : null;
  };

  return {
    id: String(row.id ?? ''),
    clientAccountId: String(row.client_account_id ?? ''),
    facilityType: String(row.facility_type ?? 'term_loan') as PartnerClientLoan['facilityType'],
    status: String(row.status ?? 'active') as PartnerClientLoan['status'],
    loanName: typeof row.loan_name === 'string' ? row.loan_name : null,
    lenderName: typeof row.lender_name === 'string' ? row.lender_name : null,
    originalAmount: numberOrNull(row.original_amount),
    currentBalance: numberOrNull(row.current_balance),
    interestRate: numberOrNull(row.interest_rate),
    paymentAmount: numberOrNull(row.payment_amount),
    paymentFrequency: String(row.payment_frequency ?? 'monthly'),
    openedOn: typeof row.opened_on === 'string' ? row.opened_on : null,
    maturityDate: typeof row.maturity_date === 'string' ? row.maturity_date : null,
    closedOn: typeof row.closed_on === 'string' ? row.closed_on : null,
    collateral: typeof row.collateral === 'string' ? row.collateral : null,
    guarantors: typeof row.guarantors === 'string' ? row.guarantors : null,
    covenants: typeof row.covenants === 'string' ? row.covenants : null,
    notes: typeof row.notes === 'string' ? row.notes : null,
    externalReference: typeof row.external_reference === 'string' ? row.external_reference : null,
  };
}

export async function listClientLoans(organizationId: string, clientAccountId?: string) {
  const admin = getSupabaseAdmin();
  let query = admin
    .from('partner_client_loans')
    .select('*')
    .eq('organization_id', organizationId)
    .order('status', { ascending: true })
    .order('maturity_date', { ascending: true, nullsFirst: false })
    .limit(1000);
  if (clientAccountId) query = query.eq('client_account_id', clientAccountId);
  const { data, error } = await query;
  if (error) throw new PartnerApiError(500, 'Failed to load client loans');
  return ((data ?? []) as AnyRow[]).map(mapLoanRow);
}

export function mapFinancialPeriodRow(row: AnyRow) {
  const numberOrNull = (value: unknown) => {
    const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : null;
  };
  return {
    id: String(row.id ?? ''),
    clientAccountId: String(row.client_account_id ?? ''),
    periodKind: String(row.period_kind ?? 'annual'),
    periodYear: Number(row.period_year ?? 0),
    periodEndDate: typeof row.period_end_date === 'string' ? row.period_end_date : null,
    revenue: numberOrNull(row.revenue),
    costOfGoodsSold: numberOrNull(row.cost_of_goods_sold),
    operatingExpenses: numberOrNull(row.operating_expenses),
    otherIncome: numberOrNull(row.other_income),
    interestIncome: numberOrNull(row.interest_income),
    nonRecurringIncome: numberOrNull(row.non_recurring_income),
    nonRecurringExpenses: numberOrNull(row.non_recurring_expenses),
    taxes: numberOrNull(row.taxes),
    rentExpense: numberOrNull(row.rent_expense),
    payrollExpense: numberOrNull(row.payroll_expense),
    depreciation: numberOrNull(row.depreciation),
    amortization: numberOrNull(row.amortization),
    interestExpense: numberOrNull(row.interest_expense),
    ownerCompensation: numberOrNull(row.owner_compensation),
    netIncome: numberOrNull(row.net_income),
    annualDebtService: numberOrNull(row.annual_debt_service),
    ebitda: numberOrNull(row.ebitda),
    adjustedEbitda: numberOrNull(row.adjusted_ebitda),
    dscr: numberOrNull(row.dscr),
    source: String(row.source ?? 'manual'),
    sourceDocumentId: typeof row.source_document_id === 'string' ? row.source_document_id : null,
    confidence: numberOrNull(row.confidence),
    reviewStatus: typeof row.review_status === 'string' ? row.review_status : 'not_required',
    reviewedAt: typeof row.reviewed_at === 'string' ? row.reviewed_at : null,
    reviewNotes: typeof row.review_notes === 'string' ? row.review_notes : null,
    extractionConsistency: row.extraction_consistency && typeof row.extraction_consistency === 'object' ? row.extraction_consistency : {},
    notes: typeof row.notes === 'string' ? row.notes : null,
    data: row.data && typeof row.data === 'object' ? row.data : {},
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  };
}

export async function listClientFinancialPeriods(organizationId: string, clientAccountId: string) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('partner_client_financial_periods')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('client_account_id', clientAccountId)
    .order('period_year', { ascending: false })
    .limit(20);
  if (error) throw new PartnerApiError(500, 'Failed to load financial periods');
  return ((data ?? []) as AnyRow[]).map(mapFinancialPeriodRow);
}

export async function loadPartnerClientWorkspace(organizationId: string, clientAccountId: string) {
  const client = await getOrganizationClient(clientAccountId, organizationId);
  const [{ settings }, loans, financialPeriods] = await Promise.all([
    ensureWorkspaceSettings(organizationId, clientAccountId),
    listClientLoans(organizationId, clientAccountId),
    listClientFinancialPeriods(organizationId, clientAccountId),
  ]);
  return { client, settings, loans, financialPeriods };
}

export function partnerApiErrorResponse(error: unknown) {
  if (error instanceof PartnerApiError) {
    return {
      status: error.status,
      body: { error: error.message, ...error.payload },
    };
  }
  return {
    status: 500,
    body: { error: error instanceof Error ? error.message : 'Unexpected partner portfolio error' },
  };
}

export async function createPartnerNotification(input: {
  organizationId: string;
  clientAccountId?: string | null;
  userId?: string | null;
  notificationType: 'document_submitted' | 'request_overdue' | 'evidence_reviewed' | 'client_activity' | 'loan_maturity' | 'ai_insight' | 'system';
  severity?: 'info' | 'success' | 'warning' | 'urgent';
  title: string;
  body?: string;
  actionUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  dedupeKey?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const admin = getSupabaseAdmin();
  const row = {
    organization_id: input.organizationId,
    client_account_id: input.clientAccountId ?? null,
    user_id: input.userId ?? null,
    notification_type: input.notificationType,
    severity: input.severity ?? 'info',
    title: input.title,
    body: input.body ?? '',
    action_url: input.actionUrl ?? null,
    entity_type: input.entityType ?? null,
    entity_id: input.entityId ?? null,
    dedupe_key: input.dedupeKey ?? null,
    metadata: input.metadata ?? {},
  };
  const { error } = await admin.from('partner_notifications').insert(row);
  if (error && error.code !== '23505') {
    throw new PartnerApiError(500, 'Failed to create partner notification');
  }
}

export async function maybeNotifyLoanMaturity(input: {
  organizationId: string;
  clientAccountId: string;
  loanId: string;
  status: string;
  maturityDate: string | null;
  loanName?: string | null;
}) {
  if (!input.maturityDate || !['active', 'watch', 'approved', 'closing', 'renewed'].includes(input.status)) return;
  const now = new Date();
  const maturity = new Date(`${input.maturityDate}T12:00:00`);
  const days = Math.ceil((maturity.getTime() - now.getTime()) / 86400000);
  if (days < 0 || days > 180) return;
  await createPartnerNotification({
    organizationId: input.organizationId,
    clientAccountId: input.clientAccountId,
    notificationType: 'loan_maturity',
    severity: days <= 60 ? 'urgent' : 'warning',
    title: `Maturity approaching: ${input.loanName || 'client facility'}`,
    body: `This facility matures in ${days} day${days === 1 ? '' : 's'} on ${input.maturityDate}. Start renewal or refinance preparation early.`,
    actionUrl: `/partner/clients/${input.clientAccountId}`,
    entityType: 'partner_client_loan',
    entityId: input.loanId,
    dedupeKey: `loan-maturity:${input.loanId}:${input.maturityDate}`,
    metadata: { daysUntilMaturity: days },
  }).catch(() => undefined);
}
