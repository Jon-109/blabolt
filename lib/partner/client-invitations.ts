export const CLIENT_INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type ClientInvitationStatus = (typeof CLIENT_INVITATION_STATUSES)[number];

export type ClientInvitation = {
  id: string;
  clientAccountId: string;
  organizationId: string;
  email: string;
  status: ClientInvitationStatus;
  invitedBy: string | null;
  expiresAt: string;
  acceptedBy: string | null;
  acceptedAt: string | null;
  createdAt: string;
};

export function normalizeClientInvitationEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function deriveClientInvitationEffectiveStatus(
  invitation: Pick<ClientInvitation, 'status' | 'expiresAt'>,
  now = new Date(),
): ClientInvitationStatus {
  if (invitation.status !== 'pending') return invitation.status;
  const expiresAt = new Date(invitation.expiresAt);
  return Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() <= now.getTime() ? 'expired' : 'pending';
}

export function isClientInvitationUsable(
  invitation: Pick<ClientInvitation, 'status' | 'expiresAt'>,
  now = new Date(),
): boolean {
  return deriveClientInvitationEffectiveStatus(invitation, now) === 'pending';
}

export function serializeClientInvitation(row: Record<string, unknown>): ClientInvitation {
  return {
    id: String(row.id ?? ''),
    clientAccountId: String(row.client_account_id ?? ''),
    organizationId: String(row.organization_id ?? ''),
    email: String(row.email ?? ''),
    status:
      row.status === 'accepted' || row.status === 'revoked' || row.status === 'expired'
        ? row.status
        : 'pending',
    invitedBy: typeof row.invited_by === 'string' ? row.invited_by : null,
    expiresAt: String(row.expires_at ?? ''),
    acceptedBy: typeof row.accepted_by === 'string' ? row.accepted_by : null,
    acceptedAt: typeof row.accepted_at === 'string' ? row.accepted_at : null,
    createdAt: String(row.created_at ?? ''),
  };
}
