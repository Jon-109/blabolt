import { describe, expect, it } from 'vitest';
import {
  canInviteMembers,
  canRemoveOrganizationMember,
  deriveInvitationEffectiveStatus,
  deriveOrganizationSeatUsage,
  normalizeOrganizationEmail,
  serializeOrganizationInvitation,
} from '@/lib/partner/invitations';

describe('partner invitation derivation', () => {
  it('normalizes invitation email case and whitespace', () => {
    expect(normalizeOrganizationEmail('  CPA@Example.COM ')).toBe('cpa@example.com');
  });

  it('treats stale pending invitations as expired without mutating terminal states', () => {
    const now = new Date('2026-02-02T00:00:00Z');
    expect(deriveInvitationEffectiveStatus({ status: 'pending', expiresAt: '2026-02-01T00:00:00Z' }, now)).toBe('expired');
    expect(deriveInvitationEffectiveStatus({ status: 'pending', expiresAt: '2026-02-03T00:00:00Z' }, now)).toBe('pending');
    expect(deriveInvitationEffectiveStatus({ status: 'accepted', expiresAt: '2026-02-01T00:00:00Z' }, now)).toBe('accepted');
  });

  it('reserves seats for active members plus pending invitations', () => {
    expect(deriveOrganizationSeatUsage({ seats: 5, activeMemberCount: 2, pendingInvitationCount: 2 })).toEqual({
      seats: 5,
      activeMemberCount: 2,
      pendingInvitationCount: 2,
      reservedSeats: 4,
      availableSeats: 1,
      atCapacity: false,
    });
    expect(deriveOrganizationSeatUsage({ seats: 2, activeMemberCount: 2, pendingInvitationCount: 1 }).atCapacity).toBe(true);
  });

  it('only owners and admins can invite members', () => {
    expect(canInviteMembers('owner')).toBe(true);
    expect(canInviteMembers('admin')).toBe(true);
    expect(canInviteMembers('member')).toBe(false);
  });

  it('protects self-removal and the final owner', () => {
    expect(canRemoveOrganizationMember({ actorRole: 'owner', actorUserId: 'u1', targetRole: 'member', targetUserId: 'u1', ownerCount: 2 }).allowed).toBe(false);
    expect(canRemoveOrganizationMember({ actorRole: 'admin', actorUserId: 'u1', targetRole: 'owner', targetUserId: 'u2', ownerCount: 2 }).allowed).toBe(false);
    expect(canRemoveOrganizationMember({ actorRole: 'owner', actorUserId: 'u1', targetRole: 'owner', targetUserId: 'u2', ownerCount: 1 }).allowed).toBe(false);
    expect(canRemoveOrganizationMember({ actorRole: 'owner', actorUserId: 'u1', targetRole: 'member', targetUserId: 'u2', ownerCount: 1 }).allowed).toBe(true);
  });

  it('serializes invitation rows defensively', () => {
    const invitation = serializeOrganizationInvitation({
      id: 'invite-1',
      organization_id: 'org-1',
      email: 'a@example.com',
      role: 'owner',
      status: 'nonsense',
      invited_by: 'u1',
      expires_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
    });
    expect(invitation.role).toBe('member');
    expect(invitation.status).toBe('pending');
  });
});
