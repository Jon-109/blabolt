import { cookies } from 'next/headers';
import { createServerComponentClient } from '@supabase/auth-helpers-nextjs';
import { notFound } from 'next/navigation';
import BalanceSheet from '@/app/(components)/templates/BalanceSheet';
import IncomeStatement from '@/app/(components)/templates/IncomeStatement';
import PersonalFinancialStatement from '@/app/(components)/templates/PersonalFinancialStatement';
import PersonalDebtSummary from '@/app/(components)/templates/PersonalDebtSummary';
import BusinessDebtSummary from '@/app/(components)/templates/BusinessDebtSummary';
import { verifyScopedRenderToken } from '@/lib/server/pdf-render-token';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import type { SubmissionDataMap, TemplateType } from '@/lib/templates/types';

export const dynamic = 'force-dynamic';

async function getSubmissionByRenderToken(submissionId: string, renderToken: string) {
  if (!verifyScopedRenderToken(renderToken, 'template-print', submissionId)) {
    return null;
  }

  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('template_submissions')
    .select('id,user_id,template_type,form_data,pdf_url,created_at,updated_at')
    .eq('id', submissionId)
    .single();

  return data || null;
}

async function getSubmission(submissionId: string, renderToken?: string) {
  if (renderToken) {
    return getSubmissionByRenderToken(submissionId, renderToken);
  }

  const supabase = createServerComponentClient({ cookies });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from('template_submissions')
    .select('id,user_id,template_type,form_data,pdf_url,created_at,updated_at')
    .eq('id', submissionId)
    .single();

  if (!data || data.user_id !== user.id) return null;
  return data;
}

export default async function PrintPage({ params, searchParams }: {
  params: Promise<{ submissionId: string; templateType: TemplateType }>;
  searchParams: Promise<{ renderToken?: string }>;
}) {
  const { submissionId, templateType } = await params;
  const { renderToken } = await searchParams;
  const submission = await getSubmission(submissionId, renderToken);
  if (!submission) return notFound();
  if (submission.template_type !== templateType) return notFound();

  // Cast form_data to the appropriate type based on template_type
  const data = submission.form_data as SubmissionDataMap[keyof SubmissionDataMap];

  let content;
  switch (submission.template_type) {
    case 'balance_sheet':
      content = <BalanceSheet data={data as SubmissionDataMap['balance_sheet']} />;
      break;
    case 'income_statement':
      content = <IncomeStatement data={data as SubmissionDataMap['income_statement']} />;
      break;
    case 'personal_financial_statement':
      content = <PersonalFinancialStatement data={data as SubmissionDataMap['personal_financial_statement']} />;
      break;
    case 'personal_debt_summary':
      content = <PersonalDebtSummary data={data as SubmissionDataMap['personal_debt_summary']} />;
      break;
    case 'business_debt_summary':
      content = <BusinessDebtSummary data={data as SubmissionDataMap['business_debt_summary']} />;
      break;
    default:
      return notFound();
  }

  return (
    <div data-pdf-render-root>
      <style>{`
        body > header,
        body > footer,
        body > div > header,
        body > div > footer {
          display: none !important;
        }
        main {
          padding-top: 0 !important;
        }
      `}</style>
      {content}
    </div>
  );
}
