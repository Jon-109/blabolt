import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPdfRenderToken,
  verifyPdfRenderToken,
  createScopedRenderToken,
  verifyScopedRenderToken,
} from '@/lib/server/pdf-render-token';

const SECRET = 'test-secret-for-render-tokens';

beforeEach(() => {
  process.env.PDF_RENDER_SECRET = SECRET;
});

afterEach(() => {
  delete process.env.PDF_RENDER_SECRET;
  vi.restoreAllMocks();
});

describe('createPdfRenderToken / verifyPdfRenderToken', () => {
  it('roundtrips a valid token', () => {
    const token = createPdfRenderToken('analysis-123', 'full');
    const payload = verifyPdfRenderToken(token);
    expect(payload).not.toBeNull();
    expect(payload?.analysisId).toBe('analysis-123');
    expect(payload?.type).toBe('full');
  });

  it('supports the summary type', () => {
    const token = createPdfRenderToken('analysis-123', 'summary');
    expect(verifyPdfRenderToken(token)?.type).toBe('summary');
  });

  it('rejects a tampered payload', () => {
    const token = createPdfRenderToken('analysis-123', 'full');
    const [encodedPayload, signature] = token.split('.') as [string, string];
    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    decoded.analysisId = 'attacker-controlled';
    const tamperedPayload = Buffer.from(JSON.stringify(decoded), 'utf8').toString('base64url');
    expect(verifyPdfRenderToken(`${tamperedPayload}.${signature}`)).toBeNull();
  });

  it('rejects a tampered signature', () => {
    const token = createPdfRenderToken('analysis-123', 'full');
    const [encodedPayload] = token.split('.') as [string];
    expect(verifyPdfRenderToken(`${encodedPayload}.invalidsignature`)).toBeNull();
  });

  it('rejects tokens signed with a different secret', () => {
    const token = createPdfRenderToken('analysis-123', 'full');
    process.env.PDF_RENDER_SECRET = 'different-secret';
    expect(verifyPdfRenderToken(token)).toBeNull();
  });

  it('rejects expired tokens', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const token = createPdfRenderToken('analysis-123', 'full', 5_000);
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000 + 6_000);
    expect(verifyPdfRenderToken(token)).toBeNull();
  });

  it('accepts a token within its ttl', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const token = createPdfRenderToken('analysis-123', 'full', 5_000);
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000 + 4_999);
    expect(verifyPdfRenderToken(token)).not.toBeNull();
  });

  it('rejects null, undefined, empty, and malformed tokens', () => {
    expect(verifyPdfRenderToken(null)).toBeNull();
    expect(verifyPdfRenderToken(undefined)).toBeNull();
    expect(verifyPdfRenderToken('')).toBeNull();
    expect(verifyPdfRenderToken('no-signature')).toBeNull();
    expect(verifyPdfRenderToken('.')).toBeNull();
    expect(verifyPdfRenderToken('a.b.c')).toBeNull();
  });

  it('rejects a payload with an invalid type field', () => {
    const payload = Buffer.from(
      JSON.stringify({ analysisId: 'x', type: 'admin', exp: Date.now() + 60_000 }),
      'utf8',
    ).toString('base64url');
    // Sign it correctly with the real secret so only the type validation can reject it.
    const { createHmac } = require('crypto');
    const sig = createHmac('sha256', SECRET).update(payload).digest('base64url');
    expect(verifyPdfRenderToken(`${payload}.${sig}`)).toBeNull();
  });

  it('throws when no secret is configured', () => {
    delete process.env.PDF_RENDER_SECRET;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => createPdfRenderToken('x', 'full')).toThrow();
  });
});

describe('createScopedRenderToken / verifyScopedRenderToken', () => {
  it('roundtrips with matching scope and resource', () => {
    const token = createScopedRenderToken('cover-letter', 'loan-1');
    expect(verifyScopedRenderToken(token, 'cover-letter', 'loan-1')).toBe(true);
  });

  it('rejects a token used for the wrong resource (no token reuse across documents)', () => {
    const token = createScopedRenderToken('cover-letter', 'loan-1');
    expect(verifyScopedRenderToken(token, 'cover-letter', 'loan-2')).toBe(false);
  });

  it('rejects a token used for the wrong scope', () => {
    const token = createScopedRenderToken('cover-letter', 'loan-1');
    expect(verifyScopedRenderToken(token, 'template', 'loan-1')).toBe(false);
  });

  it('rejects expired tokens', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const token = createScopedRenderToken('cover-letter', 'loan-1', 5_000);
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000 + 6_000);
    expect(verifyScopedRenderToken(token, 'cover-letter', 'loan-1')).toBe(false);
  });

  it('rejects tampered and malformed tokens', () => {
    const token = createScopedRenderToken('cover-letter', 'loan-1');
    const [encodedPayload] = token.split('.') as [string];
    expect(verifyScopedRenderToken(`${encodedPayload}.bad`, 'cover-letter', 'loan-1')).toBe(false);
    expect(verifyScopedRenderToken(null, 'cover-letter', 'loan-1')).toBe(false);
    expect(verifyScopedRenderToken('garbage', 'cover-letter', 'loan-1')).toBe(false);
  });

  it('rejects tokens signed with a different secret', () => {
    const token = createScopedRenderToken('cover-letter', 'loan-1');
    process.env.PDF_RENDER_SECRET = 'different-secret';
    expect(verifyScopedRenderToken(token, 'cover-letter', 'loan-1')).toBe(false);
  });
});
