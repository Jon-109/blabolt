import OpenAI from 'openai';
import { getSupabaseAdmin } from '@/lib/server/supabase-admin';
import { recordPartnerAuditEvent } from '@/lib/server/partner-audit';
import { getPartnerOrganizationEntitlement } from '@/lib/server/partner-organization';
import {
  buildCrossDocumentConsistencyFinding,
  calculateFinancialMetrics,
  compareExtractedFinancialValues,
  deriveAnnualizedDebtService,
  deriveCrossPeriodAnalysisFindings,
  deriveExtractionReviewFindings,
  type ExtractedValueConflict,
  type ExtractionReviewFinding,
  type FinancialPeriodInput,
} from '@/lib/partner/portfolio-os';
import { AnyRow, createPartnerNotification, listClientLoans } from '@/lib/server/partner-portfolio';
import { calculateDscrResults, calculateFinancialSummary, getYtdMonthNumber, normalizeFinancialsPayload, roundDscrMap } from '@/lib/financial/calculations';
import { mergeExtractedCashFlowInput } from '@/lib/partner/extraction-merge';

const EXTRACTION_REQUIREMENT_KEYS = [
  'income_statement_ytd',
  'income_statement_annual_year_1',
  'income_statement_annual_year_2',
  'income_statement_annual_year_3',
  'business_tax_return_year_1',
  'business_tax_return_year_2',
  'business_tax_return_year_3',
] as const;

const EXTRACTION_FILE_TYPES: Record<string, { extension: string; label: string }> = {
  'application/pdf': { extension: 'pdf', label: 'PDF' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { extension: 'docx', label: 'DOCX' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { extension: 'xlsx', label: 'XLSX' },
  'text/csv': { extension: 'csv', label: 'CSV' },
  'text/plain': { extension: 'txt', label: 'text' },
  'image/png': { extension: 'png', label: 'PNG image' },
  'image/jpeg': { extension: 'jpg', label: 'JPEG image' },
};

const FINANCIAL_EXTRACTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'period_kind', 'period_year', 'period_end_date', 'revenue', 'cost_of_goods_sold', 'operating_expenses',
    'rent_expense', 'payroll_expense', 'other_income', 'interest_income', 'non_recurring_income', 'non_recurring_expenses', 'taxes', 'depreciation', 'amortization', 'interest_expense', 'owner_compensation',
    'net_income', 'confidence', 'notes',
  ],
  properties: {
    period_kind: { type: ['string', 'null'], enum: ['annual', 'ytd', null] },
    period_year: { type: ['integer', 'null'] },
    period_end_date: { type: ['string', 'null'] },
    revenue: { type: ['number', 'null'] },
    cost_of_goods_sold: { type: ['number', 'null'] },
    operating_expenses: { type: ['number', 'null'] },
    rent_expense: { type: ['number', 'null'] },
    payroll_expense: { type: ['number', 'null'] },
    other_income: { type: ['number', 'null'] },
    interest_income: { type: ['number', 'null'] },
    non_recurring_income: { type: ['number', 'null'] },
    non_recurring_expenses: { type: ['number', 'null'] },
    taxes: { type: ['number', 'null'] },
    depreciation: { type: ['number', 'null'] },
    amortization: { type: ['number', 'null'] },
    interest_expense: { type: ['number', 'null'] },
    owner_compensation: { type: ['number', 'null'] },
    net_income: { type: ['number', 'null'] },
    confidence: { type: ['number', 'null'] },
    notes: { type: ['string', 'null'] },
  },
} as const;

function normalizeConfidence(value: unknown): number | null {
  const parsed = num(value);
  if (parsed == null) return null;
  const scaled = parsed > 1 && parsed <= 100 ? parsed / 100 : parsed;
  return Math.max(0, Math.min(1, Math.round(scaled * 1000) / 1000));
}

function num(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/[$,\s]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function parseJsonObject(text: string): AnyRow | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)) as AnyRow; } catch { return null; }
}

