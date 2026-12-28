'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Download,
  FileCheck2,
  Handshake,
  Loader2,
  Mail,
  MoreHorizontal,
  Package,
  PencilLine,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/(components)/ui/dialog';
import { normalizeLoanPurpose, type TemplateKey } from '@/lib/loan-packaging/constants';
import { getEffectiveMimeType, uploadIssue } from '@/lib/loan-packaging/upload-types';
import { isDocumentCompleted, isDocumentExcludedFromPackage } from '@/lib/loan-packaging/document-state';
import { getIncomeStatementProgress } from '@/lib/templates/income-statement-progress';
import { getIncomeStatementPresetByRequirementKey, matchesIncomeStatementPreset } from '@/lib/templates/income-statement-presets';
import { supabase } from '@/supabase/helpers/client';
import { getTemplateSharedProfile } from '@/lib/templates/profile';
import {
  coverLetterReviewStatusLabel,
  deriveCoverLetterReviewSummary,
  type CoverLetterVersion,
} from '@/lib/loan-packaging/cover-letter-versions';
import type { PackageConsistencyCheck } from '@/lib/partner/package-consistency';
import CashFlowAnalysisWorkspace, { type CashFlowWorkspacePrefill } from '@/app/(components)/cash-flow/CashFlowAnalysisWorkspace';
import { createSampleDashboard, sampleDocument, sampleRequest, withSampleProgress } from '../loan-packaging-demo/sample';
import { calculateBorrowerReadiness, BORROWER_READINESS_STORAGE_KEY, mergeBorrowerReadinessInputs, type BorrowerReadinessInput, type BorrowerReadinessResult } from '@/lib/borrower-readiness';
import { mergeAccountReadinessIntoLocalDraft } from '@/lib/client/borrower-readiness-local';
import type { CashFlowSummary } from '@/lib/financial/letter-summary';
import LenderLetter from './components/LenderLetter';
import LoanWorkspaceHeader from './components/LoanWorkspaceHeader';
import BorrowerReadinessPanel from './components/BorrowerReadinessPanel';
import BorrowerRequestSnapshot from './components/BorrowerRequestSnapshot';
import LoanJourneyPhaseNav, { type LoanJourneyPhase } from './components/LoanJourneyPhaseNav';
import LoanJourneyStepFooter from './components/LoanJourneyStepFooter';
import {
  formatCurrencyInput as formatSharedCurrencyInput,
  sanitizeCurrencyInput as sanitizeSharedCurrencyInput,
} from '@/lib/currency-input';

interface LoanPackagingDashboardClientProps {
  headingClassName: string;
  bodyClassName: string;
  pendingCheckoutSessionId?: string | null;
  accessVerified?: boolean;
  adminPreviewAllowed?: boolean;
  demo?: boolean;
}

interface LoanRequestRow {
  id: string;
  service_type: 'loan_packaging' | 'loan_brokering';
  status: string;
  business_name: string | null;
  business_description: string | null;
  loan_purpose: string | null;
  loan_amount: number | null;
  annual_revenue: number | null;
  years_in_business: number | null;
  cover_letter_status: string;
  cover_letter_inputs: Record<string, unknown> | null;
  cover_letter_content: string | null;
  package_zip_path: string | null;
  package_zip_generated_at: string | null;
  package_download_url?: string | null;
  submitted_at?: string | null;
}

interface DocumentRequirement {
  requirement_key: string;
  category: string;
  display_name: string;
  description: string;
  required: boolean;
  template_key: TemplateKey | null;
  sort_order: number;
  max_size_mb: number;
  allowed_mime_types?: string[];
  checklist_reason?: string;
  secondary_requirement?: boolean;
  slot_context?: {
    slot_type: string | null;
    slot_label: string | null;
    target_year: number | null;
    period_kind: string | null;
  };
}

interface LoanRequestDocument {
  id: string;
  requirement_key: string;
  status: 'not_started' | 'uploaded' | 'generated' | 'approved';
  source: 'upload' | 'template' | 'generated';
  file_path: string | null;
  download_url?: string | null;
  uploaded_at: string | null;
  metadata: Record<string, unknown> | null;
  excluded_from_package: boolean;
  excluded_at: string | null;
}

interface TemplateSubmission {
  id: string;
  template_key: TemplateKey;
  status: string;
  completion_pct: number;
  form_data: Record<string, unknown>;
  derived_metrics: Record<string, number>;
  updated_at: string;
}

interface LegacyTemplateSubmission {
  id: string;
  template_type: TemplateKey;
  template_slot: number | null;
  form_data: Record<string, unknown> | null;
  pdf_url: string | null;
  created_at: string;
  updated_at: string;
}

interface SharedProfile {
  personalName?: string;
  businessName?: string;
  businessLegalName?: string;
  loanPurpose?: string;
  loanAmount?: number;
  annualRevenue?: number;
  yearsInBusiness?: number;
  businessDescription?: string;
}

interface BrokerOutreachStatus {
  submission: {
    status: string;
    statusLabel: string;
    submittedAt: string | null;
    updatedAt: string | null;
  } | null;
  milestones: Array<{
    id: string;
    type: string;
    title: string;
    detail: string | null;
    occurredAt: string | null;
  }>;
  lenderFeelersSent: number;
  lenderInterestedCount: number;
}

export interface DashboardPayload {
  loanRequest: LoanRequestRow | null;
  requirements: DocumentRequirement[];
  documents: LoanRequestDocument[];
  templateSubmissions: TemplateSubmission[];
  legacyTemplateSubmissions: LegacyTemplateSubmission[];
  sharedProfile: SharedProfile;
  templateSharedContext: Record<string, unknown>;
  loanRequestTemplateContext: Record<string, unknown>;
  cashFlowTemplatePrefill: Record<string, unknown>;
  latestCashFlowAnalysisId: string | null;
  cashFlowWorkspacePrefill: CashFlowWorkspacePrefill | null;
  cashFlowSummary: CashFlowSummary | null;
  adminPreview?: {
    clientId: string;
    label: string;
    email: string | null;
  };
  coverLetterVersions?: CoverLetterVersion[];
  packageConsistencyChecks?: PackageConsistencyCheck[];
  privacy?: {
    partnerManaged: boolean;
    aiExtractionEnabled: boolean;
    coverLetterEnabled?: boolean;
    coverLetterReviewRequired?: boolean;
  };
  progress: {
    totalRequired: number;
    completedRequired: number;
    percentage: number;
    nextRequirement: {
      requirementKey: string;
      displayName: string;
    } | null;
  };
}

interface LoanFormState {
  businessName: string;
  loanPurpose: string;
  loanAmount: string;
  annualRevenue: string;
  yearsInBusiness: string;
  loanPurposeDescription: string;
}

type BusinessModelType = 'local' | 'regional' | 'nationwide' | 'online' | 'hybrid';

interface CoverLetterFormState {
  businessDescription: string;
  industry: string;
  entityType: string;
  customerType: string;
  topCustomers: string;
  websiteUrl: string;
  ownerManagementExperience: string;
  operatingHistory: string;
  businessModelType: BusinessModelType | '';
  businessLocationDetails: string;
  businessLocation: string;
  currentBusinessTraits: string[];
  currentBusinessTraitsOther: string;
  currentBusinessTraitsDetails: string;
  employeeCount: string;
  useOfFundsBreakdown: UseOfFundsLineItem[];
  useOfFundsNarrative: string;
  timingNarrative: string;
  noLoanImpact: string;
  withLoanImpact: string;
  currentFinancialBaseline: string;
  projectedFinancialImpact: string;
  repaymentSource: string;
  repaymentSourceOther: string;
  revenueStreams: string[];
  revenueStreamsOther: string;
  financingImpact: string[];
  financingImpactOther: string;
  repaymentNotes: string;
  supportingFactors: string[];
  supportingFactorsOther: string;
  supportingFactorsDetails: string;
  collateralDetails: string;
  personalGuaranteeDetails: string;
  ownerInvestmentDetails: string;
  weaknessMitigation: string;
  additionalLenderNotes: string;
}

interface UseOfFundsLineItem {
  id: string;
  description: string;
  amount: string;
}

interface BulkUploadItem {
  id: string;
  file: File;
  requirementKey: string;
  customDisplayName: string;
  previewUrl: string | null;
  previewKind: 'pdf' | 'image' | 'none';
  selected: boolean;
  status: 'queued' | 'uploading' | 'uploaded' | 'error';
  error: string | null;
}

interface BusinessResearchSuggestions {
  businessDescription?: string;
  industry?: string;
  entityType?: string;
  customerType?: string;
  topCustomers?: string;
  websiteUrl?: string;
  ownerManagementExperience?: string;
  operatingHistory?: string;
  businessModelType?: BusinessModelType | '';
  businessLocationDetails?: string;
  businessLocation?: string;
  currentBusinessTraits?: string[];
  currentBusinessTraitsDetails?: string;
  employeeCount?: string;
  revenueStreams?: string[];
  repaymentSource?: string;
  supportingFactors?: string[];
  supportingFactorsDetails?: string;
  additionalLenderNotes?: string;
}

interface BusinessResearchResponse {
  suggestions: BusinessResearchSuggestions;
  sources: Array<{ type: string; url?: string; title?: string }>;
  message: string;
}

interface PackageBuildResult {
  partial: boolean;
  packagePath: string;
  downloadUrl: string | null;
  archiveFileName: string;
  generatedAt: string;
  fileCount: number;
  packageSizeBytes: number;
}

type DocumentCardStatus = LoanRequestDocument['status'] | 'skipped';
type CoverLetterFieldErrors = Partial<Record<keyof CoverLetterFormState, string>>;

interface UseOfFundsPromptConfig {
  breakdownHelper: string;
  narrativeLabel: string;
  narrativeHelper: string;
  narrativePlaceholder: string;
  timingLabel: string;
  timingHelper: string;
  timingPlaceholder: string;
}

type CoverLetterTabId =
  | 'business-overview'
  | 'use-of-funds';

type WorkflowSectionId = 'documents' | 'cover-letter' | 'package';

type BorrowerReadinessProfile = {
  input?: BorrowerReadinessInput;
  result?: BorrowerReadinessResult;
  updatedAt?: string | null;
};

function readLocalReadinessDraft(): { input?: BorrowerReadinessInput; updatedAt?: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BORROWER_READINESS_STORAGE_KEY);
    return raw ? JSON.parse(raw) as { input?: BorrowerReadinessInput; updatedAt?: string } : null;
  } catch {
    return null;
  }
}

const LOAN_PROFILE_PROGRESS_WEIGHT = 25;
const DOCUMENT_CHECKLIST_PROGRESS_WEIGHT = 50;
const COVER_LETTER_PROGRESS_WEIGHT = 25;

function formatCurrency(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'N/A';
  }

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return 'N/A';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'N/A';
  }

  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function parseNullableNumber(value: string): number | null {
  const normalized = value.replace(/,/g, '').trim();
  if (!normalized) {
    return null;
  }

  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : null;
}

function sanitizeCurrencyInput(value: string, options?: Parameters<typeof sanitizeSharedCurrencyInput>[1]): string {
  return sanitizeSharedCurrencyInput(value, options);
}

function formatCurrencyInput(value: string): string {
  return formatSharedCurrencyInput(value);
}

function getDocumentDisplayStatus(document: LoanRequestDocument | null | undefined): DocumentCardStatus {
  return isDocumentExcludedFromPackage(document) ? 'skipped' : document?.status ?? 'not_started';
}

function mapStatusColor(status: DocumentCardStatus): string {
  switch (status) {
    case 'skipped':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'approved':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'generated':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'uploaded':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200';
  }
}

function bytesToDisplay(value: number): string {
  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function buildPackageDownloadFileName(businessName: string | null | undefined): string {
  const normalized = (businessName ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');

  return normalized ? `${normalized}-loan-package.zip` : 'loan-package.zip';
}

async function downloadFileFromUrl(url: string, fileName: string): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Download failed with status ${response.status}`);
    }

    const blob = await response.blob();
    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(objectUrl);
    return;
  } catch {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

const COVER_LETTER_OTHER_VALUE = 'Other';
const CURRENT_YEAR = new Date().getFullYear();

const BUSINESS_MODEL_OPTIONS: Array<{
  value: BusinessModelType;
  label: string;
}> = [
  { value: 'local', label: 'Local / Physical location' },
  { value: 'regional', label: 'Regional (multi-city/state)' },
  { value: 'nationwide', label: 'Nationwide' },
  { value: 'online', label: 'Online / E-commerce' },
  { value: 'hybrid', label: 'Hybrid (physical + online)' },
];

const BUSINESS_TODAY_OPTIONS = [
  'Repeat customers',
  'Recurring revenue',
  'Long-term contracts',
  'Growing demand',
  'Consistent cash flow',
  'Strong financial performance',
  'Established market reputation',
  'Specialized or niche offering',
  'Strong referral business',
  'Low customer concentration',
  'Multiple revenue streams',
  'Stable monthly sales',
  'Scalable business model',
  'Experienced management team',
] as const;

const REPAYMENT_SOURCE_OPTIONS = [
  'Ongoing business cash flow',
  'Revenue from customers / sales',
  'Contract or recurring revenue',
  'Accounts receivable (customer payments)',
  'Rental or lease income',
  'Refinancing existing debt',
  COVER_LETTER_OTHER_VALUE,
] as const;

const REVENUE_STREAM_OPTIONS = [
  'Repeat customers',
  'Recurring or subscription revenue',
  'Signed or long-term contracts',
  'Retail sales',
  'Online sales',
  'Service-based income',
  'Project-based work',
  'Wholesale revenue',
  'Rental or lease income',
  'Seasonal sales',
  COVER_LETTER_OTHER_VALUE,
] as const;

const FINANCING_IMPACT_OPTIONS = [
  'Improve efficiency',
  'Increase capacity',
  'Support continued growth',
  'Strengthen working capital',
  'Reduce cash flow strain',
  'Improve operations',
  'Support fulfillment of existing demand',
  'Lower monthly debt burden',
  'Stabilize business operations',
  COVER_LETTER_OTHER_VALUE,
] as const;

const DEFAULT_USE_OF_FUNDS_PROMPT: UseOfFundsPromptConfig = {
  breakdownHelper: 'List the main uses of funds and the amount for each one so the total clearly ties back to the request.',
  narrativeLabel: 'Explain the use of funds in more detail *',
  narrativeHelper:
    'Describe how the funds will be used in practice, what each major line item covers, and how that supports the request.',
  narrativePlaceholder:
    'Explain what the funds will cover, how they will be deployed, and any key details a lender should understand.',
  timingLabel: 'Why does this financing matter right now? *',
  timingHelper:
    'Explain why the timing matters. Examples: a contract needs to be fulfilled, equipment must be replaced, a maturity is approaching, or you want to secure an opportunity that is already in motion.',
  timingPlaceholder:
    'Explain why this request matters right now and what is driving the timing.',
};

const USE_OF_FUNDS_PROMPTS_BY_PURPOSE: Record<string, UseOfFundsPromptConfig> = {
  'Working Capital': {
    breakdownHelper:
      'Break out the major working-capital needs such as payroll, inventory, vendor payments, rent, or operating reserves.',
    narrativeLabel: 'Explain how the working capital will be used *',
    narrativeHelper:
      'Explain where the pressure is in the business and how the funds will stabilize or support operations. Examples: covering payroll while receivables catch up, stocking inventory ahead of demand, or smoothing seasonal cash flow.',
    narrativePlaceholder:
      'Describe the cash-cycle need, where the funds will go, and how they support day-to-day operations.',
    timingLabel: 'Why is this working capital request needed right now? *',
    timingHelper:
      'Examples: receivables are stretching, demand is picking up, a seasonal build is starting, or short-term cash flow is tightening.',
    timingPlaceholder:
      'Explain what is happening in the business right now that makes this working capital request timely.',
  },
  'Equipment Purchase': {
    breakdownHelper:
      'Break out the equipment purchase into major items such as machinery, vehicles, installation, delivery, or related setup costs.',
    narrativeLabel: 'Explain the equipment use of funds in more detail *',
    narrativeHelper:
      'Describe what equipment is being purchased, what it will do for the business, and whether the request includes delivery, installation, or other related costs.',
    narrativePlaceholder:
      'Explain what equipment is being purchased, what each item supports operationally, and how it will be used.',
    timingLabel: 'Why is this equipment financing needed right now? *',
    timingHelper:
      'Examples: current equipment is failing, capacity is constrained, a contract requires more production, or replacing equipment will improve efficiency now.',
    timingPlaceholder:
      'Explain what is driving the timing for this equipment purchase right now.',
  },
  'Inventory Purchase': {
    breakdownHelper:
      'Break out the main inventory categories, purchase batches, or vendor allocations that make up the request.',
    narrativeLabel: 'Explain the inventory use of funds in more detail *',
    narrativeHelper:
      'Describe what inventory is being purchased, how it ties to customer demand, and whether this is seasonal, bulk-buy, or recurring replenishment.',
    narrativePlaceholder:
      'Explain what inventory is being purchased, why it matters, and how it supports sales or fulfillment.',
    timingLabel: 'Why is this inventory financing needed right now? *',
    timingHelper:
      'Examples: a busy season is approaching, vendor discounts are available, demand is increasing, or current inventory levels are not enough.',
    timingPlaceholder:
      'Explain why this inventory request is timely and what demand or purchasing need is driving it.',
  },
  'Business Acquisition': {
    breakdownHelper:
      'Break out the transaction uses such as purchase price, closing costs, working capital, transition support, or other acquisition-related needs.',
    narrativeLabel: 'Explain the acquisition use of funds in more detail *',
    narrativeHelper:
      'Describe how the funds fit into the transaction structure. Examples: business purchase price, closing costs, post-close working capital, or seller transition support.',
    narrativePlaceholder:
      'Explain exactly how the acquisition funds will be used and how they fit into the transaction.',
    timingLabel: 'Why is this acquisition financing needed right now? *',
    timingHelper:
      'Examples: a purchase agreement is active, a seller timeline is in place, due diligence is advancing, or there is a near-term closing target.',
    timingPlaceholder:
      'Explain what stage the acquisition is in and why financing is needed now.',
  },
  'Commercial Real Estate Purchase': {
    breakdownHelper:
      'Break out the property-related uses such as purchase price, closing costs, reserves, tenant improvements, or occupancy-related costs.',
    narrativeLabel: 'Explain the real estate purchase use of funds in more detail *',
    narrativeHelper:
      'Describe what the financing covers in the property purchase and whether any buildout, reserves, or related costs are included.',
    narrativePlaceholder:
      'Explain how the real estate purchase funds will be used and what the major property-related costs are.',
    timingLabel: 'Why is this real estate purchase financing needed right now? *',
    timingHelper:
      'Examples: a property is under contract, lease economics have changed, the space is strategic, or ownership is the next step for the business.',
    timingPlaceholder:
      'Explain why this property purchase is moving forward now and what makes the timing important.',
  },
  'Commercial Real Estate Refinance': {
    breakdownHelper:
      'Break out the refinance uses such as payoff amounts, closing costs, reserves, tenant improvements, or any defined cash-out purpose.',
    narrativeLabel: 'Explain the refinance use of funds in more detail *',
    narrativeHelper:
      'Describe which debt is being refinanced, the approximate lenders or balances involved, and whether any funds beyond payoff are being used for a defined purpose.',
    narrativePlaceholder:
      'Explain what debt is being refinanced, what the proceeds will pay off, and whether any additional costs or reserves are included.',
    timingLabel: 'Why is this refinance needed right now? *',
    timingHelper:
      'Examples: a maturity is approaching, the current rate or payment is too high, the structure is no longer a fit, or you want to improve terms while the property is stable.',
    timingPlaceholder:
      'Explain what is happening with the current debt that makes this refinance timely.',
  },
  'Debt Refinance / Consolidation': {
    breakdownHelper:
      'Break out the debts being refinanced or consolidated, including major payoff balances and any related closing or reserve needs.',
    narrativeLabel: 'Explain the debt refinance or consolidation in more detail *',
    narrativeHelper:
      'Describe the debts being refinanced, what problems the current structure creates, and how the new financing will improve the overall setup.',
    narrativePlaceholder:
      'Explain which debts are being refinanced or consolidated and how the new structure improves the business.',
    timingLabel: 'Why is this refinance or consolidation needed right now? *',
    timingHelper:
      'Examples: current payments are too burdensome, multiple lenders need to be consolidated, a maturity is approaching, or refinancing now improves cash flow.',
    timingPlaceholder:
      'Explain why the current debt structure needs to be addressed now.',
  },
  'Business Expansion / New Location': {
    breakdownHelper:
      'Break out the major expansion costs such as buildout, equipment, inventory, staffing, deposits, marketing, or working capital for the new location.',
    narrativeLabel: 'Explain the expansion use of funds in more detail *',
    narrativeHelper:
      'Describe what the expansion funds will cover and how each major use supports the new location or growth plan.',
    narrativePlaceholder:
      'Explain how the expansion funds will be used and what each major cost supports.',
    timingLabel: 'Why is this expansion financing needed right now? *',
    timingHelper:
      'Examples: customer demand is already there, a location has been identified, a lease is moving forward, or capacity at the current location is limited.',
    timingPlaceholder:
      'Explain why now is the right time to expand and what is driving the timing.',
  },
  'Tenant Improvements / Renovation': {
    breakdownHelper:
      'Break out the improvement costs such as construction, buildout, fixtures, equipment, permits, or contractor-related expenses.',
    narrativeLabel: 'Explain the tenant improvement or renovation use of funds in more detail *',
    narrativeHelper:
      'Describe what work is being done, what the major cost buckets are, and how the project supports the business.',
    narrativePlaceholder:
      'Explain what the renovation or buildout includes and how the funds will be used across the project.',
    timingLabel: 'Why is this renovation financing needed right now? *',
    timingHelper:
      'Examples: a lease has started, the space must be built out before opening, customer demand requires upgrades, or the current space no longer fits operations.',
    timingPlaceholder:
      'Explain why the renovation or buildout needs to happen now.',
  },
  'Partner Buyout': {
    breakdownHelper:
      'Break out the transaction uses such as partner payout, legal costs, closing costs, reserves, or transition-related needs.',
    narrativeLabel: 'Explain the partner buyout use of funds in more detail *',
    narrativeHelper:
      'Describe how the funds support the ownership transition and any related transaction or working-capital needs.',
    narrativePlaceholder:
      'Explain how the buyout funds will be used and how the transaction is structured.',
    timingLabel: 'Why is this partner buyout financing needed right now? *',
    timingHelper:
      'Examples: a partner is exiting, ownership is being restructured, a defined buyout timeline is in place, or the business needs a cleaner control structure now.',
    timingPlaceholder:
      'Explain what is driving the buyout timing and why financing is needed now.',
  },
  'Franchise Purchase': {
    breakdownHelper:
      'Break out the franchise-related uses such as franchise fee, buildout, equipment, opening inventory, training, and startup working capital.',
    narrativeLabel: 'Explain the franchise purchase use of funds in more detail *',
    narrativeHelper:
      'Describe what the financing covers across the franchise setup, opening costs, and early operating needs.',
    narrativePlaceholder:
      'Explain how the franchise purchase funds will be used and what the major startup costs are.',
    timingLabel: 'Why is this franchise financing needed right now? *',
    timingHelper:
      'Examples: a franchise approval or site timeline is active, an opening window is approaching, or the opportunity is tied to a specific location or territory.',
    timingPlaceholder:
      'Explain what is driving the timing for this franchise request.',
  },
  'Bridge Financing': {
    breakdownHelper:
      'Break out the near-term bridge uses such as payoff amounts, acquisition timing gaps, closing costs, or temporary liquidity needs.',
    narrativeLabel: 'Explain the bridge financing use of funds in more detail *',
    narrativeHelper:
      'Describe exactly what short-term need the bridge is covering and how the proceeds will be deployed before the expected takeout or payoff event.',
    narrativePlaceholder:
      'Explain what the bridge loan will cover and how the funds fit into the short-term transaction.',
    timingLabel: 'Why is this bridge financing needed right now? *',
    timingHelper:
      'Examples: a sale or refinance is pending, closing dates do not line up, or short-term funding is needed before a defined payoff event.',
    timingPlaceholder:
      'Explain what timing gap exists and why bridge financing is needed right now.',
  },
  'Revolving Line of Credit': {
    breakdownHelper:
      'Break out the main line uses such as receivables support, payroll timing, inventory purchases, vendor payments, or seasonal operating needs.',
    narrativeLabel: 'Explain how the line of credit will be used in practice *',
    narrativeHelper:
      'Describe what the line will support operationally, when draws are likely to happen, and how the line fits the business cash cycle.',
    narrativePlaceholder:
      'Explain how the line of credit will be used, what it supports, and how it fits the business cycle.',
    timingLabel: 'Why is this line of credit needed right now? *',
    timingHelper:
      'Examples: receivables timing is stretching, working-capital needs are increasing, seasonality is approaching, or flexibility is needed for recurring short-term gaps.',
    timingPlaceholder:
      'Explain what is happening now that makes the line of credit useful or necessary.',
  },
  Other: DEFAULT_USE_OF_FUNDS_PROMPT,
};

const COVER_LETTER_TABS: Array<{
  id: CoverLetterTabId;
  label: string;
  description: string;
}> = [
  {
    id: 'business-overview',
    label: 'Business Overview',
    description: 'Business basics, customers, and strengths',
  },
  {
    id: 'use-of-funds',
    label: 'Loan plan',
    description: 'Spending and repayment',
  },
];

function createUseOfFundsLineItem(
  overrides: Partial<Omit<UseOfFundsLineItem, 'id'>> = {},
): UseOfFundsLineItem {
  return {
    id: `uof-${Math.random().toString(36).slice(2, 10)}`,
    description: overrides.description ?? '',
    amount: overrides.amount ?? '',
  };
}

const UNIVERSAL_USE_OF_FUNDS_ROWS = [
  'Closing costs / lender fees',
  'Professional fees',
  'Operating reserve',
  'Working capital cushion',
  'Taxes, title, or recording fees',
  'Appraisal / inspection costs',
] as const;

function getPurposeSpecificUseOfFundsRows(loanPurpose: string): string[] {
  switch (loanPurpose) {
    case 'Commercial Real Estate Purchase':
      return ['Property purchase price', 'Down payment / equity injection', 'Tenant improvements', 'Initial reserves', 'Environmental report', 'Survey or title costs'];
    case 'Commercial Real Estate Refinance':
      return ['Existing loan payoff', 'Cash-out for business purpose', 'Prepayment penalty', 'Escrow or reserve funding', 'Property improvements', 'Debt service reserve'];
    case 'Equipment Purchase':
      return ['Equipment purchase', 'Delivery / freight', 'Installation / setup', 'Training or onboarding', 'Warranty / maintenance plan', 'Taxes or fees'];
    case 'Vehicle Purchase':
      return ['Vehicle purchase', 'Taxes, title, and registration', 'Commercial upfit', 'Insurance startup costs', 'Delivery costs', 'Fleet equipment'];
    case 'Inventory Purchase':
      return ['Inventory purchase', 'Freight / shipping', 'Vendor deposits', 'Bulk purchase discount', 'Storage / warehousing', 'Seasonal stock build'];
    case 'Business Acquisition':
      return ['Business purchase price', 'Seller note payoff', 'Transition working capital', 'Due diligence costs', 'Legal / closing fees', 'Post-close reserves'];
    case 'Debt Refinance / Consolidation':
      return ['Debt payoff', 'Merchant cash advance payoff', 'Credit card payoff', 'Prepayment penalty', 'Reserve cushion', 'Closing costs'];
    case 'Business Expansion / New Location':
      return ['Buildout / improvements', 'Equipment and fixtures', 'Opening inventory', 'Lease deposit', 'Hiring / training', 'Launch marketing'];
    case 'Tenant Improvements / Renovation':
      return ['Construction / buildout', 'Fixtures and equipment', 'Permits', 'Architect / contractor fees', 'Contingency', 'Furniture and signage'];
    case 'Franchise Purchase':
      return ['Franchise fee', 'Buildout', 'Equipment', 'Opening inventory', 'Training costs', 'Startup working capital'];
    case 'Revolving Line of Credit':
      return ['Working capital draws', 'Inventory purchases', 'Payroll timing', 'Vendor payments', 'Receivables timing gap', 'Seasonal operating needs'];
    case 'Bridge Financing':
      return ['Short-term payoff', 'Transaction timing gap', 'Temporary liquidity', 'Deposit funding', 'Closing costs', 'Expected takeout costs'];
    case 'Working Capital':
      return ['Payroll / staffing', 'Inventory or supplies', 'Vendor payments', 'Rent or occupancy costs', 'Receivables timing gap', 'Operating reserve'];
    default:
      return ['Primary business need', 'Equipment or supplies', 'Inventory', 'Payroll / staffing', 'Marketing / sales growth', 'Operating reserve'];
  }
}

function getUseOfFundsStarterRows(loanPurpose: string): string[] {
  return Array.from(new Set([
    ...getPurposeSpecificUseOfFundsRows(loanPurpose),
    ...UNIVERSAL_USE_OF_FUNDS_ROWS,
  ]));
}

function buildUseOfFundsLineItemLabel(label: string): string {
  return label.trim();
}

const EMPTY_COVER_LETTER_FORM: CoverLetterFormState = {
  businessDescription: '',
  industry: '',
  entityType: '',
  customerType: '',
  topCustomers: '',
  websiteUrl: '',
  ownerManagementExperience: '',
  operatingHistory: '',
  businessModelType: '',
  businessLocationDetails: '',
  businessLocation: '',
  currentBusinessTraits: [],
  currentBusinessTraitsOther: '',
  currentBusinessTraitsDetails: '',
  employeeCount: '',
  useOfFundsBreakdown: [createUseOfFundsLineItem()],
  useOfFundsNarrative: '',
  timingNarrative: '',
  noLoanImpact: '',
  withLoanImpact: '',
  currentFinancialBaseline: '',
  projectedFinancialImpact: '',
  repaymentSource: '',
  repaymentSourceOther: '',
  revenueStreams: [],
  revenueStreamsOther: '',
  financingImpact: [],
  financingImpactOther: '',
  repaymentNotes: '',
  supportingFactors: [],
  supportingFactorsOther: '',
  supportingFactorsDetails: '',
  collateralDetails: '',
  personalGuaranteeDetails: '',
  ownerInvestmentDetails: '',
  weaknessMitigation: '',
  additionalLenderNotes: '',
};

function asCoverLetterText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return '';
}

function asCoverLetterStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value.flatMap((entry) => {
        if (typeof entry !== 'string') {
          return [];
        }

        const trimmed = entry.trim();
        return trimmed.length > 0 ? [trimmed] : [];
      }),
    ),
  );
}

const CUSTOM_BULK_UPLOAD_VALUE = '__custom__';

function ChecklistGrid({ children }: { children: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = grid.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    // Short grid tracks let the next card fit below a shorter neighbor.
    const track = 4;
    const gap = 12;
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const card = entry.target as HTMLElement;
        const height = entry.borderBoxSize[0]?.blockSize ?? card.offsetHeight;
        card.style.gridRowEnd = `span ${Math.ceil((height + gap) / track)}`;
      }
      container.style.gridAutoRows = `${track}px`;
      container.style.rowGap = '0';
    });
    for (const card of container.children) observer.observe(card, { box: 'border-box' });
    return () => observer.disconnect();
  }, [children]);

  return (
    <div ref={grid} className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
      {children}
    </div>
  );
}

function groupChecklist(requirements: DocumentRequirement[]) {
  const groups = new Map<string, DocumentRequirement[]>();
  for (const item of requirements) {
    const key = item.requirement_key;
    if (key === 'cover_letter') continue;
    const group = /^(personal|business)_tax_return_year_\d+$/.test(key)
      ? key.replace(/_year_\d+$/, '')
      : key.startsWith('additional_supporting_documents') || key.startsWith('custom_')
        ? 'supporting'
        : key;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(item);
  }
  return Array.from(groups);
}

function getBulkUploadPreview(file: File): Pick<BulkUploadItem, 'previewUrl' | 'previewKind'> {
  const mimeType = getEffectiveMimeType(file);
  if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimeType)) {
    return { previewUrl: null, previewKind: 'none' };
  }

  return {
    previewUrl: URL.createObjectURL(file.slice(0, file.size, mimeType)),
    previewKind: mimeType === 'application/pdf' ? 'pdf' : 'image',
  };
}

function revokeBulkUploadPreviews(items: BulkUploadItem[]) {
  items.forEach((item) => {
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
  });
}

function guessBulkUploadRequirement(fileName: string, requirements: DocumentRequirement[]): string {
  const normalizedName = fileName.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  let bestMatch = '';
  let bestScore = 0;

  requirements.forEach((requirement) => {
    const terms = `${requirement.requirement_key} ${requirement.display_name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter((term) => term.length >= 3 && !['the', 'and', 'year', 'current'].includes(term));
    const score = [...new Set(terms)].filter(term => normalizedName.includes(term)).length;
    if (score > bestScore) {
      bestScore = score;
      bestMatch = requirement.requirement_key;
    } else if (score === bestScore) {
      bestMatch = '';
    }
  });

  return bestScore >= 2 ? bestMatch : '';
}

