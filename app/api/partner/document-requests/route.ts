import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  serializeDocumentRequest,
  serializeDocumentRequestEvent,
  deriveDocumentRequestSummary,
} from '@/lib/partner/document-requests';
import { getOrganizationMembershipRole, getPartnerOrganizationEntitlement, partnerWorkspaceReadOnlyError } from '@/lib/server/partner-organization';
import { isApiUserFailure, requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { findLatestEvidenceDocumentForRequirement } from '@/lib/server/partner-document-requests';
import { escapeEmailHtml, getEmailConfig, getPublicSiteUrl, getResendClient } from '@/lib/email';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

const nullableText = (max: number) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value !== 'string') return value;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    },
    z.string().max(max).nullable(),
  );

const createRequestSchema = z.object({
  organizationId: z.string().uuid(),
  clientAccountId: z.string().uuid(),
  loanRequestId: z.string().uuid().nullable().optional(),
  requirementKey: z.string().trim().min(1).max(120).nullable().optional(),
  title: z.string().trim().min(3).max(180),
  description: nullableText(2000).optional(),
  dueDate: z.string().date().nullable().optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
});

async function attachEvents(requests: AnyRow[]) {
  const admin = getSupabaseAdmin();
  const requestIds = requests.map((row) => String(row.id ?? '')).filter(Boolean);
  if (requestIds.length === 0) return new Map<string, ReturnType<typeof serializeDocumentRequestEvent>[]>();

  const { data } = await admin
    .from('partner_document_request_events')
    .select('*')
    .in('request_id', requestIds)
    .order('created_at', { ascending: true })
    .limit(1000);

  const eventsByRequest = new Map<string, ReturnType<typeof serializeDocumentRequestEvent>[]>();
  for (const row of (data ?? []) as AnyRow[]) {
    const event = serializeDocumentRequestEvent(row);
    eventsByRequest.set(event.requestId, [...(eventsByRequest.get(event.requestId) ?? []), event]);
  }
  return eventsByRequest;
}

