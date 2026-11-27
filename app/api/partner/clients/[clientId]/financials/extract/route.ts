import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { runPartnerFinancialExtraction } from '@/lib/server/partner-financial-extraction';
import { getOrganizationClient, partnerApiErrorResponse, requirePartnerOrganizationWriteAccess } from '@/lib/server/partner-portfolio';

export const runtime = 'nodejs';
export const maxDuration = 60;

const schema = z.object({
  organizationId: z.string().uuid(),
  overwriteManual: z.boolean().optional(),
  limit: z.number().int().min(1).max(4).optional(),
});

type Context = { params: Promise<{ clientId: string }> };

export async function POST(req: NextRequest, context: Context) {
  const auth = await requireApiUser(req);
  if ('response' in auth) return auth.response;
  try {
    const { clientId } = await context.params;
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid extraction request' }, { status: 400 });
    await requirePartnerOrganizationWriteAccess(auth.user, parsed.data.organizationId);
    const client = await getOrganizationClient(clientId, parsed.data.organizationId);
    const borrowerUserId = typeof client.user_id === 'string' ? client.user_id : null;
    if (!borrowerUserId) return NextResponse.json({ error: 'Client must accept their invitation before extraction is available.' }, { status: 409 });

    const result = await runPartnerFinancialExtraction({
      organizationId: parsed.data.organizationId,
      clientAccountId: clientId,
      borrowerUserId,
      actorUserId: auth.user.id,
      actorRole: 'partner',
      overwriteManual: parsed.data.overwriteManual === true,
      limit: parsed.data.limit,
      trigger: 'partner_manual',
    });
    if (!result.extracted.length && result.errors.length) {
      const firstError = result.errors[0] ?? '';
      const status = firstError.includes('not configured') ? 503 : firstError.includes('not enabled') ? 409 : 404;
      return NextResponse.json(result, { status });
    }
    return NextResponse.json(result);
  } catch (error) {
    const mapped = partnerApiErrorResponse(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
