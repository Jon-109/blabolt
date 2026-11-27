import 'server-only';

import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export type PartnerAuditActorRole = 'partner' | 'borrower' | 'system';

export async function recordPartnerAuditEvent(input: {
  organizationId: string;
  actorUserId?: string | null;
  actorRole: PartnerAuditActorRole;
  action: string;
  entityType: string;
  entityId?: string | null;
  clientAccountId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    const { error } = await admin.from('partner_audit_events').insert({
      organization_id: input.organizationId,
      actor_user_id: input.actorUserId ?? null,
      actor_role: input.actorRole,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      client_account_id: input.clientAccountId ?? null,
      metadata: input.metadata ?? {},
    });

    if (error) {
      console.error('[partner-audit] Failed to record audit event:', error.message);
    }
  } catch (error) {
    console.error('[partner-audit] Failed to record audit event:', error);
  }
}
