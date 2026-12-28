import { debtSummaryProgress } from './debt-section-progress';
import type { BusinessDebtSummaryData } from './types';

type BusinessDebtCategoryId =
  | 'credit_cards'
  | 'line_of_credit'
  | 'real_estate'
  | 'term_loans'
  | 'vehicle_equipment'
  | 'other_debt';

type OtherBusinessDebtTypeKey =
  | 'merchantCashAdvance'
  | 'taxPaymentPlan'
  | 'ownerShareholderLoan'
  | 'otherBusinessLiability';

type BusinessDebtUiState = {
  selectedCounts?: Partial<Record<BusinessDebtCategoryId, number>>;
  otherBusinessDebtSelections?: Record<OtherBusinessDebtTypeKey, 'unset' | 'yes' | 'no'>;
  activeCategoryIndex?: number;
};

const BUSINESS_DEBT_CATEGORY_IDS: BusinessDebtCategoryId[] = [
  'credit_cards',
  'line_of_credit',
  'real_estate',
  'term_loans',
  'vehicle_equipment',
  'other_debt',
];

export function getBusinessDebtSummaryProgress(
  form: BusinessDebtSummaryData & { uiState?: unknown },
) {
  const uiState = (form.uiState ?? {}) as BusinessDebtUiState;
  const selectedCounts = uiState.selectedCounts ?? {};
  const choices = uiState.otherBusinessDebtSelections;

  return debtSummaryProgress(
    BUSINESS_DEBT_CATEGORY_IDS,
    form.debts,
    form.businessInfo?.name,
    form.asOfDate,
    selectedCounts,
    [choices?.merchantCashAdvance, choices?.taxPaymentPlan, choices?.ownerShareholderLoan, choices?.otherBusinessLiability]
      .map((value) => value === 'yes' || value === 'no'),
  );
}
