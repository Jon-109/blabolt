import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/server/request-auth';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { resolvePartnerAccessForUser } from '@/lib/server/partner-access';

const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(['bank', 'credit_union', 'loan_broker', 'cpa', 'advisor', 'sba_consultant', 'other']).default('advisor'),
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser(req);
  if ('response' in auth) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = createOrgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid organization details' }, { status: 400 });
  }

  // One organization per user for the MVP pilot.
  const existing = await resolvePartnerAccessForUser(auth.user);
  if (existing.isPartner) {
    return NextResponse.json({ error: 'You already belong to an organization' }, { status: 409 });
  }

  const admin = getSupabaseAdmin();
  const baseSlug = slugify(parsed.data.name) || 'organization';
  let slug = baseSlug;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { data: conflict } = await admin.from('organizations').select('id').eq('slug', slug).maybeSingle();
    if (!conflict) {
      break;
    }
    slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const { data: org, error: orgError } = await admin
    .from('organizations')
    .insert({
      name: parsed.data.name,
      type: parsed.data.type,
      slug: slug as string,
    })
    .select('id,name,slug,type,plan,status,seats')
    .single();

  if (orgError || !org) {
    return NextResponse.json({ error: 'Failed to create organization' }, { status: 500 });
  }

  const { error: memberError } = await admin.from('organization_members').insert({
    organization_id: org.id,
    user_id: auth.user.id,
    role: 'owner',
  });

  if (memberError) {
    await admin.from('organizations').delete().eq('id', org.id as string);
    return NextResponse.json({ error: 'Failed to create membership' }, { status: 500 });
  }

  return NextResponse.json({ organization: org }, { status: 201 });
}
