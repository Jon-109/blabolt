export const ORGANIZATION_INVITATION_ROLES = ['admin', 'member'] as const;
export type OrganizationInvitationRole = (typeof ORGANIZATION_INVITATION_ROLES)[number];

export type OrganizationInvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export type OrganizationInvitation = {
  id: string;
  organizationId: string;
  email: string;
  role: OrganizationInvitationRole;
  status: OrganizationInvitationStatus;
  invitedBy: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
};

export type OrganizationMemberSummary = {
  id: string;
  userId: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
};

export function normalizeOrganizationEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function deriveInvitationEffectiveStatus(
  invitation: Pick<OrganizationInvitation, 'status' | 'expiresAt'>,
  now = new Date(),
): OrganizationInvitationStatus {
  if (invitation.status !== 'pending') return invitation.status;
  const expiresAt = new Date(invitation.expiresAt);
  return Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() <= now.getTime() ? 'expired' : 'pending';
}

export function isInvitationUsable(
  invitation: Pick<OrganizationInvitation, 'status' | 'expiresAt'>,
  now = new Date(),
): boolean {
  return deriveInvitationEffectiveStatus(invitation, now) === 'pending';
}

export function deriveOrganizationSeatUsage(input: {
  seats: number;
  activeMemberCount: number;
  pendingInvitationCount: number;
}) {
  const seats = Math.max(1, Math.floor(input.seats));
  const reservedSeats = Math.max(0, input.activeMemberCount) + Math.max(0, input.pendingInvitationCount);
  return {
    seats,
    activeMemberCount: Math.max(0, input.activeMemberCount),
    pendingInvitationCount: Math.max(0, input.pendingInvitationCount),
    reservedSeats,
    availableSeats: Math.max(0, seats - reservedSeats),
    atCapacity: reservedSeats >= seats,
  };
}

export function canInviteMembers(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export function canRemoveOrganizationMember(input: {
  actorRole: string;
  actorUserId: string;
  targetRole: string;
  targetUserId: string;
  ownerCount: number;
}): { allowed: boolean; reason: string | null } {
  if (input.actorUserId === input.targetUserId) {
    return { allowed: false, reason: 'You cannot remove yourself' };
  }
  if (input.targetRole === 'owner' && input.actorRole !== 'owner') {
    return { allowed: false, reason: 'Only an owner can remove another owner' };
  }
  if (input.targetRole === 'owner' && input.ownerCount <= 1) {
    return { allowed: false, reason: 'The organization must keep at least one owner' };
  }
  if (!canInviteMembers(input.actorRole)) {
    return { allowed: false, reason: 'Owner or admin access is required' };
  }
  return { allowed: true, reason: null };
}

export function serializeOrganizationInvitation(row: Record<string, unknown>): OrganizationInvitation {
  return {
    id: String(row.id ?? ''),
    organizationId: String(row.organization_id ?? ''),
    email: String(row.email ?? ''),
    role: row.role === 'admin' ? 'admin' : 'member',
    status:
      row.status === 'accepted' || row.status === 'revoked' || row.status === 'expired'
        ? row.status
        : 'pending',
    invitedBy: String(row.invited_by ?? ''),
    expiresAt: String(row.expires_at ?? ''),
    acceptedAt: typeof row.accepted_at === 'string' ? row.accepted_at : null,
    createdAt: String(row.created_at ?? ''),
  };
}