function periodFromDocument(document: AnyRow, extracted: AnyRow) {
  const metadata = document.metadata && typeof document.metadata === 'object' ? document.metadata as AnyRow : {};
  const targetYear = num(metadata.target_year) ?? num(extracted.period_year) ?? new Date().getFullYear() - 1;
  const key = String(document.requirement_key ?? '');
  const kind = metadata.period_kind === 'ytd' || key.includes('ytd') || extracted.period_kind === 'ytd' ? 'ytd' : 'annual';
  return { periodKind: kind as 'annual' | 'ytd', periodYear: Math.trunc(targetYear) };
}

function normalizePersistedConflicts(value: unknown): ExtractedValueConflict[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const row = item as AnyRow;
    const existingValue = num(row.existingValue);
    const incomingValue = num(row.incomingValue);
    const difference = num(row.difference);
    if (existingValue == null || incomingValue == null || difference == null || typeof row.field !== 'string' || typeof row.label !== 'string') return [];
    return [{ field: row.field, label: row.label, existingValue, incomingValue, difference }];
  });
}

async function syncExtractionInsights(args: {
  organizationId: string;
  clientAccountId: string;
  period: FinancialPeriodInput;
  confidence: number | null;
  portfolioDebtService: number | null;
  sourceDocumentId: string;
  model: string;
  generatedBy: string;
  additionalFindings?: ExtractionReviewFinding[];
}) {
  const admin = getSupabaseAdmin();
  const findings = [
    ...deriveExtractionReviewFindings(args.period, args.confidence, args.portfolioDebtService),
    ...(args.additionalFindings ?? []),
  ];
  const activeKeys = new Set(findings.map((finding) => finding.dedupeKey));
  const prefix = `financial-extraction:${args.period.periodKind}:${args.period.periodYear}:`;
  const { data: existingRows } = await admin
    .from('partner_ai_insights')
    .select('id,dedupe_key')
    .eq('organization_id', args.organizationId)
    .eq('client_account_id', args.clientAccountId)
    .eq('status', 'active')
    .like('dedupe_key', `${prefix}%`);

  for (const row of existingRows ?? []) {
    const key = String((row as AnyRow).dedupe_key ?? '');
    if (!activeKeys.has(key)) {
      await admin.from('partner_ai_insights').update({ status: 'resolved', updated_at: new Date().toISOString() }).eq('id', String((row as AnyRow).id));
    }
  }

  for (const finding of findings) {
    const evidence = {
      source: 'ai_document_extraction',
      sourceDocumentId: args.sourceDocumentId,
      periodKind: args.period.periodKind,
      periodYear: args.period.periodYear,
      extractionConfidence: args.confidence,
    };
    const existing = (existingRows ?? []).find((row) => String((row as AnyRow).dedupe_key ?? '') === finding.dedupeKey) as AnyRow | undefined;
    if (existing?.id) {
      await admin.from('partner_ai_insights').update({
        title: finding.title,
        body: finding.body,
        recommendation: finding.recommendation,
        severity: finding.severity,
        evidence,
        confidence: args.confidence,
        updated_at: new Date().toISOString(),
      }).eq('id', String(existing.id));
    } else {
      await admin.from('partner_ai_insights').insert({
        organization_id: args.organizationId,
        client_account_id: args.clientAccountId,
        insight_type: finding.type,
        severity: finding.severity,
        title: finding.title,
        body: finding.body,
        recommendation: finding.recommendation,
        evidence,
        model: args.model,
        confidence: args.confidence,
        dedupe_key: finding.dedupeKey,
        generated_by: args.generatedBy,
      });
    }
  }

  return findings;
}

type ExtractedPeriodDetail = {
  periodKind: 'annual' | 'ytd';
  periodYear: number;
  periodEndDate: string | null;
  input: FinancialPeriodInput;
};

