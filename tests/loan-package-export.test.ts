import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/loan-packaging/package/route';

const { storage, update, documents } = vi.hoisted(() => ({
  storage: { upload: vi.fn(), download: vi.fn(), createSignedUrl: vi.fn() },
  update: vi.fn(),
  documents: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/server/request-auth', () => ({
  requireApiUser: async () => ({ user: { id: 'borrower' } }), isApiUserFailure: () => false,
}));
vi.mock('@/lib/server/service-access', () => ({ resolveServiceAccessForUser: async () => ({ canAccessLoanPackaging: true }) }));
vi.mock('@/lib/server/admin-client-preview', () => ({ resolveDraftOwner: async () => ({ ok: true, userId: 'borrower' }) }));
vi.mock('@/lib/server/partner-workspace-settings', () => ({ getPartnerWorkspaceSettingsForBorrower: async () => null }));
vi.mock('@/lib/server/supabase-admin', () => ({
  getSupabaseAdmin: () => ({
    storage: { from: () => storage },
    from: (table: string) => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      update,
      insert: vi.fn(),
      maybeSingle: () => ({ data: { service_type: 'loan_packaging', cover_letter_status: 'draft' } }),
      order: () => ({ data: table === 'loan_request_documents' ? documents : table === 'document_requirements'
        ? ['tax', 'cover_letter'].map(requirement_key => ({ requirement_key, required: true, display_name: requirement_key }))
        : [] }),
    }),
  }),
}));

function build() {
  return POST(new NextRequest('https://example.invalid/api/loan-packaging/package', {
    method: 'POST',
    body: JSON.stringify({ loanRequestId: '74d40304-e970-4091-a7b3-b96d037bdc85' }),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  documents.length = 0;
  storage.upload.mockResolvedValue({});
  storage.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://example.invalid/working.zip' } });
  storage.download.mockResolvedValue({ data: new Blob(['sample evidence']) });
});

it('allows an empty workspace to download a checklist without marking delivery complete', async () => {
  const response = await build();
  expect(await response.json()).toMatchObject({ fileCount: 0, partial: true, downloadUrl: 'https://example.invalid/working.zip' });
  const archive = storage.upload.mock.calls[0]?.[1] as Buffer;
  expect(archive.readUInt32LE(0)).toBe(0x04034b50);
  expect(archive.includes('Outstanding items.txt')).toBe(true);
  expect(archive.includes('package-manifest.json')).toBe(true);
  expect(update).not.toHaveBeenCalled();
});

it('exports available evidence but not a previous PDF when the letter is now a draft', async () => {
  documents.push({ requirement_key: 'tax', status: 'uploaded', file_path: 'tax.pdf' },
    { requirement_key: 'cover_letter', status: 'generated', file_path: 'old.pdf' });
  expect(await (await build()).json()).toMatchObject({ fileCount: 1, partial: true });
  expect(storage.download).toHaveBeenCalledExactlyOnceWith('tax.pdf');
  expect(update).not.toHaveBeenCalled();
});

it('does not silently omit an uploaded file when storage fails', async () => {
  documents.push({ requirement_key: 'tax', status: 'uploaded', file_path: 'tax.pdf' });
  storage.download.mockResolvedValue({ error: { message: 'Unavailable' } });
  expect((await build()).status).toBe(409);
  expect(storage.upload).not.toHaveBeenCalled();
});