export async function GET(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const organizationId = req.nextUrl.searchParams.get('organizationId');
  const clientAccountId = req.nextUrl.searchParams.get('clientAccountId');
  if (!organizationId || !z.string().uuid().safeParse(organizationId).success) {
    return NextResponse.json({ error: 'A valid organizationId is required' }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, organizationId);
  if (!role) {
    return NextResponse.json({ error: 'Not a member of this organization' }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  let query = admin
    .from('partner_document_requests')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (clientAccountId && z.string().uuid().safeParse(clientAccountId).success) {
    query = query.eq('client_account_id', clientAccountId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: 'Failed to load document requests' }, { status: 500 });
  }

  const rows = (data ?? []) as AnyRow[];
  const eventsByRequest = await attachEvents(rows);
  const requests = rows.map((row) => {
    const request = serializeDocumentRequest(row);
    return { ...request, events: eventsByRequest.get(request.id) ?? [] };
  });

  return NextResponse.json({ requests, summary: deriveDocumentRequestSummary(requests) });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if (isApiUserFailure(auth)) return auth.response;

  const parsed = createRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid document request', details: parsed.error.flatten() }, { status: 400 });
  }

  const role = await getOrganizationMembershipRole(auth.user.id, parsed.data.organizationId);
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
  const { data: client } = await admin
    .from('client_accounts')
    .select('id,user_id,organization_id,email')
    .eq('id', parsed.data.clientAccountId)
    .eq('organization_id', parsed.data.organizationId)
    .maybeSingle();

  if (!client) {
    return NextResponse.json({ error: 'Client not found in this organization' }, { status: 404 });
  }

  if (parsed.data.loanRequestId) {
    if (!client.user_id) {
      return NextResponse.json({ error: 'This client has not created a loan request yet' }, { status: 400 });
    }
    const { data: loanRequest } = await admin
      .from('loan_requests')
      .select('id')
      .eq('id', parsed.data.loanRequestId)
      .eq('user_id', client.user_id)
      .maybeSingle();
    if (!loanRequest) {
      return NextResponse.json({ error: 'Loan request not found for this client' }, { status: 404 });
    }
  }

  if (parsed.data.requirementKey) {
    const { data: requirement } = await admin
      .from('document_requirements')
      .select('requirement_key')
      .eq('requirement_key', parsed.data.requirementKey)
      .in('service_type', ['loan_packaging', 'loan_brokering'])
      .eq('is_active', true)
      .maybeSingle();
    if (!requirement) {
      return NextResponse.json({ error: 'Requirement key does not match an active loan-package checklist item' }, { status: 400 });
    }
  }

  let effectiveLoanRequestId = parsed.data.loanRequestId ?? null;
  if (!effectiveLoanRequestId && parsed.data.requirementKey && client.user_id) {
    const { data: latestLoanRequest } = await admin
      .from('loan_requests')
      .select('id')
      .eq('user_id', client.user_id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    effectiveLoanRequestId = typeof (latestLoanRequest as AnyRow | null)?.id === 'string'
      ? String((latestLoanRequest as AnyRow).id)
      : null;
  }

  const existingEvidenceDocumentId = parsed.data.requirementKey && client.user_id
    ? await findLatestEvidenceDocumentForRequirement({
        admin,
        userId: String(client.user_id),
        loanRequestId: effectiveLoanRequestId,
        requirementKey: parsed.data.requirementKey,
      })
    : null;

  const nowIso = new Date().toISOString();
  const insertPayload: Record<string, unknown> = {
    organization_id: parsed.data.organizationId,
    client_account_id: parsed.data.clientAccountId,
    loan_request_id: effectiveLoanRequestId,
    requirement_key: parsed.data.requirementKey ?? null,
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    due_date: parsed.data.dueDate ?? null,
    priority: parsed.data.priority,
    requested_by: auth.user.id,
  };
  if (existingEvidenceDocumentId) {
    insertPayload.status = 'submitted';
    insertPayload.evidence_document_id = existingEvidenceDocumentId;
    insertPayload.submitted_at = nowIso;
    insertPayload.submission_note = 'Submitted automatically from matching evidence already present in the loan package.';
  }

  const { data: created, error } = await admin
    .from('partner_document_requests')
    .insert(insertPayload)
    .select('*')
    .single();

  if (error || !created) {
    return NextResponse.json({ error: 'Failed to create document request' }, { status: 500 });
  }

  const { data: event } = await admin
    .from('partner_document_request_events')
    .insert({
      request_id: created.id,
      organization_id: parsed.data.organizationId,
      actor_user_id: auth.user.id,
      actor_role: 'partner',
      event_type: 'created',
      body: `Requested ${parsed.data.title}`,
    })
    .select('*')
    .single();

  if (existingEvidenceDocumentId) {
    await admin.from('partner_document_request_events').insert({
      request_id: created.id,
      organization_id: parsed.data.organizationId,
      actor_user_id: null,
      actor_role: 'system',
      event_type: 'status_changed',
      body: 'Matching evidence already existed in the loan package.',
    });
  }

  await recordPartnerAuditEvent({
    organizationId: parsed.data.organizationId,
    actorUserId: auth.user.id,
    actorRole: 'partner',
    action: 'document_request_created',
    entityType: 'document_request',
    entityId: String((created as AnyRow).id ?? ''),
    clientAccountId: parsed.data.clientAccountId,
    metadata: { title: parsed.data.title, priority: parsed.data.priority, dueDate: parsed.data.dueDate ?? null, loanRequestId: effectiveLoanRequestId, autoSubmitted: Boolean(existingEvidenceDocumentId) },
  });

  let emailSent = false;
  const clientEmail = typeof (client as AnyRow).email === 'string' ? String((client as AnyRow).email) : null;
  if (clientEmail && !existingEvidenceDocumentId) {
    try {
      const { data: organization } = await admin
        .from('organizations')
        .select('name')
        .eq('id', parsed.data.organizationId)
        .maybeSingle();
      const organizationName = String((organization as AnyRow | null)?.name ?? 'Your financing partner');
      const dashboardUrl = `${getPublicSiteUrl()}/customer-dashboard`;
      const config = getEmailConfig();
      await getResendClient().emails.send({
        from: config.from,
        to: clientEmail,
        replyTo: config.replyTo,
        subject: `${organizationName} requested a document`,
        html: `
          <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
            <h2 style="color:#1d4ed8">Document requested: ${escapeEmailHtml(parsed.data.title)}</h2>
            <p>${escapeEmailHtml(organizationName)} requested a document for your financing file.</p>
            ${parsed.data.description ? `<p><strong>Instructions:</strong> ${escapeEmailHtml(parsed.data.description)}</p>` : ''}
            ${parsed.data.dueDate ? `<p><strong>Due date:</strong> ${escapeEmailHtml(parsed.data.dueDate)}</p>` : ''}
            <p><a href="${escapeEmailHtml(dashboardUrl)}" style="display:inline-block;background:#1d4ed8;color:white;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Open Your Dashboard</a></p>
          </div>
        `,
      });
      emailSent = true;
    } catch {
      emailSent = false;
    }
  }

  return NextResponse.json(
    {
      request: {
        ...serializeDocumentRequest(created as AnyRow),
        events: event ? [serializeDocumentRequestEvent(event as AnyRow)] : [],
      },
      emailSent,
    },
    { status: 201 },
  );
}
