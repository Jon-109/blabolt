import 'server-only';

import { createUnsubscribeToken, getPublicSiteUrl } from '@/lib/email';
import { serializeClientInvitation, type ClientInvitation } from '@/lib/partner/client-invitations';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { sendClientInvitationEmail } from '@/lib/server/partner-notifications';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

type AnyRow = Record<string, unknown>;

export type IssuedClientInvitation = {
  invitation: ClientInvitation;
  invitationUrl: string;
  emailSent: boolean;
  emailError: string | null;
};

export async function issueClientInvitation(input: {
  admin: ReturnType<typeof getSupabaseAdmin>;
  organizationId: string;
  clientAccountId: string;
  email: string;
  invitedBy: string;
  inviterEmail?: string | null;
  fullName?: string | null;
  businessName?: string | null;
}): Promise<IssuedClientInvitation> {
  const { admin } = input;
  const nowIso = new Date().toISOString();

  await admin
    .from('client_invitations')
    .update({ status: 'revoked', updated_at: nowIso })
    .eq('client_account_id', input.clientAccountId)
    .eq('status', 'pending');

  const { token, hash } = createUnsubscribeToken();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data: invitationRow, error } = await admin
    .from('client_invitations')
    .insert({
      client_account_id: input.clientAccountId,
      organization_id: input.organizationId,
      email: input.email.toLowerCase(),
      token_hash: hash,
      invited_by: input.invitedBy,
      expires_at: expiresAt,
    })
    .select('id,client_account_id,organization_id,email,status,invited_by,expires_at,accepted_by,accepted_at,created_at')
    .single();

  if (error || !invitationRow) {
    throw new Error(error?.message || 'Failed to create client invitation');
  }

  const invitation = serializeClientInvitation(invitationRow as AnyRow);
  const invitationUrl = `${getPublicSiteUrl()}/client/invite?token=${encodeURIComponent(token)}`;

  const { data: organization } = await admin
    .from('organizations')
    .select('name')
    .eq('id', input.organizationId)
    .maybeSingle();
  const organizationName = String((organization as AnyRow | null)?.name ?? 'Your financing partner');

  let emailSent = false;
  let emailError: string | null = null;
  try {
    await sendClientInvitationEmail({
      email: input.email,
      organizationName,
      invitationUrl,
      fullName: input.fullName,
      businessName: input.businessName,
    });
    emailSent = true;
  } catch (err) {
    emailError = err instanceof Error ? err.message : 'Email service is unavailable';
  }

  await recordPartnerAuditEvent({
    organizationId: input.organizationId,
    actorUserId: input.invitedBy,
    actorRole: 'partner',
    action: 'client_invitation_created',
    entityType: 'client_invitation',
    entityId: invitation.id,
    clientAccountId: input.clientAccountId,
    metadata: { email: input.email.toLowerCase(), emailSent },
  });

  return { invitation, invitationUrl, emailSent, emailError };
}
