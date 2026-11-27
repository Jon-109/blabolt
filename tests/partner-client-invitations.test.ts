import { describe, expect, it } from 'vitest';
import {
  deriveClientInvitationEffectiveStatus,
  isClientInvitationUsable,
  normalizeClientInvitationEmail,
  serializeClientInvitation,
} from '@/lib/partner/client-invitations';

const now = new Date('2026-02-15T12:00:00Z');

describe('client invitation derivation', () => {
  it('normalizes emails for exact-match acceptance checks', () => {
    expect(normalizeClientInvitationEmail('  Client@Example.COM ')).toBe('client@example.com');
  });

  it('expires pending invitations after their expiry timestamp', () => {
    expect(deriveClientInvitationEffectiveStatus({ status: 'pending', expiresAt: '2026-02-15T11:59:59Z' }, now)).toBe('expired');
    expect(deriveClientInvitationEffectiveStatus({ status: 'pending', expiresAt: '2026-02-15T12:00:01Z' }, now)).toBe('pending');
  });

  it('does not resurrect non-pending invitations', () => {
    expect(deriveClientInvitationEffectiveStatus({ status: 'accepted', expiresAt: '2026-02-15T11:59:59Z' }, now)).toBe('accepted');
    expect(isClientInvitationUsable({ status: 'revoked', expiresAt: '2027-01-01T00:00:00Z' }, now)).toBe(false);
  });

  it('serializes nullable actor fields safely', () => {
    expect(serializeClientInvitation({
      id: 'invite-1',
      client_account_id: 'client-1',
      organization_id: 'org-1',
      email: 'client@example.com',
      status: 'pending',
      invited_by: null,
      expires_at: '2026-03-01T00:00:00Z',
      accepted_by: null,
      accepted_at: null,
      created_at: '2026-02-15T00:00:00Z',
    })).toMatchObject({ invitedBy: null, acceptedBy: null, acceptedAt: null, status: 'pending' });
  });
});
