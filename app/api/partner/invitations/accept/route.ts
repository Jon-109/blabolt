import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { deriveInvitationEffectiveStatus, normalizeOrganizationEmail, serializeOrganizationInvitation } from '@/lib/partner/invitations';
import { hashToken } from '@/lib/email';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';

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
    .from('organization_invitations')
    .select('*')
    .eq('token_hash', hashToken(parsed.data.token))
    .maybeSingle();

  if (!invitationRow) {
    return NextResponse.json({ error: 'Invitation not found or already used' }, { status: 404 });
  }

  const invitation = serializeOrganizationInvitation(invitationRow as AnyRow);
  const effectiveStatus = deriveInvitationEffectiveStatus(invitation);
  if (effectiveStatus === 'expired') {
    await admin
      .from('organization_invitations')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .eq('id', invitation.id)
      .eq('status', 'pending');
    return NextResponse.json({ error: 'This invitation has expired' }, { status: 410 });
  }
  if (effectiveStatus !== 'pending') {
    return NextResponse.json({ error: 'This invitation is no longer active' }, { status: 409 });
  }

  const userEmail = normalizeOrganizationEmail(auth.user.email ?? '');
  if (!userEmail || userEmail !== normalizeOrganizationEmail(invitation.email)) {
    return NextResponse.json(
      { error: `Sign in with ${invitation.email} to accept this invitation` },
      { status: 403 },
    );
  }

  const entitlement = await getPartnerOrganizationEntitlement(invitation.organizationId);
  if (!entitlement) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }
  if (!entitlement.canWrite) {
    return NextResponse.json(partnerWorkspaceReadOnlyError(entitlement), { status: 402 });
  }

  const { data: existingMembership } = await admin
    .from('organization_members')
    .select('id,role')
    .eq('organization_id', invitation.organizationId)
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (!existingMembership) {
    const [{ data: organization }, { count: memberCount }] = await Promise.all([
      admin.from('organizations').select('seats,status').eq('id', invitation.organizationId).maybeSingle(),
      admin
        .from('organization_members')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', invitation.organizationId),
    ]);

    if (!organization || String((organization as AnyRow).status ?? '') !== 'active') {
      return NextResponse.json({ error: 'This organization is not active' }, { status: 409 });
    }

    const seats = Number((organization as AnyRow).seats ?? 1);
    if ((memberCount ?? 0) + 1 > seats) {
      return NextResponse.json({ error: 'This organization does not have an available seat' }, { status: 409 });
    }

    const { error: membershipError } = await admin.from('organization_members').insert({
      organization_id: invitation.organizationId,
      user_id: auth.user.id,
      role: invitation.role,
    });

    if (membershipError) {
      const { data: racedMembership } = await admin
        .from('organization_members')
        .select('id')
        .eq('organization_id', invitation.organizationId)
        .eq('user_id', auth.user.id)
        .maybeSingle();
      if (!racedMembership) {
        return NextResponse.json({ error: 'Failed to create membership' }, { status: 500 });
      }
    }
  }

  const nowIso = new Date().toISOString();
  await admin
    .from('organization_invitations')
    .update({ status: 'accepted', accepted_by: auth.user.id, accepted_at: nowIso, updated_at: nowIso })
    .eq('id', invitation.id)
    .eq('status', 'pending');

  await recordPartnerAuditEvent({
    organizationId: invitation.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'member_invitation_accepted',
    entityType: 'organization_invitation',
    entityId: invitation.id,
    metadata: { email: invitation.email, role: invitation.role, alreadyMember: Boolean(existingMembership) },
  });

  const { data: organization } = await admin
    .from('organizations')
    .select('id,name,slug,type,plan,status,seats')
    .eq('id', invitation.organizationId)
    .maybeSingle();

  return NextResponse.json({ ok: true, organization, alreadyMember: Boolean(existingMembership) });
}