function asUseOfFundsLineItems(value: unknown): UseOfFundsLineItem[] {
  if (!Array.isArray(value)) {
    return [createUseOfFundsLineItem()];
  }

  const rows = value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return [];
    }

    const source = entry as Record<string, unknown>;
    const description =
      typeof source.description === 'string'
        ? source.description
        : typeof source.label === 'string'
          ? source.label
          : '';
    const amountValue =
      typeof source.amount === 'number' && Number.isFinite(source.amount)
        ? String(source.amount)
        : typeof source.amount === 'string'
          ? source.amount
          : '';

    if (!description.trim() && !amountValue.trim()) {
      return [];
    }

    return [
      createUseOfFundsLineItem({
        description,
        amount: formatCurrencyInput(amountValue),
      }),
    ];
  });

  return rows.length > 0 ? rows : [createUseOfFundsLineItem()];
}

function buildOperatingHistoryValue(source: Record<string, unknown>): string {
  const directValue = asCoverLetterText(source.operatingHistory);
  if (directValue) {
    return directValue;
  }

  const foundedYear = asCoverLetterText(source.foundedYear);
  if (foundedYear) {
    return foundedYear;
  }

  const yearsInBusiness = asCoverLetterText(source.yearsInBusiness);
  if (yearsInBusiness) {
    return yearsInBusiness;
  }

  return '';
}

function normalizeBusinessModelType(value: unknown): BusinessModelType | '' {
  switch (typeof value === 'string' ? value.trim().toLowerCase() : '') {
    case 'local':
      return 'local';
    case 'regional':
      return 'regional';
    case 'nationwide':
      return 'nationwide';
    case 'online':
      return 'online';
    case 'hybrid':
      return 'hybrid';
    default:
      return '';
  }
}

function inferBusinessModelType(source: Record<string, unknown>): BusinessModelType | '' {
  const explicitValue = normalizeBusinessModelType(source.businessModelType);
  if (explicitValue) {
    return explicitValue;
  }

  const location = asCoverLetterText(source.businessLocation).toLowerCase();
  if (!location) {
    return '';
  }

  if (
    (location.includes('online') || location.includes('e-commerce') || location.includes('ecommerce')) &&
    (location.includes('physical') || location.includes('store') || location.includes('location'))
  ) {
    return 'hybrid';
  }

  if (location.includes('online') || location.includes('e-commerce') || location.includes('ecommerce')) {
    return 'online';
  }

  if (location.includes('nationwide') || location.includes('across the u.s') || location.includes('across the us')) {
    return 'nationwide';
  }

  if (location.includes('multi-state') || location.includes('multiple states') || location.includes('regional')) {
    return 'regional';
  }

  return 'local';
}

function buildBusinessLocationSummary(
  businessModelType: BusinessModelType | '',
  businessLocationDetails: string,
  fallbackLocation = '',
): string {
  const trimmedDetails = businessLocationDetails.trim();

  switch (businessModelType) {
    case 'local':
      return trimmedDetails;
    case 'regional':
      return trimmedDetails ? `serving ${trimmedDetails}` : '';
    case 'nationwide':
      return 'nationwide across the U.S.';
    case 'online':
      return trimmedDetails
        ? `primarily online with customers ${trimmedDetails}`
        : 'primarily online';
    case 'hybrid':
      return trimmedDetails
        ? `through a hybrid model with ${trimmedDetails}`
        : 'through a hybrid physical and online model';
    default:
      return fallbackLocation.trim();
  }
}

function buildBusinessLocationDetails(source: Record<string, unknown>, businessModelType: BusinessModelType | ''): string {
  const explicitDetails = asCoverLetterText(source.businessLocationDetails);
  if (explicitDetails) {
    return explicitDetails;
  }

  if (businessModelType === 'nationwide') {
    return 'Nationwide (U.S.)';
  }

  return asCoverLetterText(source.businessLocation);
}

function sanitizeBusinessTraits(values: string[]): string[] {
  return values.filter((value) => value !== COVER_LETTER_OTHER_VALUE);
}

function toggleSelection(values: string[], option: string, maxSelections?: number): string[] {
  if (values.includes(option)) {
    return values.filter((value) => value !== option);
  }

  if (maxSelections && values.length >= maxSelections) {
    return values;
  }

  return [...values, option];
}

function includesOtherValue(values: string[]): boolean {
  return values.includes(COVER_LETTER_OTHER_VALUE);
}

function buildCoverLetterFormState(inputs: Record<string, unknown> | null | undefined): CoverLetterFormState {
  const source = inputs ?? {};
  const businessModelType = inferBusinessModelType(source);
  const businessLocationDetails = buildBusinessLocationDetails(source, businessModelType);
  const businessLocation = buildBusinessLocationSummary(
    businessModelType,
    businessLocationDetails,
    asCoverLetterText(source.businessLocation),
  );

  return {
    businessDescription:
      asCoverLetterText(source.businessDescription) ||
      asCoverLetterText(source.businessOverview),
    industry: asCoverLetterText(source.industry),
    entityType: asCoverLetterText(source.entityType),
    customerType: asCoverLetterText(source.customerType),
    topCustomers: asCoverLetterText(source.topCustomers),
    websiteUrl: asCoverLetterText(source.websiteUrl),
    ownerManagementExperience: asCoverLetterText(source.ownerManagementExperience),
    businessModelType,
    businessLocationDetails,
    operatingHistory: buildOperatingHistoryValue(source),
    businessLocation,
    currentBusinessTraits: sanitizeBusinessTraits(asCoverLetterStringArray(source.currentBusinessTraits)),
    currentBusinessTraitsOther: asCoverLetterText(source.currentBusinessTraitsOther),
    currentBusinessTraitsDetails: asCoverLetterText(source.currentBusinessTraitsDetails),
    employeeCount: asCoverLetterText(source.employeeCount),
    useOfFundsBreakdown: asUseOfFundsLineItems(source.useOfFundsBreakdown),
    useOfFundsNarrative:
      asCoverLetterText(source.useOfFundsNarrative) ||
      asCoverLetterText(source.fundUseDetails),
    timingNarrative:
      asCoverLetterText(source.timingNarrative) ||
      asCoverLetterText(source.timingDetails) ||
      asCoverLetterText(source.timingReason) ||
      asCoverLetterText(source.urgencyReason),
    noLoanImpact: asCoverLetterText(source.noLoanImpact) || asCoverLetterText(source.fundingDelayImpact),
    withLoanImpact: asCoverLetterText(source.withLoanImpact) || asCoverLetterText(source.projectStatus),
    currentFinancialBaseline: asCoverLetterText(source.currentFinancialBaseline) || asCoverLetterText(source.borrowerContribution),
    projectedFinancialImpact: asCoverLetterText(source.projectedFinancialImpact) || asCoverLetterText(source.projectEvidence),
    repaymentSource: asCoverLetterText(source.repaymentSource),
    repaymentSourceOther: asCoverLetterText(source.repaymentSourceOther),
    revenueStreams: asCoverLetterStringArray(source.revenueStreams),
    revenueStreamsOther: asCoverLetterText(source.revenueStreamsOther),
    financingImpact: asCoverLetterStringArray(source.financingImpact),
    financingImpactOther:
      asCoverLetterText(source.financingImpactOther) ||
      asCoverLetterText(source.expectedOutcome),
    repaymentNotes:
      asCoverLetterText(source.repaymentNotes) ||
      asCoverLetterText(source.repaymentNarrativeNotes),
    supportingFactors: asCoverLetterStringArray(source.supportingFactors),
    supportingFactorsOther:
      asCoverLetterText(source.supportingFactorsOther) ||
      asCoverLetterText(source.ownerStrengths),
    supportingFactorsDetails: asCoverLetterText(source.supportingFactorsDetails),
    collateralDetails: asCoverLetterText(source.collateralDetails),
    personalGuaranteeDetails: asCoverLetterText(source.personalGuaranteeDetails),
    ownerInvestmentDetails: asCoverLetterText(source.ownerInvestmentDetails),
    weaknessMitigation: asCoverLetterText(source.weaknessMitigation),
    additionalLenderNotes:
      asCoverLetterText(source.additionalLenderNotes) ||
      asCoverLetterText(source.additionalContext),
  };
}

function mergeBusinessResearchSuggestions(
  previous: CoverLetterFormState,
  suggestions: BusinessResearchSuggestions,
): CoverLetterFormState {
  const next: CoverLetterFormState = { ...previous };
  const textFields: Array<keyof Pick<CoverLetterFormState,
    | 'businessDescription'
    | 'industry'
    | 'entityType'
    | 'customerType'
    | 'topCustomers'
    | 'websiteUrl'
    | 'ownerManagementExperience'
    | 'operatingHistory'
    | 'businessLocationDetails'
    | 'businessLocation'
    | 'currentBusinessTraitsDetails'
    | 'employeeCount'
    | 'repaymentSource'
    | 'supportingFactorsDetails'
    | 'additionalLenderNotes'
  >> = [
    'businessDescription',
    'industry',
    'entityType',
    'customerType',
    'topCustomers',
    'websiteUrl',
    'ownerManagementExperience',
    'operatingHistory',
    'businessLocationDetails',
    'businessLocation',
    'currentBusinessTraitsDetails',
    'employeeCount',
    'repaymentSource',
    'supportingFactorsDetails',
    'additionalLenderNotes',
  ];

  textFields.forEach((field) => {
    const value = suggestions[field];
    if (!next[field]?.trim() && typeof value === 'string' && value.trim().length > 0) {
      next[field] = value.trim();
    }
  });

  if (!next.businessModelType && suggestions.businessModelType) {
    next.businessModelType = suggestions.businessModelType;
  }

  if (!next.currentBusinessTraits.length && Array.isArray(suggestions.currentBusinessTraits) && suggestions.currentBusinessTraits.length > 0) {
    next.currentBusinessTraits = suggestions.currentBusinessTraits;
  }

  if (!next.revenueStreams.length && Array.isArray(suggestions.revenueStreams) && suggestions.revenueStreams.length > 0) {
    next.revenueStreams = suggestions.revenueStreams;
  }

  if (!next.supportingFactors.length && Array.isArray(suggestions.supportingFactors) && suggestions.supportingFactors.length > 0) {
    next.supportingFactors = suggestions.supportingFactors;
  }

  return next;
}

