import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  canInviteMembers,
  canRemoveOrganizationMember,
  deriveInvitationEffectiveStatus,
  deriveOrganizationSeatUsage,
  normalizeOrganizationEmail,
  serializeOrganizationInvitation,
  type OrganizationMemberSummary,
} from '@/lib/partner/invitations';
import { createUnsubscribeToken, escapeEmailHtml, getEmailConfig, getPublicSiteUrl, getResendClient } from '@/lib/email';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const inviteSchema = z.object({
  organizationId: z.string().uuid(),
  email: z.string().trim().email().max(254),
  role: z.enum(['admin', 'member']).default('member'),
});

const removeSchema = z.object({
  organizationId: z.string().uuid(),
  invitationId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional(),
});

async function listMembersWithEmails(organizationId: string): Promise<OrganizationMemberSummary[]> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('organization_members')
    .select('id,user_id,role,created_at')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true })
    .limit(500);

  const rows = (data ?? []) as AnyRow[];
  return Promise.all(
    rows.map(async (row) => {
      const userId = String(row.user_id ?? '');
      let email = '';
      if (userId) {
        const userResult = await admin.auth.admin.getUserById(userId);
        email = userResult.data.user?.email ?? '';
      }
      return {
        id: String(row.id ?? ''),
        userId,
        email,
        role: row.role === 'owner' || row.role === 'admin' ? row.role : 'member',
        createdAt: String(row.created_at ?? ''),
      } satisfies OrganizationMemberSummary;
    }),
  );
}

async function getSeatUsage(organizationId: string) {
  const admin = getSupabaseAdmin();
  const { data: org } = await admin.from('organizations').select('seats').eq('id', organizationId).maybeSingle();
  const { count: memberCount } = await admin
    .from('organization_members')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', organizationId);
  const { count: pendingCount } = await admin
    .from('organization_invitations')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', organizationId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString());

  return deriveOrganizationSeatUsage({
    seats: typeof org?.seats === 'number' ? org.seats : Number(org?.seats ?? 1),
    activeMemberCount: memberCount ?? 0,
    pendingInvitationCount: pendingCount ?? 0,
  });
}

