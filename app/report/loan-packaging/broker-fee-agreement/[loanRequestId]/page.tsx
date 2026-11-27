import { notFound } from 'next/navigation';
import { renderBrokerFeeAgreementSvg } from '@/lib/loan-packaging/broker-fee-agreement-svg';
import { verifyScopedRenderToken } from '@/lib/server/pdf-render-token';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';

export const dynamic = 'force-dynamic';

async function getAgreement(loanRequestId: string, renderToken?: string) {
  if (!renderToken || !verifyScopedRenderToken(renderToken, 'broker-agreement-print', loanRequestId)) {
    return null;
  }

  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('broker_fee_agreements')
    .select('id,user_id,loan_request_id,status,business_name,signer_name,agreed_to_terms,signed_at')
    .eq('loan_request_id', loanRequestId)
    .maybeSingle();

  return data ?? null;
}

export default async function BrokerFeeAgreementPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ loanRequestId: string }>;
  searchParams: Promise<{ renderToken?: string }>;
}) {
  const { loanRequestId } = await params;
  const { renderToken } = await searchParams;

  const agreement = await getAgreement(loanRequestId, renderToken);
  if (
    !agreement ||
    typeof agreement.business_name !== 'string' ||
    agreement.business_name.trim().length === 0 ||
    typeof agreement.signer_name !== 'string' ||
    agreement.signer_name.trim().length === 0 ||
    !agreement.agreed_to_terms
  ) {
    return notFound();
  }

  const svg = renderBrokerFeeAgreementSvg({
    businessName: agreement.business_name,
    signerName: agreement.signer_name,
    signedAt: typeof agreement.signed_at === 'string' ? agreement.signed_at : null,
  });

  return (
    <main style={{ margin: 0, background: '#f8fafc', padding: '24px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div
          dangerouslySetInnerHTML={{ __html: svg }}
          style={{
            width: '816px',
            maxWidth: '100%',
            boxShadow: '0 18px 50px rgba(15, 23, 42, 0.12)',
            background: '#fff',
          }}
        />
      </div>
    </main>
  );
}
