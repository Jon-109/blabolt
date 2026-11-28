export type CoverLetterReviewStatus = 'draft' | 'in_review' | 'changes_requested' | 'approved';

export type CoverLetterVersion = {
  id: string;
  loanRequestId: string;
  userId: string;
  versionNumber: number;
  content: string;
  inputs: Record<string, unknown>;
  generationSpecVersion: string | null;
  source: string;
  reviewStatus: CoverLetterReviewStatus;
  submittedAt: string | null;
  submittedBy: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNotes: string | null;
  createdBy: string | null;
  createdAt: string;
};

type AnyRow = Record<string, unknown>;

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function asStatus(value: unknown): CoverLetterReviewStatus {
  return value === 'in_review' || value === 'changes_requested' || value === 'approved' ? value : 'draft';
}

export function mapCoverLetterVersion(row: AnyRow): CoverLetterVersion {
  return {
    id: String(row.id ?? ''),
    loanRequestId: String(row.loan_request_id ?? ''),
    userId: String(row.user_id ?? ''),
    versionNumber: Number(row.version_number ?? 0),
    content: String(row.content ?? ''),
    inputs: row.inputs && typeof row.inputs === 'object' && !Array.isArray(row.inputs) ? row.inputs as Record<string, unknown> : {},
    generationSpecVersion: asText(row.generation_spec_version),
    source: String(row.source ?? 'manual_edit'),
    reviewStatus: asStatus(row.review_status),
    submittedAt: asText(row.submitted_at),
    submittedBy: asText(row.submitted_by),
    reviewedAt: asText(row.reviewed_at),
    reviewedBy: asText(row.reviewed_by),
    reviewNotes: asText(row.review_notes),
    createdBy: asText(row.created_by),
    createdAt: String(row.created_at ?? ''),
  };
}

export function sortCoverLetterVersions<T extends { versionNumber: number }>(versions: T[]): T[] {
  return [...versions].sort((left, right) => right.versionNumber - left.versionNumber);
}

export function latestCoverLetterVersion<T extends { versionNumber: number }>(versions: T[]): T | null {
  return sortCoverLetterVersions(versions)[0] ?? null;
}

export function nextCoverLetterVersionNumber(versions: Array<{ versionNumber: number }>): number {
  return versions.reduce((max, version) => Math.max(max, version.versionNumber), 0) + 1;
}

export function coverLetterReviewStatusLabel(status: CoverLetterReviewStatus): string {
  switch (status) {
    case 'in_review': return 'In partner review';
    case 'changes_requested': return 'Changes requested';
    case 'approved': return 'Approved';
    default: return 'Draft';
  }
}

export function deriveCoverLetterReviewSummary(versions: CoverLetterVersion[]) {
  const latest = latestCoverLetterVersion(versions);
  const latestApproved = sortCoverLetterVersions(versions).find((version) => version.reviewStatus === 'approved') ?? null;
  return {
    latest,
    latestApproved,
    isPendingPartnerReview: latest?.reviewStatus === 'in_review',
    hasRequestedChanges: latest?.reviewStatus === 'changes_requested',
    currentVersionIsApproved: latest != null && latest.reviewStatus === 'approved',
  };
}
