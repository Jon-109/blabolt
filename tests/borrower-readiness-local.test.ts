import { afterEach, describe, expect, it, vi } from 'vitest';
import { BORROWER_READINESS_STORAGE_KEY } from '@/lib/borrower-readiness';
import { mergeAccountReadinessIntoLocalDraft } from '@/lib/client/borrower-readiness-local';

function installWindowMock() {
  const store = new Map<string, string>();
  const dispatchedEvents: unknown[] = [];
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
    dispatchEvent: (event: unknown) => {
      dispatchedEvents.push(event);
      return true;
    },
  });

  return { store, dispatchedEvents };
}

function readDraft(store: Map<string, string>) {
  const raw = store.get(BORROWER_READINESS_STORAGE_KEY);
  return raw ? JSON.parse(raw) as { input: Record<string, unknown>; updatedAt?: string } : null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mergeAccountReadinessIntoLocalDraft', () => {
  it('writes an account profile into an empty browser draft using the account timestamp', () => {
    const { store } = installWindowMock();

    mergeAccountReadinessIntoLocalDraft({
      accountInput: {
        firstName: 'Jordan',
        loanPurpose: 'Equipment Purchase',
        loanAmount: 150000,
      },
      accountUpdatedAt: '2026-01-01T00:00:00.000Z',
    });

    const draft = readDraft(store);
    expect(draft?.input).toMatchObject({
      firstName: 'Jordan',
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
    });
    expect(draft?.updatedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('preserves newer local borrower inputs while filling missing account details', () => {
    const { store } = installWindowMock();
    store.set(BORROWER_READINESS_STORAGE_KEY, JSON.stringify({
      input: {
        loanPurpose: 'Working Capital',
        loanAmount: 100000,
      },
      updatedAt: '2026-02-01T00:00:00.000Z',
    }));

    mergeAccountReadinessIntoLocalDraft({
      accountInput: {
        loanPurpose: 'Equipment Purchase',
        loanAmount: 150000,
        creditScore: 720,
      },
      accountUpdatedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(readDraft(store)?.input).toMatchObject({
      loanPurpose: 'Working Capital',
      loanAmount: 100000,
      creditScore: 720,
    });
  });

  it('prefers a newer account profile for conflicting borrower inputs', () => {
    const { store } = installWindowMock();
    store.set(BORROWER_READINESS_STORAGE_KEY, JSON.stringify({
      input: {
        loanPurpose: 'Working Capital',
        loanAmount: 100000,
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

    mergeAccountReadinessIntoLocalDraft({
      accountInput: {
        loanPurpose: 'Equipment Purchase',
        loanAmount: 150000,
      },
      accountUpdatedAt: '2026-02-01T00:00:00.000Z',
    });

    expect(readDraft(store)?.input).toMatchObject({
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
    });
  });


  it('keeps the newer local timestamp so the account import path does not loop', () => {
    const { store } = installWindowMock();
    store.set(BORROWER_READINESS_STORAGE_KEY, JSON.stringify({
      input: {
        loanPurpose: 'Working Capital',
        loanAmount: 100000,
      },
      updatedAt: '2026-02-01T00:00:00.000Z',
    }));

    mergeAccountReadinessIntoLocalDraft({
      accountInput: {
        loanPurpose: 'Working Capital',
        loanAmount: 100000,
        creditScore: 720,
      },
      accountUpdatedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(readDraft(store)?.updatedAt).toBe('2026-02-01T00:00:00.000Z');
  });

  it('does not repeatedly dispatch or rewrite an already synchronized account draft', () => {
    const { dispatchedEvents } = installWindowMock();
    const accountInput = {
      firstName: 'Jordan',
      loanPurpose: 'Equipment Purchase',
      loanAmount: 150000,
    };

    mergeAccountReadinessIntoLocalDraft({
      accountInput,
      accountUpdatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(dispatchedEvents).toHaveLength(1);

    mergeAccountReadinessIntoLocalDraft({
      accountInput,
      accountUpdatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(dispatchedEvents).toHaveLength(1);
  });

  it('does not allow an older browser draft to mask the account validated DSCR', () => {
    const { store } = installWindowMock();
    store.set(BORROWER_READINESS_STORAGE_KEY, JSON.stringify({
      input: {
        loanPurpose: 'Working Capital',
        validatedDscr: 1.05,
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

    mergeAccountReadinessIntoLocalDraft({
      accountInput: {
        loanPurpose: 'Equipment Purchase',
        validatedDscr: 1.42,
      },
      accountUpdatedAt: '2026-02-01T00:00:00.000Z',
    });

    expect(readDraft(store)?.input.validatedDscr).toBe(1.42);
  });

  it('does not mark a revised request validated using an older account report', () => {
    const { store } = installWindowMock();
    store.set(BORROWER_READINESS_STORAGE_KEY, JSON.stringify({
      input: { loanAmount: 250000 },
      updatedAt: '2026-02-01T00:00:00.000Z',
    }));
    mergeAccountReadinessIntoLocalDraft({
      accountInput: { loanAmount: 100000, validatedDscr: 1.42, validatedEbitda: 50000 },
      accountUpdatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(readDraft(store)?.input).toMatchObject({
      loanAmount: 250000, validatedDscr: null, validatedEbitda: null,
    });
  });
});
