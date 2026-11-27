export const PARTNER_DOCUMENT_REQUEST_STATUSES = [
  'open',
  'in_progress',
  'submitted',
  'approved',
  'rejected',
  'cancelled',
] as const;

export type PartnerDocumentRequestStatus = (typeof PARTNER_DOCUMENT_REQUEST_STATUSES)[number];

export const PARTNER_DOCUMENT_REQUEST_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type PartnerDocumentRequestPriority = (typeof PARTNER_DOCUMENT_REQUEST_PRIORITIES)[number];


export const ADHOC_SUPPORTING_DOCUMENT_REQUIREMENT_KEYS = [
  'additional_supporting_documents',
  'additional_supporting_documents_2',
  'additional_supporting_documents_3',
  'additional_supporting_documents_4',
  'additional_supporting_documents_5',
  'additional_supporting_documents_6',
  'additional_supporting_documents_7',
  'additional_supporting_documents_8',
  'additional_supporting_documents_9',
  'additional_supporting_documents_10',
] as const;

export function selectAdhocSupportingDocumentRequirementKey(usedRequirementKeys: Iterable<string>): string | null {
  const used = new Set(Array.from(usedRequirementKeys));
  return ADHOC_SUPPORTING_DOCUMENT_REQUIREMENT_KEYS.find((key) => !used.has(key)) ?? null;
}

export type PartnerDocumentRequestEventType = 'created' | 'status_changed' | 'note' | 'reviewed';

