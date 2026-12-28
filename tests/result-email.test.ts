import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST as resultEmail } from '@/app/api/dscr-results/email/route';
import { POST as contactEmail } from '@/app/api/send-contact-email/route';

vi.mock('server-only', () => ({}));

const update = vi.fn();
const send = vi.fn();
const result = {
  dscr: 1.5, monthlyNetIncome: 3000, totalMonthlyDebtService: 2000,
  currentMonthlyDebtService: 1000, proposedMonthlyPayment: 1000,
  loanPurpose: 'Working Capital', requestedAmount: 22000,
  interestRatePct: 8, termMonths: 24, downPaymentPct: 0,
};

function request(body: object) {
  return new NextRequest('https://example.com/', {
    method: 'POST', body: JSON.stringify({ email: 'borrower@example.com', ...body }),
  });
}

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('EMAIL_FROM', undefined);
  vi.stubEnv('EMAIL_INTERNAL_TO', 'team@example.com');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  send.mockReset().mockImplementation(() => Response.json({ id: 'message-id' }));
  update.mockClear();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { hostname, pathname } = new URL(url);
    const body = init.body && JSON.parse(String(init.body));
    if (hostname === 'api.resend.com') return send(body);
    if (hostname !== 'example.supabase.co') throw new Error('Unexpected host');
    if (pathname.endsWith('/consume_dscr_email_quota')) return Response.json([{ allowed: true }]);
    if (init.method === 'PATCH') update(body);
    return Response.json(init.method === 'POST' ? { id: 'lead-id' } : []);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('uses the same configured sender for contact and result emails, with separate recipients', async () => {
  vi.stubEnv('EMAIL_FROM', 'Results <results@example.com>');
  const contact = await contactEmail(request({
    firstName: 'Test', lastName: 'User', services: [], concerns: [],
    fundingAmount: '22000', loanPurpose: result.loanPurpose,
  }));
  expect(contact.status).toBe(200);
  expect(send).toHaveBeenNthCalledWith(1, expect.objectContaining({ from: 'Results <results@example.com>', to: ['team@example.com'] }));
  expect((await resultEmail(request({ result }))).status).toBe(200);
  expect(send).toHaveBeenNthCalledWith(2, expect.objectContaining({
    from: 'Results <results@example.com>', to: ['borrower@example.com'],
    reply_to: ['advocate@businesslendingadvocate.com', 'rosantina@businesslendingadvocate.com', 'jonathan@businesslendingadvocate.com'],
    bcc: ['advocate@businesslendingadvocate.com', 'rosantina@businesslendingadvocate.com', 'jonathan@businesslendingadvocate.com'],
    text: expect.stringContaining('Recommended next step:'),
    subject: expect.stringContaining('1.50x'),
  }));
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ result_email_status: 'sent', result_email_id: 'message-id' }));
});

it('does not blind-copy the direct recipient or copy the separate internal alert', async () => {
  expect((await resultEmail(request({ result, email: 'Jonathan@businesslendingadvocate.com' }))).status).toBe(200);
  expect(send).toHaveBeenNthCalledWith(1, expect.objectContaining({
    to: ['jonathan@businesslendingadvocate.com'],
    bcc: ['advocate@businesslendingadvocate.com', 'rosantina@businesslendingadvocate.com'],
  }));
  expect(send.mock.calls[1]?.[0]).not.toHaveProperty('bcc');
});

it('never sends borrower results from the sandbox and records provider rejection', async () => {
  send.mockImplementationOnce(() => Response.json({ message: 'Unverified domain' }, { status: 403 }));
  expect((await resultEmail(request({ result }))).status).toBe(502);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ from: 'Business Lending Advocate <advocate@businesslendingadvocate.com>' }));
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ result_email_status: 'failed' }));
  expect(send).toHaveBeenCalledTimes(1);
});

it('does not report a failed customer send when only the internal alert fails', async () => {
  send.mockResolvedValueOnce(Response.json({ id: 'accepted' })).mockRejectedValueOnce(new Error('offline'));
  expect((await resultEmail(request({ result }))).status).toBe(200);
  expect(send).toHaveBeenCalledTimes(2);
});
