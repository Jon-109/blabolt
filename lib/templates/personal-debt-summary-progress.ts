import { debtSummaryProgress } from './debt-section-progress';
import type { PersonalDebtSummaryData } from './types';

type PersonalDebtCategoryId =
  | 'credit_cards'
  | 'line_of_credit'
  | 'real_estate'
  | 'student_debt'
  | 'vehicle'
  | 'other_debt';

type OtherDebtTypeKey = 'personalLoan' | 'medicalDebt' | 'taxDebt' | 'familyLoan';

type PersonalDebtUiState = {
  selectedCounts?: Partial<Record<PersonalDebtCategoryId, number>>;
  otherDebtSelections?: Record<OtherDebtTypeKey, boolean>;
  customOtherDebtDecision?: 'unset' | 'yes' | 'no';
  customOtherDebtCount?: number;
  activeCategoryIndex?: number;
};

const PERSONAL_DEBT_CATEGORY_IDS: PersonalDebtCategoryId[] = [
  'credit_cards',
  'line_of_credit',
  'real_estate',
  'student_debt',
  'vehicle',
  'other_debt',
];

export function getPersonalDebtSummaryProgress(
  form: PersonalDebtSummaryData & { uiState?: unknown },
) {
  const uiState = (form.uiState ?? {}) as PersonalDebtUiState;
  const selectedCounts = uiState.selectedCounts ?? {};
  const choices = uiState.otherDebtSelections;
  const customOtherDebtDecision = uiState.customOtherDebtDecision ?? 'unset';
  const customOtherDebtCount = uiState.customOtherDebtCount ?? 0;

  return debtSummaryProgress(
    PERSONAL_DEBT_CATEGORY_IDS,
    form.debts,
    form.personalInfo?.name,
    form.asOfDate,
    selectedCounts,
    [
      ...[choices?.personalLoan, choices?.medicalDebt, choices?.taxDebt, choices?.familyLoan].map((value) => typeof value === 'boolean'),
      customOtherDebtDecision !== 'unset',
      ...(customOtherDebtDecision === 'yes' ? [customOtherDebtCount > 0] : []),
    ],
  );
}