export type PartnerDocumentRequest = {
  id: string;
  organizationId: string;
  clientAccountId: string;
  loanRequestId: string | null;
  requirementKey: string | null;
  evidenceDocumentId: string | null;
  lastReminderSentAt: string | null;
  reminderCount: number;
  title: string;
  description: string | null;
  dueDate: string | null;
  priority: PartnerDocumentRequestPriority;
  status: PartnerDocumentRequestStatus;
  requestedBy: string;
  submittedAt: string | null;
  submissionNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PartnerDocumentRequestEvent = {
  id: string;
  requestId: string;
  organizationId: string;
  actorUserId: string | null;
  actorRole: 'partner' | 'borrower' | 'system';
  eventType: PartnerDocumentRequestEventType;
  body: string | null;
  createdAt: string;
};

const STATUS_SET = new Set<string>(PARTNER_DOCUMENT_REQUEST_STATUSES);
const PRIORITY_SET = new Set<string>(PARTNER_DOCUMENT_REQUEST_PRIORITIES);

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function normalizeDocumentRequestStatus(value: unknown): PartnerDocumentRequestStatus {
  return typeof value === 'string' && STATUS_SET.has(value) ? (value as PartnerDocumentRequestStatus) : 'open';
}

export function normalizeDocumentRequestPriority(value: unknown): PartnerDocumentRequestPriority {
  return typeof value === 'string' && PRIORITY_SET.has(value) ? (value as PartnerDocumentRequestPriority) : 'normal';
}

export function serializeDocumentRequest(row: Record<string, unknown>): PartnerDocumentRequest {
  return {
    id: String(row.id ?? ''),
    organizationId: String(row.organization_id ?? ''),
    clientAccountId: String(row.client_account_id ?? ''),
    loanRequestId: asNullableString(row.loan_request_id),
    requirementKey: asNullableString(row.requirement_key),
    evidenceDocumentId: asNullableString(row.evidence_document_id),
    lastReminderSentAt: asNullableString(row.last_reminder_sent_at),
    reminderCount: typeof row.reminder_count === 'number' ? row.reminder_count : Number(row.reminder_count ?? 0),
    title: String(row.title ?? ''),
    description: asNullableString(row.description),
    dueDate: asNullableString(row.due_date),
    priority: normalizeDocumentRequestPriority(row.priority),
    status: normalizeDocumentRequestStatus(row.status),
    requestedBy: String(row.requested_by ?? ''),
    submittedAt: asNullableString(row.submitted_at),
    submissionNote: asNullableString(row.submission_note),
    reviewedBy: asNullableString(row.reviewed_by),
    reviewedAt: asNullableString(row.reviewed_at),
    reviewNote: asNullableString(row.review_note),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function serializeDocumentRequestEvent(row: Record<string, unknown>): PartnerDocumentRequestEvent {
  const actorRole = row.actor_role === 'partner' || row.actor_role === 'borrower' ? row.actor_role : 'system';
  return {
    id: String(row.id ?? ''),
    requestId: String(row.request_id ?? ''),
    organizationId: String(row.organization_id ?? ''),
    actorUserId: asNullableString(row.actor_user_id),
    actorRole,
    eventType:
      row.event_type === 'status_changed' || row.event_type === 'note' || row.event_type === 'reviewed'
        ? row.event_type
        : 'created',
    body: asNullableString(row.body),
    createdAt: String(row.created_at ?? ''),
  };
}

export function isDocumentRequestTerminal(status: PartnerDocumentRequestStatus): boolean {
  return status === 'approved' || status === 'cancelled';
}

export function isDocumentRequestOverdue(
  request: Pick<PartnerDocumentRequest, 'dueDate' | 'status'>,
  now = new Date(),
): boolean {
  if (!request.dueDate || isDocumentRequestTerminal(request.status)) {
    return false;
  }

  const due = new Date(`${request.dueDate}T23:59:59.999Z`);
  return Number.isFinite(due.getTime()) && due.getTime() < now.getTime();
}

export function canPartnerReviewRequest(status: PartnerDocumentRequestStatus): boolean {
  return status === 'submitted';
}

export function canPartnerCancelRequest(status: PartnerDocumentRequestStatus): boolean {
  return !isDocumentRequestTerminal(status);
}

export function canBorrowerStartRequest(status: PartnerDocumentRequestStatus): boolean {
  return status === 'open' || status === 'rejected';
}

export function canBorrowerSubmitRequest(status: PartnerDocumentRequestStatus): boolean {
  return status === 'open' || status === 'in_progress' || status === 'rejected';
}

export function shouldAutoSubmitRequestForEvidence(input: {
  status: PartnerDocumentRequestStatus;
  requirementKey: string | null;
  loanRequestId: string | null;
  uploadedRequirementKey: string;
  uploadedLoanRequestId: string;
}): boolean {
  return (
    canBorrowerSubmitRequest(input.status) &&
    input.requirementKey === input.uploadedRequirementKey &&
    (input.loanRequestId === null || input.loanRequestId === input.uploadedLoanRequestId)
  );
}

export function shouldSendAutomaticDocumentRequestReminder(
  request: Pick<PartnerDocumentRequest, 'status' | 'dueDate' | 'lastReminderSentAt'>,
  now = new Date(),
): boolean {
  if (!['open', 'in_progress', 'rejected'].includes(request.status) || !request.dueDate) {
    return false;
  }

  const due = new Date(`${request.dueDate}T23:59:59.999Z`);
  if (!Number.isFinite(due.getTime())) return false;
  const reminderWindowStart = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  if (due.getTime() > reminderWindowStart.getTime()) return false;

  if (request.lastReminderSentAt) {
    const lastReminder = new Date(request.lastReminderSentAt);
    if (Number.isFinite(lastReminder.getTime()) && now.getTime() - lastReminder.getTime() < 20 * 60 * 60 * 1000) {
      return false;
    }
  }

  return true;
}

export function deriveDocumentRequestNextAction(
  request: Pick<PartnerDocumentRequest, 'status' | 'dueDate'>,
  perspective: 'partner' | 'borrower',
): string {
  if (request.status === 'approved') return 'No action needed';
  if (request.status === 'cancelled') return 'Request cancelled';
  if (perspective === 'borrower') {
    if (request.status === 'submitted') return 'Waiting for partner review';
    if (request.status === 'rejected') return 'Correct and resubmit';
    return isDocumentRequestOverdue(request) ? 'Submit overdue document' : 'Upload or confirm the requested document';
  }

  if (request.status === 'submitted') return 'Review submission';
  if (request.status === 'rejected') return 'Waiting for borrower correction';
  return isDocumentRequestOverdue(request) ? 'Follow up with borrower' : 'Waiting for borrower';
}

export function deriveDocumentRequestSummary(
  requests: Array<Pick<PartnerDocumentRequest, 'status' | 'dueDate'>>,
  now = new Date(),
) {
  const summary = {
    total: requests.length,
    open: 0,
    inProgress: 0,
    submitted: 0,
    approved: 0,
    rejected: 0,
    overdue: 0,
  };

  for (const request of requests) {
    if (request.status === 'open') summary.open += 1;
    if (request.status === 'in_progress') summary.inProgress += 1;
    if (request.status === 'submitted') summary.submitted += 1;
    if (request.status === 'approved') summary.approved += 1;
    if (request.status === 'rejected') summary.rejected += 1;
    if (isDocumentRequestOverdue(request, now)) summary.overdue += 1;
  }

  return summary;
}
