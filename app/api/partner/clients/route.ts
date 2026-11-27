import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';
import { getOrganizationMembershipRole } from '@/lib/server/partner-organization';
import { getActiveClientLimitForPartnerPlan } from '@/lib/stripe/partner-billing';
import { sendClientAddedEmail } from '@/lib/server/partner-notifications';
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

async function notifyClientAdded(input: {
  organizationId: string;
  email: string;
  fullName?: string | null;
  businessName?: string | null;
}): Promise<boolean> {
  try {
    const admin = getSupabaseAdmin();
    const { data: organization } = await admin
      .from('organizations')
      .select('name')
      .eq('id', input.organizationId)
      .maybeSingle();
    await sendClientAddedEmail({
      email: input.email,
      organizationName: String((organization as Record<string, unknown> | null)?.name ?? 'Your financing partner'),
      fullName: input.fullName,
      businessName: input.businessName,
    });
    return true;
  } catch {
    return false;
  }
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

  const admin = getSupabaseAdmin();
  const email = parsed.data.email.toLowerCase();

  const { data: existing } = await admin
    .from('client_accounts')
    .select('id,organization_id')
    .eq('email', email)
    .maybeSingle();

  if (existing?.organization_id && existing.organization_id !== parsed.data.organizationId) {
    return NextResponse.json(
      { error: 'This client cannot be added to your organization. If you believe this is an error, contact support.' },
      { status: 409 },
    );
  }

  if (!existing || !existing.organization_id) {
    const [{ data: organization }, { count: clientCount }] = await Promise.all([
      admin.from('organizations').select('plan').eq('id', parsed.data.organizationId).maybeSingle(),
      admin
        .from('client_accounts')
        .select('*', { count: 'exact', head: true })
        .eq('organization_id', parsed.data.organizationId),
    ]);
    const clientLimit = getActiveClientLimitForPartnerPlan(
      typeof (organization as Record<string, unknown> | null)?.plan === 'string'
        ? String((organization as Record<string, unknown>).plan)
        : 'trial',
    );
    if ((clientCount ?? 0) >= clientLimit) {
      return NextResponse.json(
        { error: `Your current plan supports up to ${clientLimit} active clients. Upgrade your subscription to add more.` },
        { status: 409 },
      );
    }
  }

  if (existing) {
    const { data: updated, error } = await admin
      .from('client_accounts')
      .update({
        organization_id: parsed.data.organizationId as string,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id as string)
      .select('id,email,full_name,business_name')
      .single();

    if (error) {
      return NextResponse.json({ error: 'Failed to link client' }, { status: 500 });
    }
    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'client_linked',
      entityType: 'client_account',
      entityId: String((updated as Record<string, unknown>).id ?? ''),
      clientAccountId: String((updated as Record<string, unknown>).id ?? ''),
      metadata: { email, created: false },
    });
    const emailSent = existing.organization_id === parsed.data.organizationId
      ? false
      : await notifyClientAdded({
          organizationId: parsed.data.organizationId,
          email,
          fullName: typeof (updated as Record<string, unknown>).full_name === 'string' ? String((updated as Record<string, unknown>).full_name) : null,
          businessName: typeof (updated as Record<string, unknown>).business_name === 'string' ? String((updated as Record<string, unknown>).business_name) : null,
        });
    return NextResponse.json({ client: updated, created: false, emailSent }, { status: 200 });
  }

  const { data: created, error } = await admin
    .from('client_accounts')
    .insert({
      email,
      full_name: parsed.data.fullName ?? null,
      business_name: parsed.data.businessName ?? null,
      organization_id: parsed.data.organizationId,
    })
    .select('id,email,full_name,business_name')
    .single();

  if (error) {
    return NextResponse.json({ error: 'Failed to create client' }, { status: 500 });
  }

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'client_added',
    entityType: 'client_account',
    entityId: String((created as Record<string, unknown>).id ?? ''),
    clientAccountId: String((created as Record<string, unknown>).id ?? ''),
    metadata: { email, created: true },
  });
  const emailSent = await notifyClientAdded({
    organizationId: parsed.data.organizationId,
    email,
    fullName: parsed.data.fullName ?? null,
    businessName: parsed.data.businessName ?? null,
  });

  return NextResponse.json({ client: created, created: true, emailSent }, { status: 201 });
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

  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from('client_accounts')
    .update({ organization_id: null, updated_at: new Date().toISOString() })
    .eq('id', parsed.data.clientAccountId)
    .eq('organization_id', parsed.data.organizationId);

  if (error) {
    return NextResponse.json({ error: 'Failed to remove client' }, { status: 500 });
  }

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
