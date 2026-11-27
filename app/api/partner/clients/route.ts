import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { getActiveClientLimitForPartnerPlan } from '@/lib/stripe/partner-billing';
import { issueClientInvitation } from '@/lib/server/client-invitations';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';

const addClientSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().max(120).optional(),
  businessName: z.string().trim().max(160).optional(),
  organizationId: z.string().uuid(),
});

const removeClientSchema = z.object({
  clientAccountId: z.string().uuid(),
  organizationId: z.string().uuid(),
});

async function requireOrgMembership(userId: string, organizationId: string) {
  return getOrganizationMembershipRole(userId, organizationId);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = addClientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid client details' }, { status: 400 });
  }

  const access = await resolvePartnerAccessForUser(auth.user);
  if (!access.canManageClients) {
    return NextResponse.json({ error: 'Partner access required' }, { status: 403 });
  }

  const role = await requireOrgMembership(auth.user.id, parsed.data.organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const entitlement = await getPartnerOrganizationEntitlement(parsed.data.organizationId);
  if (!entitlement) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }
  if (!entitlement.canWrite) {
    return NextResponse.json(partnerWorkspaceReadOnlyError(entitlement), { status: 402 });
  }

  const admin = getSupabaseAdmin();
  const email = parsed.data.email.toLowerCase();

  const { data: existing } = await admin
    .from('client_accounts')
    .select('id,organization_id,user_id,claimed_at,email,full_name,business_name')
    .eq('email', email)
    .maybeSingle();

  if (existing?.organization_id && existing.organization_id !== parsed.data.organizationId) {
    return NextResponse.json(
      { error: 'This client cannot be added to your organization. If you believe this is an error, contact support.' },
      { status: 409 },
    );
  }

  const existingRow = (existing as Record<string, unknown> | null) ?? null;
  const alreadyInOrganization = existingRow?.organization_id === parsed.data.organizationId;
  const existingHasUser = Boolean(existingRow?.user_id);
  const needsNewWorkspaceConnection = !existingRow || (!alreadyInOrganization && !existingHasUser);

  if (needsNewWorkspaceConnection || (!alreadyInOrganization && existingHasUser)) {
    const [{ data: organization }, { count: clientCount }, { data: pendingInvitationRows }] = await Promise.all([
      admin.from('organizations').select('plan').eq('id', parsed.data.organizationId).maybeSingle(),
      admin
        .from('client_accounts')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', parsed.data.organizationId),
      admin
        .from('client_invitations')
        .select('client_account_id')
        .eq('organization_id', parsed.data.organizationId)
        .eq('status', 'pending')
        .limit(500),
    ]);

    const pendingRows = (pendingInvitationRows ?? []) as Array<Record<string, unknown>>;
    const pendingClientIds = pendingRows.map((row) => String(row.client_account_id ?? '')).filter(Boolean);
    const { data: pendingAccountRows } = pendingClientIds.length
      ? await admin
          .from('client_accounts')
          .select('id,organization_id')
          .in('id', pendingClientIds)
          .limit(500)
      : { data: [] };
    const currentClientId = existingRow?.id ? String(existingRow.id) : null;
    const alreadyPendingForClient = Boolean(currentClientId && pendingRows.some((row) => String(row.client_account_id ?? '') === currentClientId));
    const unassignedPendingCount = ((pendingAccountRows ?? []) as Array<Record<string, unknown>>)
      .filter((row) => !row.organization_id)
      .length;
    const usageIncrement = alreadyPendingForClient ? 0 : 1;

    const clientLimit = getActiveClientLimitForPartnerPlan(
      typeof (organization as Record<string, unknown> | null)?.plan === 'string'
        ? String((organization as Record<string, unknown>).plan)
        : 'trial',
    );
    if ((clientCount ?? 0) + unassignedPendingCount + usageIncrement > clientLimit) {
      return NextResponse.json(
        { error: `Your current plan supports up to ${clientLimit} active or invited clients. Upgrade your subscription to add more.` },
        { status: 409 },
      );
    }
  }

  if (existingRow) {
    let clientRow: Record<string, unknown> = existingRow;

    if (!alreadyInOrganization && !existingHasUser) {
      const { data: updated, error } = await admin
        .from('client_accounts')
        .update({
          organization_id: parsed.data.organizationId as string,
          updated_at: new Date().toISOString(),
        })
        .eq('id', String(existingRow.id))
        .select('id,email,full_name,business_name,organization_id,user_id,claimed_at')
        .single();

      if (error || !updated) {
        return NextResponse.json({ error: 'Failed to link client' }, { status: 500 });
      }
      clientRow = updated as Record<string, unknown>;
    }

    if (alreadyInOrganization && existingHasUser) {
      return NextResponse.json({ client: clientRow, created: false, invitationSent: false, pendingAcceptance: false }, { status: 200 });
    }

    try {
      const invitation = await issueClientInvitation({
        admin,
        organizationId: parsed.data.organizationId,
        clientAccountId: String(clientRow.id),
        email,
        invitedBy: auth.user.id,
        inviterEmail: auth.user.email,
        fullName: typeof clientRow.full_name === 'string' ? clientRow.full_name : parsed.data.fullName ?? null,
        businessName: typeof clientRow.business_name === 'string' ? clientRow.business_name : parsed.data.businessName ?? null,
      });

      await recordPartnerAuditEvent({
        organizationId: parsed.data.organizationId,
        actorUserId: auth.user.id,
        actorRole: 'partner',
        action: alreadyInOrganization ? 'client_invitation_resent' : 'client_invited',
        entityType: 'client_account',
        entityId: String(clientRow.id ?? ''),
        clientAccountId: String(clientRow.id ?? ''),
        metadata: { email, created: false, pendingAcceptance: true },
      });

      return NextResponse.json(
        {
          client: clientRow,
          created: false,
          invitationSent: invitation.emailSent,
          invitationUrl: invitation.invitationUrl,
          emailError: invitation.emailError,
          pendingAcceptance: true,
        },
        { status: 200 },
      );
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Failed to create client invitation' },
        { status: 500 },
      );
    }
  }

  const { data: created, error } = await admin
    .from('client_accounts')
    .insert({
      email,
      full_name: parsed.data.fullName ?? null,
      business_name: parsed.data.businessName ?? null,
      organization_id: parsed.data.organizationId,
    })
    .select('id,email,full_name,business_name,organization_id,user_id,claimed_at')
    .single();

  if (error || !created) {
    return NextResponse.json({ error: 'Failed to create client' }, { status: 500 });
  }

  try {
    const invitation = await issueClientInvitation({
      admin,
      organizationId: parsed.data.organizationId,
      clientAccountId: String((created as Record<string, unknown>).id),
      email,
      invitedBy: auth.user.id,
      inviterEmail: auth.user.email,
      fullName: parsed.data.fullName ?? null,
      businessName: parsed.data.businessName ?? null,
    });

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_added',
      entityType: 'client_account',
      entityId: String((created as Record<string, unknown>).id ?? ''),
      clientAccountId: String((created as Record<string, unknown>).id ?? ''),
      metadata: { email, created: true, pendingAcceptance: true },
    });

    return NextResponse.json(
      {
        client: created,
        created: true,
        invitationSent: invitation.emailSent,
        invitationUrl: invitation.invitationUrl,
        emailError: invitation.emailError,
        pendingAcceptance: true,
      },
      { status: 201 },
    );
  } catch (invitationError) {
    return NextResponse.json(
      { error: invitationError instanceof Error ? invitationError.message : 'Client created, but invitation creation failed' },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = removeClientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const role = await requireOrgMembership(auth.user.id, parsed.data.organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const entitlement = await getPartnerOrganizationEntitlement(parsed.data.organizationId);
  if (!entitlement) {
    return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
  }
  if (!entitlement.canWrite) {
    return NextResponse.json(partnerWorkspaceReadOnlyError(entitlement), { status: 402 });
  }

  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from('client_accounts')
    .update({ organization_id: null, updated_at: new Date().toISOString() })
    .eq('id', parsed.data.clientAccountId)
    .eq('organization_id', parsed.data.organizationId);

  if (error) {
    return NextResponse.json({ error: 'Failed to remove client' }, { status: 500 });
  }

  await admin
    .from('client_invitations')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('client_account_id', parsed.data.clientAccountId)
    .eq('organization_id', parsed.data.organizationId)
    .eq('status', 'pending');

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'client_removed',
    entityType: 'client_account',
    entityId: parsed.data.clientAccountId,
    clientAccountId: parsed.data.clientAccountId,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
