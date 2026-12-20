import {
  BORROWER_READINESS_STORAGE_KEY,
  calculateBorrowerReadiness,
  mergeBorrowerReadinessInputs,
  type BorrowerReadinessInput,
  type BorrowerReadinessResult,
} from '@/lib/borrower-readiness';

type StoredReadinessDraft = {
  input?: BorrowerReadinessInput;
  result?: BorrowerReadinessResult;
  source?: string;
  updatedAt?: string;
};

function parseTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIsoTimestamp(value: number): string {
  return new Date(value).toISOString();
}

function stableForComparison(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableForComparison(item));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, stableForComparison(item)]),
    );
  }
  return value;
}

function sameReadinessInput(left: unknown, right: unknown): boolean {
  return JSON.stringify(stableForComparison(left)) === JSON.stringify(stableForComparison(right));
}

function writeDraftAndNotify(draft: Required<Pick<StoredReadinessDraft, 'input' | 'result' | 'updatedAt'>> & Pick<StoredReadinessDraft, 'source'>) {
  window.localStorage.setItem(BORROWER_READINESS_STORAGE_KEY, JSON.stringify(draft));
  window.dispatchEvent(new CustomEvent('borrower-readiness-updated'));
}

export function readStoredReadinessDraft(): StoredReadinessDraft | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
    return raw ? JSON.parse(raw) as StoredReadinessDraft : null;
  } catch {
    return null;
  }
}

export function mergeAccountReadinessIntoLocalDraft(args: {
  accountInput: BorrowerReadinessInput | null | undefined;
  accountUpdatedAt?: string | null;
}): BorrowerReadinessInput | null {
  if (typeof window === 'undefined' || !args.accountInput) return null;

  const accountTimestamp = parseTimestamp(args.accountUpdatedAt);
  const localDraft = readStoredReadinessDraft();
  const localInput = localDraft?.input ?? null;

  if (!localInput) {
    const updatedAt = toIsoTimestamp(accountTimestamp || Date.now());
    writeDraftAndNotify({
      input: args.accountInput,
      result: calculateBorrowerReadiness(args.accountInput),
      source: 'account-readiness-profile',
      updatedAt,
    });
    return args.accountInput;
  }

  const localTimestamp = parseTimestamp(localDraft?.updatedAt);
  const preferAccount = accountTimestamp > 0 && accountTimestamp >= localTimestamp;
  const mergedInput = preferAccount
    ? mergeBorrowerReadinessInputs(localInput, args.accountInput)
    : mergeBorrowerReadinessInputs(args.accountInput, localInput);

  if (args.accountInput.validatedDscr != null) {
    mergedInput.validatedDscr = args.accountInput.validatedDscr;
  }
  if (args.accountInput.validatedEbitda != null) {
    mergedInput.validatedEbitda = args.accountInput.validatedEbitda;
  }

  const mergedTimestamp = Math.max(localTimestamp, accountTimestamp) || Date.now();
  if (sameReadinessInput(localInput, mergedInput) && localTimestamp === mergedTimestamp) {
    return mergedInput;
  }

  writeDraftAndNotify({
    input: mergedInput,
    result: calculateBorrowerReadiness(mergedInput),
    source: preferAccount ? 'account-readiness-profile' : localDraft?.source ?? 'local-readiness-draft',
    updatedAt: toIsoTimestamp(mergedTimestamp),
  });

  return mergedInput;
}
