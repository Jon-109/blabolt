import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminApiIdentity } from '@/lib/server/admin-api-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { findClientAccountByIdOrUserId } from '@/lib/server/client-account-lookup';

const templateTypeSchema = z.enum([
  'balance_sheet',
  'income_statement',
  'personal_financial_statement',
  'personal_debt_summary',
  'business_debt_summary',
]);

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ clientId: string }> },
) {
  const adminIdentity = await requireAdminApiIdentity(req);
  if (!adminIdentity.ok) return adminIdentity.response;

  const { clientId } = await context.params;
  const templateType = templateTypeSchema.safeParse(req.nextUrl.searchParams.get('type'));
  if (!templateType.success) {
    return NextResponse.json({ error: 'Valid type query param is required' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: client } = await findClientAccountByIdOrUserId(
    admin,
    clientId,
    'id,email,user_id,full_name',
  );

  if (!client) {
    return NextResponse.json({ error: 'Client not found' }, { status: 404 });
  }

  if (!client.user_id) {
    return NextResponse.json({ error: 'Client has not signed in yet with this email.' }, { status: 400 });
  }

  const { data: submissions, error } = await admin
    .from('template_submissions')
    .select('*')
    .eq('user_id', client.user_id)
    .eq('template_type', templateType.data)
    .is('archived_at', null)
    .order('updated_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    client,
    templateType: templateType.data,
    submissions: submissions ?? [],
  });
}

const formData = z.record(z.string(), z.unknown());
const updateSchema = z.union([
  z.object({ submissionId: z.string().uuid(), formData }).strict(),
  z.object({ templateType: templateTypeSchema, formData }).strict(),
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ clientId: string }> },
) {
  const adminIdentity = await requireAdminApiIdentity(req);
  if (!adminIdentity.ok) return adminIdentity.response;

  const { clientId } = await context.params;
  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: client } = await findClientAccountByIdOrUserId(
    admin,
    clientId,
    'id,user_id',
  );

  if (!client?.user_id) {
    return NextResponse.json({ error: 'Client not found or not linked to user.' }, { status: 404 });
  }

  const submissions = admin.from('template_submissions');
  const query = 'submissionId' in parsed.data
    ? submissions.update({ form_data: parsed.data.formData, updated_at: new Date().toISOString() })
        .eq('id', parsed.data.submissionId)
        .eq('user_id', client.user_id)
        .is('archived_at', null)
    : submissions.insert({
        user_id: client.user_id,
        template_type: parsed.data.templateType,
        form_data: parsed.data.formData,
      });
  const { data, error } = await query.select('*').single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ submission: data });
}
