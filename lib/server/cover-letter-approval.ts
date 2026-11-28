import { randomUUID } from 'crypto';
import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createScopedRenderToken } from '@/lib/server/pdf-render-token';

export function getCoverLetterRenderOrigin(req: NextRequest): string {
  const configuredOrigin = process.env.SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configuredOrigin) {
    return configuredOrigin;
  }

  const forwardedProto = req.headers.get('x-forwarded-proto');
  const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (forwardedProto && forwardedHost) {
    const forwardedOrigin = `${forwardedProto}://${forwardedHost}`;
    if (!forwardedOrigin.includes('localhost') && !forwardedOrigin.includes('127.0.0.1')) {
      return forwardedOrigin;
    }
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  const origin = req.nextUrl.origin;
  if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
    throw new Error(
      'Localhost is not reachable by Browserless. Set SITE_URL (or NEXT_PUBLIC_APP_URL) to a public tunnel URL and retry approval.',
    );
  }

  return origin;
}

function getBrowserlessApiKey(): string {
  const apiKey = process.env.BROWSERLESS_API_KEY;
  if (!apiKey) {
    throw new Error('PDF generation service is not configured');
  }

  return apiKey;
}

async function generatePdfBuffer(printUrl: string): Promise<Buffer> {
  const browserlessApiKey = getBrowserlessApiKey();
  const browserlessUrl = `https://production-sfo.browserless.io/pdf?token=${browserlessApiKey}`;
  const response = await fetch(browserlessUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: printUrl,
      options: {
        format: 'Letter',
        printBackground: true,
        margin: { top: '16px', bottom: '16px', left: '10px', right: '10px' },
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    throw new Error(`Browserless PDF generation failed: ${response.status} ${await response.text()}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

export async function approveCoverLetterAndStorePdf({
  req,
  admin,
  userId,
  loanRequestId,
  content,
  approvalSource,
  approvedByUserId,
}: {
  req: NextRequest;
  admin: SupabaseClient;
  userId: string;
  loanRequestId: string;
  content: string;
  approvalSource: 'borrower_self_approval' | 'partner_review';
  approvedByUserId: string;
}): Promise<{ filePath: string; fileSizeBytes: number }> {
  const nowIso = new Date().toISOString();

  const { error: contentUpdateError } = await admin
    .from('loan_requests')
    .update({
      cover_letter_content: content,
      updated_at: nowIso,
    })
    .eq('id', loanRequestId)
    .eq('user_id', userId);

  if (contentUpdateError) {
    throw new Error(contentUpdateError.message);
  }

  const origin = getCoverLetterRenderOrigin(req);
  const renderToken = createScopedRenderToken('cover-letter-print', loanRequestId);
  const printUrl = `${origin}/report/loan-packaging/cover-letter/${loanRequestId}?renderToken=${encodeURIComponent(renderToken)}`;
  const pdfBuffer = await generatePdfBuffer(printUrl);
  const pdfPath = `${userId}/loan-packaging/cover-letter/cover-letter-${loanRequestId}-${randomUUID()}.pdf`;

  const uploadResult = await admin.storage
    .from('pdfs')
    .upload(pdfPath, pdfBuffer, {
      contentType: 'application/pdf',
      upsert: true,
    });

  if (uploadResult.error) {
    throw new Error(uploadResult.error.message);
  }

  const documentResult = await admin.from('loan_request_documents').upsert(
    {
      loan_request_id: loanRequestId,
      user_id: userId,
      requirement_key: 'cover_letter',
      status: 'approved',
      source: 'generated',
      file_path: pdfPath,
      mime_type: 'application/pdf',
      file_size_bytes: pdfBuffer.length,
      uploaded_at: nowIso,
      metadata: {
        updated_at: nowIso,
        source: approvalSource,
        approved_by_user_id: approvedByUserId,
        bucket: 'pdfs',
        generated_at: nowIso,
        original_file_name: 'cover-letter.pdf',
        template: 'cover_letter_svg_v1',
      },
    },
    { onConflict: 'loan_request_id,requirement_key' },
  );

  if (documentResult.error) {
    throw new Error(documentResult.error.message);
  }

  const reportResult = await admin.from('generated_reports').insert({
    user_id: userId,
    loan_request_id: loanRequestId,
    report_type: 'cover_letter_pdf',
    source_type: 'cover_letter',
    source_id: loanRequestId,
    file_path: pdfPath,
    mime_type: 'application/pdf',
    file_size_bytes: pdfBuffer.length,
    visibility: 'private',
  });

  if (reportResult.error) {
    console.error('[cover-letter] Failed to record generated report:', reportResult.error);
  }

  const { error: approvalError } = await admin
    .from('loan_requests')
    .update({
      cover_letter_status: 'approved',
      updated_at: nowIso,
    })
    .eq('id', loanRequestId)
    .eq('user_id', userId);

  if (approvalError) {
    throw new Error(approvalError.message);
  }

  return { filePath: pdfPath, fileSizeBytes: pdfBuffer.length };
}
