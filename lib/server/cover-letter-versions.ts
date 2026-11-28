import type { SupabaseClient } from '@supabase/supabase-js';
import {
  mapCoverLetterVersion,
  nextCoverLetterVersionNumber,
  type CoverLetterReviewStatus,
  type CoverLetterVersion,
} from '@/lib/loan-packaging/cover-letter-versions';

const VERSION_COLUMNS = 'id,loan_request_id,user_id,version_number,content,inputs,generation_spec_version,source,review_status,submitted_at,submitted_by,reviewed_at,reviewed_by,review_notes,created_by,created_at';

function isMissingVersionTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || Boolean(error.message?.includes('cover_letter_versions'));
}

function warnVersionError(operation: string, error: unknown) {
  console.warn(`[cover-letter-versions] ${operation} failed`, error);
}

export async function listCoverLetterVersions(
  admin: SupabaseClient,
  loanRequestId: string,
  limit = 20,
): Promise<CoverLetterVersion[]> {
  const { data, error } = await admin
    .from('cover_letter_versions')
    .select(VERSION_COLUMNS)
    .eq('loan_request_id', loanRequestId)
    .order('version_number', { ascending: false })
    .limit(limit);

  if (error) {
    if (!isMissingVersionTableError(error)) warnVersionError('list', error);
    return [];
  }

  return (data ?? []).map((row) => mapCoverLetterVersion(row as Record<string, unknown>));
}

export async function createCoverLetterVersion(
  admin: SupabaseClient,
  input: {
    loanRequestId: string;
    userId: string;
    content: string;
    inputs?: Record<string, unknown>;
    generationSpecVersion?: string | null;
    source: 'ai' | 'fallback' | 'manual_edit' | 'partner_edit' | 'backfill';
    reviewStatus?: CoverLetterReviewStatus;
    submittedAt?: string | null;
    submittedBy?: string | null;
    reviewedAt?: string | null;
    reviewedBy?: string | null;
    reviewNotes?: string | null;
    createdBy?: string | null;
  },
): Promise<CoverLetterVersion | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data: existingRows, error: existingError } = await admin
      .from('cover_letter_versions')
      .select('version_number')
      .eq('loan_request_id', input.loanRequestId)
      .order('version_number', { ascending: false })
      .limit(10);

    if (existingError) {
      if (!isMissingVersionTableError(existingError)) warnVersionError('read-next-version', existingError);
      return null;
    }

    const versionNumber = nextCoverLetterVersionNumber(
      (existingRows ?? []).map((row) => ({ versionNumber: Number((row as Record<string, unknown>).version_number ?? 0) })),
    );

    const { data, error } = await admin
      .from('cover_letter_versions')
      .insert({
        loan_request_id: input.loanRequestId,
        user_id: input.userId,
        version_number: versionNumber,
        content: input.content,
        inputs: input.inputs ?? {},
        generation_spec_version: input.generationSpecVersion ?? null,
        source: input.source,
        review_status: input.reviewStatus ?? 'draft',
        submitted_at: input.submittedAt ?? null,
        submitted_by: input.submittedBy ?? null,
        reviewed_at: input.reviewedAt ?? null,
        reviewed_by: input.reviewedBy ?? null,
        review_notes: input.reviewNotes ?? null,
        created_by: input.createdBy ?? null,
      })
      .select(VERSION_COLUMNS)
      .single();

    if (!error && data) {
      return mapCoverLetterVersion(data as Record<string, unknown>);
    }

    if (error?.code !== '23505' || attempt === 1) {
      if (!isMissingVersionTableError(error)) warnVersionError('create', error);
      return null;
    }
  }

  return null;
}

export async function transitionCoverLetterVersion(
  admin: SupabaseClient,
  versionId: string,
  patch: {
    reviewStatus: CoverLetterReviewStatus;
    submittedAt?: string | null;
    submittedBy?: string | null;
    reviewedAt?: string | null;
    reviewedBy?: string | null;
    reviewNotes?: string | null;
  },
): Promise<CoverLetterVersion | null> {
  const update: Record<string, unknown> = { review_status: patch.reviewStatus };
  if (patch.submittedAt !== undefined) update.submitted_at = patch.submittedAt;
  if (patch.submittedBy !== undefined) update.submitted_by = patch.submittedBy;
  if (patch.reviewedAt !== undefined) update.reviewed_at = patch.reviewedAt;
  if (patch.reviewedBy !== undefined) update.reviewed_by = patch.reviewedBy;
  if (patch.reviewNotes !== undefined) update.review_notes = patch.reviewNotes;

  const { data, error } = await admin
    .from('cover_letter_versions')
    .update(update)
    .eq('id', versionId)
    .select(VERSION_COLUMNS)
    .single();

  if (error || !data) {
    if (!isMissingVersionTableError(error)) warnVersionError('transition', error);
    return null;
  }

  return mapCoverLetterVersion(data as Record<string, unknown>);
}