async function sendInvitationEmail(input: { email: string; organizationName: string; inviterEmail: string; invitationUrl: string }) {
  const config = getEmailConfig();
  const escapedOrg = escapeEmailHtml(input.organizationName);
  const escapedInviter = escapeEmailHtml(input.inviterEmail);
  const escapedUrl = escapeEmailHtml(input.invitationUrl);

  await getResendClient().emails.send({
    from: config.from,
    to: input.email,
    replyTo: config.replyTo,
    subject: `${input.organizationName} invited you to BLA Partner Portal`,
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
        <h2 style="color:#1d4ed8">You have been invited to join ${escapedOrg}</h2>
        <p>${escapedInviter} invited you to collaborate in the Business Lending Advocate Partner Portal.</p>
        <p><a href="${escapedUrl}" style="display:inline-block;background:#1d4ed8;color:white;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Accept Invitation</a></p>
        <p style="font-size:13px;color:#475569">This invitation expires in 14 days. If you were not expecting it, you can ignore this email.</p>
      </div>
    `,
  });
}

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const organizationId = req.nextUrl.searchParams.get('organizationId');
  if (!organizationId || !z.string().uuid().safeParse(organizationId).success) {
    return NextResponse.json({ error: 'A valid organizationId is required' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  const [members, invitationResult, seatUsage] = await Promise.all([
    listMembersWithEmails(organizationId),
    admin
      .from('organization_invitations')
      .select('id,organization_id,email,role,status,invited_by,expires_at,accepted_at,created_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(200),
    getSeatUsage(organizationId),
  ]);

  const invitations = ((invitationResult.data ?? []) as AnyRow[]).map(serializeOrganizationInvitation).map((invitation) => ({
    ...invitation,
    status: deriveInvitationEffectiveStatus(invitation),
  }));
  return NextResponse.json({ members, invitations, seatUsage, canManage: canInviteMembers(role) });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = inviteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid invitation', details: parsed.error.flatten() }, { status: 400 });
  }

  const actorRole = await getOrganizationMembershipRole(auth.user.id, parsed.data.organizationId);
  if (!canInviteMembers(actorRole)) {
    return NextResponse.json({ error: 'Owner or admin access is required' }, { status: 403 });
  }

  const entitlement = await getPartnerOrganizationEntitlement(parsed.data.organizationId);
  if (!entitlement) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }
  if (!entitlement.canWrite) {
    return NextResponse.json(partnerWorkspaceReadOnlyError(entitlement), { status: 402 });
  }

  const admin = getSupabaseAdmin();
  const email = normalizeOrganizationEmail(parsed.data.email);
  const nowIso = new Date().toISOString();
  await admin
    .from('organization_invitations')
    .update({ status: 'expired', updated_at: nowIso })
    .eq('organization_id', parsed.data.organizationId)
    .eq('status', 'pending')
    .lt('expires_at', nowIso);
  const members = await listMembersWithEmails(parsed.data.organizationId);
  if (members.some((member) => member.email.toLowerCase() === email)) {
    return NextResponse.json({ error: 'That person is already a member of this organization' }, { status: 409 });
  }

  const seatUsage = await getSeatUsage(parsed.data.organizationId);
  if (seatUsage.atCapacity) {
    return NextResponse.json({ error: 'All organization seats are currently used. Upgrade or remove a pending invitation first.' }, { status: 409 });
  }

  const { data: existingInvitation } = await admin
    .from('organization_invitations')
    .select('id')
    .eq('organization_id', parsed.data.organizationId)
    .eq('status', 'pending')
    .eq('email', email)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (existingInvitation) {
    return NextResponse.json({ error: 'A pending invitation already exists for this email' }, { status: 409 });
  }

  const { data: organization } = await admin
    .from('organizations')
    .select('name')
    .eq('id', parsed.data.organizationId)
    .maybeSingle();

  const { token, hash } = createUnsubscribeToken();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data: invitation, error } = await admin
    .from('organization_invitations')
    .insert({
      organization_id: parsed.data.organizationId,
      email,
      role: parsed.data.role,
      token_hash: hash,
      invited_by: auth.user.id,
      expires_at: expiresAt,
    })
    .select('id,organization_id,email,role,status,invited_by,expires_at,accepted_at,created_at')
    .single();

  if (error || !invitation) {
    return NextResponse.json({ error: 'Failed to create invitation' }, { status: 500 });
  }

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'member_invited',
    entityType: 'organization_invitation',
    entityId: String((invitation as AnyRow).id ?? ''),
    metadata: { email, role: parsed.data.role },
  });

  const invitationUrl = `${getPublicSiteUrl()}/partner/invite?token=${encodeURIComponent(token)}`;
  let emailSent = false;
  let emailError: string | null = null;
  try {
    await sendInvitationEmail({
      email,
      organizationName: String(organization?.name ?? 'Your organization'),
      inviterEmail: auth.user.email ?? 'A team member',
      invitationUrl,
    });
    emailSent = true;
  } catch (err) {
    emailError = err instanceof Error ? err.message : 'Email service is unavailable';
  }

  return NextResponse.json(
    {
      invitation: serializeOrganizationInvitation(invitation as AnyRow),
      invitationUrl,
      emailSent,
      emailError,
    },
    { status: 201 },
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = removeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.invitationId && !parsed.data.memberId)) {
    return NextResponse.json({ error: 'Invalid removal request' }, { status: 400 });
  }

  const actorRole = await getOrganizationMembershipRole(auth.user.id, parsed.data.organizationId);
  if (!canInviteMembers(actorRole)) {
    return NextResponse.json({ error: 'Owner or admin access is required' }, { status: 403 });
  }

  const entitlement = await getPartnerOrganizationEntitlement(parsed.data.organizationId);
  if (!entitlement) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }
  if (!entitlement.canWrite) {
    return NextResponse.json(partnerWorkspaceReadOnlyError(entitlement), { status: 402 });
  }

  const admin = getSupabaseAdmin();
  if (parsed.data.invitationId) {
    const { error } = await admin
      .from('organization_invitations')
      .update({ status: 'revoked', updated_at: new Date().toISOString() })
      .eq('id', parsed.data.invitationId)
      .eq('organization_id', parsed.data.organizationId)
      .eq('status', 'pending');

    if (error) {
      return NextResponse.json({ error: 'Failed to revoke invitation' }, { status: 500 });
    }
    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'member_invitation_revoked',
      entityType: 'organization_invitation',
      entityId: parsed.data.invitationId,
    });
    return NextResponse.json({ ok: true });
  }

  const memberId = parsed.data.memberId;
  if (!memberId) {
    return NextResponse.json({ error: 'Invalid removal request' }, { status: 400 });
  }

  const { data: target } = await admin
    .from('organization_members')
    .select('id,user_id,role')
    .eq('id', memberId)
    .eq('organization_id', parsed.data.organizationId)
    .maybeSingle();

  if (!target) {
    return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  }

  const { count: ownerCount } = await admin
    .from('organization_members')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', parsed.data.organizationId)
    .eq('role', 'owner');

  const removal = canRemoveOrganizationMember({
    actorRole: actorRole ?? 'member',
    actorUserId: auth.user.id,
    targetRole: String((target as AnyRow).role ?? 'member'),
    targetUserId: String((target as AnyRow).user_id ?? ''),
    ownerCount: ownerCount ?? 0,
  });

  if (!removal.allowed) {
    return NextResponse.json({ error: removal.reason ?? 'Cannot remove this member' }, { status: 409 });
  }

  const { error } = await admin
    .from('organization_members')
    .delete()
    .eq('id', memberId)
    .eq('organization_id', parsed.data.organizationId);

  if (error) {
    return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 });
  }

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'member_removed',
    entityType: 'organization_member',
    entityId: memberId,
    metadata: { targetUserId: String((target as AnyRow).user_id ?? ''), targetRole: String((target as AnyRow).role ?? '') },
  });

  return NextResponse.json({ ok: true });
}