function MultiSelectChips({
  options,
  values,
  maxSelections,
  onToggle,
}: {
  options: readonly string[];
  values: string[];
  maxSelections?: number;
  onToggle: (option: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = values.includes(option);
        const disableSelection = Boolean(maxSelections && values.length >= maxSelections && !isSelected);

        return (
          <button
            key={option}
            type="button"
            aria-pressed={isSelected}
            disabled={disableSelection}
            onClick={() => onToggle(option)}
            className={`rounded-full border px-3 py-2 text-left text-sm font-medium transition ${
              isSelected
                ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                : disableSelection
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

export default function LoanPackagingDashboardClient({
  headingClassName,
  bodyClassName,
  pendingCheckoutSessionId = null,
  accessVerified = false,
  adminPreviewAllowed = false,
  demo = false,
}: LoanPackagingDashboardClientProps) {
  const router = useRouter();

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [sharedProfile, setSharedProfile] = useState<SharedProfile>({});
  const [bootstrapping, setBootstrapping] = useState(true);

  const [pendingAccount, setPendingAccount] = useState(false);
  const [clientReadError, setClientReadError] = useState(false);
  const [clientDefaults, setClientDefaults] = useState<BorrowerReadinessInput>({});
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);

  const [loanForm, setLoanForm] = useState<LoanFormState>({
    businessName: '',
    loanPurpose: '',
    loanAmount: '',
    annualRevenue: '',
    yearsInBusiness: '',
    loanPurposeDescription: '',
  });
  const [coverLetterForm, setCoverLetterForm] = useState<CoverLetterFormState>(EMPTY_COVER_LETTER_FORM);

  const [uploadingRequirementKey, setUploadingRequirementKey] = useState<string | null>(null);
  const [bulkUploadOpen, setBulkUploadOpen] = useState(false);
  const [templateEditor, setTemplateEditor] = useState<{ title: string; url: string } | null>(null);
  const [bulkUploadItems, setBulkUploadItems] = useState<BulkUploadItem[]>([]);
  const [activeBulkPreviewId, setActiveBulkPreviewId] = useState<string | null>(null);
  const [bulkUploading, setBulkUploading] = useState(false);
  const bulkUploadItemsRef = useRef<BulkUploadItem[]>([]);
  const [activeRequirementMenuKey, setActiveRequirementMenuKey] = useState<string | null>(null);
  const [packageExclusionDialog, setPackageExclusionDialog] = useState<{
    requirementKey: string;
    displayName: string;
    nextExcludedFromPackage: boolean;
  } | null>(null);
  const [updatingPackageExclusionKey, setUpdatingPackageExclusionKey] = useState<string | null>(null);
  const [buildingPackage, setBuildingPackage] = useState(false);
  const [downloadingPackage, setDownloadingPackage] = useState(false);
  const [packageResult, setPackageResult] = useState<PackageBuildResult | null>(null);
  const [coverLetterDraft, setCoverLetterDraft] = useState('');
  const [generatingCoverLetter, setGeneratingCoverLetter] = useState(false);
  const [approvingCoverLetter, setApprovingCoverLetter] = useState(false);
  const [submittingCoverLetterReview, setSubmittingCoverLetterReview] = useState(false);
  const [savingCoverLetterDraft, setSavingCoverLetterDraft] = useState(false);
  const [coverLetterPreviewEditing, setCoverLetterPreviewEditing] = useState(false);
  const [submittingBrokerPackage, setSubmittingBrokerPackage] = useState(false);
  const [brokerOutreachStatus, setBrokerOutreachStatus] = useState<BrokerOutreachStatus | null>(null);
  const [loadingBrokerOutreachStatus, setLoadingBrokerOutreachStatus] = useState(false);
  const [showCoverLetterValidation, setShowCoverLetterValidation] = useState(false);
  const [showCurrentBusinessTraitsDetails, setShowCurrentBusinessTraitsDetails] = useState(false);
  const [researchPanelDismissed, setResearchPanelDismissed] = useState(false);
  const [researchPanelExpanded, setResearchPanelExpanded] = useState(true);
  const [researchBusinessName, setResearchBusinessName] = useState('');
  const [researchLocation, setResearchLocation] = useState('');
  const [researchWebsiteUrl, setResearchWebsiteUrl] = useState('');
  const [researchAdditionalContext, setResearchAdditionalContext] = useState('');
  const [researchingBusiness, setResearchingBusiness] = useState(false);
  const [researchSources, setResearchSources] = useState<BusinessResearchResponse['sources']>([]);
  const [activeCoverLetterTab, setActiveCoverLetterTab] = useState<CoverLetterTabId>('business-overview');
  const [expandedWorkflowSections, setExpandedWorkflowSections] = useState<Record<WorkflowSectionId, boolean>>({
    documents: false,
    'cover-letter': false,
    package: false,
  });
  const searchParams = useSearchParams();
  const phaseParam = searchParams.get('phase');
  const adminClientId = searchParams.get('adminClientId');
  const isAdminPreview = Boolean(adminClientId && adminPreviewAllowed);
  const clientQuery = isAdminPreview && adminClientId ? `?adminClientId=${encodeURIComponent(adminClientId)}` : '';
  const [selectedPhase, setActiveJourneyPhase] = useState<LoanJourneyPhase>('documents');
  const [focusDebts, setFocusDebts] = useState(false);
  const [debtSync, setDebtSync] = useState<'idle' | 'saving' | 'error'>('idle');
  const debtSyncKey = useRef<string | null>(null);
  const activeJourneyPhase = pendingAccount ? 'prequalify' : selectedPhase;
  const [readinessProfile, setReadinessProfile] = useState<BorrowerReadinessProfile | null>(null);
  const [accountReadinessSynced, setAccountReadinessSynced] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sharedProfileRef = useRef<SharedProfile>({});

  const documentByRequirementKey = useMemo(() => {
    const items = dashboard?.documents ?? [];
    return new Map(items.map((document) => [document.requirement_key, document]));
  }, [dashboard?.documents]);

  const bulkUploadRequirements = useMemo(
    () => (dashboard?.requirements ?? []).filter(
      (requirement) => requirement.requirement_key !== 'cover_letter' && requirement.requirement_key !== 'broker_fee_agreement',
    ),
    [dashboard?.requirements],
  );
  const activeBulkPreviewItem = useMemo(
    () => bulkUploadItems.find((item) => item.id === activeBulkPreviewId) ?? bulkUploadItems[0] ?? null,
    [activeBulkPreviewId, bulkUploadItems],
  );
  const selectedUploads = useMemo(() => bulkUploadItems.filter(item => item.selected && item.status !== 'uploaded'), [bulkUploadItems]);
  const assignmentIssues = new Map<string, string>();
  const assignedFiles = new Map<string, string>();
  for (const item of selectedUploads) {
    const custom = item.requirementKey === CUSTOM_BULK_UPLOAD_VALUE;
    const target = bulkUploadRequirements.find(row => row.requirement_key === item.requirementKey);
    const name = item.customDisplayName.trim().replace(/\s+/g, ' ').toLowerCase();
    const key = custom ? `custom:${name}` : item.requirementKey;
    const duplicate = assignedFiles.get(key);
    const issue = !custom && !target ? 'Choose a document or uncheck this file.'
      : custom && name.length < 2 ? 'Enter a document name of at least two characters.'
      : uploadIssue(item.file, target);
    if (issue) assignmentIssues.set(item.id, issue);
    else if (duplicate) {
      const message = custom ? 'Use a unique supporting document name.' : 'Choose a different document for each file.';
      assignmentIssues.set(duplicate, message);
      assignmentIssues.set(item.id, message);
    } else assignedFiles.set(key, item.id);
  }

  useEffect(() => {
    bulkUploadItemsRef.current = bulkUploadItems;
  }, [bulkUploadItems]);

  useEffect(() => () => revokeBulkUploadPreviews(bulkUploadItemsRef.current), []);

  const templateSubmissionByKey = useMemo(() => {
    const entries = (dashboard?.templateSubmissions ?? []).map((submission) => [
      submission.template_key,
      submission,
    ] as const);

    return new Map(entries);
  }, [dashboard?.templateSubmissions]);

  const legacyTemplateSubmissionById = useMemo(() => {
    const items = dashboard?.legacyTemplateSubmissions ?? [];
    return new Map(items.map((submission) => [submission.id, submission]));
  }, [dashboard?.legacyTemplateSubmissions]);

  const latestLegacyTemplateSubmissionByType = useMemo(() => {
    const items = [...(dashboard?.legacyTemplateSubmissions ?? [])].sort(
      (left, right) => new Date(left.updated_at).getTime() - new Date(right.updated_at).getTime(),
    );

    return new Map(
      items.map((submission) => [submission.template_type, submission] as const),
    );
  }, [dashboard?.legacyTemplateSubmissions]);

  const loanProfileComplete = useMemo(() => {
    return (
      loanForm.businessName.trim().length > 0 &&
      loanForm.loanPurpose.trim().length > 0 &&
      loanForm.loanAmount.trim().length > 0
    );
  }, [loanForm.businessName, loanForm.loanPurpose, loanForm.loanAmount]);


  const documentsComplete = useMemo(() => {
    const progress = dashboard?.progress;
    if (!progress || progress.totalRequired === 0) {
      return false;
    }

    return progress.completedRequired >= progress.totalRequired;
  }, [dashboard?.progress]);

  const coverLetterComplete = dashboard?.loanRequest?.cover_letter_status === 'approved';
  const coverLetterReview = useMemo(
    () => deriveCoverLetterReviewSummary(dashboard?.coverLetterVersions ?? []),
    [dashboard?.coverLetterVersions],
  );
  const latestCoverLetterVersion = coverLetterReview.latest;
  const coverLetterChangedSinceLatestVersion = !latestCoverLetterVersion || coverLetterDraft !== latestCoverLetterVersion.content;
  const savedCoverLetterContent = dashboard?.loanRequest?.cover_letter_content ?? '';
  const coverLetterHasUnsavedChanges = coverLetterDraft !== savedCoverLetterContent;
  const isLoanBrokeringRequest = dashboard?.loanRequest?.service_type === 'loan_brokering';
  const brokerPackageSubmitted = isLoanBrokeringRequest && ['submitted', 'completed'].includes(dashboard?.loanRequest?.status ?? '');

  const packageComplete = isLoanBrokeringRequest
    ? documentsComplete && coverLetterComplete && brokerPackageSubmitted
    : documentsComplete && coverLetterComplete && Boolean(dashboard?.loanRequest?.package_zip_path);
  const latestPackageDownloadUrl =
    packageResult?.downloadUrl ?? dashboard?.loanRequest?.package_download_url ?? null;
  const latestPackageFileName =
    packageResult?.archiveFileName ??
    buildPackageDownloadFileName(dashboard?.loanRequest?.business_name);
  const loanAmountValue = parseNullableNumber(loanForm.loanAmount) ?? 0;
  const useOfFundsBreakdownTotal = useMemo(
    () =>
      coverLetterForm.useOfFundsBreakdown.reduce((sum, row) => {
        return sum + (parseNullableNumber(row.amount) ?? 0);
      }, 0),
    [coverLetterForm.useOfFundsBreakdown],
  );
  const useOfFundsPrompt = useMemo<UseOfFundsPromptConfig>(() => {
    return USE_OF_FUNDS_PROMPTS_BY_PURPOSE[loanForm.loanPurpose] ?? DEFAULT_USE_OF_FUNDS_PROMPT;
  }, [loanForm.loanPurpose]);
  const useOfFundsStarterRows = useMemo(() => getUseOfFundsStarterRows(loanForm.loanPurpose), [loanForm.loanPurpose]);
  const useOfFundsSubtotalBeforeBrokerFee = useMemo(
    () =>
      coverLetterForm.useOfFundsBreakdown.reduce((sum, row) => {
        if (row.description.toLowerCase().includes('broker') && row.description.includes('1%')) {
          return sum;
        }

        return sum + (parseNullableNumber(row.amount) ?? 0);
      }, 0),
    [coverLetterForm.useOfFundsBreakdown],
  );
  const brokerFeeAmount = (useOfFundsSubtotalBeforeBrokerFee > 0 ? useOfFundsSubtotalBeforeBrokerFee : loanAmountValue) * 0.01;
  const businessLocationSummary = useMemo(() => {
    return buildBusinessLocationSummary(
      coverLetterForm.businessModelType,
      coverLetterForm.businessLocationDetails,
      coverLetterForm.businessLocation,
    );
  }, [
    coverLetterForm.businessLocation,
    coverLetterForm.businessLocationDetails,
    coverLetterForm.businessModelType,
  ]);
  const operatingHistoryYear = useMemo(() => {
    if (!/^\d{4}$/.test(coverLetterForm.operatingHistory.trim())) {
      return null;
    }

    const parsedYear = Number(coverLetterForm.operatingHistory);
    return parsedYear >= 1900 && parsedYear <= CURRENT_YEAR ? parsedYear : null;
  }, [coverLetterForm.operatingHistory]);
  const yearsInBusinessDisplay = useMemo(() => {
    if (!operatingHistoryYear) {
      return null;
    }

    return Math.max(CURRENT_YEAR - operatingHistoryYear, 0);
  }, [operatingHistoryYear]);
  const currentBusinessTraitsDetailsVisible = showCurrentBusinessTraitsDetails || coverLetterForm.currentBusinessTraitsDetails.trim().length > 0;
  const loanProfileProgressPercentage = useMemo(() => {
    const completedFields = [
      loanForm.businessName.trim(),
      loanForm.loanPurpose.trim(),
      loanForm.loanAmount.trim(),
    ].filter(Boolean).length;

    return (completedFields / 3) * LOAN_PROFILE_PROGRESS_WEIGHT;
  }, [loanForm.businessName, loanForm.loanAmount, loanForm.loanPurpose]);

  const loanProfileMissingFields = useMemo(() => {
    const missing: string[] = [];

    if (!loanForm.businessName.trim()) {
      missing.push('business name');
    }

    if (!loanForm.loanPurpose.trim()) {
      missing.push('loan purpose');
    }

    if (!loanForm.loanAmount.trim()) {
      missing.push('loan amount');
    }

    return missing;
  }, [loanForm.businessName, loanForm.loanAmount, loanForm.loanPurpose]);

  const coverLetterFieldErrors = useMemo<CoverLetterFieldErrors>(() => {
    const errors: CoverLetterFieldErrors = {};

    if (!coverLetterForm.businessDescription.trim()) {
      errors.businessDescription = 'Tell us what the business does.';
    }

    if (!coverLetterForm.industry.trim()) {
      errors.industry = 'Add the industry.';
    }

    if (!coverLetterForm.entityType.trim()) {
      errors.entityType = 'Add the business entity type.';
    }

    if (!coverLetterForm.customerType.trim()) {
      errors.customerType = 'Describe your typical customers.';
    }

    if (!coverLetterForm.topCustomers.trim()) {
      errors.topCustomers = 'Add top customer/client notes, or write none if not applicable.';
    }

    if (!coverLetterForm.ownerManagementExperience.trim()) {
      errors.ownerManagementExperience = 'Add owner or management experience.';
    }

    if (!coverLetterForm.operatingHistory.trim()) {
      errors.operatingHistory = 'Enter the year the business began operating.';
    } else if (!/^\d{4}$/.test(coverLetterForm.operatingHistory.trim())) {
      errors.operatingHistory = 'Use a 4-digit year.';
    } else {
      const operatingYear = Number(coverLetterForm.operatingHistory);
      if (operatingYear < 1900 || operatingYear > CURRENT_YEAR) {
        errors.operatingHistory = `Enter a year between 1900 and ${CURRENT_YEAR}.`;
      }
    }

    if (!coverLetterForm.businessModelType) {
      errors.businessModelType = 'Choose how the business operates.';
    }

    if (!businessLocationSummary.trim()) {
      errors.businessLocationDetails = coverLetterForm.businessModelType === 'online'
        ? 'Add where your customers are primarily located.'
        : 'Add the location or market details for how the business operates.';
    }

    if (coverLetterForm.currentBusinessTraits.length === 0) {
      errors.currentBusinessTraits = 'Choose up to 5 strengths of the business today.';
    }

    const completeUseOfFundsRows = coverLetterForm.useOfFundsBreakdown.filter((row) => {
      return row.description.trim().length > 0 && (parseNullableNumber(row.amount) ?? 0) > 0;
    });
    const hasPartialUseOfFundsRows = coverLetterForm.useOfFundsBreakdown.some((row) => {
      const hasDescription = row.description.trim().length > 0;
      const hasAmount = (parseNullableNumber(row.amount) ?? 0) > 0;
      return hasDescription !== hasAmount;
    });

    if (completeUseOfFundsRows.length === 0) {
      errors.useOfFundsBreakdown = 'Add at least one use-of-funds line item with a description and amount.';
    } else if (hasPartialUseOfFundsRows) {
      errors.useOfFundsBreakdown = 'Finish or remove any incomplete use-of-funds rows.';
    }

    if (!coverLetterForm.useOfFundsNarrative.trim()) {
      errors.useOfFundsNarrative = 'Explain the use of funds in more detail.';
    }

    if (!coverLetterForm.timingNarrative.trim()) {
      errors.timingNarrative = 'Explain why this financing matters right now.';
    }

    if (!coverLetterForm.noLoanImpact.trim()) {
      errors.noLoanImpact = 'Explain what happens if the loan is not approved.';
    }

    if (!coverLetterForm.withLoanImpact.trim()) {
      errors.withLoanImpact = 'Explain what the loan would allow the business to do.';
    }

    if (!coverLetterForm.currentFinancialBaseline.trim()) {
      errors.currentFinancialBaseline = 'Describe the current financial baseline or write not sure.';
    }

    if (!coverLetterForm.projectedFinancialImpact.trim()) {
      errors.projectedFinancialImpact = 'Describe the expected financial impact or write not sure.';
    }

    if (!coverLetterForm.repaymentSource) {
      errors.repaymentSource = 'Choose the primary source of repayment.';
    } else if (
      coverLetterForm.repaymentSource === COVER_LETTER_OTHER_VALUE &&
      !coverLetterForm.repaymentSourceOther.trim()
    ) {
      errors.repaymentSourceOther = 'Describe the repayment source.';
    }

    if (coverLetterForm.revenueStreams.length === 0) {
      errors.revenueStreams = 'Choose up to 5 revenue sources.';
    } else if (
      includesOtherValue(coverLetterForm.revenueStreams) &&
      !coverLetterForm.revenueStreamsOther.trim()
    ) {
      errors.revenueStreamsOther = 'Describe the other revenue source.';
    }

    if (coverLetterForm.financingImpact.length === 0) {
      errors.financingImpact = 'Choose up to 3 business impacts.';
    } else if (
      includesOtherValue(coverLetterForm.financingImpact) &&
      !coverLetterForm.financingImpactOther.trim()
    ) {
      errors.financingImpactOther = 'Describe the other expected impact.';
    }

    if (!coverLetterForm.supportingFactorsDetails.trim()) {
      errors.supportingFactorsDetails = 'Explain the strongest supporting factors.';
    }

    return errors;
  }, [businessLocationSummary, coverLetterForm]);

  const coverLetterProgressPercentage = useMemo(() => {
    const requiredFields: Array<keyof CoverLetterFormState> = [
      'businessDescription',
      'industry',
      'entityType',
      'customerType',
      'topCustomers',
      'ownerManagementExperience',
      'operatingHistory',
      'businessModelType',
      'businessLocationDetails',
      'currentBusinessTraits',
      'useOfFundsBreakdown',
      'useOfFundsNarrative',
      'timingNarrative',
      'noLoanImpact',
      'withLoanImpact',
      'currentFinancialBaseline',
      'projectedFinancialImpact',
      'repaymentSource',
      'revenueStreams',
      'financingImpact',
      'supportingFactorsDetails',
    ];
    const conditionalFields: Array<keyof CoverLetterFormState> = [
      'repaymentSourceOther',
      'revenueStreamsOther',
      'financingImpactOther',
      'currentBusinessTraitsOther',
    ];
    const activeConditionalFields = conditionalFields.filter((field) => Boolean(coverLetterFieldErrors[field]));
    const progressFields = [...requiredFields, ...activeConditionalFields];
    const completedFields = progressFields.filter((field) => !coverLetterFieldErrors[field as keyof CoverLetterFormState]).length;
    const completedUnits = completedFields + (coverLetterComplete ? 1 : 0);
    const totalUnits = progressFields.length + 1;

    return (completedUnits / totalUnits) * COVER_LETTER_PROGRESS_WEIGHT;
  }, [coverLetterComplete, coverLetterFieldErrors]);

  const weightedChecklistProgressPercentage = useMemo(() => {
    const documentProgress = dashboard?.progress.totalRequired
      ? (dashboard.progress.completedRequired / dashboard.progress.totalRequired) * DOCUMENT_CHECKLIST_PROGRESS_WEIGHT
      : 0;

    return Math.min(
      100,
      Math.round(loanProfileProgressPercentage + documentProgress + coverLetterProgressPercentage),
    );
  }, [coverLetterProgressPercentage, dashboard?.progress, loanProfileProgressPercentage]);

  const documentChecklistCompletionPct = dashboard?.progress.totalRequired
    ? Math.round((dashboard.progress.completedRequired / dashboard.progress.totalRequired) * 100)
    : 0;
  const documentsPhaseCompletionPct = Math.round(
    ((loanProfileProgressPercentage + (documentChecklistCompletionPct / 100) * DOCUMENT_CHECKLIST_PROGRESS_WEIGHT) /
      (LOAN_PROFILE_PROGRESS_WEIGHT + DOCUMENT_CHECKLIST_PROGRESS_WEIGHT)) * 100,
  );
  const coverLetterCompletionPct = Math.round((coverLetterProgressPercentage / COVER_LETTER_PROGRESS_WEIGHT) * 100);
  const deliverPhaseCompletionPct = packageComplete
    ? 100
    : documentsComplete && coverLetterComplete
      ? 50
      : 0;

  const coverLetterReady = Object.keys(coverLetterFieldErrors).length === 0;
  const coverLetterTabFieldMap: Record<CoverLetterTabId, Array<keyof CoverLetterFormState>> = {
    'business-overview': [
      'businessDescription',
      'industry',
      'entityType',
      'customerType',
      'topCustomers',
      'websiteUrl',
      'ownerManagementExperience',
      'operatingHistory',
      'businessModelType',
      'businessLocationDetails',
      'currentBusinessTraits',
      'currentBusinessTraitsOther',
      'supportingFactorsDetails',
      'weaknessMitigation',
    ],
    'use-of-funds': [
      'useOfFundsBreakdown',
      'useOfFundsNarrative',
      'timingNarrative',
      'noLoanImpact',
      'withLoanImpact',
      'currentFinancialBaseline',
      'projectedFinancialImpact',
      'repaymentSource',
      'repaymentSourceOther',
      'revenueStreams',
      'revenueStreamsOther',
      'financingImpact',
      'financingImpactOther',
    ],
  };
  const coverLetterTabHasErrors: Record<CoverLetterTabId, boolean> = {
    'business-overview': coverLetterTabFieldMap['business-overview'].some((field) => Boolean(coverLetterFieldErrors[field])),
    'use-of-funds': coverLetterTabFieldMap['use-of-funds'].some((field) => Boolean(coverLetterFieldErrors[field])),
  };
  const coverLetterTabCompleted: Record<CoverLetterTabId, boolean> = {
    'business-overview': !coverLetterTabHasErrors['business-overview'],
    'use-of-funds': !coverLetterTabHasErrors['use-of-funds'],
  };
  const firstIncompleteCoverLetterTab: CoverLetterTabId = coverLetterTabHasErrors['business-overview']
    ? 'business-overview'
    : 'use-of-funds';
  const activeCoverLetterTabIndex = useMemo(
    () => Math.max(COVER_LETTER_TABS.findIndex((tab) => tab.id === activeCoverLetterTab), 0),
    [activeCoverLetterTab],
  );
  const coverLetterTabsRef = useRef<HTMLDivElement | null>(null);
  const workspaceContentRef = useRef<HTMLDivElement | null>(null);
  const scrollCoverLetterTabsIntoView = useCallback(() => {
    window.requestAnimationFrame(() => {
      coverLetterTabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);
  const goToCoverLetterTab = useCallback((tabId: CoverLetterTabId) => {
    setActiveCoverLetterTab(tabId);
    scrollCoverLetterTabsIntoView();
  }, [scrollCoverLetterTabsIntoView]);

  const previousCoverLetterTab = activeCoverLetterTabIndex > 0
    ? (COVER_LETTER_TABS[activeCoverLetterTabIndex - 1] ?? null)
    : null;
  const nextCoverLetterTab = activeCoverLetterTabIndex < COVER_LETTER_TABS.length - 1
    ? (COVER_LETTER_TABS[activeCoverLetterTabIndex + 1] ?? null)
    : null;
  const nextWorkflowAction = !loanProfileComplete
    ? 'Complete Step 1: Pre-Qualify so the rest of the package can reuse your core request details.'
    : !documentsComplete
      ? dashboard?.progress.nextRequirement
        ? `Complete ${dashboard.progress.nextRequirement.displayName} to finish the required checklist.`
        : 'Finish the remaining required checklist items.'
      : !coverLetterComplete
        ? 'Complete and approve the cover letter so lenders understand the story behind the numbers.'
        : isLoanBrokeringRequest
          ? brokerPackageSubmitted
            ? 'Your package is submitted. We will review it, contact potential lenders, and connect you with interested lenders.'
            : 'Submit your completed package for broker review and lender outreach.'
          : !packageComplete
            ? 'Build and download the package ZIP.'
            : 'Your lender package is ready to download and share.';

  const nextOpenWorkflowSectionId: WorkflowSectionId = !documentsComplete
    ? 'documents'
    : !coverLetterComplete
      ? 'cover-letter'
      : 'package';

  const phaseWorkflowSectionId: WorkflowSectionId | null = activeJourneyPhase === 'documents'
    ? 'documents'
    : activeJourneyPhase === 'cover-letter'
      ? 'cover-letter'
      : activeJourneyPhase === 'deliver'
        ? 'package'
        : null;

  useEffect(() => {
    setActiveJourneyPhase(
      phaseParam === 'prequalify' || phaseParam === 'validate' || phaseParam === 'documents' || phaseParam === 'cover-letter' || phaseParam === 'deliver'
        ? phaseParam
        : 'documents',
    );
  }, [phaseParam]);

  const selectJourneyPhase = useCallback((phase: LoanJourneyPhase, debts = false) => {
    setFocusDebts(debts);
    setActiveJourneyPhase(phase);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('phase', phase);
      window.history.replaceState({}, '', url.toString());
      if (!debts) window.requestAnimationFrame(() => {
        workspaceContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, []);

  useEffect(() => {
    setExpandedWorkflowSections((previous) => {
      const next = {
        documents: documentsComplete ? false : previous.documents,
        'cover-letter': coverLetterComplete ? false : previous['cover-letter'],
        package: packageComplete ? false : previous.package,
      };

      next[phaseWorkflowSectionId ?? nextOpenWorkflowSectionId] = true;

      if (
        next.documents === previous.documents &&
        next['cover-letter'] === previous['cover-letter'] &&
        next.package === previous.package
      ) {
        return previous;
      }

      return next;
    });
  }, [coverLetterComplete, documentsComplete, nextOpenWorkflowSectionId, packageComplete, phaseWorkflowSectionId]);

  const toggleWorkflowSection = useCallback((sectionId: WorkflowSectionId) => {
    setExpandedWorkflowSections((previous) => ({
      ...previous,
      [sectionId]: !previous[sectionId],
    }));
  }, []);

  const apiFetch = useCallback(
    async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
      if (demo) throw new Error('This action is only available in a real workspace.');
      if (!accessToken) {
        throw new Error('Missing access token');
      }

      const method = String(options.method ?? (options.body ? 'POST' : 'GET')).toUpperCase();
      const draftRequest = path === '/api/loan-packaging/dashboard' && (method === 'GET' || method === 'POST');
      const letterDraft = path === '/api/loan-packaging/cover-letter' && ['PATCH', 'POST'].includes(method);
      const prepareFile = (['PATCH', 'POST'].includes(method) && path === '/api/loan-packaging/documents') ||
        (method === 'POST' && ['/api/loan-packaging/business-research', '/api/loan-packaging/package'].includes(path));
      if (isAdminPreview && !draftRequest && !letterDraft && !prepareFile) {
        throw new Error('This action must be completed by the borrower.');
      }
      const requestPath = `${path}${clientQuery}`;

      const headers = new Headers(options.headers || {});
      headers.set('Authorization', `Bearer ${accessToken}`);
      if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }

      const response = await fetch(requestPath, {
        ...options,
        headers,
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload && typeof payload === 'object' && 'error' in payload
            ? String((payload as { error?: unknown }).error ?? 'Request failed')
            : 'Request failed';
        throw new Error(message);
      }

      return payload as T;
    },
    [accessToken, clientQuery, demo, isAdminPreview],
  );

  useEffect(() => {
    sharedProfileRef.current = sharedProfile;
  }, [sharedProfile]);

  useEffect(() => {
    const loanRequestId = dashboard?.loanRequest?.id ?? null;
    if (!accessToken || !loanRequestId || isAdminPreview || dashboard?.loanRequest?.service_type !== 'loan_brokering' || !brokerPackageSubmitted) {
      setBrokerOutreachStatus(null);
      return;
    }

    let cancelled = false;
    async function loadBrokerOutreachStatus() {
      setLoadingBrokerOutreachStatus(true);
      try {
        const result = await apiFetch<BrokerOutreachStatus>(
          `/api/loan-brokering/status?loanRequestId=${loanRequestId}`,
        );
        if (!cancelled) {
          setBrokerOutreachStatus(result);
        }
      } catch {
        if (!cancelled) {
          setBrokerOutreachStatus(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingBrokerOutreachStatus(false);
        }
      }
    }

    void loadBrokerOutreachStatus();
    return () => {
      cancelled = true;
    };
  }, [accessToken, apiFetch, brokerPackageSubmitted, dashboard?.loanRequest?.id, dashboard?.loanRequest?.service_type, isAdminPreview]);

  useEffect(() => {
    if (!activeRequirementMenuKey) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }

      if (target.closest('[data-checklist-menu-root="true"]')) {
        return;
      }

      setActiveRequirementMenuKey(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveRequirementMenuKey(null);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeRequirementMenuKey]);

  const hydrateDashboardState = useCallback((payload: DashboardPayload) => {
    const nextSharedProfile = payload.sharedProfile ?? sharedProfileRef.current;
    const fallbackBusinessName =
      nextSharedProfile.businessName || nextSharedProfile.businessLegalName || '';

    setSharedProfile(nextSharedProfile);
    setDashboard(payload);
    if (!payload.loanRequest?.package_zip_path) setPackageResult(null);
    setCoverLetterDraft(payload.loanRequest?.cover_letter_content ?? '');
    setCoverLetterForm(buildCoverLetterFormState(payload.loanRequest?.cover_letter_inputs));
    setShowCoverLetterValidation(false);

    const loanRequest = payload.loanRequest;
    setResearchBusinessName(loanRequest?.business_name || fallbackBusinessName);
    setResearchLocation(asCoverLetterText(loanRequest?.cover_letter_inputs?.businessLocationDetails));
    setResearchWebsiteUrl(asCoverLetterText(loanRequest?.cover_letter_inputs?.websiteUrl));
    setResearchAdditionalContext(asCoverLetterText(loanRequest?.cover_letter_inputs?.researchAdditionalContext));
    setLoanForm({
      businessName: loanRequest?.business_name || fallbackBusinessName,
      loanPurpose: loanRequest?.loan_purpose || nextSharedProfile.loanPurpose || '',
      loanAmount:
        loanRequest?.loan_amount != null
          ? formatCurrencyInput(String(loanRequest.loan_amount))
          : nextSharedProfile.loanAmount != null
            ? formatCurrencyInput(String(nextSharedProfile.loanAmount))
            : '',
      annualRevenue:
        loanRequest?.annual_revenue != null
          ? formatCurrencyInput(String(loanRequest.annual_revenue))
          : nextSharedProfile.annualRevenue != null
            ? formatCurrencyInput(String(nextSharedProfile.annualRevenue))
            : '',
      yearsInBusiness:
        loanRequest?.years_in_business != null
          ? String(loanRequest.years_in_business)
          : nextSharedProfile.yearsInBusiness != null
            ? String(nextSharedProfile.yearsInBusiness)
            : '',
      loanPurposeDescription:
        loanRequest?.business_description || nextSharedProfile.businessDescription || '',
    });
  }, []);

  const loadDashboard = useCallback(async () => {
    setErrorMessage(null);

    try {
      const payload = await apiFetch<DashboardPayload | { pendingAccount: true }>('/api/loan-packaging/dashboard');
      if ('pendingAccount' in payload) {
        setPendingAccount(true);
        return;
      }
      hydrateDashboardState(payload);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load dashboard');
    }
  }, [apiFetch, hydrateDashboardState]);

  const handleReadinessResultChange = useCallback((input: BorrowerReadinessInput, result: BorrowerReadinessResult) => {
    setReadinessProfile((current) => ({ ...(current ?? {}), input, result }));
    if (demo) setDashboard(current => current?.cashFlowWorkspacePrefill ? {
      ...current, cashFlowWorkspacePrefill: {
        ...current.cashFlowWorkspacePrefill, loan_purpose: input.loanPurpose, desired_amount: input.loanAmount,
      },
    } : current);
  }, [demo]);

  const handleDemoDraft = useCallback((draft: CashFlowWorkspacePrefill, result?: BorrowerReadinessInput) => {
    setDashboard(current => {
      if (!current) return current;
      const next = { ...current, cashFlowWorkspacePrefill: draft };
      if (!(draft.debts as { reportGenerated?: boolean } | null)?.reportGenerated) return next;
      const key = 'business_debt_summary';
      const existing = current.documents.find(doc => doc.requirement_key === key);
      if (existing?.excluded_from_package || existing?.source === 'upload') return next;
      return withSampleProgress({
        ...next,
        documents: [...current.documents.filter(doc => doc.requirement_key !== key), {
          ...sampleDocument(key, true), source: 'generated', metadata: { cash_flow_debt_version: 'sample' },
        }],
      });
    });
    if (result) setReadinessProfile(current => {
      const input = { ...current?.input, ...result };
      return { input, result: calculateBorrowerReadiness(input) };
    });
  }, []);

  const handleReadinessSaved = useCallback((profile: BorrowerReadinessProfile | null) => {
    setReadinessProfile(profile);
    if (!demo) void loadDashboard();
  }, [demo, loadDashboard]);


  useEffect(() => {
    let cancelled = false;

    if (demo) {
      hydrateDashboardState(createSampleDashboard());
      setReadinessProfile({ input: sampleRequest, result: calculateBorrowerReadiness(sampleRequest) });
      setAccountReadinessSynced(true);
      setBootstrapping(false);
      return;
    }

    async function initializeSession() {
      const { data, error } = await supabase.auth.getSession();

      if (cancelled) {
        return;
      }

      if (error || !data.session) {
        router.replace('/login?redirectTo=/loan-packaging');
        return;
      }

      const fetchAccessPayload = async () => {
        const response = await fetch('/api/access/me', {
          cache: 'no-store',
          headers: data.session?.access_token
            ? { Authorization: `Bearer ${data.session.access_token}` }
            : undefined,
        });

        if (!response.ok) {
          return { payload: null, responseOk: false };
        }

        return {
          payload: await response.json(),
          responseOk: true,
        };
      };

      if (!accessVerified) {
        const maxAccessChecks = pendingCheckoutSessionId ? 5 : 1;
        let accessPayload:
          | {
              canAccessLoanPackaging?: boolean;
              isAdmin?: boolean;
            }
          | null = null;
        let accessResponseOk = false;

        for (let attempt = 0; attempt < maxAccessChecks; attempt += 1) {
          const accessResult = await fetchAccessPayload();
          accessPayload = accessResult.payload;
          accessResponseOk = accessResult.responseOk;

          if (cancelled) {
            return;
          }

          if (!accessResponseOk) {
            break;
          }

          if (accessPayload?.canAccessLoanPackaging || (isAdminPreview && accessPayload?.isAdmin)) {
            break;
          }

          if (attempt < maxAccessChecks - 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)));
          }
        }

        if (!accessResponseOk) {
          router.replace('/login?redirectTo=/loan-packaging');
          return;
        }

        if (!accessPayload?.canAccessLoanPackaging && !(isAdminPreview && accessPayload?.isAdmin)) {
          router.replace('/loan-packaging');
          return;
        }
      }

      setAccessToken(data.session.access_token);
      if (!isAdminPreview) {
        const profile = await getTemplateSharedProfile(data.session.user.id);
        const sharedName = profile.businessName || profile.businessLegalName || '';
        setSharedProfile(profile);
        setLoanForm((previous) => ({
          ...previous,
          businessName: previous.businessName || sharedName,
          loanPurpose: previous.loanPurpose || profile.loanPurpose || '',
          loanAmount:
            previous.loanAmount ||
            (profile.loanAmount != null ? formatCurrencyInput(String(profile.loanAmount)) : ''),
          annualRevenue:
            previous.annualRevenue ||
            (profile.annualRevenue != null ? formatCurrencyInput(String(profile.annualRevenue)) : ''),
          yearsInBusiness:
            previous.yearsInBusiness ||
            (profile.yearsInBusiness != null ? String(profile.yearsInBusiness) : ''),
          loanPurposeDescription: previous.loanPurposeDescription || profile.businessDescription || '',
        }));
      }

      if (pendingCheckoutSessionId) {
        if (typeof window !== 'undefined') {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete('session_id');
          window.history.replaceState({}, '', nextUrl.toString());
        }

        setStatusMessage('Payment confirmed. Loan Packaging access is active, including all five templates.');
      }

      setBootstrapping(false);
    }

    initializeSession();

    return () => {
      cancelled = true;
    };
  }, [accessVerified, demo, hydrateDashboardState, isAdminPreview, pendingCheckoutSessionId, router]);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    loadDashboard();
  }, [accessToken, loadDashboard]);

  const loadReadinessProfile = useCallback(async () => {
    if (demo) return;
    if (!accessToken) {
      if (isAdminPreview) return;
      setReadinessProfile(null);
      setAccountReadinessSynced(true);
      return;
    }

    try {
      const readinessPath = isAdminPreview && adminClientId
        ? `/api/borrower-readiness?adminClientId=${encodeURIComponent(adminClientId)}`
        : '/api/borrower-readiness';
      const response = await fetch(readinessPath, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) throw new Error('Unable to load readiness');
      if (isAdminPreview) setClientDefaults(payload.defaults ?? {});

      let profile = (payload?.profile ?? null) as BorrowerReadinessProfile | null;
      const localDraft = isAdminPreview ? null : readLocalReadinessDraft();
      if (!isAdminPreview && localDraft?.input) {
        const localUpdatedAt = localDraft.updatedAt ? Date.parse(localDraft.updatedAt) : 0;
        const profileUpdatedAt = profile?.updatedAt ? Date.parse(profile.updatedAt) : 0;
        if (!profile?.input || localUpdatedAt > profileUpdatedAt) {
          const importResponse = await fetch('/api/borrower-readiness', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(mergeBorrowerReadinessInputs(profile?.input, localDraft.input)),
          });
          const importPayload = await importResponse.json().catch(() => null);
          if (importResponse.ok) {
            profile = (importPayload?.profile ?? profile) as BorrowerReadinessProfile | null;
            void loadDashboard();
          }
        }
      }

      if (!isAdminPreview && profile?.input) {
        mergeAccountReadinessIntoLocalDraft({
          accountInput: profile.input,
          accountUpdatedAt: profile.updatedAt,
        });
      }
      setReadinessProfile(profile);
    } catch {
      if (isAdminPreview) setClientReadError(true);
      setReadinessProfile(null);
    } finally {
      setAccountReadinessSynced(true);
    }
  }, [accessToken, adminClientId, demo, isAdminPreview, loadDashboard]);

  useEffect(() => {
    void loadReadinessProfile();
  }, [loadReadinessProfile]);

  useEffect(() => {
    if (demo || isAdminPreview || typeof window === 'undefined') return undefined;

    let firstTimer: number | null = null;
    let secondTimer: number | null = null;
    const refreshAfterValidation = () => {
      if (firstTimer) window.clearTimeout(firstTimer);
      if (secondTimer) window.clearTimeout(secondTimer);
      firstTimer = window.setTimeout(() => void loadReadinessProfile(), 1200);
      secondTimer = window.setTimeout(() => void loadReadinessProfile(), 3600);
    };

    window.addEventListener('borrower-readiness-updated', refreshAfterValidation);
    return () => {
      if (firstTimer) window.clearTimeout(firstTimer);
      if (secondTimer) window.clearTimeout(secondTimer);
      window.removeEventListener('borrower-readiness-updated', refreshAfterValidation);
    };
  }, [demo, isAdminPreview, loadReadinessProfile]);

  useEffect(() => {
    setCoverLetterForm((previous) => {
      const brokerFeeDescription = 'Broker fee (1%)';
      const rowsWithoutBrokerFee = previous.useOfFundsBreakdown.filter(
        (row) => !(row.description.toLowerCase().includes('broker') && row.description.includes('1%')),
      );

      if (!isLoanBrokeringRequest) {
        if (rowsWithoutBrokerFee.length === previous.useOfFundsBreakdown.length) {
          return previous;
        }

        return {
          ...previous,
          useOfFundsBreakdown: rowsWithoutBrokerFee.length > 0 ? rowsWithoutBrokerFee : [createUseOfFundsLineItem()],
        };
      }

      if (!(brokerFeeAmount > 0)) {
        return previous;
      }

      const nextBrokerAmount = formatCurrencyInput(String(brokerFeeAmount));
      const existingBrokerFee = previous.useOfFundsBreakdown.find(
        (row) => row.description.toLowerCase().includes('broker') && row.description.includes('1%'),
      );

      if (existingBrokerFee?.amount === nextBrokerAmount && existingBrokerFee.description === brokerFeeDescription) {
        return previous;
      }

      return {
        ...previous,
        useOfFundsBreakdown: [
          ...rowsWithoutBrokerFee.filter((row) => row.description.trim() || row.amount.trim()),
          createUseOfFundsLineItem({
            description: brokerFeeDescription,
            amount: nextBrokerAmount,
          }),
        ],
      };
    });
  }, [brokerFeeAmount, isLoanBrokeringRequest]);


  const ensureLoanRequest = useCallback(async (): Promise<string | null> => {
    if (dashboard?.loanRequest?.id) {
      return dashboard.loanRequest.id;
    }

    const payload = await apiFetch<DashboardPayload>('/api/loan-packaging/dashboard', {
      method: 'POST',
      body: JSON.stringify({
        serviceType: dashboard?.loanRequest?.service_type ?? 'loan_packaging',
        status: 'in_progress',
        businessName: loanForm.businessName,
        loanPurpose: loanForm.loanPurpose,
        loanAmount: parseNullableNumber(loanForm.loanAmount),
        annualRevenue: parseNullableNumber(loanForm.annualRevenue),
        yearsInBusiness: parseNullableNumber(loanForm.yearsInBusiness),
        businessDescription: loanForm.loanPurposeDescription,
        coverLetterInputs: {
          useOfFundsBreakdown: coverLetterForm.useOfFundsBreakdown.map((row) => ({
            description: row.description,
            amount: parseNullableNumber(row.amount),
          })),
        },
      }),
    });

    setDashboard(payload);
    return payload.loanRequest?.id ?? null;
  }, [
    apiFetch,
    dashboard?.loanRequest?.id,
    dashboard?.loanRequest?.service_type,
    loanForm.annualRevenue,
    loanForm.businessName,
    loanForm.loanAmount,
    loanForm.loanPurpose,
    loanForm.loanPurposeDescription,
    loanForm.yearsInBusiness,
    coverLetterForm.useOfFundsBreakdown,
  ]);

  const refreshReport = useCallback(async () => {
    try {
      const fresh = await apiFetch<DashboardPayload>('/api/loan-packaging/dashboard');
      setDashboard(current => current && {
        ...current, cashFlowWorkspacePrefill: fresh.cashFlowWorkspacePrefill,
        latestCashFlowAnalysisId: fresh.latestCashFlowAnalysisId, cashFlowSummary: fresh.cashFlowSummary,
      });
    } catch {
      setErrorMessage('Could not refresh the saved analysis. Reload to retry.');
    }
  }, [apiFetch]);

  const schedule = dashboard?.cashFlowWorkspacePrefill;
  const debtDocument = documentByRequirementKey.get('business_debt_summary');
  const debtVersion = schedule?.debtScheduleVersion;
  const attachedVersion = debtDocument?.metadata?.cash_flow_debt_version;
  const needsDebtPdf = !demo && debtVersion && debtVersion !== attachedVersion &&
    (!debtDocument?.file_path || Boolean(attachedVersion)) && !debtDocument?.excluded_from_package &&
    (!dashboard?.loanRequest || ['draft', 'in_progress'].includes(dashboard.loanRequest.status)) &&
    dashboard?.requirements.some(item => item.requirement_key === 'business_debt_summary');

  const syncDebtPdf = useCallback(async () => {
    if (!needsDebtPdf || !schedule?.id || !debtVersion || debtSyncKey.current === debtVersion) return;
    debtSyncKey.current = debtVersion;
    setDebtSync('saving');
    try {
      const loanRequestId = await ensureLoanRequest();
      await apiFetch('/api/loan-packaging/documents', {
        method: 'POST', body: JSON.stringify({ loanRequestId, analysisId: schedule.id }),
      });
      const fresh = await apiFetch<DashboardPayload>('/api/loan-packaging/dashboard');
      setDashboard(current => current?.loanRequest?.id === loanRequestId && current ? {
        ...current, documents: fresh.documents, progress: fresh.progress, loanRequest: fresh.loanRequest,
      } : current);
      setPackageResult(null);
      setDebtSync('idle');
    } catch {
      setDebtSync('error');
    }
  }, [apiFetch, debtVersion, ensureLoanRequest, needsDebtPdf, schedule?.id]);

  useEffect(() => {
    if (activeJourneyPhase === 'documents' || activeJourneyPhase === 'deliver') void syncDebtPdf();
  }, [activeJourneyPhase, syncDebtPdf]);

  const refreshChecklistFromLoanProfile = useCallback(async (
    statusMessageText: string,
    overrides: {
      loanAmount?: string;
      useOfFundsBreakdown?: UseOfFundsLineItem[];
    } = {},
  ) => {
    if (!accessToken) {
      return;
    }

    const syncedUseOfFundsBreakdown = overrides.useOfFundsBreakdown ?? coverLetterForm.useOfFundsBreakdown;
    const syncedLoanAmount = overrides.loanAmount ?? loanForm.loanAmount;

    try {
      setErrorMessage(null);

      const payload = await apiFetch<DashboardPayload>('/api/loan-packaging/dashboard', {
        method: 'POST',
        body: JSON.stringify({
          loanRequestId: dashboard?.loanRequest?.id,
          serviceType: dashboard?.loanRequest?.service_type ?? 'loan_packaging',
          status: dashboard?.loanRequest?.status || 'in_progress',
          businessName: loanForm.businessName,
          loanPurpose: loanForm.loanPurpose,
          loanAmount: parseNullableNumber(syncedLoanAmount),
          annualRevenue: parseNullableNumber(loanForm.annualRevenue),
          yearsInBusiness: parseNullableNumber(loanForm.yearsInBusiness),
          businessDescription: loanForm.loanPurposeDescription,
          coverLetterInputs: {
            useOfFundsBreakdown: syncedUseOfFundsBreakdown.map((row) => ({
              description: row.description,
              amount: parseNullableNumber(row.amount),
            })),
          },
        }),
      });

      setDashboard(payload);
      if (statusMessageText) {
        setStatusMessage(statusMessageText);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to refresh document checklist');
    }
  }, [
    accessToken,
    apiFetch,
    coverLetterForm.useOfFundsBreakdown,
    dashboard?.loanRequest?.id,
    dashboard?.loanRequest?.service_type,
    dashboard?.loanRequest?.status,
    loanForm.annualRevenue,
    loanForm.businessName,
    loanForm.loanAmount,
    loanForm.loanPurpose,
    loanForm.loanPurposeDescription,
    loanForm.yearsInBusiness,
  ]);

  const handleUseOfFundsAmountBlur = useCallback(() => {
    const nextRows = coverLetterForm.useOfFundsBreakdown.map((row) => ({
      ...row,
      amount: formatCurrencyInput(row.amount),
    }));
    const total = nextRows.reduce((sum, row) => sum + (parseNullableNumber(row.amount) ?? 0), 0);
    const nextLoanAmount = total > 0 && total > loanAmountValue
      ? formatCurrencyInput(String(total))
      : loanForm.loanAmount;

    if (total > 0 && total > loanAmountValue) {
      setLoanForm((loanPrevious) => ({
        ...loanPrevious,
        loanAmount: formatCurrencyInput(String(total)),
      }));
    }

    setCoverLetterForm((previous) => ({
      ...previous,
      useOfFundsBreakdown: nextRows,
    }));

    void refreshChecklistFromLoanProfile('Checklist updated based on your loan purpose and use of funds.', {
      loanAmount: nextLoanAmount,
      useOfFundsBreakdown: nextRows,
    });
  }, [coverLetterForm.useOfFundsBreakdown, loanAmountValue, loanForm.loanAmount, refreshChecklistFromLoanProfile]);

  const formatStatusLabel = useCallback((status: string) => {
    if (status === 'skipped') {
      return 'Skipped';
    }

    return status
      .split('_')
      .filter(Boolean)
      .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
      .join(' ');
  }, []);

  const isLegacyTemplateSubmissionStarted = useCallback(
    (submission: LegacyTemplateSubmission | null | undefined) => {
      if (!submission) {
        return false;
      }

      if (submission.pdf_url) {
        return true;
      }

      if (submission.template_type === 'income_statement') {
        return (
          getIncomeStatementProgress(
            (submission.form_data ?? {}) as unknown as Parameters<typeof getIncomeStatementProgress>[0],
          ).percent > 0
        );
      }

      return true;
    },
    [],
  );

  const UploadControl = demo ? 'button' : 'label';
  const updateSampleDocuments = (keys: string[], template = false, excluded?: boolean) => {
    setErrorMessage(null);
    setDashboard(current => {
      if (!current?.loanRequest) return current;
      const documents = current.documents.filter(doc => !keys.includes(doc.requirement_key));
      for (const key of keys) {
        const sample = sampleDocument(key, template);
        const existing = current.documents.find(doc => doc.requirement_key === key);
        documents.push(excluded == null ? sample : {
          ...(existing ?? { ...sample, status: 'not_started' as const }), excluded_from_package: excluded,
        });
      }
      return withSampleProgress({ ...current, documents, loanRequest: { ...current.loanRequest, package_zip_path: null } });
    });
    setStatusMessage('Sample checklist updated. No files were uploaded.');
  };

  const handleUploadDocument = useCallback(
    async (requirementKey: string, file: File) => {
      setErrorMessage(null);
      setStatusMessage(null);
      setUploadingRequirementKey(requirementKey);

      try {
        const loanRequestId = await ensureLoanRequest();
        if (!loanRequestId || !accessToken) {
          throw new Error('Unable to initialize loan request.');
        }

        const formData = new FormData();
        formData.append('loanRequestId', loanRequestId);
        formData.append('requirementKey', requirementKey);
        formData.append('file', file);

        const response = await fetch(`/api/loan-packaging/documents/upload${clientQuery}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          body: formData,
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            payload && typeof payload === 'object' && 'error' in payload
              ? String((payload as { error?: unknown }).error ?? 'Upload failed')
              : 'Upload failed';
          throw new Error(message);
        }

        await loadDashboard();
        setStatusMessage('Document uploaded successfully.');
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'Failed to upload document');
      } finally {
        setUploadingRequirementKey(null);
      }
    },
    [accessToken, ensureLoanRequest, clientQuery, loadDashboard],
  );

  const clearBulkUploadItems = useCallback(() => {
    setBulkUploadItems((current) => {
      revokeBulkUploadPreviews(current);
      return [];
    });
    setActiveBulkPreviewId(null);
  }, []);

  const handleBulkFilesSelected = useCallback((files: File[], supporting = false) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const acceptedFiles = files.slice(0, 20);
    if (files.length > acceptedFiles.length) {
      setErrorMessage('Bulk upload supports up to 20 files at a time. The first 20 files were added.');
    }
    const nextItems = acceptedFiles.map((file, index) => ({
      id: `${file.name}-${file.lastModified}-${index}`,
      file,
      requirementKey: supporting ? CUSTOM_BULK_UPLOAD_VALUE : guessBulkUploadRequirement(file.name,
        bulkUploadRequirements.filter(row => !uploadIssue(file, row) && !documentByRequirementKey.get(row.requirement_key)?.file_path)),
      customDisplayName: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 180),
      ...getBulkUploadPreview(file),
      selected: true,
      status: 'queued' as const,
      error: null,
    }));
    setBulkUploadItems((current) => {
      revokeBulkUploadPreviews(current);
      return nextItems;
    });
    setActiveBulkPreviewId(nextItems[0]?.id ?? null);
    setBulkUploadOpen(true);
  }, [bulkUploadRequirements, documentByRequirementKey]);

  const handleBulkUpload = useCallback(async () => {
    const selectedItems = selectedUploads;
    if (!selectedItems.length || assignmentIssues.size || bulkUploading) return;

    setBulkUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId || !accessToken) {
        throw new Error('Unable to initialize loan request.');
      }

      let uploadedCount = 0;
      for (const item of selectedItems) {
        setBulkUploadItems((current) => current.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'uploading', error: null } : entry,
        ));

        try {
          const formData = new FormData();
          formData.append('loanRequestId', loanRequestId);
          formData.append('requirementKey', item.requirementKey);
          if (item.requirementKey === CUSTOM_BULK_UPLOAD_VALUE) {
            formData.append('customDisplayName', item.customDisplayName.trim());
          }
          formData.append('file', item.file);
          const response = await fetch(`/api/loan-packaging/documents/upload${clientQuery}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` },
            body: formData,
          });
          const payload = await response.json().catch(() => null);
          if (!response.ok) {
            throw new Error(
              payload && typeof payload === 'object' && 'error' in payload
                ? String((payload as { error?: unknown }).error ?? 'Upload failed')
                : response.status === 413 ? 'File too large for upload. Try a smaller file.' : 'Upload failed',
            );
          }

          uploadedCount += 1;
          setBulkUploadItems((current) => current.map((entry) =>
            entry.id === item.id ? { ...entry, status: 'uploaded', error: null } : entry,
          ));
        } catch (error) {
          setBulkUploadItems((current) => current.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: 'error', error: error instanceof Error ? error.message : 'Upload failed' }
              : entry,
          ));
        }
      }

      await loadDashboard();
      setStatusMessage(`${uploadedCount} of ${selectedItems.length} documents uploaded and checked off.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Bulk upload failed');
    } finally {
      setBulkUploading(false);
    }
  }, [accessToken, selectedUploads, assignmentIssues.size, bulkUploading, ensureLoanRequest, clientQuery, loadDashboard]);

  const handlePackageExclusionUpdate = useCallback(async () => {
    if (!packageExclusionDialog) {
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    if (demo) {
      updateSampleDocuments([packageExclusionDialog.requirementKey], false, packageExclusionDialog.nextExcludedFromPackage);
      setPackageExclusionDialog(null);
      setActiveRequirementMenuKey(null);
      return;
    }
    setUpdatingPackageExclusionKey(packageExclusionDialog.requirementKey);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      await apiFetch('/api/loan-packaging/documents', {
        method: 'PATCH',
        body: JSON.stringify({
          loanRequestId,
          requirementKey: packageExclusionDialog.requirementKey,
          excludedFromPackage: packageExclusionDialog.nextExcludedFromPackage,
        }),
      });

      await loadDashboard();
      setPackageExclusionDialog(null);
      setActiveRequirementMenuKey(null);
      setStatusMessage(
        packageExclusionDialog.nextExcludedFromPackage
          ? `${packageExclusionDialog.displayName} skipped. You can still upload or complete it later.`
          : `${packageExclusionDialog.displayName} marked as needed again.`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to update package document settings',
      );
    } finally {
      setUpdatingPackageExclusionKey(null);
    }
  }, [apiFetch, demo, ensureLoanRequest, loadDashboard, packageExclusionDialog]);

  const openTemplateRoute = useCallback(async (
    requirement: DocumentRequirement,
    submissionId?: string | null,
  ) => {
    if (!requirement.template_key) {
      return;
    }
    if (isAdminPreview) {
      const params = new URLSearchParams({ embedded: '1', requirementKey: requirement.requirement_key });
      if (submissionId) params.set('submissionId', submissionId);
      setTemplateEditor({
        title: requirement.display_name,
        url: `/admin/clients/${encodeURIComponent(adminClientId!)}/template/${encodeURIComponent(requirement.template_key)}?${params}`,
      });
      return;
    }

    setErrorMessage(null);
    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      const params = new URLSearchParams({
        source: 'loan-packaging',
        embedded: '1',
        returnTo: 'loan-package',
        loanRequestId,
        requirementKey: requirement.requirement_key,
      });

      if (submissionId) {
        params.set('submissionId', submissionId);
      }

      setTemplateEditor({ title: requirement.display_name, url: `/templates/${requirement.template_key}?${params.toString()}` });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to open template');
    }
  }, [adminClientId, ensureLoanRequest, isAdminPreview]);

  const handleResearchBusiness = useCallback(async () => {
    const trimmedBusinessName = researchBusinessName.trim() || loanForm.businessName.trim();
    if (!loanForm.businessName.trim() && trimmedBusinessName) {
      setLoanForm((previous) => ({ ...previous, businessName: trimmedBusinessName }));
    }
    if (trimmedBusinessName.length < 2) {
      setErrorMessage('Add the business name before running research.');
      return;
    }

    setResearchingBusiness(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      const payload = await apiFetch<BusinessResearchResponse>('/api/loan-packaging/business-research', {
        method: 'POST',
        body: JSON.stringify({
          loanRequestId,
          businessName: trimmedBusinessName,
          location: researchLocation.trim(),
          websiteUrl: researchWebsiteUrl.trim(),
          additionalContext: researchAdditionalContext.trim(),
        }),
      });

      setCoverLetterForm((previous) => mergeBusinessResearchSuggestions(previous, payload.suggestions));
      setResearchSources(payload.sources ?? []);
      setShowCurrentBusinessTraitsDetails(true);
      setResearchPanelExpanded(false);
      setStatusMessage(payload.message || 'Research complete. Review the suggested answers before generating your cover letter.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Business research failed');
    } finally {
      setResearchingBusiness(false);
    }
  }, [apiFetch, ensureLoanRequest, loanForm.businessName, researchAdditionalContext, researchBusinessName, researchLocation, researchWebsiteUrl]);

  const letterAddress = [readinessProfile?.input?.businessAddress, readinessProfile?.input?.businessLocation].filter(Boolean).join('\n');
  const buildCoverLetterGenerationPayload = useCallback((loanRequestId: string) => ({
    loanRequestId,
    letterAddress,
    businessName: loanForm.businessName,
    loanPurpose: loanForm.loanPurpose,
    loanAmount: parseNullableNumber(loanForm.loanAmount),
    annualRevenue: parseNullableNumber(loanForm.annualRevenue),
    businessDescription: loanForm.loanPurposeDescription,
    coverLetterInputs: {
      businessDescription: coverLetterForm.businessDescription,
      industry: coverLetterForm.industry,
      entityType: coverLetterForm.entityType,
      customerType: coverLetterForm.customerType,
      topCustomers: coverLetterForm.topCustomers,
      websiteUrl: coverLetterForm.websiteUrl,
      ownerManagementExperience: coverLetterForm.ownerManagementExperience,
      operatingHistory: coverLetterForm.operatingHistory,
      businessModelType: coverLetterForm.businessModelType,
      businessLocationDetails: coverLetterForm.businessLocationDetails,
      businessLocation: businessLocationSummary,
      currentBusinessTraits: coverLetterForm.currentBusinessTraits,
      currentBusinessTraitsOther: coverLetterForm.currentBusinessTraitsOther,
      currentBusinessTraitsDetails: coverLetterForm.currentBusinessTraitsDetails,
      employeeCount: coverLetterForm.employeeCount,
      useOfFundsBreakdown: coverLetterForm.useOfFundsBreakdown
        .map((row) => ({
          description: row.description.trim(),
          amount: parseNullableNumber(row.amount) ?? 0,
        }))
        .filter((row) => row.description.length > 0 && row.amount > 0),
      useOfFundsNarrative: coverLetterForm.useOfFundsNarrative,
      timingNarrative: coverLetterForm.timingNarrative,
      noLoanImpact: coverLetterForm.noLoanImpact,
      withLoanImpact: coverLetterForm.withLoanImpact,
      currentFinancialBaseline: coverLetterForm.currentFinancialBaseline,
      projectedFinancialImpact: coverLetterForm.projectedFinancialImpact,
      cashFlowSummary: dashboard?.cashFlowSummary ?? null,
      repaymentSource: coverLetterForm.repaymentSource,
      repaymentSourceOther: coverLetterForm.repaymentSourceOther,
      revenueStreams: coverLetterForm.revenueStreams,
      revenueStreamsOther: coverLetterForm.revenueStreamsOther,
      financingImpact: coverLetterForm.financingImpact,
      financingImpactOther: coverLetterForm.financingImpactOther,
      repaymentNotes: coverLetterForm.repaymentNotes,
      supportingFactors:
        coverLetterForm.supportingFactors.length > 0
          ? coverLetterForm.supportingFactors
          : coverLetterForm.currentBusinessTraits,
      supportingFactorsOther:
        coverLetterForm.supportingFactorsOther || coverLetterForm.currentBusinessTraitsOther,
      supportingFactorsDetails: coverLetterForm.supportingFactorsDetails,
      collateralDetails: coverLetterForm.collateralDetails,
      personalGuaranteeDetails: coverLetterForm.personalGuaranteeDetails,
      ownerInvestmentDetails: coverLetterForm.ownerInvestmentDetails,
      weaknessMitigation: coverLetterForm.weaknessMitigation,
      additionalLenderNotes: coverLetterForm.additionalLenderNotes,
    },
  }), [businessLocationSummary, coverLetterForm, dashboard?.cashFlowSummary, letterAddress, loanForm]);

  const handleGenerateCoverLetter = useCallback(async () => {
    setShowCoverLetterValidation(true);

    if (
      coverLetterDraft.trim().length > 0 &&
      coverLetterHasUnsavedChanges &&
      !window.confirm('Regenerating starts over from the questionnaire answers and replaces the current unsaved letter edits. Continue regenerating?')
    ) {
      return;
    }

    if (!loanProfileComplete) {
      workspaceContentRef.current?.scrollIntoView({ block: 'start' });
      setErrorMessage(
        loanProfileMissingFields.length > 0
          ? `Missing loan details: ${loanProfileMissingFields.join(' and ')}.`
          : 'Complete Step 1: Pre-Qualify before generating the cover letter.',
      );
      return;
    }

    if (!coverLetterReady) {
      goToCoverLetterTab(firstIncompleteCoverLetterTab);
      setErrorMessage('Complete the required cover letter questions highlighted below before generating the draft.');
      return;
    }

    setGeneratingCoverLetter(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      const payload = await apiFetch<{
        coverLetterStatus: string;
        coverLetterContent: string;
        generationSource: 'ai' | 'fallback';
      }>('/api/loan-packaging/cover-letter', {
        method: 'POST',
        body: JSON.stringify(buildCoverLetterGenerationPayload(loanRequestId)),
      });

      setCoverLetterDraft(payload.coverLetterContent ?? '');
      setCoverLetterPreviewEditing(false);
      setShowCoverLetterValidation(false);
      await loadDashboard();
      setStatusMessage(
        payload.generationSource === 'ai'
          ? 'AI cover letter draft generated. Check the details before approving.'
          : 'A rules-based draft was generated because AI was unavailable. Review it carefully before approval.',
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to generate cover letter',
      );
    } finally {
      setGeneratingCoverLetter(false);
    }
  }, [
    apiFetch,
    buildCoverLetterGenerationPayload,
    coverLetterDraft,
    coverLetterHasUnsavedChanges,
    coverLetterReady,
    ensureLoanRequest,
    firstIncompleteCoverLetterTab,
    goToCoverLetterTab,
    loadDashboard,
    loanProfileComplete,
    loanProfileMissingFields,
  ]);

  const saveSampleLetter = useCallback((content: string, approved: boolean) => {
    setDashboard(current => current?.loanRequest ? { ...current, loanRequest: {
      ...current.loanRequest, cover_letter_content: content, cover_letter_status: approved ? 'approved' : 'draft', package_zip_path: null,
    } } : current);
    setErrorMessage(null);
    setStatusMessage(approved ? 'Sample letter approved.' : 'Sample draft updated.');
  }, []);

  const handleSaveCoverLetterDraft = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    if (coverLetterDraft.trim().length < 50) {
      if (!silent) {
        setErrorMessage('Cover letter draft is too short to save yet.');
      }
      return;
    }

    if (!coverLetterHasUnsavedChanges) {
      if (!silent) {
        setStatusMessage('Cover letter draft is already saved.');
      }
      return;
    }

    if (demo) return saveSampleLetter(coverLetterDraft, false);
    setSavingCoverLetterDraft(true);
    if (!silent) {
      setErrorMessage(null);
      setStatusMessage(null);
    }

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      await apiFetch('/api/loan-packaging/cover-letter', {
        method: 'PATCH',
        body: JSON.stringify({
          loanRequestId,
          content: coverLetterDraft,
          action: 'save_draft',
        }),
      });

      await loadDashboard();
      if (!silent) {
        setStatusMessage('Manual cover letter edits saved. You can keep editing or approve the letter.');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to save cover letter edits',
      );
    } finally {
      setSavingCoverLetterDraft(false);
    }
  }, [apiFetch, demo, saveSampleLetter, coverLetterDraft, coverLetterHasUnsavedChanges, ensureLoanRequest, loadDashboard]);

  const handleSubmitCoverLetterForReview = useCallback(async () => {
    if (coverLetterDraft.trim().length < 50) {
      setErrorMessage('Cover letter draft is too short to submit for review yet.');
      return;
    }

    setSubmittingCoverLetterReview(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      await apiFetch('/api/loan-packaging/cover-letter', {
        method: 'PATCH',
        body: JSON.stringify({
          loanRequestId,
          content: coverLetterDraft,
          action: 'submit_for_review',
        }),
      });

      await loadDashboard();
      setStatusMessage('Cover letter submitted for partner review. You will see their decision and notes here.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to submit cover letter for review',
      );
    } finally {
      setSubmittingCoverLetterReview(false);
    }
  }, [apiFetch, coverLetterDraft, ensureLoanRequest, loadDashboard]);

  const handleApproveCoverLetter = useCallback(async () => {
    if (coverLetterDraft.trim().length < 50) {
      setErrorMessage('Cover letter draft is too short to approve yet.');
      return;
    }

    if (demo) return saveSampleLetter(coverLetterDraft, true);
    setApprovingCoverLetter(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      await apiFetch('/api/loan-packaging/cover-letter', {
        method: 'PATCH',
        body: JSON.stringify({
          loanRequestId,
          content: coverLetterDraft,
          action: 'approve',
        }),
      });

      await loadDashboard();
      setStatusMessage('Cover letter approved and ready to lead the lender package.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to approve cover letter',
      );
    } finally {
      setApprovingCoverLetter(false);
    }
  }, [apiFetch, demo, saveSampleLetter, coverLetterDraft, ensureLoanRequest, loadDashboard]);

  const handleSubmitBrokerPackage = useCallback(async () => {
    setSubmittingBrokerPackage(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      const payload = await apiFetch<{ message?: string }>('/api/loan-brokering/submit', {
        method: 'POST',
        body: JSON.stringify({ loanRequestId }),
      });

      await loadDashboard();
      setStatusMessage(payload.message ?? 'Broker package submitted for review and lender outreach.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to submit broker package');
    } finally {
      setSubmittingBrokerPackage(false);
    }
  }, [apiFetch, ensureLoanRequest, loadDashboard]);

  const handleBuildPackage = useCallback(async () => {
    if (demo) {
      setDashboard(current => current?.loanRequest ? { ...current, loanRequest: {
        ...current.loanRequest, package_zip_path: 'sample.zip', package_zip_generated_at: new Date().toISOString(),
      } } : current);
      setErrorMessage(null);
      setStatusMessage('Sample package ready. No archive was downloaded or shared.');
      return;
    }
    setBuildingPackage(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const loanRequestId = await ensureLoanRequest();
      if (!loanRequestId) {
        throw new Error('Unable to initialize loan request.');
      }

      const result = await apiFetch<PackageBuildResult>('/api/loan-packaging/package', {
        method: 'POST',
        body: JSON.stringify({ loanRequestId }),
      });

      if (!result.partial) await loadDashboard();
      setPackageResult(result);
      setStatusMessage('Loan package generated successfully.');

      if (result.downloadUrl) {
        setDownloadingPackage(true);
        await downloadFileFromUrl(result.downloadUrl, result.archiveFileName);
        setStatusMessage(result.partial ? 'Download started. Your working ZIP includes an outstanding items checklist.' : 'Loan package generated and download started.');
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to build package');
    } finally {
      setBuildingPackage(false);
      setDownloadingPackage(false);
    }
  }, [apiFetch, demo, ensureLoanRequest, loadDashboard]);

  const handleDownloadLatestPackage = useCallback(async () => {
    if (!latestPackageDownloadUrl) {
      setErrorMessage('No package ZIP is available to download yet.');
      return;
    }

    setDownloadingPackage(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      await downloadFileFromUrl(latestPackageDownloadUrl, latestPackageFileName);
      setStatusMessage('Package ZIP download started.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to download package ZIP');
    } finally {
      setDownloadingPackage(false);
    }
  }, [latestPackageDownloadUrl, latestPackageFileName]);


  const readinessInput = readinessProfile?.input ?? null;
  const readinessResult = readinessProfile?.result ?? null;
  useEffect(() => {
    if (!readinessInput) return;
    setResearchBusinessName((current) => current || readinessInput.businessName || '');
    setResearchLocation((current) => current || readinessInput.businessLocation || '');
    setCoverLetterForm((current) => {
      const operatingHistory = current.operatingHistory || readinessInput.businessStartDate?.slice(0, 4) || '';
      const employeeCount = current.employeeCount || String(readinessInput.employeeCount ?? '');
      const businessLocationDetails = current.businessLocationDetails || readinessInput.businessLocation || '';
      if (operatingHistory === current.operatingHistory && employeeCount === current.employeeCount &&
          businessLocationDetails === current.businessLocationDetails) return current;
      return { ...current, operatingHistory, employeeCount, businessLocationDetails };
    });
  }, [readinessInput, dashboard?.loanRequest]);

  const readinessBusinessName = readinessInput?.businessName ?? null;
  const readinessLoanPurpose = readinessInput?.loanPurpose ?? null;
  const readinessLoanAmount = readinessInput?.loanAmount ?? null;
  const readinessYearsInBusiness = readinessInput?.yearsInBusiness ?? null;

  useEffect(() => {
    if (!readinessInput) return;

    setLoanForm((previous) => {
      const normalizedPurpose = readinessLoanPurpose
        ? normalizeLoanPurpose(readinessLoanPurpose) ?? readinessLoanPurpose
        : '';
      const next = {
        ...previous,
        businessName: readinessBusinessName?.trim() ?? '',
        loanPurpose: normalizedPurpose,
        loanAmount: readinessLoanAmount != null ? formatCurrencyInput(String(readinessLoanAmount)) : '',
        yearsInBusiness: readinessYearsInBusiness != null ? String(readinessYearsInBusiness) : '',
      };
      return next.businessName === previous.businessName &&
        next.loanPurpose === previous.loanPurpose &&
        next.loanAmount === previous.loanAmount &&
        next.yearsInBusiness === previous.yearsInBusiness
        ? previous
        : next;
    });
  }, [
    readinessInput,
    readinessBusinessName,
    readinessLoanAmount,
    readinessLoanPurpose,
    readinessYearsInBusiness,
  ]);
  const readinessComplete = Boolean(readinessInput?.skipped) || readinessResult?.completenessPct === 100;
  const validationComplete = readinessInput?.validatedDscr != null;
  const borrowerDisplayName = readinessInput?.fullName || sharedProfile.personalName || clientDefaults.fullName || readinessInput?.firstName || 'Not set';
  const businessDisplayName = loanForm.businessName || readinessInput?.businessName || sharedProfile.businessName || sharedProfile.businessLegalName || 'Not set';
  const requestAmountDisplay = parseNullableNumber(loanForm.loanAmount) ?? readinessInput?.loanAmount ?? sharedProfile.loanAmount;
  const requestPurposeSource = loanForm.loanPurpose || readinessInput?.loanPurpose || sharedProfile.loanPurpose || '';
  const requestPurposeDisplay = normalizeLoanPurpose(requestPurposeSource) || requestPurposeSource || 'Not set';
  const readinessDscrValue = readinessInput?.validatedDscr ?? readinessResult?.dscr ?? null;
  const readinessDscrDisplay = readinessDscrValue != null ? `${readinessDscrValue.toFixed(2)}x` : 'Not calculated';
  const latestCashFlowEbitda = [...(dashboard?.cashFlowSummary?.years ?? [])]
    .reverse()
    .find((year) => year.ebitda != null)?.ebitda ?? null;
  const ebitdaDisplay = readinessInput?.validatedEbitda ?? latestCashFlowEbitda;
  const savedLetterInputs = dashboard?.loanRequest?.cover_letter_inputs;
  const hasLetterSnapshot = Boolean(coverLetterDraft && typeof savedLetterInputs?.letterAddress === 'string');
  const letterOutline = [
    'To whom it may concern:',
    `${businessDisplayName === 'Not set' ? '[Business name]' : businessDisplayName} is requesting ${requestAmountDisplay ? formatCurrency(requestAmountDisplay) : '[amount]'} for ${requestPurposeSource || '[loan purpose]'}.`,
    coverLetterForm.businessDescription || '[Describe your business and customers]',
    coverLetterForm.useOfFundsNarrative || '[Explain how you’ll use the funds]',
    coverLetterForm.repaymentSource ? `We plan to repay the loan using ${coverLetterForm.repaymentSourceOther || coverLetterForm.repaymentSource}.` : '[Explain how you’ll make payments]',
    coverLetterForm.additionalLenderNotes,
    `Sincerely,\n${borrowerDisplayName === 'Not set' ? '[Your full name]' : borrowerDisplayName}`,
  ].filter(Boolean).join('\n\n');
  const outstandingDocuments = (dashboard?.requirements ?? []).filter(requirement => {
    const document = documentByRequirementKey.get(requirement.requirement_key);
    return requirement.required && requirement.requirement_key !== 'cover_letter' &&
      !isDocumentExcludedFromPackage(document) && (!isDocumentCompleted(document) || (!demo && !document?.file_path));
  });
  const remaining: { label: string; phase: LoanJourneyPhase; action: string }[] = [];
  if (!loanProfileComplete) remaining.push({ label: 'Business name, loan amount or purpose', phase: 'prequalify', action: 'Finish loan details' });
  if (!validationComplete && !dashboard?.cashFlowSummary) remaining.push({ label: 'Cash-flow analysis', phase: 'validate', action: 'Check payments' });
  if (outstandingDocuments.length) remaining.push({ label: outstandingDocuments.map(item => item.display_name).join(', '), phase: 'documents', action: 'Open documents' });
  if (!coverLetterComplete && dashboard?.privacy?.coverLetterEnabled !== false) remaining.push({ label: 'Approved lender cover letter', phase: 'cover-letter', action: 'Open cover letter' });
  const creditDisplay = readinessInput?.creditScoreKnown !== false && readinessInput?.creditScore != null ? String(readinessInput.creditScore) : 'Unknown';
  const useOfFundsBreakdownEditor = (
    <fieldset className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-4 disabled:opacity-80">
      <div className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Use-of-funds breakdown</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            List what you’ll buy and how much each item costs. Changes here can add documents to your checklist.
          </p>
        </div>
        <div className="grid min-w-0 gap-2 text-sm sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Purpose</p>
            <p className="mt-1 truncate font-semibold text-slate-900">{loanForm.loanPurpose || 'Not set'}</p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Loan Amount</p>
            <p className="mt-1 font-semibold text-slate-900">{formatCurrency(loanAmountValue)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Funds Total</p>
            <p className="mt-1 font-semibold text-slate-900">{formatCurrency(useOfFundsBreakdownTotal)}</p>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
        <p className="text-xs font-semibold text-slate-800">Suggested line items for {loanForm.loanPurpose || 'this loan purpose'}</p>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {useOfFundsStarterRows.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                const nextRows = [
                  ...coverLetterForm.useOfFundsBreakdown.filter((row) => row.description.trim() || row.amount.trim()),
                  createUseOfFundsLineItem({ description: buildUseOfFundsLineItemLabel(label) }),
                ];
                setCoverLetterForm((previous) => ({
                  ...previous,
                  useOfFundsBreakdown: nextRows,
                }));
                void refreshChecklistFromLoanProfile('', { useOfFundsBreakdown: nextRows });
              }}
              className="min-h-9 shrink-0 whitespace-nowrap rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-left text-xs font-semibold text-blue-800 transition hover:border-blue-300 hover:bg-blue-100"
            >
              + {label}
            </button>
          ))}
        </div>
        {isLoanBrokeringRequest && brokerFeeAmount > 0 ? (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
            Broker fee is being included automatically for this brokering request as a 1% use-of-funds line item.
          </p>
        ) : null}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="grid grid-cols-[minmax(0,1fr)_100px_38px] gap-2 border-b border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500 sm:grid-cols-[minmax(0,1fr)_132px_42px]">
          <span>What the funds will pay for</span>
          <span>Amount</span>
          <span className="sr-only">Remove</span>
        </div>
        <div className="divide-y divide-slate-200">
          {coverLetterForm.useOfFundsBreakdown.map((row, index) => (
            <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_100px_38px] items-center gap-2 px-2.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_132px_42px]">
              <input
                type="text"
                value={row.description}
                onChange={(event) =>
                  setCoverLetterForm((previous) => ({
                    ...previous,
                    useOfFundsBreakdown: previous.useOfFundsBreakdown.map((item) =>
                      item.id === row.id ? { ...item, description: event.target.value } : item,
                    ),
                  }))
                }
                onBlur={() => void refreshChecklistFromLoanProfile('Checklist updated based on your loan purpose and use of funds.')}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={index === 0 ? 'Property purchase, equipment, inventory, working capital...' : 'Describe this use of funds'}
              />
              <div className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500">$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={row.amount}
                  onChange={(event) =>
                    setCoverLetterForm((previous) => ({
                      ...previous,
                      useOfFundsBreakdown: previous.useOfFundsBreakdown.map((item) =>
                        item.id === row.id
                          ? { ...item, amount: formatCurrencyInput(sanitizeCurrencyInput(event.target.value)) }
                          : item,
                      ),
                    }))
                  }
                  onBlur={handleUseOfFundsAmountBlur}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-6 pr-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="25,000"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const remainingRows = coverLetterForm.useOfFundsBreakdown.filter((item) => item.id !== row.id);
                  const nextRows = remainingRows.length > 0 ? remainingRows : [createUseOfFundsLineItem()];
                  setCoverLetterForm((previous) => ({
                    ...previous,
                    useOfFundsBreakdown: nextRows,
                  }));
                  void refreshChecklistFromLoanProfile('', { useOfFundsBreakdown: nextRows });
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-500 transition hover:border-slate-400 hover:text-slate-900"
                aria-label={`Remove use of funds row ${index + 1}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() =>
            setCoverLetterForm((previous) => ({
              ...previous,
              useOfFundsBreakdown: [...previous.useOfFundsBreakdown, createUseOfFundsLineItem()],
            }))
          }
          className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
        >
          Add line
        </button>
        <p className="text-xs leading-5 text-slate-500">Recognized uses can add supporting documents to the checklist.</p>
      </div>

      {showCoverLetterValidation && coverLetterFieldErrors.useOfFundsBreakdown ? (
        <p className="mt-3 text-xs font-medium text-rose-600">{coverLetterFieldErrors.useOfFundsBreakdown}</p>
      ) : null}
    </fieldset>
  );

  const clientEditor = useMemo(() => {
    if (!isAdminPreview || !adminClientId || !accessToken) return undefined;
    return {
      id: adminClientId,
      token: accessToken,
      input: readinessInput ?? { ...clientDefaults, loanAmount: requestAmountDisplay, loanPurpose: requestPurposeSource },
      onSaved: () => { void loadDashboard(); void loadReadinessProfile(); },
    };
  }, [accessToken, adminClientId, clientDefaults, isAdminPreview, loadDashboard, loadReadinessProfile, readinessInput, requestAmountDisplay, requestPurposeSource]);

  const readinessPanel = (
    <BorrowerReadinessPanel
      demo={demo}
      adminClientId={isAdminPreview ? adminClientId : null}
      clientInput={readinessInput ? {
        ...readinessInput,
        fullName: readinessInput.fullName || clientDefaults.fullName || sharedProfile.personalName || readinessInput.firstName,
      } : {
        fullName: clientDefaults.fullName || sharedProfile.personalName,
        businessName: loanForm.businessName || clientDefaults.businessName,
        loanAmount: requestAmountDisplay,
        loanPurpose: requestPurposeSource,
        yearsInBusiness: sharedProfile.yearsInBusiness,
      }}
      accessToken={accessToken}
      isAuthenticated
      onResultChange={handleReadinessResultChange}
      onSaved={handleReadinessSaved}
      onPhaseRequest={pendingAccount ? undefined : selectJourneyPhase}
    />
  );

  if (isAdminPreview && (clientReadError || (!dashboard && !pendingAccount && errorMessage))) {
    return <p role="alert" className="mx-auto max-w-3xl p-8 text-rose-800">{errorMessage || 'Could not load client readiness. Refresh to try again.'}</p>;
  }
  if (bootstrapping || (isAdminPreview && ((!dashboard && !pendingAccount) || !accountReadinessSynced))) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-lg">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading secure workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`${bodyClassName} min-h-screen bg-[radial-gradient(circle_at_top,_#dbeafe_0%,_#f8fafc_32%,_#f5f5f4_100%)] text-slate-900`}>
      <BorrowerRequestSnapshot
        items={[
          { label: 'Borrower', value: borrowerDisplayName },
          { label: 'Business', value: businessDisplayName },
          { label: 'Purpose', value: requestPurposeDisplay },
          { label: 'Amount', value: formatCurrency(requestAmountDisplay) },
          { label: 'DSCR', value: readinessDscrDisplay },
          { label: 'EBITDA', value: formatCurrency(ebitdaDisplay) },
          { label: 'Credit', value: creditDisplay },
        ]}
      />

      <LoanWorkspaceHeader
        demo={demo}
        headingClassName={headingClassName}
        nextWorkflowAction={pendingAccount ? 'Save pre-qualification and link the borrower account.' : nextWorkflowAction}
        percent={weightedChecklistProgressPercentage}
        completed={dashboard?.progress.completedRequired ?? 0}
        total={dashboard?.progress.totalRequired ?? 0}
      />

      <div className="sticky top-16 z-30 border-b border-slate-200 bg-[#f8fafc]/95 py-1.5 backdrop-blur">
        <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-5 xl:px-7">
          <LoanJourneyPhaseNav
            demo={demo}
            activePhase={activeJourneyPhase}
            hasPackageAccess={!pendingAccount}
            pendingAccount={pendingAccount}
            readinessComplete={readinessComplete}
            validationComplete={validationComplete}
            progress={{
              prequalify: {
                percent: readinessInput?.skipped ? 100 : readinessResult?.completenessPct ?? 0,
                detail: readinessInput?.skipped ? 'Skipped intentionally' : readinessResult ? `${readinessResult.completenessPct}% of readiness inputs complete` : 'Not started',
              },
              validate: {
                percent: validationComplete ? 100 : 0,
                detail: validationComplete ? `Validated at ${readinessInput?.validatedDscr?.toFixed(2)}x` : 'Free bank-level review',
              },
              documents: {
                percent: documentsPhaseCompletionPct,
                detail: dashboard?.progress.totalRequired
                  ? `${dashboard.progress.completedRequired}/${dashboard.progress.totalRequired} required items complete`
                  : 'Loan profile and adaptive checklist',
                complete: loanProfileComplete && documentsComplete,
              },
              'cover-letter': {
                percent: coverLetterCompletionPct,
                detail: coverLetterComplete ? 'Approved for the package' : coverLetterReady ? 'Ready for review and approval' : 'Guided lender narrative',
                complete: coverLetterComplete,
              },
              deliver: {
                percent: deliverPhaseCompletionPct,
                detail: packageComplete ? (isLoanBrokeringRequest ? 'Submitted for lender outreach' : 'Package ready to share') : 'Package generation and lender delivery',
                complete: packageComplete,
              },
            }}
            onPhaseSelect={selectJourneyPhase}
          />
        </div>
      </div>

      <section className="mx-auto w-full max-w-[1600px] px-3 pt-2 sm:px-6 xl:px-8">
        {statusMessage && (
          <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {errorMessage}
          </div>
        )}

        {dashboard?.privacy?.aiExtractionEnabled ? (
          <div className="mb-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm text-blue-950">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
              <div>
                <p className="font-black">AI-assisted financial document processing is enabled</p>
                <p className="mt-1 leading-6">When you upload income statements or business tax returns, BLA may securely process those files with its AI provider to extract financial figures for review. Uploaded evidence is not used to train BLA models, response storage is disabled where supported, and extracted values should always be reviewed against the source document. Contact your partner if you have questions or want this disabled.</p>
              </div>
            </div>
          </div>
        ) : null}

        <div>
          <div ref={workspaceContentRef} className="min-w-0 scroll-mt-36">

        {activeJourneyPhase === 'prequalify' ? (
          <div className="mt-1">
            {pendingAccount && <p className="mb-3 rounded-xl bg-cyan-50 p-3 text-sm text-cyan-950">Save this client’s pre-qualification now. The remaining steps become available when the borrower links their account.</p>}
            {readinessPanel}
          </div>
        ) : activeJourneyPhase === 'validate' ? (
          <div className="mt-1 space-y-3">
            {!isAdminPreview && !accountReadinessSynced ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-600 shadow-sm">
                Syncing your saved readiness details before opening validation...
              </div>
            ) : (
              <CashFlowAnalysisWorkspace
                focusDebts={focusDebts}
                onReportSaved={refreshReport}
                onDemoDraft={demo ? handleDemoDraft : undefined}
                onReport={summary => setDashboard(current => current && { ...current, cashFlowSummary: summary })}
                demoInput={demo ? readinessInput ?? sampleRequest : undefined}
                requireMethodChoice
                preferredMode={dashboard?.latestCashFlowAnalysisId ? 'bank' : undefined}
                clientEditor={clientEditor}
                serverAnalysis={demo || isAdminPreview ? dashboard?.cashFlowWorkspacePrefill : null}
                onContinueToPackage={() => selectJourneyPhase('documents')}
              />
            )}
          </div>
        ) : (
        <div>
          <div className="space-y-4">
            <section className={`rounded-2xl border border-slate-200 bg-white/95 shadow-sm ${activeJourneyPhase !== 'documents' ? 'hidden' : ''}`}>
              <header className="rounded-t-2xl border-b border-blue-200 bg-blue-50 px-4 py-3 text-blue-950">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-800">Step 3 · Documents + Templates</p>
                    <h2 className="text-lg font-black">Document Checklist</h2>
                  </div>
                  <button type="button" aria-expanded={expandedWorkflowSections.documents} onClick={() => toggleWorkflowSection('documents')}
                    className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-3 py-2 text-xs font-semibold">
                    {expandedWorkflowSections.documents ? 'Collapse' : 'Open'}
                    <ChevronDown className={`h-4 w-4 ${expandedWorkflowSections.documents ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                <p className="mt-1 text-xs leading-5 text-blue-900">{dashboard?.progress.completedRequired ?? 0} of {dashboard?.progress.totalRequired ?? 0} required documents complete. Upload files or use a guided template.</p>
              </header>
              {expandedWorkflowSections.documents ? (
                <div className="p-3 sm:p-4">
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-600">Have several files ready? Preview and match them to your checklist in one batch.</p>
                <UploadControl
                  {...(demo ? { type: 'button' as const, 'aria-label': 'Simulate bulk upload', onClick: () => updateSampleDocuments((dashboard?.requirements ?? []).map(row => row.requirement_key)) } : {})}
                  className={`inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white shadow-sm transition cursor-pointer hover:bg-blue-600`}
                >
                  <Upload className="h-4 w-4" />
                  Bulk Upload
                  {!demo && <input
                    type="file"
                    multiple
                    className="hidden"

                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? []);
                      if (files.length > 0) {
                        handleBulkFilesSelected(files);
                      }
                      event.target.value = '';
                    }}
                  />}
                </UploadControl>
              </div>
              <ChecklistGrid>
                {groupChecklist(dashboard?.requirements ?? []).map(([group, items]) => {
                  const supporting = group === 'supporting';
                  const tax = group === 'personal_tax_return' || group === 'business_tax_return';
                  const title = supporting ? 'Additional Supporting Documents' : group === 'personal_tax_return' ? 'Personal Tax Returns' : 'Business Tax Returns';
                  return (
                    <div key={group} className={supporting || tax ? 'min-w-0 divide-y rounded-xl border bg-slate-50 p-3 shadow-sm' : 'min-w-0'}>
                      {(supporting || tax) && (
                        <div className="pb-2">
                          <h3 className="font-semibold text-slate-900">{title}</h3>
                          <p className="mt-1 text-xs text-slate-600">{supporting ? 'Add one or more files and review their names before uploading.' : 'Upload a signed federal return for each year.'}</p>
                          {supporting && (
                            <UploadControl
                              {...(demo ? { type: 'button' as const, onClick: () => updateSampleDocuments([items[0]!.requirement_key]) } : {})}
                              className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-300 bg-blue-50 text-sm font-semibold text-blue-800 hover:bg-blue-100"
                            >
                              <Upload className="h-4 w-4" /> Add files
                              {!demo && <input className="sr-only" type="file" multiple onChange={event => {
                                const files = Array.from(event.target.files ?? []);
                                if (files.length) handleBulkFilesSelected(files, true);
                                event.target.value = '';
                              }} />}
                            </UploadControl>
                          )}
                        </div>
                      )}
                      {items.map((requirement) => {
                          const isBrokerAgreementRequirement = requirement.requirement_key === 'broker_fee_agreement';
                          const document = documentByRequirementKey.get(requirement.requirement_key);
                          const fromAnalysis = requirement.requirement_key === 'business_debt_summary' && (Boolean(attachedVersion) || needsDebtPdf);
                          if (supporting && !requirement.required && !document?.file_path && !isDocumentCompleted(document)) return null;
                          const year = requirement.slot_context?.target_year;
                          const displayName = tax && year ? year
                            : supporting && typeof document?.metadata?.original_file_name === 'string'
                              ? document.metadata.original_file_name
                              : requirement.display_name;
                          const displayStatus = getDocumentDisplayStatus(document);
                          const isExcludedFromPackage = isDocumentExcludedFromPackage(document);
                          const linkedTemplateSubmissionId =
                            typeof document?.metadata?.template_submission_id === 'string'
                              ? document.metadata.template_submission_id
                              : null;
                          const linkedLegacyTemplateSubmission = linkedTemplateSubmissionId
                            ? legacyTemplateSubmissionById.get(linkedTemplateSubmissionId) ?? null
                            : null;
                          const preset = getIncomeStatementPresetByRequirementKey(requirement.requirement_key);
                          const fallbackLegacyTemplateSubmission = preset
                            ? dashboard?.legacyTemplateSubmissions.find(row =>
                                row.template_type === 'income_statement' && matchesIncomeStatementPreset(row.form_data, preset))
                            : requirement.template_key
                            ? latestLegacyTemplateSubmissionByType.get(requirement.template_key) ?? null
                            : null;
                          const activeLegacyTemplateSubmission =
                            linkedLegacyTemplateSubmission?.template_type === requirement.template_key
                              ? linkedLegacyTemplateSubmission : fallbackLegacyTemplateSubmission;
                          const guidedTemplateSubmission = requirement.template_key
                            ? templateSubmissionByKey.get(requirement.template_key)
                            : null;
                          const templateActionLabel = requirement.template_key
                            ? isLegacyTemplateSubmissionStarted(activeLegacyTemplateSubmission)
                              ? 'Continue Template'
                              : 'Start Template'
                            : null;
                          const menuOpen = activeRequirementMenuKey === requirement.requirement_key;
                          const canTogglePackageInclusion = requirement.required;
                          const isUpdatingPackageExclusion =
                            updatingPackageExclusionKey === requirement.requirement_key;

                          return (
                            <article
                              key={requirement.requirement_key}
                              className={supporting || tax ? 'space-y-2 py-2 last:pb-0' : `rounded-xl border p-3 space-y-2.5 shadow-sm transition ${
                                isExcludedFromPackage
                                  ? 'border-amber-200 bg-amber-50/70'
                                  : 'border-slate-200 bg-slate-50/80'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <h3 className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{displayName}</h3>
                                  {fromAnalysis && (
                                    <div className="mt-1 space-y-1 text-xs">
                                      <p role="status">{needsDebtPdf ? debtSync === 'error' ? 'Could not attach the latest cash-flow report.' : 'Preparing PDF from cash flow analysis…' : 'Obtained from cash flow analysis.'}</p>
                                      <button type="button" className="font-bold text-blue-800 underline" onClick={() => selectJourneyPhase('validate', true)}>View or edit debts</button>
                                      {needsDebtPdf && debtSync === 'error' && <button type="button" className="ml-3 font-bold text-blue-800 underline" onClick={() => { debtSyncKey.current = null; void syncDebtPdf(); }}>Retry</button>}
                                    </div>
                                  )}
                                  {!tax && !supporting && !fromAnalysis && <p className="text-xs text-slate-600 mt-1">{requirement.description}</p>}
                                  {!tax && !supporting && !fromAnalysis && requirement.checklist_reason ? (
                                    <p className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-4 ${requirement.secondary_requirement ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                                      {requirement.checklist_reason}
                                    </p>
                                  ) : null}
                                </div>
                                <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-1 text-xs font-semibold ${mapStatusColor(displayStatus)}`}>
                                  {formatStatusLabel(displayStatus)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                  {isBrokerAgreementRequirement ? (
                                    <button
                                      onClick={() => router.push('/loan-brokering/agreement')}
                                      disabled={isAdminPreview}
                                      title={isAdminPreview ? 'The borrower must sign the agreement' : undefined}
                                      className="inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-300 bg-emerald-50 px-2 text-xs font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {document?.download_url ? 'Review Agreement' : 'Review & Sign Agreement'}
                                    </button>
                                  ) : null}

                                  {requirement.template_key && !fromAnalysis ? (
                                    <button
                                      type="button"
                                      onClick={() => demo ? updateSampleDocuments([requirement.requirement_key], true) : openTemplateRoute(requirement, activeLegacyTemplateSubmission?.id ?? null)}
                                      title={isAdminPreview ? 'Open the client template editor' : undefined}
                                      className="inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-indigo-300 bg-indigo-50 px-2 text-xs font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {templateActionLabel}
                                    </button>
                                  ) : null}

                                  {!isBrokerAgreementRequirement ? (
                                    <UploadControl
                                      {...(demo ? { type: 'button' as const, 'aria-label': 'Simulate upload', onClick: () => updateSampleDocuments([requirement.requirement_key]) } : {})}
                                      className={`inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-300 bg-blue-50 px-2 text-xs font-semibold text-blue-700 shadow-sm transition cursor-pointer focus-within:ring-2 hover:bg-blue-100`}
                                    >
                                      <Upload className="h-3.5 w-3.5" />
                                      {uploadingRequirementKey === requirement.requirement_key ? 'Uploading...' : tax && year ? `Upload ${year}` : supporting ? 'Replace' : 'Upload File'}
                                      {!demo && <input
                                        type="file"
                                        className="sr-only"
                                        onChange={(event) => {
                                          const file = event.target.files?.[0];
                                          if (file) {
                                            handleUploadDocument(requirement.requirement_key, file);
                                            event.target.value = '';
                                          }
                                        }}
                                        disabled={uploadingRequirementKey === requirement.requirement_key}
                                      />}
                                    </UploadControl>
                                  ) : null}

                                  {document?.download_url ? (
                                    <a
                                      href={document.download_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-300 bg-emerald-50 px-2 text-xs font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-100"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      {isBrokerAgreementRequirement ? 'View Signed Agreement' : supporting ? 'View file' : 'View PDF'}
                                    </a>
                                  ) : null}

                                {canTogglePackageInclusion ? (
                                  <div
                                    className="relative"
                                    data-checklist-menu-root="true"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveRequirementMenuKey((current) =>
                                          current === requirement.requirement_key ? null : requirement.requirement_key,
                                        )
                                      }
                                      disabled={isUpdatingPackageExclusion}
                                      aria-haspopup="menu"
                                      aria-expanded={menuOpen}
                                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                      <MoreHorizontal className="h-4 w-4" />
                                      <span className="sr-only">More actions</span>
                                    </button>

                                    {menuOpen ? (
                                      <div className="absolute right-0 bottom-full z-30 mb-2 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_16px_40px_rgba(15,23,42,0.14)]">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPackageExclusionDialog({
                                              requirementKey: requirement.requirement_key,
                                              displayName: requirement.display_name,
                                              nextExcludedFromPackage: !isExcludedFromPackage,
                                            });
                                            setActiveRequirementMenuKey(null);
                                          }}
                                          className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                                        >
                                          {isExcludedFromPackage ? 'Mark as needed again' : 'Skip this document'}
                                        </button>
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>

                              {isExcludedFromPackage ? (
                                <p className="text-xs font-medium text-amber-900">
                                  Skipped for now. Lenders may still request this document, and you can mark it as needed again from the menu.
                                </p>
                              ) : null}

                              {guidedTemplateSubmission ? (
                                <p className="text-xs text-slate-500">
                                  Template completion: {guidedTemplateSubmission.completion_pct}%
                                </p>
                              ) : null}
                            </article>
                          );
                      })}
                    </div>
                  );
                })}
              </ChecklistGrid>
                </div>
              ) : null}
            </section>

            <section className={`overflow-clip rounded-2xl border border-slate-200 bg-white/95 shadow-sm ${activeJourneyPhase !== 'cover-letter' ? 'hidden' : ''}`}>
              <header className="border-b border-indigo-200 bg-indigo-50 px-4 py-3 text-indigo-950">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-indigo-800">Step 4 · Cover Letter</p>
                    <h2 className="text-lg font-black">Explain your request to a lender.</h2>
                  </div>
                  <button type="button" aria-expanded={expandedWorkflowSections['cover-letter']} onClick={() => toggleWorkflowSection('cover-letter')}
                    className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold">
                    {expandedWorkflowSections['cover-letter'] ? 'Collapse' : 'Open'}
                    <ChevronDown className={`h-4 w-4 ${expandedWorkflowSections['cover-letter'] ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                <p className="mt-1 text-xs leading-5 text-indigo-900">{coverLetterComplete ? 'Approved and saved as a PDF.' : 'Use your loan details and cash flow to explain how you’ll use the funds and repay the loan.'}</p>
              </header>
              {expandedWorkflowSections['cover-letter'] ? (
                <div className="space-y-4 p-3 sm:p-4">
              {showCoverLetterValidation && !coverLetterReady ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
                  Complete the remaining required questions below before generating the draft.
                </div>
              ) : null}

              {!researchPanelDismissed ? (
                <div className="overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50 shadow-sm">
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-start gap-2">
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm">
                          <Search className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-sm font-bold text-slate-950">Let us research the business for you</p>
                          <p className="text-xs leading-5 text-slate-600">
                            We’ll use public sources and your notes to fill gaps. Check the suggestions before generating your letter.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setResearchPanelExpanded((current) => !current)}
                        className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50"
                      >
                        {researchPanelExpanded ? 'Collapse' : 'Use research'}
                        <ChevronDown className={`h-3.5 w-3.5 transition ${researchPanelExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setResearchPanelDismissed(true)}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
                      >
                        Hide
                      </button>
                    </div>
                  </div>

                  {researchPanelExpanded ? (
                    <div className="border-t border-blue-100 px-4 pb-4">
                      <div className="grid gap-3 pt-4 lg:grid-cols-[1fr_1fr_1fr_auto]">
                        <label className="space-y-1 text-xs font-semibold text-slate-700">
                          Business name for research *
                          <input
                            type="text"
                            value={researchBusinessName}
                            onChange={(event) => setResearchBusinessName(event.target.value)}
                            onBlur={() => {
                              const nextBusinessName = researchBusinessName.trim();
                              if (!nextBusinessName) return;
                              setLoanForm((previous) => previous.businessName.trim() ? previous : { ...previous, businessName: nextBusinessName });
                            }}
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Business name"
                          />
                        </label>
                        <label className="space-y-1 text-xs font-semibold text-slate-700">
                          Location or market served
                          <input
                            type="text"
                            value={researchLocation}
                            onChange={(event) => setResearchLocation(event.target.value)}
                            onBlur={() => {
                              const nextLocation = researchLocation.trim();
                              if (!nextLocation) return;
                              setCoverLetterForm((previous) => previous.businessLocationDetails.trim()
                                ? previous
                                : {
                                    ...previous,
                                    businessLocation: previous.businessLocation || nextLocation,
                                    businessLocationDetails: nextLocation,
                                  });
                            }}
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="City, state or market served"
                          />
                        </label>
                        <label className="space-y-1 text-xs font-semibold text-slate-700">
                          Website <span className="font-normal text-slate-400">(optional, improves the match)</span>
                          <input
                            type="url"
                            value={researchWebsiteUrl}
                            onChange={(event) => setResearchWebsiteUrl(event.target.value)}
                            onBlur={() => {
                              const nextWebsiteUrl = researchWebsiteUrl.trim();
                              if (!nextWebsiteUrl) return;
                              setCoverLetterForm((previous) => previous.websiteUrl.trim() ? previous : { ...previous, websiteUrl: nextWebsiteUrl });
                            }}
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="https://yourbusiness.com"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handleResearchBusiness}
                          disabled={demo || researchingBusiness}
                          className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 lg:mt-5"
                        >
                          {researchingBusiness ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                          {researchingBusiness ? 'Researching...' : 'Research + Pre-Fill Answers'}
                        </button>
                        <label className="space-y-1 text-xs font-semibold text-slate-700 lg:col-span-4">
                          Extra context for AI <span className="font-normal text-slate-400">(optional)</span>
                          <textarea
                            value={researchAdditionalContext}
                            onChange={(event) => setResearchAdditionalContext(event.target.value)}
                            className="min-h-[76px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal leading-6 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Example: service business in Phoenix, two full-time employees, recurring commercial contracts, no retail storefront. AI should use this as private borrower-provided context, not assume it is public."
                          />
                        </label>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>Research is a drafting aid, not a final answer. Review every suggested field, and do not paste sensitive financial or personal information into the research notes.</span>
                        {researchSources.length > 0 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">
                            {researchSources.length} source{researchSources.length === 1 ? '' : 's'} used
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {researchSources.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                  <strong>Check the sources before using these answers:</strong>
                  {researchSources.filter((source) => /^https?:\/\//i.test(source.url ?? '')).map((source, index) => (
                    <a key={source.url} className="max-w-xs truncate font-semibold text-blue-800 underline" href={source.url} target="_blank" rel="noopener noreferrer">
                      {source.title || `Source ${index + 1}`}
                    </a>
                  ))}
                </div>
              )}
              <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3">
              <div ref={coverLetterTabsRef} className="grid scroll-mt-24 grid-cols-2 gap-2">
                {COVER_LETTER_TABS.map((tab) => {
                  const isActive = activeCoverLetterTab === tab.id;
                  const isComplete = coverLetterTabCompleted[tab.id];
                  const hasErrors = showCoverLetterValidation && coverLetterTabHasErrors[tab.id];

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => goToCoverLetterTab(tab.id)}
                      className={`min-w-0 rounded-xl border px-2 py-2 text-left transition ${
                        isActive
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : hasErrors
                            ? 'border-rose-200 bg-rose-50 text-rose-900'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <span className="text-sm font-bold">{tab.label}</span>
                        </div>
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            isActive
                              ? 'bg-white'
                              : hasErrors
                                ? 'bg-rose-500'
                                : isComplete
                                  ? 'bg-emerald-500'
                                  : 'bg-slate-300'
                          }`}
                        />
                      </div>
                      <p className={`mt-1 text-xs leading-5 ${isActive ? 'text-slate-200' : 'text-slate-500'}`}>
                        {tab.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5">
                {activeCoverLetterTab === 'business-overview' ? (
                  <div className="space-y-4">
                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">What does your business do? *</span>
                      <span className="text-xs text-slate-500">
                        Briefly describe what your business does, what you sell or provide, and who your customers are. Keep it clear and specific in 1 to 2 sentences.
                      </span>
                      <span className="text-xs text-slate-500">Helpful structure: We provide [service/product] to [customer type] in [market].</span>
                      <textarea
                        value={coverLetterForm.businessDescription}
                        onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, businessDescription: event.target.value }))}
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="We provide commercial landscaping services to office parks, retail centers, and industrial properties throughout Central Texas."
                      />
                      {showCoverLetterValidation && coverLetterFieldErrors.businessDescription ? (
                        <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.businessDescription}</p>
                      ) : null}
                    </label>

                    <div className="grid gap-4 md:grid-cols-3">
                      <label className="block space-y-1.5 text-sm">
                        <span className="font-semibold text-slate-700">Industry *</span>
                        <input
                          type="text"
                          value={coverLetterForm.industry}
                          onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, industry: event.target.value }))}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Construction, restaurant, trucking, medical practice"
                        />
                        {showCoverLetterValidation && coverLetterFieldErrors.industry ? (
                          <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.industry}</p>
                        ) : null}
                      </label>

                      <label className="block space-y-1.5 text-sm">
                        <span className="font-semibold text-slate-700">Entity type *</span>
                        <select
                          value={coverLetterForm.entityType}
                          onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, entityType: event.target.value }))}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">Select one</option>
                          <option value="Sole Proprietorship">Sole Proprietorship</option>
                          <option value="LLC">LLC</option>
                          <option value="Corporation">Corporation</option>
                          <option value="S Corporation">S Corporation</option>
                          <option value="Partnership">Partnership</option>
                          <option value="Nonprofit">Nonprofit</option>
                          <option value="Other">Other</option>
                        </select>
                        {showCoverLetterValidation && coverLetterFieldErrors.entityType ? (
                          <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.entityType}</p>
                        ) : null}
                      </label>

                      <label className="block space-y-1.5 text-sm">
                        <span className="font-semibold text-slate-700">Website URL</span>
                        <input
                          type="url"
                          value={coverLetterForm.websiteUrl}
                          onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, websiteUrl: event.target.value }))}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="https://yourbusiness.com"
                        />
                      </label>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <label className="block space-y-1.5 text-sm">
                        <span className="font-semibold text-slate-700">Describe your typical customers *</span>
                        <span className="text-xs text-slate-500">Tell us who buys from you, where they are located, and what problem you solve for them.</span>
                        <textarea
                          value={coverLetterForm.customerType}
                          onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, customerType: event.target.value }))}
                          className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="We primarily serve commercial property managers, general contractors, and local business owners across Central Texas."
                        />
                        {showCoverLetterValidation && coverLetterFieldErrors.customerType ? (
                          <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.customerType}</p>
                        ) : null}
                      </label>

                      <label className="block space-y-1.5 text-sm">
                        <span className="font-semibold text-slate-700">Top customers or client notes *</span>
                        <span className="text-xs text-slate-500">List major customers, repeat clients, contracts, concentration risk, or write none if not applicable.</span>
                        <textarea
                          value={coverLetterForm.topCustomers}
                          onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, topCustomers: event.target.value }))}
                          className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Top customers include three repeat commercial accounts representing about 35% of monthly revenue; no single client exceeds 20%."
                        />
                        {showCoverLetterValidation && coverLetterFieldErrors.topCustomers ? (
                          <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.topCustomers}</p>
                        ) : null}
                      </label>
                    </div>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">Owner or management experience *</span>
                      <span className="text-xs text-slate-500">Include industry experience, licenses, certifications, or background that helps a lender trust the operator.</span>
                      <textarea
                        value={coverLetterForm.ownerManagementExperience}
                        onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, ownerManagementExperience: event.target.value }))}
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="The owner has 12 years of industry experience and directly oversees sales, operations, and customer relationships."
                      />
                      {showCoverLetterValidation && coverLetterFieldErrors.ownerManagementExperience ? (
                        <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.ownerManagementExperience}</p>
                      ) : null}
                    </label>

                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="block space-y-1.5 text-sm">
                        <span className="block font-semibold text-slate-700 md:min-h-10">Year operations began *</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={coverLetterForm.operatingHistory}
                          onChange={(event) =>
                            setCoverLetterForm((previous) => ({
                              ...previous,
                              operatingHistory: event.target.value.replace(/[^\d]/g, '').slice(0, 4),
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="2017"
                        />
                        {yearsInBusinessDisplay != null ? (
                          <span className="text-xs text-slate-500">
                            Approximately {yearsInBusinessDisplay} {yearsInBusinessDisplay === 1 ? 'year' : 'years'} in business.
                          </span>
                        ) : null}
                        {showCoverLetterValidation && coverLetterFieldErrors.operatingHistory ? (
                          <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.operatingHistory}</p>
                        ) : null}
                      </label>
                      <label className="block space-y-1.5 text-sm">
                        <span className="block font-semibold text-slate-700 md:min-h-10">How many employees do you have?</span>
                        <input
                          type="number"
                          min={0} max={999999} step={1}
                          inputMode="numeric"
                          value={coverLetterForm.employeeCount}
                          onChange={(event) =>
                            setCoverLetterForm((previous) => ({
                              ...previous,
                              employeeCount: /^\d{0,6}$/.test(event.target.value) ? event.target.value : previous.employeeCount,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="12"
                        />
                      </label>
                    </div>

                    <div className="space-y-4 rounded-xl border border-slate-200 bg-white px-4 py-4">
                      <label className="block space-y-1.5 text-sm">
                        <span className="font-semibold text-slate-700">Business model type *</span>
                        <span className="text-xs text-slate-500">
                          Choose the operating model that best matches how your business reaches customers.
                        </span>
                        <select
                          value={coverLetterForm.businessModelType}
                          onChange={(event) =>
                            setCoverLetterForm((previous) => {
                              const nextBusinessModelType = normalizeBusinessModelType(event.target.value);
                              const resetDetails = previous.businessModelType === 'nationwide' && nextBusinessModelType !== 'nationwide';
                              return {
                                ...previous,
                                businessModelType: nextBusinessModelType,
                                businessLocationDetails: nextBusinessModelType === 'nationwide'
                                  ? 'Nationwide (U.S.)'
                                  : resetDetails
                                    ? ''
                                    : previous.businessLocationDetails,
                              };
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">Select one</option>
                          {BUSINESS_MODEL_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                        {showCoverLetterValidation && coverLetterFieldErrors.businessModelType ? (
                          <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.businessModelType}</p>
                        ) : null}
                      </label>

                      {coverLetterForm.businessModelType ? (
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-semibold text-slate-700">
                            {coverLetterForm.businessModelType === 'online'
                              ? 'Where are your customers primarily located? *'
                              : 'Location details *'}
                          </span>
                          <span className="text-xs text-slate-500">
                            {coverLetterForm.businessModelType === 'local'
                              ? 'Enter the primary city and state where the business operates.'
                              : coverLetterForm.businessModelType === 'regional'
                                ? 'Enter the cities, states, or regions your business primarily serves.'
                                : coverLetterForm.businessModelType === 'nationwide'
                                  ? 'This will be shown as a nationwide U.S. operating footprint.'
                                  : coverLetterForm.businessModelType === 'online'
                                    ? 'Enter the main regions where your customers are located, such as U.S. nationwide, Texas and surrounding states, or global.'
                                    : 'Describe both your physical footprint and your online/customer reach.'}
                          </span>
                          {coverLetterForm.businessModelType === 'nationwide' ? (
                            <input
                              type="text"
                              value="Nationwide (U.S.)"
                              readOnly
                              className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-slate-700"
                            />
                          ) : coverLetterForm.businessModelType === 'regional' || coverLetterForm.businessModelType === 'hybrid' ? (
                            <textarea
                              value={coverLetterForm.businessLocationDetails}
                              onChange={(event) =>
                                setCoverLetterForm((previous) => ({
                                  ...previous,
                                  businessLocationDetails: event.target.value,
                                }))
                              }
                              className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder={
                                coverLetterForm.businessModelType === 'regional'
                                  ? 'Dallas-Fort Worth, Austin, Houston, and surrounding Texas markets'
                                  : 'Physical showroom in Houston, Texas with online customers across the South and Midwest'
                              }
                            />
                          ) : (
                            <input
                              type="text"
                              value={coverLetterForm.businessLocationDetails}
                              onChange={(event) =>
                                setCoverLetterForm((previous) => ({
                                  ...previous,
                                  businessLocationDetails: event.target.value,
                                }))
                              }
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              placeholder={
                                coverLetterForm.businessModelType === 'local'
                                  ? 'San Antonio, Texas'
                                  : 'Across the U.S., primarily Texas, Florida, and California'
                              }
                            />
                          )}
                          {businessLocationSummary ? (
                            <span className="text-xs text-slate-500">Cover letter summary: {businessLocationSummary}</span>
                          ) : null}
                          {showCoverLetterValidation && coverLetterFieldErrors.businessLocationDetails ? (
                            <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.businessLocationDetails}</p>
                          ) : null}
                        </label>
                      ) : null}
                    </div>

                    <div className="space-y-1.5 text-sm">
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-700">Which of the following are strengths of your business today? *</p>
                        <p className="text-xs text-slate-500">Choose up to 5.</p>
                      </div>
                      <MultiSelectChips
                        options={BUSINESS_TODAY_OPTIONS}
                        values={coverLetterForm.currentBusinessTraits}
                        maxSelections={5}
                        onToggle={(option) =>
                          setCoverLetterForm((previous) => ({
                            ...previous,
                            currentBusinessTraits: toggleSelection(previous.currentBusinessTraits, option, 5),
                          }))
                        }
                      />
                      <input
                        type="text"
                        value={coverLetterForm.currentBusinessTraitsOther}
                        onChange={(event) =>
                          setCoverLetterForm((previous) => ({
                            ...previous,
                            currentBusinessTraitsOther: event.target.value,
                          }))
                        }
                        className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="Other strengths (optional)"
                      />
                      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold text-slate-700">Would you like to add more detail about your strengths?</p>
                            <p className="text-xs text-slate-500">Optional, but it can make the cover letter stronger and more specific.</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (currentBusinessTraitsDetailsVisible) {
                                setShowCurrentBusinessTraitsDetails(false);
                                return;
                              }

                              setShowCurrentBusinessTraitsDetails(true);
                            }}
                            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
                          >
                            {currentBusinessTraitsDetailsVisible ? 'Hide detail field' : 'Add more detail'}
                          </button>
                        </div>
                        {currentBusinessTraitsDetailsVisible ? (
                          <textarea
                            value={coverLetterForm.currentBusinessTraitsDetails}
                            onChange={(event) =>
                              setCoverLetterForm((previous) => ({
                                ...previous,
                                currentBusinessTraitsDetails: event.target.value,
                              }))
                            }
                            className="mt-3 min-h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Add any lender-friendly detail about why these strengths matter, such as long customer relationships, strong margins, dependable collections, or durable demand."
                          />
                        ) : null}
                      </div>
                      {showCoverLetterValidation && coverLetterFieldErrors.currentBusinessTraits ? (
                        <p className="text-xs font-medium text-rose-600">
                          {coverLetterFieldErrors.currentBusinessTraits}
                        </p>
                      ) : null}
                    </div>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">Explain the strongest supporting factors *</span>
                      <span className="text-xs text-slate-500">Give the lender specific context behind the selected strengths.</span>
                      <textarea
                        value={coverLetterForm.supportingFactorsDetails}
                        onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, supportingFactorsDetails: event.target.value }))}
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="The business has served several repeat commercial customers for 5+ years and maintains steady referral activity."
                      />
                      {showCoverLetterValidation && coverLetterFieldErrors.supportingFactorsDetails ? (
                        <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.supportingFactorsDetails}</p>
                      ) : null}
                    </label>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">Any weaknesses or lender concerns to explain?</span>
                      <span className="text-xs text-slate-500">Optional. Explain revenue dips, short time in business, high debt, credit issues, or other concerns with mitigation.</span>
                      <textarea value={coverLetterForm.weaknessMitigation} onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, weaknessMitigation: event.target.value }))} className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Optional: explain any risk factors and what the business is doing to address them." />
                    </label>
                  </div>
                ) : null}

                {activeCoverLetterTab === 'use-of-funds' ? (
                  <div className="space-y-4">
                    {useOfFundsBreakdownEditor}


                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">{useOfFundsPrompt.narrativeLabel}</span>
                      <span className="text-xs text-slate-500">
                        {useOfFundsPrompt.narrativeHelper}
                      </span>
                      <textarea
                        value={coverLetterForm.useOfFundsNarrative}
                        onChange={(event) =>
                          setCoverLetterForm((previous) => ({
                            ...previous,
                            useOfFundsNarrative: event.target.value,
                          }))
                        }
                        className="min-h-28 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder={useOfFundsPrompt.narrativePlaceholder}
                      />
                      {showCoverLetterValidation && coverLetterFieldErrors.useOfFundsNarrative ? (
                        <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.useOfFundsNarrative}</p>
                      ) : null}
                    </label>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">{useOfFundsPrompt.timingLabel}</span>
                      <span className="text-xs text-slate-500">
                        {useOfFundsPrompt.timingHelper}
                      </span>
                      <textarea
                        value={coverLetterForm.timingNarrative}
                        onChange={(event) =>
                          setCoverLetterForm((previous) => ({
                            ...previous,
                            timingNarrative: event.target.value,
                          }))
                        }
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder={useOfFundsPrompt.timingPlaceholder}
                      />
                      {showCoverLetterValidation && coverLetterFieldErrors.timingNarrative ? (
                        <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors.timingNarrative}</p>
                      ) : null}
                    </label>

                    <div className="space-y-4 rounded-xl border border-slate-200 bg-white px-4 py-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Loan impact comparison</p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Help the lender understand the difference between the business staying as-is and the business receiving the requested funds. Estimates are okay.
                        </p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        {[
                          ['noLoanImpact', 'If you do not get this loan, what happens? *', 'Describe the as-is outcome: delayed growth, cash flow pressure, missed opportunity, higher costs, or operational limits.'],
                          ['withLoanImpact', 'If you do get this loan, what changes? *', 'Describe what the funds unlock: more revenue, lower costs, better capacity, faster delivery, inventory, equipment, staff, or stability.'],
                          ['currentFinancialBaseline', 'Current financial baseline today *', 'Describe current monthly revenue, costs, margins, backlog, capacity, or write not sure if you do not have exact numbers.'],
                          ['projectedFinancialImpact', 'Projected financial impact after funding *', 'Estimate expected revenue increase, cost savings, margin improvement, monthly cash flow impact, or write not sure and explain directionally.'],
                        ].map(([field, label, helper]) => (
                          <label key={field} className="block space-y-1.5 text-sm">
                            <span className="font-semibold text-slate-700">{label}</span>
                            <span className="text-xs text-slate-500">{helper}</span>
                            <textarea
                              value={String(coverLetterForm[field as keyof CoverLetterFormState] ?? '')}
                              onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, [field as string]: event.target.value }))}
                              className="min-h-28 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            {showCoverLetterValidation && coverLetterFieldErrors[field as keyof CoverLetterFormState] ? (
                              <p className="text-xs font-medium text-rose-600">{coverLetterFieldErrors[field as keyof CoverLetterFormState]}</p>
                            ) : null}
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 text-sm text-cyan-950">
                      <h3 className="font-black">How you’ll repay the loan</h3>
                      <p className="mt-1">{dashboard?.cashFlowSummary ? 'We’ll include the figures from Step 2. Just explain where the money for payments will come from.' : 'Complete Step 2 to include cash-flow figures in your letter. You don’t need to type them again here.'}</p>
                      <button type="button" className="mt-2 font-bold underline" onClick={() => selectJourneyPhase('validate')}>Review Step 2</button>
                    </div>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">What will primarily be used to repay this loan? *</span>
                      <span className="text-xs text-slate-500">Select the main source of money that will be used to make loan payments.</span>
                      <select
                        value={coverLetterForm.repaymentSource}
                        onChange={(event) =>
                          setCoverLetterForm((previous) => ({
                            ...previous,
                            repaymentSource: event.target.value,
                            repaymentSourceOther: event.target.value === COVER_LETTER_OTHER_VALUE ? previous.repaymentSourceOther : '',
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select an option</option>
                        {REPAYMENT_SOURCE_OPTIONS.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                      {coverLetterForm.repaymentSource === COVER_LETTER_OTHER_VALUE ? (
                        <input
                          type="text"
                          value={coverLetterForm.repaymentSourceOther}
                          onChange={(event) =>
                            setCoverLetterForm((previous) => ({
                              ...previous,
                              repaymentSourceOther: event.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Please describe"
                        />
                      ) : null}
                      {showCoverLetterValidation && (coverLetterFieldErrors.repaymentSource || coverLetterFieldErrors.repaymentSourceOther) ? (
                        <p className="text-xs font-medium text-rose-600">
                          {coverLetterFieldErrors.repaymentSource ?? coverLetterFieldErrors.repaymentSourceOther}
                        </p>
                      ) : null}
                    </label>

                    <div className="space-y-1.5 text-sm">
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-700">How does your business currently make money? *</p>
                        <p className="text-xs text-slate-500">Choose up to 5.</p>
                      </div>
                      <MultiSelectChips
                        options={REVENUE_STREAM_OPTIONS}
                        values={coverLetterForm.revenueStreams}
                        maxSelections={5}
                        onToggle={(option) =>
                          setCoverLetterForm((previous) => {
                            const nextValues = toggleSelection(previous.revenueStreams, option, 5);
                            return {
                              ...previous,
                              revenueStreams: nextValues,
                              revenueStreamsOther: nextValues.includes(COVER_LETTER_OTHER_VALUE)
                                ? previous.revenueStreamsOther
                                : '',
                            };
                          })
                        }
                      />
                      {includesOtherValue(coverLetterForm.revenueStreams) ? (
                        <input
                          type="text"
                          value={coverLetterForm.revenueStreamsOther}
                          onChange={(event) =>
                            setCoverLetterForm((previous) => ({
                              ...previous,
                              revenueStreamsOther: event.target.value,
                            }))
                          }
                          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Please describe"
                        />
                      ) : null}
                      {showCoverLetterValidation && (coverLetterFieldErrors.revenueStreams || coverLetterFieldErrors.revenueStreamsOther) ? (
                        <p className="text-xs font-medium text-rose-600">
                          {coverLetterFieldErrors.revenueStreams ?? coverLetterFieldErrors.revenueStreamsOther}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5 text-sm">
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-700">How will this financing help your business? *</p>
                        <p className="text-xs text-slate-500">Choose up to 3.</p>
                      </div>
                      <MultiSelectChips
                        options={FINANCING_IMPACT_OPTIONS}
                        values={coverLetterForm.financingImpact}
                        maxSelections={3}
                        onToggle={(option) =>
                          setCoverLetterForm((previous) => {
                            const nextValues = toggleSelection(previous.financingImpact, option, 3);
                            return {
                              ...previous,
                              financingImpact: nextValues,
                              financingImpactOther: nextValues.includes(COVER_LETTER_OTHER_VALUE)
                                ? previous.financingImpactOther
                                : '',
                            };
                          })
                        }
                      />
                      {includesOtherValue(coverLetterForm.financingImpact) ? (
                        <input
                          type="text"
                          value={coverLetterForm.financingImpactOther}
                          onChange={(event) =>
                            setCoverLetterForm((previous) => ({
                              ...previous,
                              financingImpactOther: event.target.value,
                            }))
                          }
                          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Please describe"
                        />
                      ) : null}
                      {showCoverLetterValidation && (coverLetterFieldErrors.financingImpact || coverLetterFieldErrors.financingImpactOther) ? (
                        <p className="text-xs font-medium text-rose-600">
                          {coverLetterFieldErrors.financingImpact ?? coverLetterFieldErrors.financingImpactOther}
                        </p>
                      ) : null}
                    </div>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">Anything else about how your business will repay this loan?</span>
                      <span className="text-xs text-slate-500">
                        Optional. Add a short note if there is important context not captured above.
                      </span>
                      <textarea
                        value={coverLetterForm.repaymentNotes}
                        onChange={(event) =>
                          setCoverLetterForm((previous) => ({
                            ...previous,
                            repaymentNotes: event.target.value,
                          }))
                        }
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="Optional: add repayment context such as seasonal cash flow, new contracts starting soon, recent growth, or refinance details."
                      />
                    </label>
                  </div>
                ) : null}

                {activeCoverLetterTab === 'use-of-funds' ? (
                  <div className="space-y-5">
                    <label className="block space-y-1.5 text-sm">
                      <span className="font-semibold text-slate-700">Is there anything else a lender should know that strengthens your request?</span>
                      <span className="text-xs text-slate-500">
                        Optional. Include major contracts, recent growth, owner investment, certifications, or anything else worth mentioning.
                      </span>
                      <textarea
                        value={coverLetterForm.additionalLenderNotes}
                        onChange={(event) => setCoverLetterForm((previous) => ({ ...previous, additionalLenderNotes: event.target.value }))}
                        className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="Optional lender notes"
                      />
                    </label>

                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                      <p className="text-sm font-semibold text-slate-900">Standard lender-ready format</p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        Every draft follows the same professional structure: financing request, borrower profile, use of funds and timing, repayment capacity, credit strengths and risk mitigation, then a concise closing. The generator uses the completed answers and available cash-flow analysis without inventing unsupported facts.
                      </p>
                    </div>

                    {(dashboard?.packageConsistencyChecks?.length ?? 0) > 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                        <p className="text-sm font-semibold text-amber-950">Package consistency check</p>
                        <div className="mt-2 space-y-2">
                          {(dashboard?.packageConsistencyChecks ?? []).slice(0, 3).map((check) => (
                            <div key={check.id} className="text-sm leading-6 text-amber-950"><span className="font-semibold">{check.title}.</span> {check.recommendation}</div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {latestCoverLetterVersion ? (
                      <div className={`rounded-xl border p-4 ${
                        latestCoverLetterVersion.reviewStatus === 'approved'
                          ? 'border-emerald-200 bg-emerald-50'
                          : latestCoverLetterVersion.reviewStatus === 'in_review'
                            ? 'border-blue-200 bg-blue-50'
                            : latestCoverLetterVersion.reviewStatus === 'changes_requested'
                              ? 'border-amber-200 bg-amber-50'
                              : 'border-slate-200 bg-slate-50'
                      }`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">
                            Version {latestCoverLetterVersion.versionNumber} · {coverLetterReviewStatusLabel(latestCoverLetterVersion.reviewStatus)}
                          </p>
                          <p className="text-xs text-slate-500">{formatDate(latestCoverLetterVersion.createdAt)}</p>
                        </div>
                        {latestCoverLetterVersion.reviewStatus === 'in_review' ? (
                          <p className="mt-2 text-sm leading-6 text-blue-900">Your partner is reviewing this version. Further edits can be resubmitted as a new review round.</p>
                        ) : null}
                        {latestCoverLetterVersion.reviewStatus === 'changes_requested' ? (
                          <div className="mt-2 text-sm leading-6 text-amber-950">
                            <p className="font-semibold">Partner review notes</p>
                            <p className="mt-1 whitespace-pre-wrap">{latestCoverLetterVersion.reviewNotes || 'Please revise the cover letter and resubmit it for review.'}</p>
                          </div>
                        ) : null}
                        {latestCoverLetterVersion.reviewStatus === 'approved' ? (
                          <p className="mt-2 text-sm leading-6 text-emerald-900">This version is approved and ready to lead the lender package.</p>
                        ) : null}
                      </div>
                    ) : null}


                    {(dashboard?.coverLetterVersions?.length ?? 0) > 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <p className="text-sm font-semibold text-slate-900">Version history</p>
                        <p className="mt-1 text-xs leading-5 text-slate-600">Each submission or approval preserves the exact lender-letter snapshot used for that review round.</p>
                        <div className="mt-3 space-y-2">
                          {(dashboard?.coverLetterVersions ?? []).slice(0, 4).map((version) => (
                            <details key={version.id} className="rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
                              <summary className="cursor-pointer list-none font-semibold text-slate-800">
                                <span>Version {version.versionNumber} · {coverLetterReviewStatusLabel(version.reviewStatus)}</span>
                                <span className="float-right text-xs font-medium text-slate-500">{formatDate(version.createdAt)}</span>
                              </summary>
                              {version.reviewNotes ? <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">{version.reviewNotes}</p> : null}
                              <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-700">{version.content}</pre>
                            </details>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-slate-500">
                    Complete the required fields marked with an asterisk.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {previousCoverLetterTab ? (
                      <button
                        type="button"
                        onClick={() => goToCoverLetterTab(previousCoverLetterTab.id)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Back
                      </button>
                    ) : null}

                    {nextCoverLetterTab ? (
                      <button
                        type="button"
                        onClick={() => goToCoverLetterTab(nextCoverLetterTab.id)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-900 bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                      >
                        Loan plan
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
                </div>
                <aside className="min-w-0 space-y-3 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-12rem)] xl:overflow-y-auto">
                    {demo && <p className="text-xs text-slate-600">Edit and approve the sample letter below. AI research and drafting are off in the demo.</p>}
                    <div className="flex flex-wrap gap-3">
                      {dashboard?.privacy?.partnerManaged ? (
                        <button
                          onClick={handleSubmitCoverLetterForReview}
                          disabled={isAdminPreview || submittingCoverLetterReview || coverLetterDraft.trim().length < 50 || (coverLetterReview.isPendingPartnerReview && !coverLetterChangedSinceLatestVersion)}
                          className="inline-flex items-center gap-2 rounded-lg border border-blue-700 bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
                        >
                          {submittingCoverLetterReview ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          {coverLetterReview.isPendingPartnerReview && !coverLetterChangedSinceLatestVersion
                            ? 'Submitted for Review'
                            : coverLetterReview.hasRequestedChanges
                              ? 'Resubmit for Review'
                              : 'Submit for Partner Review'}
                        </button>
                      ) : null}
                      {!dashboard?.privacy?.coverLetterReviewRequired ? (
                        <button
                          onClick={handleApproveCoverLetter}
                          disabled={isAdminPreview || approvingCoverLetter || coverLetterDraft.trim().length < 50}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-400 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          {approvingCoverLetter ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          Approve & Save PDF
                        </button>
                      ) : null}
                    </div>
                      <section className="rounded-2xl border border-slate-200 bg-slate-100 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="inline-flex items-center gap-2 text-sm font-bold text-slate-950"><PencilLine className="h-4 w-4 text-blue-700" />Letter preview</p>
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${coverLetterHasUnsavedChanges ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                            {!coverLetterDraft ? 'Live outline' : coverLetterHasUnsavedChanges ? 'Unsaved changes' : 'Saved'}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-slate-600">{coverLetterDraft ? 'Regenerate to include changes to your answers or financials.' : 'Your answers appear here as you type.'}</p>
                        {coverLetterPreviewEditing ? (
                          <textarea
                            value={coverLetterDraft}
                            onChange={(event) => setCoverLetterDraft(event.target.value)}
                            autoFocus
                            className="mt-4 min-h-[360px] w-full rounded-xl border border-blue-300 bg-white px-4 py-3 font-medium text-sm leading-6 text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                            maxLength={20000} placeholder="Enter the letter text"
                          />
                        ) : (
                          <div className="mx-auto mt-3 max-w-[44rem] rounded-sm border border-slate-200 bg-white p-4 shadow-md sm:px-8 sm:py-7">
                            <LenderLetter
                              name={businessDisplayName === 'Not set' ? '[Business name]' : businessDisplayName}
                              address={hasLetterSnapshot ? String(savedLetterInputs?.letterAddress) : letterAddress}
                              summary={hasLetterSnapshot ? savedLetterInputs?.cashFlowSummary : dashboard?.cashFlowSummary}
                              content={coverLetterDraft.trim() || letterOutline}
                            />
                          </div>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!coverLetterDraft && !coverLetterPreviewEditing}
                            onClick={() => setCoverLetterPreviewEditing((current) => !current)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                          >
                            {coverLetterPreviewEditing ? 'Preview Letter' : 'Edit letter'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveCoverLetterDraft()}
                            disabled={savingCoverLetterDraft || coverLetterDraft.trim().length < 50 || !coverLetterHasUnsavedChanges}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {savingCoverLetterDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                            Save Manual Edits
                          </button>
                        </div>
                      </section>
                </aside>
              </div>
                </div>
              ) : null}
            </section>

            {activeJourneyPhase === 'deliver' ? (
              <section className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-emerald-800">Step 5 · Deliver + Find a Deal</p>
                    <h2 className="mt-0.5 text-lg font-black text-emerald-950">Package the file and choose the right delivery path.</h2>
                  </div>
                  <p className="max-w-3xl text-xs leading-5 text-emerald-900 lg:text-right">
                    {isLoanBrokeringRequest ? 'Submit your file to our team for review and lender outreach.' : 'Download your ZIP, choose lenders and share through their secure portals.'}
                  </p>
                </div>
              </section>
            ) : null}

            <section className={`overflow-clip rounded-2xl border border-slate-200 bg-white/95 shadow-sm ${activeJourneyPhase !== 'deliver' ? 'hidden' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <h2 className={`${headingClassName} text-xl font-bold`}>{isLoanBrokeringRequest ? 'Broker Review & Lender Outreach' : 'Download & Share Loan Package'}</h2>
                  <p className="mt-1 text-sm text-slate-600">Download available files at any time. Only approved cover letters are included.</p>
                </div>
                <button type="button" onClick={handleBuildPackage} disabled={buildingPackage || downloadingPackage || debtSync === 'saving'}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-black text-white shadow-sm hover:bg-blue-800 disabled:opacity-60">
                  {buildingPackage || downloadingPackage ? <Loader2 className="h-5 w-5 animate-spin" /> : <Package className="h-5 w-5" />}
                  {buildingPackage ? 'Building ZIP...' : 'Build & Download ZIP'}
                </button>
              </div>
              <div className="space-y-5 border-t border-slate-100 p-4 sm:p-6">
                {debtSync === 'saving' && <p role="status">Attaching the business debt summary from cash flow analysis...</p>}
                {needsDebtPdf && debtSync === 'error' && <p role="alert">The latest debt summary could not be attached. <button type="button" className="font-bold underline" onClick={() => selectJourneyPhase('documents')}>Review Documents</button></p>}
                {remaining.length > 0 && <section className="rounded-2xl border bg-slate-50 px-4 py-3">
                  <h3 className="font-bold">Still to finish</h3>
                  <p className="mt-1 text-sm text-slate-600">These items won’t block your download. Rebuild the ZIP after making changes.</p>
                  <ul className="mt-2 divide-y">{remaining.map(item => (
                    <li key={item.phase} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 flex-auto basis-2/3 break-words">{item.label}</span>
                      <button type="button" className="rounded-lg border bg-white px-3 py-2 text-xs font-bold text-blue-800 hover:border-blue-400" onClick={() => selectJourneyPhase(item.phase)}>{item.action}</button>
                    </li>
                  ))}</ul>
                </section>}
              {isLoanBrokeringRequest ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm leading-6 text-emerald-950">
                    Downloading a ZIP does not submit it for outreach. Submit the completed file below when you are ready. We review the file, send a concise lender summary to potential partners, and only share the complete package with lenders who show interest.
                  </div>

                  <div className={`rounded-2xl border p-5 shadow-sm ${brokerPackageSubmitted ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="max-w-3xl">
                        <p className={`text-xs font-bold uppercase tracking-[0.12em] ${brokerPackageSubmitted ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {brokerPackageSubmitted ? 'Submitted for broker review' : 'Final broker submission'}
                        </p>
                        <h3 className={`${headingClassName} mt-1 text-xl text-slate-950`}>
                          {brokerPackageSubmitted ? 'Your package is in the lender-outreach queue.' : 'Send the completed file to BLA for lender outreach.'}
                        </h3>
                        <p className="mt-2 text-sm leading-6 text-slate-600">
                          {brokerPackageSubmitted
                            ? `Submitted ${formatDate(dashboard?.loanRequest?.submitted_at)}. Your customer dashboard, admin pipeline, and partner workspace now reflect the submission.`
                            : 'This confirms the checklist, signed broker agreement, and approved cover letter are ready. Submission updates your loan request status and the operating dashboards so the brokering team can act on it.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSubmitBrokerPackage()}
                        disabled={isAdminPreview || submittingBrokerPackage || brokerPackageSubmitted || !documentsComplete || !coverLetterComplete}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {submittingBrokerPackage ? <Loader2 className="h-4 w-4 animate-spin" /> : brokerPackageSubmitted ? <CheckCircle2 className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                        {submittingBrokerPackage ? 'Submitting...' : brokerPackageSubmitted ? 'Submitted' : 'Submit for Broker Review'}
                      </button>
                    </div>
                  </div>

                  {brokerPackageSubmitted ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Borrower-visible outreach status</p>
                          <h3 className={`${headingClassName} mt-1 text-xl text-slate-950`}>
                            {loadingBrokerOutreachStatus ? 'Loading outreach status...' : brokerOutreachStatus?.submission?.statusLabel ?? 'Submitted for review'}
                          </h3>
                          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                            We keep this timeline updated as your package moves through review, lender feelers, lender interest, connection, and funding.
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-center">
                          <div className="rounded-xl bg-slate-50 px-4 py-3">
                            <p className="text-2xl font-black text-slate-950">{brokerOutreachStatus?.lenderFeelersSent ?? 0}</p>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Feelers sent</p>
                          </div>
                          <div className="rounded-xl bg-slate-50 px-4 py-3">
                            <p className="text-2xl font-black text-emerald-700">{brokerOutreachStatus?.lenderInterestedCount ?? 0}</p>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Interested</p>
                          </div>
                        </div>
                      </div>

                      {brokerOutreachStatus?.milestones?.length ? (
                        <div className="mt-5 space-y-3">
                          {brokerOutreachStatus.milestones.slice(0, 5).map((milestone) => (
                            <div key={milestone.id} className="flex gap-3">
                              <div className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600" />
                              <div>
                                <p className="text-sm font-semibold text-slate-900">{milestone.title}</p>
                                <p className="text-xs text-slate-500">{formatDate(milestone.occurredAt)}{milestone.detail ? ` · ${milestone.detail}` : ''}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                          Your package is queued for review. Outreach milestones will appear here as the broker team works the file.
                        </p>
                      )}
                    </div>
                  ) : null}

                  <h3 className="text-lg font-black">What happens next with brokered outreach</h3>
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">1. Review</p>
                      <h3 className={`${headingClassName} mt-1 text-base`}>We check the package</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-600">We look for obvious gaps, make sure the request is understandable, and prepare the lender-facing story.</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">2. Outreach</p>
                      <h3 className={`${headingClassName} mt-1 text-base`}>We contact potential lenders</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-600">We share the high-level deal summary with lending partners to see who may be interested in the request.</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">3. Connect</p>
                      <h3 className={`${headingClassName} mt-1 text-base`}>Interested lenders review</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-600">If a lender is interested, we share the complete package and help connect you for underwriting, closing, and funding.</p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    {latestPackageDownloadUrl ? (
                      <button
                        onClick={handleDownloadLatestPackage}
                        disabled={downloadingPackage}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-400 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {downloadingPackage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Package className="h-4 w-4" />}
                        {packageResult?.partial ? 'Download working ZIP again' : 'Download Latest ZIP'}
                      </button>
                    ) : null}

                    {!packageResult?.partial && dashboard?.loanRequest?.package_zip_generated_at ? (
                      <p className="text-xs text-slate-500">
                        Last package build: {formatDate(dashboard.loanRequest.package_zip_generated_at)}
                      </p>
                    ) : null}
                  </div>

                  {packageResult ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                      Package created with {packageResult.fileCount} document files ({bytesToDisplay(packageResult.packageSizeBytes)}).
                    </div>
                  ) : null}

                  <div className="overflow-hidden rounded-[28px] border border-blue-100 bg-[radial-gradient(circle_at_top_left,_rgba(219,234,254,0.95)_0%,_rgba(255,255,255,0.98)_46%,_rgba(240,253,250,0.9)_100%)] shadow-sm">
                    <div className="border-b border-blue-100 px-5 py-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-700">What happens next</p>
                      <h3 className={`${headingClassName} mt-1 text-xl text-slate-950`}>You choose which lenders to contact</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        Start with a polished lender summary, identify lenders who fit the deal, then share the full package only when there is real interest.
                      </p>
                    </div>

                    <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-5">
                      <div className="relative rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                        <div className="mb-2 flex items-center gap-2"><div className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                          <FileCheck2 className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-emerald-700">1. Ready</p></div>
                        <h4 className={`${headingClassName} mt-1 text-base text-slate-950`}>Download your package</h4>
                        <p className="mt-1 text-sm leading-6 text-slate-600">Your profile, documents, and cover letter are organized. Download the ZIP so it is ready when a lender asks.</p>
                      </div>

                      <div className="relative rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
                        <div className="mb-2 flex items-center gap-2"><div className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                          <Send className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-indigo-700">2. Introduce</p></div>
                        <h4 className={`${headingClassName} mt-1 text-base text-slate-950`}>Send the cover letter first</h4>
                        <p className="mt-1 text-sm leading-6 text-slate-600">Use the cover letter as the short deal summary so lenders can quickly understand the request before reviewing documents.</p>
                      </div>

                      <div className="relative rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
                        <div className="mb-2 flex items-center gap-2"><div className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
                          <Search className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-blue-700">3. Refine fit</p></div>
                        <h4 className={`${headingClassName} mt-1 text-base text-slate-950`}>Connect with lenders</h4>
                        <p className="mt-1 text-sm leading-6 text-slate-600">Look for lenders in your area or industry who fund your loan type, amount, business profile, and use of funds.</p>
                      </div>

                      <div className="relative rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
                        <div className="mb-2 flex items-center gap-2"><div className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                          <Handshake className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-700">4. Share</p></div>
                        <h4 className={`${headingClassName} mt-1 text-base text-slate-950`}>Send the full file when asked</h4>
                        <p className="mt-1 text-sm leading-6 text-slate-600">Verify the lender and use their secure upload portal. Don’t email sensitive financial records.</p>
                      </div>

                      <div className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="mb-2 flex items-center gap-2"><div className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                          <ShieldCheck className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">5. Close</p></div>
                        <h4 className={`${headingClassName} mt-1 text-base text-slate-950`}>Terms, underwriting, funding</h4>
                        <p className="mt-1 text-sm leading-6 text-slate-600">The lender may ask questions, request updates, issue terms, verify the file, prepare closing documents, and then fund the loan.</p>
                      </div>
                    </div>

                  </div>
                </>
              )}
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-slate-50 p-5">
                  <div>
                    <h3 className="font-bold">Questions about what to do next?</h3>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-cyan-900">
                      <a href="tel:210-370-7402" className="inline-flex items-center gap-2 hover:underline"><Phone className="h-4 w-4" />210-370-7402</a>
                      <a href="mailto:jonathan@businesslendingadvocate.com" className="inline-flex min-w-0 items-center gap-2 hover:underline"><Mail className="h-4 w-4 shrink-0" /><span className="break-all">jonathan@businesslendingadvocate.com</span></a>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-sm font-bold">
                    <Link href="/loan-guides" className="rounded-xl bg-slate-900 px-4 py-3 text-white hover:bg-slate-700">Business loan guides</Link>
                    <Link href="/faq" className="rounded-xl border border-slate-300 bg-white px-4 py-3 hover:border-blue-500">Common borrower questions</Link>
                  </div>
                </section>
              </div>
            </section>
          </div>
        </div>
        )}

        {activeJourneyPhase === 'documents' || activeJourneyPhase === 'cover-letter' || activeJourneyPhase === 'deliver' ? (
          <LoanJourneyStepFooter
            secondaryAction={activeJourneyPhase === 'cover-letter' ? (
              <button
                onClick={() => {
                  setExpandedWorkflowSections(current => ({ ...current, 'cover-letter': true }));
                  void handleGenerateCoverLetter();
                }}
                disabled={demo || generatingCoverLetter}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50 px-2 text-xs font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-60 lg:flex-none lg:px-3 lg:text-sm"
              >
                {generatingCoverLetter ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {coverLetterDraft.trim().length > 0 ? 'Regenerate Draft' : 'Generate Draft'}
              </button>
            ) : null}
            note={
              activeJourneyPhase === 'documents'
                ? 'Upload evidence or finish guided templates. Continue when the checklist is ready for the lender narrative.'
                : activeJourneyPhase === 'cover-letter'
                  ? 'Review and approve your draft before delivery.'
                  : isLoanBrokeringRequest ? 'Submit your package for our team to review before outreach.' : 'Download your ZIP and use the lender’s secure portal.'
            }
            onBack={() => selectJourneyPhase(
              activeJourneyPhase === 'documents'
                ? 'validate'
                : activeJourneyPhase === 'cover-letter'
                  ? 'documents'
                  : 'cover-letter',
            )}
            onNext={activeJourneyPhase === 'deliver'
              ? undefined
              : () => selectJourneyPhase(activeJourneyPhase === 'documents' ? 'cover-letter' : 'deliver')}
            backLabel="Back"
            nextLabel={activeJourneyPhase === 'documents' ? 'Continue To Cover Letter' : 'Continue To Delivery'}
          />
        ) : null}
          </div>
        </div>
      </section>

      <Dialog open={Boolean(templateEditor)} onOpenChange={open => {
        if (!open) {
          setTemplateEditor(null);
          void loadDashboard();
        }
      }}>
        <DialogContent className="h-[94dvh] w-[96vw] max-w-7xl grid-rows-[auto_1fr] gap-0 overflow-hidden bg-white p-0" onPointerDownOutside={event => event.preventDefault()}>
          <DialogHeader className="border-b px-4 py-3 pr-12 text-left">
            <DialogTitle>{templateEditor?.title}</DialogTitle>
            <DialogDescription>{isAdminPreview ? 'Save your changes before closing.' : 'Save your progress or generate the PDF to add it to Documents.'}</DialogDescription>
          </DialogHeader>
          {templateEditor && <iframe title={templateEditor.title} src={templateEditor.url} className="h-full min-h-0 w-full border-0" />}
        </DialogContent>
      </Dialog>

      <Dialog
        open={bulkUploadOpen}
        onOpenChange={(open) => {
          if (!bulkUploading) {
            setBulkUploadOpen(open);
            if (!open) {
              clearBulkUploadItems();
            }
          }
        }}
      >
        <DialogContent className="max-h-[94dvh] w-[96vw] max-w-6xl grid-cols-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 sm:p-5">
          <DialogHeader className="pr-7 text-left">
            <DialogTitle className={`${headingClassName} text-xl`}>Bulk document upload</DialogTitle>
            <DialogDescription className="leading-6 text-slate-600">
              Review up to 20 files. Assign one file per checklist item or add a named supporting document.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(320px,0.9fr)_minmax(430px,1.1fr)]">
            <section className="sticky top-0 z-10 self-start overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 text-white shadow-sm" aria-label="Selected file preview">
              <div className="border-b border-white/10 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-cyan-200">File preview</p>
                <p className="mt-1 truncate text-sm font-black">{activeBulkPreviewItem?.file.name ?? 'No file selected'}</p>
                <p className="mt-0.5 text-xs text-slate-300">{activeBulkPreviewItem ? bytesToDisplay(activeBulkPreviewItem.file.size) : 'Choose a file from the assignment list.'}</p>
              </div>
              <div className="flex h-[22dvh] items-center justify-center bg-slate-900 lg:h-[50dvh]">
                {activeBulkPreviewItem?.previewUrl && activeBulkPreviewItem.previewKind === 'pdf' ? (
                  <iframe
                    src={`${activeBulkPreviewItem.previewUrl}#toolbar=0&navpanes=0&scrollbar=1`}
                    title={`Preview ${activeBulkPreviewItem.file.name}`}
                    className="h-full w-full bg-white"
                  />
                ) : activeBulkPreviewItem?.previewUrl && activeBulkPreviewItem.previewKind === 'image' ? (
                  <img
                    key={activeBulkPreviewItem.id}
                    src={activeBulkPreviewItem.previewUrl}
                    alt={`Preview ${activeBulkPreviewItem.file.name}`}
                    onError={() => setBulkUploadItems(current => current.map(item =>
                      item.id === activeBulkPreviewItem.id ? { ...item, previewKind: 'none', error: 'Image preview failed. Check the original file.' } : item))}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="px-6 text-center">
                    <FileCheck2 className="mx-auto h-10 w-10 text-cyan-300" />
                    <p className="mt-3 text-sm font-black">Preview not available for this file type</p>
                    <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-300">
                      PDF and image files preview here. Word and spreadsheet files can still be assigned and uploaded securely.
                    </p>
                  </div>
                )}
              </div>
            </section>

            <div className="min-w-0">
              <div className="mb-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-950">
                Select a filename to preview it. Check suggested matches before uploading. Uncheck files to skip them.
              </div>
              <div className="space-y-3 pr-1 lg:max-h-[54dvh] lg:overflow-y-auto">
                {bulkUploadItems.map((item) => {
                  const isActivePreview = activeBulkPreviewItem?.id === item.id;
                  const isCustom = item.requirementKey === CUSTOM_BULK_UPLOAD_VALUE;
                  const issue = assignmentIssues.get(item.id);
                  const replacing = documentByRequirementKey.get(item.requirementKey)?.file_path;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setActiveBulkPreviewId(item.id)}
                      onFocus={() => setActiveBulkPreviewId(item.id)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${isActivePreview ? 'border-cyan-500 ring-2 ring-cyan-100' : ''} ${item.status === 'uploaded' ? 'border-emerald-200 bg-emerald-50' : item.status === 'error' ? 'border-rose-200 bg-rose-50' : isActivePreview ? 'bg-cyan-50/60' : 'border-slate-200 bg-slate-50 hover:border-slate-300'}`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          disabled={bulkUploading || item.status === 'uploaded'}
                          onChange={(event) => setBulkUploadItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, selected: event.target.checked } : entry))}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          aria-label={`Select ${item.file.name}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button type="button" aria-pressed={isActivePreview} aria-label={`Preview ${item.file.name}`} className="min-w-0 max-w-full text-left hover:underline">
                              <p className="truncate text-sm font-semibold text-slate-900">{item.file.name}</p>
                              <p className="mt-0.5 text-xs text-slate-500">{bytesToDisplay(item.file.size)}</p>
                            </button>
                            <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] ${item.status === 'uploaded' ? 'bg-emerald-100 text-emerald-800' : item.status === 'error' ? 'bg-rose-100 text-rose-800' : item.status === 'uploading' ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-700'}`}>
                              {item.status === 'uploaded' ? 'Uploaded' : !item.selected ? 'Skipped' : item.status === 'error' || issue ? 'Needs attention' : item.status === 'uploading' ? 'Uploading' : 'Ready'}
                            </span>
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-2">
                            <label className="block min-w-0">
                              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.1em] text-slate-500">Checklist assignment</span>
                              <select
                                aria-label={`Assign ${item.file.name}`}
                                aria-invalid={Boolean(issue && !isCustom)}
                                value={item.requirementKey}
                                disabled={bulkUploading || item.status === 'uploaded' || !item.selected}
                                onChange={(event) => setBulkUploadItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, requirementKey: event.target.value, status: 'queued', error: null } : entry))}
                                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
                              >
                                <option value="">Choose checklist item</option>
                                <option value={CUSTOM_BULK_UPLOAD_VALUE}>Add as a new supporting document</option>
                                {bulkUploadRequirements.map(requirement => {
                                  const key = requirement.requirement_key;
                                  const taken = bulkUploadItems.some(other => other.id !== item.id && other.selected && other.requirementKey === key);
                                  const reason = uploadIssue(item.file, requirement) ?? (taken ? 'Already assigned' : null);
                                  return (
                                    <option key={key} value={key} disabled={Boolean(reason)}>
                                      {requirement.display_name}{reason ? ` (${reason})` : documentByRequirementKey.get(key)?.file_path ? ' (replace)' : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </label>
                            {isCustom ? (
                              <label className="block">
                                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.1em] text-slate-500">Custom document name</span>
                                <input
                                  value={item.customDisplayName}
                                  maxLength={180}
                                  disabled={bulkUploading || item.status === 'uploaded' || !item.selected}
                                  onChange={(event) => setBulkUploadItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, customDisplayName: event.target.value, status: 'queued', error: null } : entry))}
                                  placeholder="Example: Lease agreement for second location"
                                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
                                />
                              </label>
                            ) : replacing && item.selected && item.status !== 'uploaded' ? (
                              <p className="text-xs font-semibold text-amber-800">Uploading will replace the current file for this document.</p>
                            ) : null}
                            {issue && <p className="text-xs font-medium text-rose-700">{issue}</p>}
                          </div>

                          {item.status === 'uploading' ? <p className="mt-2 text-xs font-medium text-blue-700">Uploading...</p> : null}
                          {item.status === 'uploaded' ? <p className="mt-2 text-xs font-medium text-emerald-700">Uploaded and checked off</p> : null}
                          {item.error ? <p className="mt-2 text-xs font-medium text-rose-700">{item.error}</p> : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="sticky bottom-0 z-10 flex-row items-center gap-2 border-t bg-white py-2 sm:space-x-0">
            <div className="mr-auto text-xs" aria-live="polite">
              {errorMessage && <p className="text-rose-700">{errorMessage}</p>}
              {statusMessage && <p>{statusMessage}</p>}
              {selectedUploads.length} selected{assignmentIssues.size ? ` · ${assignmentIssues.size} to review` : ''}
            </div>
            <button
              type="button"
              onClick={() => {
                setBulkUploadOpen(false);
                clearBulkUploadItems();
              }}
              disabled={bulkUploading}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              {bulkUploadItems.some((item) => item.status === 'uploaded') ? 'Done' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => void handleBulkUpload()}
              disabled={bulkUploading || !selectedUploads.length || assignmentIssues.size > 0}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {bulkUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {bulkUploading ? 'Uploading Batch...' : 'Upload Selected'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(packageExclusionDialog)}
        onOpenChange={(open) => {
          if (!open && !updatingPackageExclusionKey) {
            setPackageExclusionDialog(null);
          }
        }}
      >
        <DialogContent className="max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900">
          <div className="px-6 py-5">
            <DialogHeader className="space-y-2 text-left">
              <DialogTitle className={`${headingClassName} text-xl`}>
                {packageExclusionDialog?.nextExcludedFromPackage ? 'Skip this document?' : 'Mark this document as needed again?'}
              </DialogTitle>
              <DialogDescription className="text-sm leading-6 text-slate-600">
                {packageExclusionDialog?.nextExcludedFromPackage
                  ? 'You can move forward without this document for now, but lenders may still ask for it before reviewing or approving your loan. This will count toward your checklist progress so you can continue building the package.'
                  : 'This will put the document back into your checklist as an item that still needs to be uploaded or completed.'}
              </DialogDescription>
            </DialogHeader>

            {packageExclusionDialog ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
                {packageExclusionDialog.displayName}
              </div>
            ) : null}

            <DialogFooter className="mt-5 gap-2 sm:justify-end sm:space-x-0">
              <button
                type="button"
                onClick={() => setPackageExclusionDialog(null)}
                disabled={Boolean(updatingPackageExclusionKey)}
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {packageExclusionDialog?.nextExcludedFromPackage ? 'Do Not Skip' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handlePackageExclusionUpdate()}
                disabled={Boolean(updatingPackageExclusionKey)}
                className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  packageExclusionDialog?.nextExcludedFromPackage
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-blue-700 hover:bg-blue-600'
                }`}
              >
                {updatingPackageExclusionKey ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {packageExclusionDialog?.nextExcludedFromPackage ? 'Yes, Skip Document' : 'Mark as Needed'}
              </button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