function cashFlowYearKey(periodKind: 'annual' | 'ytd', periodYear: number): 'year2024' | 'year2025' | 'year2026YTD' | null {
  if (periodKind === 'ytd' && periodYear === 2026) return 'year2026YTD';
  if (periodKind === 'annual' && periodYear === 2024) return 'year2024';
  if (periodKind === 'annual' && periodYear === 2025) return 'year2025';
  return null;
}

async function syncCashFlowAnalysisFromExtraction(args: {
  borrowerUserId: string;
  periods: ExtractedPeriodDetail[];
  portfolioDebtService: number | null;
}) {
  if (!args.periods.length) return null;
  const admin = getSupabaseAdmin();
  const { data: existing } = await admin
    .from('cash_flow_analyses')
    .select('id,financials,debts,dscr')
    .eq('user_id', args.borrowerUserId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const financials = normalizeFinancialsPayload((existing as AnyRow | null)?.financials ?? {});
  const syncedYears: string[] = [];

  for (const period of args.periods) {
    const key = cashFlowYearKey(period.periodKind, period.periodYear);
    if (!key) continue;
    const year = financials[key] as AnyRow;
    const priorExtraction = year.aiExtraction && typeof year.aiExtraction === 'object' ? year.aiExtraction as AnyRow : {};
    const priorAiValues = priorExtraction.values && typeof priorExtraction.values === 'object' ? priorExtraction.values as Record<string, unknown> : {};
    const mergedInput = mergeExtractedCashFlowInput(year.input as unknown as Record<string, unknown>, period.input, priorAiValues);
    year.input = mergedInput.merged as never;
    year.aiExtraction = {
      periodKind: period.periodKind,
      periodYear: period.periodYear,
      periodEndDate: period.periodEndDate,
      syncedAt: new Date().toISOString(),
      values: mergedInput.aiValues,
    };
    year.summary = calculateFinancialSummary(year.input as never);
    if (key === 'year2026YTD') {
      const monthFromStatement = typeof period.periodEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(period.periodEndDate)
        ? Number(period.periodEndDate.slice(5, 7))
        : 0;
      if (!getYtdMonthNumber(year.ytdMonth) && monthFromStatement > 0) year.ytdMonth = String(monthFromStatement);
      if (year.skip) year.skip = false;
    }
    syncedYears.push(key);
  }

  if (!syncedYears.length) return null;

  const existingDebts = (existing as AnyRow | null)?.debts && typeof (existing as AnyRow | null)?.debts === 'object'
    ? (existing as AnyRow | null)?.debts as AnyRow
    : {};
  const existingAnnual = existingDebts.annualDebtServices && typeof existingDebts.annualDebtServices === 'object'
    ? existingDebts.annualDebtServices as Record<string, unknown>
    : {};
  const existingLoanPayments = existingDebts.annualizedLoanPayments && typeof existingDebts.annualizedLoanPayments === 'object'
    ? existingDebts.annualizedLoanPayments as Record<string, unknown>
    : {};
  const ytdMonths = getYtdMonthNumber(financials.year2026YTD.ytdMonth) || new Date().getMonth() + 1;
  const annualDebtServices = {
    '2024': Number(existingAnnual['2024'] ?? 0) || (args.portfolioDebtService ?? 0),
    '2025': Number(existingAnnual['2025'] ?? 0) || (args.portfolioDebtService ?? 0),
    '2026YTD': Number(existingAnnual['2026YTD'] ?? 0) || (args.portfolioDebtService ? (args.portfolioDebtService * ytdMonths) / 12 : 0),
  };
  const annualizedLoanPayments = {
    '2024': Number(existingLoanPayments['2024'] ?? 0),
    '2025': Number(existingLoanPayments['2025'] ?? 0),
    '2026YTD': Number(existingLoanPayments['2026YTD'] ?? 0),
  };
  const totalDebtService = {
    '2024': annualDebtServices['2024'] + annualizedLoanPayments['2024'],
    '2025': annualDebtServices['2025'] + annualizedLoanPayments['2025'],
    '2026YTD': annualDebtServices['2026YTD'] + annualizedLoanPayments['2026YTD'],
  };
  const debts = {
    ...existingDebts,
    entries: Array.isArray(existingDebts.entries) ? existingDebts.entries : [],
    annualDebtServices,
    annualizedLoanPayments,
    totalDebtService,
    aiExtractionSyncedAt: new Date().toISOString(),
  };
  const computedDscr = roundDscrMap(calculateDscrResults(financials, annualDebtServices, annualizedLoanPayments));
  const existingDscr = (existing as AnyRow | null)?.dscr && typeof (existing as AnyRow | null)?.dscr === 'object'
    ? (existing as AnyRow | null)?.dscr as Record<string, unknown>
    : {};
  const dscr = {
    '2024': syncedYears.includes('year2024') || existingDscr['2024'] == null ? computedDscr['2024'] : existingDscr['2024'],
    '2025': syncedYears.includes('year2025') || existingDscr['2025'] == null ? computedDscr['2025'] : existingDscr['2025'],
    '2026YTD': syncedYears.includes('year2026YTD') || existingDscr['2026YTD'] == null ? computedDscr['2026YTD'] : existingDscr['2026YTD'],
  };
  const nowIso = new Date().toISOString();
  const payload = { financials, debts, dscr, updated_at: nowIso };

  if ((existing as AnyRow | null)?.id) {
    const { error } = await admin.from('cash_flow_analyses').update(payload).eq('id', String((existing as AnyRow).id)).eq('user_id', args.borrowerUserId);
    if (error) throw new Error('Failed to sync extracted financials to the cash-flow workspace');
    return { cashFlowAnalysisId: String((existing as AnyRow).id), syncedYears };
  }

  const { data: inserted, error } = await admin
    .from('cash_flow_analyses')
    .insert({
      user_id: args.borrowerUserId,
      business_name: '',
      status: 'inprogress',
      ...payload,
    })
    .select('id')
    .single();
  if (error || !inserted?.id) throw new Error('Failed to create a cash-flow workspace from extracted financials');
  return { cashFlowAnalysisId: String(inserted.id), syncedYears };
}

export function isFinancialExtractionRequirementKey(requirementKey: string) {
  return (EXTRACTION_REQUIREMENT_KEYS as readonly string[]).includes(requirementKey);
}

export function isFinancialExtractionFile(mimeType: string) {
  return Object.prototype.hasOwnProperty.call(EXTRACTION_FILE_TYPES, mimeType.toLowerCase());
}

export async function runPartnerFinancialExtraction(args: {
  organizationId: string;
  clientAccountId: string;
  borrowerUserId: string;
  actorUserId: string;
  actorRole?: 'partner' | 'borrower' | 'system';
  overwriteManual?: boolean;
  limit?: number;
  documentIds?: string[];
  trigger: 'partner_manual' | 'borrower_upload' | 'system_retry';
}) {
  if (!process.env.OPENAI_API_KEY) {
    return { extracted: [] as AnyRow[], errors: ['AI extraction is not configured.'], model: null as string | null };
  }

  const entitlement = await getPartnerOrganizationEntitlement(args.organizationId);
  if (!entitlement) {
    return { extracted: [] as AnyRow[], errors: ['Partner organization not found.'], model: null as string | null, cashFlowSync: null };
  }
  if (!entitlement.canWrite) {
    return { extracted: [] as AnyRow[], errors: ['AI extraction is paused because this partner workspace is read-only until billing is updated.'], model: null as string | null, cashFlowSync: null };
  }

  const admin = getSupabaseAdmin();
  const { data: workspaceRow } = await admin
    .from('partner_client_workspace_settings')
    .select('ai_extraction_enabled')
    .eq('organization_id', args.organizationId)
    .eq('client_account_id', args.clientAccountId)
    .maybeSingle();
  if ((workspaceRow as AnyRow | null)?.ai_extraction_enabled !== true) {
    return { extracted: [] as AnyRow[], errors: ['AI extraction is not enabled for this client workspace. Enable it in Templates & Access before scanning borrower documents.'], model: null as string | null, cashFlowSync: null };
  }

  const rateLimitWindowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentExtractionRuns } = await admin
    .from('partner_audit_events')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', args.organizationId)
    .eq('client_account_id', args.clientAccountId)
    .eq('action', 'ai_financial_extraction_run')
    .gte('created_at', rateLimitWindowStart);
  if ((recentExtractionRuns ?? 0) >= 12) {
    return { extracted: [] as AnyRow[], errors: ['AI extraction rate limit reached for this client. Please wait before scanning more documents.'], model: null as string | null, cashFlowSync: null };
  }

  const loans = await listClientLoans(args.organizationId, args.clientAccountId);
  const portfolioDebtService = deriveAnnualizedDebtService(loans);
  const { data: loanRequest } = await admin
    .from('loan_requests')
    .select('id')
    .eq('user_id', args.borrowerUserId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!loanRequest?.id) return { extracted: [] as AnyRow[], errors: ['No loan packaging workspace exists yet.'], model: null as string | null };

  let documentQuery = admin
    .from('loan_request_documents')
    .select('id,requirement_key,source,file_path,mime_type,file_size_bytes,metadata,updated_at')
    .eq('loan_request_id', String(loanRequest.id))
    .eq('user_id', args.borrowerUserId)
    .in('requirement_key', [...EXTRACTION_REQUIREMENT_KEYS])
    .in('status', ['uploaded', 'approved'])
    .eq('source', 'upload')
    .order('updated_at', { ascending: false })
    .limit(args.documentIds?.length ? Math.max(args.documentIds.length, 1) : 15);
  if (args.documentIds?.length) documentQuery = documentQuery.in('id', args.documentIds);
  const { data: documents } = await documentQuery;

  const seenRequirementKeys = new Set<string>();
  const rows = ((documents ?? []) as AnyRow[])
    .filter((row) => row.file_path)
    .filter((row) => {
      const key = String(row.requirement_key ?? '');
      if (!key || seenRequirementKeys.has(key)) return false;
      seenRequirementKeys.add(key);
      return true;
    })
    .slice(0, args.limit ?? 4);
  if (!rows.length) return { extracted: [] as AnyRow[], errors: ['No extractable income statements or business tax returns were found.'], model: null as string | null };

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const model = process.env.OPENAI_EXTRACTION_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini';
  const results: AnyRow[] = [];
  const extractedDetails: ExtractedPeriodDetail[] = [];
  const errors: string[] = [];

  for (const document of rows) {
    const mimeType = String(document.mime_type ?? '').toLowerCase();
    const fileType = EXTRACTION_FILE_TYPES[mimeType];
    if (!fileType) {
      errors.push(`${String(document.requirement_key)} is not a supported extraction file type. Upload a PDF, DOCX, XLSX, CSV, TXT, PNG, or JPEG file.`);
      continue;
    }
    if (Number(document.file_size_bytes ?? 0) > 12 * 1024 * 1024) {
      errors.push(`${String(document.requirement_key)} is larger than the 12MB extraction safety limit.`);
      continue;
    }
    const metadata = document.metadata && typeof document.metadata === 'object' ? document.metadata as AnyRow : {};
    const bucket = typeof metadata.bucket === 'string' ? metadata.bucket : 'loan-package-documents';
    const download = await admin.storage.from(bucket).download(String(document.file_path));
    if (download.error || !download.data) {
      errors.push(`Could not download ${String(document.requirement_key)}.`);
      continue;
    }
    const buffer = Buffer.from(await download.data.arrayBuffer());
    let response;
    try {
      response = await openai.responses.create({
        model,
        temperature: model.startsWith('gpt-5') ? undefined : 0,
        max_output_tokens: 1200,
        store: false,
        text: {
          format: {
            type: 'json_schema',
            name: 'financial_statement_extraction',
            strict: true,
            schema: FINANCIAL_EXTRACTION_SCHEMA,
          },
        },
        input: [
          { role: 'system', content: [{ type: 'input_text', text: 'Extract business financial statement data for lender review. Return only strict JSON with numeric dollar values or null. Do not infer unavailable figures. Use positive dollar amounts for expense and income fields; never use accounting-negative parentheses in the JSON value. Identify whether the document is annual or year-to-date and the exact period end. Put depreciation, amortization, interest, income taxes, other income, interest income, and one-time/nonrecurring items in their dedicated fields when separately identifiable rather than burying them in operating_expenses. Nonrecurring items mean items included in reported profit that are unusual or not expected to repeat. confidence must be 0-1 and reflect scan legibility plus completeness; use notes only for material ambiguity.' }] },
          { role: 'user', content: [
            { type: 'input_text', text: 'Extract the financial data from this document. If values are not explicitly present, use null. Return JSON only.' },
            { type: 'input_file', filename: `${String(document.requirement_key)}.${fileType.extension}`, file_data: `data:${mimeType};base64,${buffer.toString('base64')}`, detail: 'high' },
          ] },
        ],
      });
    } catch (extractionError) {
      console.error('[partner-financial-extraction] OpenAI extraction failed:', extractionError);
      errors.push(`AI extraction failed for ${String(document.requirement_key)}.`);
      continue;
    }
    const extracted = parseJsonObject(response.output_text ?? '');
    if (!extracted) {
      errors.push(`Could not parse extraction output for ${String(document.requirement_key)}.`);
      continue;
    }
    const period = periodFromDocument(document, extracted);
    const { data: existing } = await admin
      .from('partner_client_financial_periods')
      .select('id,source,source_document_id,revenue,cost_of_goods_sold,operating_expenses,other_income,interest_income,non_recurring_income,non_recurring_expenses,taxes,depreciation,amortization,interest_expense,net_income,extraction_consistency')
      .eq('client_account_id', args.clientAccountId)
      .eq('period_kind', period.periodKind)
      .eq('period_year', period.periodYear)
      .maybeSingle();
    if (existing?.source === 'manual' && !args.overwriteManual) {
      errors.push(`${period.periodYear} ${period.periodKind.toUpperCase()} already has manual data; skipped.`);
      continue;
    }
    const input = {
      periodKind: period.periodKind,
      periodYear: period.periodYear,
      periodEndDate: typeof extracted.period_end_date === 'string' ? extracted.period_end_date : null,
      revenue: num(extracted.revenue),
      costOfGoodsSold: num(extracted.cost_of_goods_sold),
      operatingExpenses: num(extracted.operating_expenses),
      otherIncome: num(extracted.other_income),
      interestIncome: num(extracted.interest_income),
      nonRecurringIncome: num(extracted.non_recurring_income),
      nonRecurringExpenses: num(extracted.non_recurring_expenses),
      taxes: num(extracted.taxes),
      depreciation: num(extracted.depreciation),
      amortization: num(extracted.amortization),
      interestExpense: num(extracted.interest_expense),
      ownerCompensation: num(extracted.owner_compensation),
      netIncome: num(extracted.net_income),
      annualDebtService: portfolioDebtService,
      ebitda: null,
      adjustedEbitda: null,
      dscr: null,
    };
    const derived = calculateFinancialMetrics(input);
    const confidence = normalizeConfidence(extracted.confidence) ?? 0.7;
    const existingRow = existing && typeof existing === 'object' ? existing as AnyRow : null;
    const newConflicts = existingRow?.source === 'ai_extraction' && String(existingRow.source_document_id ?? '') !== String(document.id)
      ? compareExtractedFinancialValues(existingRow as Record<string, unknown>, input)
      : [];
    const persistedConsistency = existingRow?.extraction_consistency && typeof existingRow.extraction_consistency === 'object' && !Array.isArray(existingRow.extraction_consistency)
      ? existingRow.extraction_consistency as AnyRow
      : {};
    const persistedConflicts = normalizePersistedConflicts(persistedConsistency.conflicts);
    const activeConflicts = newConflicts.length ? newConflicts : persistedConflicts;
    const extractionConsistency = activeConflicts.length
      ? {
          detected_at: new Date().toISOString(),
          existing_source_document_id: typeof existingRow?.source_document_id === 'string' ? existingRow.source_document_id : null,
          incoming_source_document_id: String(document.id),
          conflicts: activeConflicts,
        }
      : {};
    const consistencyFinding = buildCrossDocumentConsistencyFinding(period, activeConflicts);
    const { data: otherPeriodRows } = await admin
      .from('partner_client_financial_periods')
      .select('period_kind,period_year,revenue,cost_of_goods_sold,operating_expenses,other_income,interest_income,non_recurring_income,non_recurring_expenses,taxes,depreciation,amortization,interest_expense,owner_compensation,net_income,annual_debt_service')
      .eq('client_account_id', args.clientAccountId)
      .neq('period_year', period.periodYear)
      .limit(8);
    const otherPeriods = ((otherPeriodRows ?? []) as AnyRow[]).map((row) => ({
      periodKind: row.period_kind === 'ytd' ? 'ytd' as const : 'annual' as const,
      periodYear: Number(row.period_year),
      revenue: num(row.revenue),
      costOfGoodsSold: num(row.cost_of_goods_sold),
      operatingExpenses: num(row.operating_expenses),
      otherIncome: num(row.other_income),
      interestIncome: num(row.interest_income),
      nonRecurringIncome: num(row.non_recurring_income),
      nonRecurringExpenses: num(row.non_recurring_expenses),
      taxes: num(row.taxes),
      depreciation: num(row.depreciation),
      amortization: num(row.amortization),
      interestExpense: num(row.interest_expense),
      ownerCompensation: num(row.owner_compensation),
      netIncome: num(row.net_income),
      annualDebtService: num(row.annual_debt_service),
      ebitda: null,
      dscr: null,
    }));
    const crossPeriodFindings = deriveCrossPeriodAnalysisFindings({ ...input, ebitda: derived.ebitda, adjustedEbitda: derived.adjustedEbitda, dscr: derived.dscr }, otherPeriods);
    const row = {
      organization_id: args.organizationId,
      client_account_id: args.clientAccountId,
      period_kind: period.periodKind,
      period_year: period.periodYear,
      period_end_date: typeof extracted.period_end_date === 'string' ? extracted.period_end_date : null,
      revenue: input.revenue,
      cost_of_goods_sold: input.costOfGoodsSold,
      operating_expenses: input.operatingExpenses,
      other_income: input.otherIncome,
      interest_income: input.interestIncome,
      non_recurring_income: input.nonRecurringIncome,
      non_recurring_expenses: input.nonRecurringExpenses,
      taxes: input.taxes,
      rent_expense: num(extracted.rent_expense),
      payroll_expense: num(extracted.payroll_expense),
      depreciation: input.depreciation,
      amortization: input.amortization,
      interest_expense: input.interestExpense,
      owner_compensation: input.ownerCompensation,
      net_income: input.netIncome,
      annual_debt_service: portfolioDebtService,
      ebitda: derived.ebitda,
      adjusted_ebitda: derived.adjustedEbitda,
      dscr: derived.dscr,
      source: 'ai_extraction',
      source_document_id: String(document.id),
      confidence,
      review_status: 'pending_review',
      reviewed_by: null,
      reviewed_at: null,
      review_notes: null,
      extraction_consistency: extractionConsistency,
      data: extracted,
      notes: typeof extracted.notes === 'string' ? extracted.notes : null,
      updated_by: args.actorUserId,
      updated_at: new Date().toISOString(),
    };
    const { error } = await admin.from('partner_client_financial_periods').upsert(row, { onConflict: 'client_account_id,period_kind,period_year' });
    if (error) {
      errors.push(`Failed to save ${period.periodYear} ${period.periodKind}.`);
    } else {
      const findings = await syncExtractionInsights({
        organizationId: args.organizationId,
        clientAccountId: args.clientAccountId,
        period: { ...input, ebitda: derived.ebitda, adjustedEbitda: derived.adjustedEbitda, dscr: derived.dscr },
        confidence,
        portfolioDebtService,
        sourceDocumentId: String(document.id),
        model,
        generatedBy: args.actorUserId,
        additionalFindings: [...(consistencyFinding ? [consistencyFinding] : []), ...crossPeriodFindings],
      }).catch(() => []);
      results.push({
        requirementKey: document.requirement_key,
        ...period,
        ebitda: derived.ebitda,
        adjustedEbitda: derived.adjustedEbitda,
        dscr: derived.dscr,
        annualDebtService: portfolioDebtService,
        confidence,
        consistencyConflicts: Array.isArray(activeConflicts) ? activeConflicts.length : 0,
        reviewFindings: findings.length,
      });
      extractedDetails.push({
        periodKind: period.periodKind,
        periodYear: period.periodYear,
        periodEndDate: row.period_end_date,
        input: { ...input, ebitda: derived.ebitda, adjustedEbitda: derived.adjustedEbitda, dscr: derived.dscr },
      });
    }
  }

  const cashFlowSync = await syncCashFlowAnalysisFromExtraction({
    borrowerUserId: args.borrowerUserId,
    periods: extractedDetails,
    portfolioDebtService,
  }).catch((error) => {
    errors.push(error instanceof Error ? error.message : 'Failed to sync extracted financials to cash-flow analysis.');
    return null;
  });

  if (args.trigger === 'borrower_upload' && results.length === 0 && errors.length > 0) {
    await createPartnerNotification({
      organizationId: args.organizationId,
      clientAccountId: args.clientAccountId,
      notificationType: 'ai_insight',
      severity: 'warning',
      title: 'AI extraction needs review',
      body: 'A financial document was uploaded, but the automatic extraction could not save structured data. Use manual extraction or enter the period directly.',
      actionUrl: `/partner/clients/${args.clientAccountId}`,
      entityType: 'client_account',
      entityId: args.clientAccountId,
      dedupeKey: `ai-extraction-failed:${args.clientAccountId}:${new Date().toISOString().slice(0, 10)}`,
      metadata: { trigger: args.trigger, errors: errors.slice(0, 5) },
    }).catch(() => undefined);
  }

  if (results.length > 0) {
    await createPartnerNotification({
      organizationId: args.organizationId,
      clientAccountId: args.clientAccountId,
      notificationType: 'ai_insight',
      severity: results.some((row) => Number(row.confidence ?? 1) < 0.75) ? 'warning' : 'info',
      title: 'AI financial extraction completed',
      body: `Extracted ${results.length} financial period${results.length === 1 ? '' : 's'} from uploaded borrower evidence. Review confidence, add-backs, and reconciliation findings before relying on EBITDA or DSCR.`,
      actionUrl: `/partner/clients/${args.clientAccountId}`,
      entityType: 'client_account',
      entityId: args.clientAccountId,
      dedupeKey: `ai-extraction:${args.clientAccountId}:${new Date().toISOString().slice(0, 10)}`,
      metadata: { trigger: args.trigger, extractedPeriods: results.map((row) => `${String(row.periodKind)}:${String(row.periodYear)}`) },
    }).catch(() => undefined);
  }

  await recordPartnerAuditEvent({
    organizationId: args.organizationId,
    actorUserId: args.actorUserId,
    actorRole: args.actorRole ?? 'partner',
    action: 'ai_financial_extraction_run',
    entityType: 'client_account',
    entityId: args.clientAccountId,
    clientAccountId: args.clientAccountId,
    metadata: { trigger: args.trigger, extracted: results.length, errors, cashFlowSync },
  }).catch(() => undefined);

  return { extracted: results, errors, model, cashFlowSync };
}
