import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { getOrganizationClient, partnerApiErrorResponse, requirePartnerOrganizationWriteAccess } from '@/lib/server/partner-portfolio';
import { approveCoverLetterAndStorePdf } from '@/lib/server/cover-letter-approval';
import { createCoverLetterVersion, listCoverLetterVersions, transitionCoverLetterVersion } from '@/lib/server/cover-letter-versions';

export const runtime = 'nodejs';

const reviewSchema = z.object({
  organizationId: z.string().uuid(),
  action: z.enum(['approve', 'request_changes']),
  reviewNotes: z.string().trim().max(3000).optional().nullable(),
});

type RouteContext = { params: Promise<{ clientId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;

  try {
    const { clientId } = await context.params;
    const parsed = reviewSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid cover-letter review request' }, { status: 400 });

    const reviewNotes = parsed.data.reviewNotes?.trim() || null;
    if (parsed.data.action === 'request_changes' && !reviewNotes) {
      return NextResponse.json({ error: 'Review notes are required when requesting changes.' }, { status: 400 });
    }

    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    const client = await getOrganizationClient(clientId, parsed.data.organizationId);
    const borrowerUserId = typeof client.user_id === 'string' ? client.user_id : null;
    if (!borrowerUserId) {
      return NextResponse.json({ error: 'The client must accept their invitation before cover-letter review is available.' }, { status: 409 });
    }

    const admin = getSupabaseAdmin();
    const { data: loanRequest } = await admin
      .from('loan_requests')
      .select('id,user_id,cover_letter_content,cover_letter_inputs,cover_letter_status')
      .eq('user_id', borrowerUserId)
      .in('status', ['draft', 'in_progress', 'submitted', 'completed'])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!loanRequest?.id) {
      return NextResponse.json({ error: 'No active loan packaging request exists for this client.' }, { status: 404 });
    }

    const loanRequestId = String(loanRequest.id);
    let versions = await listCoverLetterVersions(admin, loanRequestId, 8);
    let latest = versions[0] ?? null;

    // Backfill protects workspaces created before relational version history existed.
    if (!latest && typeof loanRequest.cover_letter_content === 'string' && loanRequest.cover_letter_content.trim().length >= 50) {
      latest = await createCoverLetterVersion(admin, {
        loanRequestId,
        userId: borrowerUserId,
        content: loanRequest.cover_letter_content,
        inputs: loanRequest.cover_letter_inputs && typeof loanRequest.cover_letter_inputs === 'object' && !Array.isArray(loanRequest.cover_letter_inputs)
          ? loanRequest.cover_letter_inputs as Record<string, unknown>
          : {},
        generationSpecVersion: null,
        source: 'backfill',
        reviewStatus: loanRequest.cover_letter_status === 'in_review' ? 'in_review' : 'draft',
        createdBy: borrowerUserId,
      });
      versions = latest ? [latest] : [];
    }

    if (!latest) {
      return NextResponse.json({ error: 'No cover-letter version exists for review yet.' }, { status: 404 });
    }
    if (latest.reviewStatus !== 'in_review') {
      return NextResponse.json({ error: 'The current cover-letter version is not awaiting partner review.' }, { status: 409 });
    }

    const nowIso = new Date().toISOString();

    if (parsed.data.action === 'request_changes') {
      const transitioned = await transitionCoverLetterVersion(admin, latest.id, {
        reviewStatus: 'changes_requested',
        reviewedAt: nowIso,
        reviewedBy: auth.user.id,
        reviewNotes,
      });
      if (!transitioned) {
        return NextResponse.json({ error: 'Failed to record the cover-letter review decision.' }, { status: 500 });
      }

      const { error: loanRequestError } = await admin
        .from('loan_requests')
        .update({ cover_letter_status: 'changes_requested', updated_at: nowIso })
        .eq('id', loanRequestId)
        .eq('user_id', borrowerUserId);
      if (loanRequestError) {
        return NextResponse.json({ error: loanRequestError.message }, { status: 500 });
      }

      await recordPartnerAuditEvent({
        organizationId: parsed.data.organizationId,
        actorUserId: auth.user.id,
        actorRole: 'partner',
        action: 'cover_letter_changes_requested',
        entityType: 'cover_letter_version',
        entityId: latest.id,
        clientAccountId: clientId,
        metadata: { loanRequestId, versionNumber: latest.versionNumber },
      });

      return NextResponse.json({ coverLetterVersion: transitioned, coverLetterStatus: 'changes_requested' });
    }

    try {
      await approveCoverLetterAndStorePdf({
        req,
        admin,
        userId: borrowerUserId,
        loanRequestId,
        content: latest.content,
        approvalSource: 'partner_review',
        approvedByUserId: auth.user.id,
      });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Failed to approve cover letter' },
        { status: 500 },
      );
    }

    const transitioned = await transitionCoverLetterVersion(admin, latest.id, {
      reviewStatus: 'approved',
      reviewedAt: nowIso,
      reviewedBy: auth.user.id,
      reviewNotes,
    });
    if (!transitioned) {
      return NextResponse.json({ error: 'Cover letter PDF was approved, but the review decision could not be recorded.' }, { status: 500 });
    }

    await recordPartnerAuditEvent({
      organizationId: parsed.data.organizationId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      action: 'cover_letter_approved',
      entityType: 'cover_letter_version',
      entityId: latest.id,
      clientAccountId: clientId,
      metadata: { loanRequestId, versionNumber: latest.versionNumber },
    });

    return NextResponse.json({ coverLetterVersion: transitioned, coverLetterStatus: 'approved' });
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
