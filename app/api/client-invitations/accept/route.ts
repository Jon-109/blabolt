import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hashToken } from '@/lib/email';
import {
  deriveClientInvitationEffectiveStatus,
  normalizeClientInvitationEmail,
  serializeClientInvitation,
} from '@/lib/partner/client-invitations';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { syncClientAccountForAuthUser } from '@/lib/server/client-account-sync';
import { sendClientInvitationAcceptedEmail } from '@/lib/server/partner-notifications';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const acceptSchema = z.object({
  token: z.string().trim().min(20).max(200),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = acceptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid invitation token' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: invitationRow } = await admin
    .from('client_invitations')
    .select('*')
    .eq('token_hash', hashToken(parsed.data.token))
    .maybeSingle();

  if (!invitationRow) {
    return NextResponse.json({ error: 'Invitation not found or already used' }, { status: 404 });
  }

  const invitation = serializeClientInvitation(invitationRow as AnyRow);
  const effectiveStatus = deriveClientInvitationEffectiveStatus(invitation);
  if (effectiveStatus === 'expired') {
    await admin
      .from('client_invitations')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .eq('id', invitation.id)
      .eq('status', 'pending');
    return NextResponse.json({ error: 'This invitation has expired' }, { status: 410 });
  }
  if (effectiveStatus !== 'pending') {
    return NextResponse.json({ error: 'This invitation is no longer active' }, { status: 409 });
  }

  const userEmail = normalizeClientInvitationEmail(auth.user.email ?? '');
  if (!userEmail || userEmail !== normalizeClientInvitationEmail(invitation.email)) {
    return NextResponse.json(
      { error: `Sign in with ${invitation.email} to accept this invitation` },
      { status: 403 },
    );
  }

  const { data: clientRow } = await admin
    .from('client_accounts')
    .select('id,email,organization_id,user_id')
    .eq('id', invitation.clientAccountId)
    .maybeSingle();

  if (!clientRow) {
    return NextResponse.json({ error: 'Client account not found' }, { status: 404 });
  }

  const client = clientRow as AnyRow;
  if (client.organization_id && String(client.organization_id) !== invitation.organizationId) {
    return NextResponse.json({ error: 'This client account is already connected to another organization' }, { status: 409 });
  }
  if (client.user_id && String(client.user_id) !== auth.user.id) {
    return NextResponse.json({ error: 'This client account is already connected to a different user' }, { status: 409 });
  }

  const nowIso = new Date().toISOString();
  const { data: updatedClient, error: clientError } = await admin
    .from('client_accounts')
    .update({
      organization_id: invitation.organizationId,
      user_id: auth.user.id,
      claimed_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', invitation.clientAccountId)
    .select('id,email,full_name,business_name,organization_id,user_id,claimed_at')
    .single();

  if (clientError || !updatedClient) {
    return NextResponse.json({ error: 'Failed to connect client account' }, { status: 500 });
  }

  await admin
    .from('client_invitations')
    .update({ status: 'accepted', accepted_by: auth.user.id, accepted_at: nowIso, updated_at: nowIso })
    .eq('id', invitation.id)
    .eq('status', 'pending');

  try {
    await syncClientAccountForAuthUser(admin, auth.user);
  } catch (syncError) {
    console.error('Failed to sync claimed client account:', syncError);
  }

  await recordPartnerAuditEvent({
    organizationId: invitation.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'borrower',
    action: 'client_invitation_accepted',
    entityType: 'client_invitation',
    entityId: invitation.id,
    clientAccountId: invitation.clientAccountId,
    metadata: { email: invitation.email },
  });

  const { data: organization } = await admin
    .from('organizations')
    .select('id,name,slug,type')
    .eq('id', invitation.organizationId)
    .maybeSingle();

  if (invitation.invitedBy) {
    try {
      const inviterResult = await admin.auth.admin.getUserById(invitation.invitedBy);
      const inviterEmail = inviterResult.data.user?.email;
      if (inviterEmail) {
        await sendClientInvitationAcceptedEmail({
          inviterEmail,
          clientEmail: invitation.email,
          clientName: typeof (updatedClient as AnyRow).full_name === 'string' ? String((updatedClient as AnyRow).full_name) : null,
          organizationName: String((organization as AnyRow | null)?.name ?? 'Your financing partner'),
        });
      }
    } catch (emailError) {
      console.error('Failed to send client invitation acceptance notification:', emailError);
    }
  }

  return NextResponse.json({ ok: true, client: updatedClient, organization });
}
