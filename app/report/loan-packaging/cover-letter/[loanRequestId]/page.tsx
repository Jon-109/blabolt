import { notFound } from 'next/navigation';
import LenderLetter from '@/app/loan-packaging/components/LenderLetter';
import { verifyScopedRenderToken } from '@/lib/server/pdf-render-token';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const dynamic = 'force-dynamic';

async function getLoanRequest(loanRequestId: string, renderToken?: string) {
  if (!renderToken || !verifyScopedRenderToken(renderToken, 'cover-letter-print', loanRequestId)) {
    return null;
  }

  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('loan_requests')
    .select('id,user_id,business_name,loan_purpose,loan_amount,cover_letter_inputs,cover_letter_content')
    .eq('id', loanRequestId)
    .maybeSingle();

  return data ?? null;
}

export default async function CoverLetterPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ loanRequestId: string }>;
  searchParams: Promise<{ renderToken?: string }>;
}) {
  const { loanRequestId } = await params;
  const { renderToken } = await searchParams;

  const loanRequest = await getLoanRequest(loanRequestId, renderToken);
  if (!loanRequest || typeof loanRequest.cover_letter_content !== 'string' || loanRequest.cover_letter_content.trim().length === 0) {
    return notFound();
  }

  const inputs = (loanRequest.cover_letter_inputs ?? {}) as Record<string, unknown>;
  return (
    <main className="mx-auto max-w-[816px] bg-white px-14 py-10">
      <LenderLetter
        name={String(inputs.businessName || loanRequest.business_name || 'Business Applicant')}
        address={typeof inputs.letterAddress === 'string' ? inputs.letterAddress : ''}
        content={loanRequest.cover_letter_content}
        summary={inputs.cashFlowSummary}
      />
    </main>
  );
}
