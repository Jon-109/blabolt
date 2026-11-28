import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApiIdentity } from '@/lib/server/admin-api-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const runtime = 'nodejs';

type AnyRow = Record<string, unknown>;

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiIdentity(req);
  if (!auth.ok) return auth.response;

  const submissionId = req.nextUrl.searchParams.get('submissionId');
  const requirementKey = req.nextUrl.searchParams.get('requirementKey');
  if (!submissionId || !requirementKey) {
    return NextResponse.json({ error: 'submissionId and requirementKey are required.' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('loan_package_submissions')
    .select('id,document_manifest,broker_fee_agreement')
    .eq('id', submissionId)
    .maybeSingle();

  const submission = (data as AnyRow | null) ?? null;
  if (!submission) {
    return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });
  }

  const manifest = Array.isArray(submission.document_manifest) ? submission.document_manifest as AnyRow[] : [];
  const brokerAgreement = submission.broker_fee_agreement && typeof submission.broker_fee_agreement === 'object' && !Array.isArray(submission.broker_fee_agreement)
    ? submission.broker_fee_agreement as AnyRow
    : {};
  const document = requirementKey === 'broker_fee_agreement'
    ? brokerAgreement
    : manifest.find((entry) => String(entry.requirementKey ?? '') === requirementKey);
  if (!document) {
    return NextResponse.json({ error: 'Document not found in immutable submission manifest.' }, { status: 404 });
  }

  const bucket = text(document.snapshotBucket);
  const path = text(document.snapshotFilePath);
  if (!bucket || !path) {
    return NextResponse.json({ error: 'This document does not have an immutable storage copy.' }, { status: 409 });
  }

  const signed = await admin.storage.from(bucket).createSignedUrl(path, 60 * 10, {
    download: text(document.originalFileName) ?? true,
  });

  if (signed.error || !signed.data?.signedUrl) {
    return NextResponse.json({ error: signed.error?.message ?? 'Failed to create document download URL.' }, { status: 500 });
  }

  return NextResponse.redirect(signed.data.signedUrl);
}
