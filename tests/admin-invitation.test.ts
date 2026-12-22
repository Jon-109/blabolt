import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/admin/clients/route';

const { invite, insert } = vi.hoisted(() => ({ invite: vi.fn(), insert: vi.fn() }));
vi.mock('@/lib/stripe/server-products', () => ({ getSiteUrl: () => 'https://example.invalid' }));
vi.mock('@/lib/server/admin-api-auth', () => ({ requireAdminApiIdentity: async () => ({ ok: true }) }));
vi.mock('@/lib/server/supabase-admin', () => ({
  getSupabaseAdmin: () => ({
    auth: { admin: { inviteUserByEmail: invite } },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      insert,
    }),
  }),
}));

function create(sendInvite?: boolean) {
  return POST(new NextRequest('https://example.invalid/api/admin/clients', {
    method: 'POST',
    body: JSON.stringify({ email: 'Alex@example.invalid', fullName: 'Alex Rivera', sendInvite }),
  }));
}

describe('admin invitations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insert.mockImplementation((data) => ({ select: () => ({ single: async () => ({ data }) }) }));
  });

  it('does not email by default, even with an address', async () => {
    expect((await create()).status).toBe(200);
    expect(invite).not.toHaveBeenCalled();
  });

  it('routes the invited borrower to Step 1 and links the returned user', async () => {
    invite.mockResolvedValue({ data: { user: { id: 'invited-user' } } });
    expect((await create(true)).status).toBe(200);
    expect(invite).toHaveBeenCalledWith('alex@example.invalid', expect.objectContaining({
      redirectTo: 'https://example.invalid/loan-packaging?phase=prequalify',
      data: expect.objectContaining({ full_name: 'Alex Rivera' }),
    }));
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'invited-user' }));
  });

  it('does not claim success when the provider rejects the invite', async () => {
    invite.mockResolvedValue({ data: { user: null }, error: { message: 'Invitation rejected' } });
    expect((await create(true)).status).toBe(409);
    expect(insert).not.toHaveBeenCalled();
  });
});
