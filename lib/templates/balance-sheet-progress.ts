import type { BalanceSheetData } from './types';

import { completionPercent, countFields } from './section-progress';

const BALANCE_SHEET_PROGRESS_PATHS = {
  snapshot: [
    'statementType',
    'asOfDate',
    'businessInfo.legalName',
    'businessInfo.reportBasis',
  ],
  current_assets: [
    'assets.cashAndCashEquivalents',
    'assets.accountsReceivable',
    'assets.inventory',
    'assets.prepaidExpenses',
    'assets.otherCurrentAssets',
  ],
  noncurrent_assets: [
    'assets.fixedAssetBreakdown.businessRealEstate',
    'assets.fixedAssetBreakdown.vehicles',
    'assets.fixedAssetBreakdown.machineryEquipment',
    'assets.fixedAssetBreakdown.furnitureFixtures',
    'assets.fixedAssetBreakdown.leaseholdImprovements',
    'assets.accumulatedDepreciation',
    'assets.notesReceivable',
    'assets.intangibleAssets',
    'assets.investments',
    'assets.otherNonCurrentAssets',
  ],
  current_liabilities: [
    'liabilities.accountsPayable',
    'liabilities.accruedExpenses',
    'liabilities.taxesPayable',
    'liabilities.currentPortionLongTermDebt',
    'liabilities.creditCardsAndLines',
    'liabilities.deferredRevenue',
    'liabilities.otherCurrentLiabilities',
  ],
  longterm_liabilities: [
    'liabilities.longTermDebt',
    'liabilities.shareholderLoans',
    'liabilities.otherLongTermLiabilities',
  ],
  equity: [
    'equity.ownerContributions',
    'equity.ownerDistributions',
    'equity.otherEquity',
  ],
} as const;

function getValueAtPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

function isMeaningfulValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'boolean') return true;
  return false;
}

export function getBalanceSheetProgress(
  form: BalanceSheetData,
  options?: { reviewConfirmed?: boolean; hasPdf?: boolean },
) {
  const sections = Object.entries(BALANCE_SHEET_PROGRESS_PATHS).map(([id, paths]) => ({
    id,
    ...countFields(paths.map((path) => isMeaningfulValue(getValueAtPath(form, path)))),
  }));
  const completedDataFields = sections.reduce((sum, section) => sum + section.answered, 0);
  const totalDataFields = sections.reduce((sum, section) => sum + section.total, 0);
  const allDataFieldsComplete = completedDataFields === totalDataFields;
  const reviewComplete = Boolean(options?.reviewConfirmed || options?.hasPdf);
  sections.push({ id: 'review', ...countFields([reviewComplete]) });

  return {
    sections,
    percent: completionPercent(sections),
    totalDataFields,
    completedDataFields,
    totalRequiredItems: totalDataFields + 1,
    completedRequiredItems: completedDataFields + (reviewComplete ? 1 : 0),
    allDataFieldsComplete,
    reviewComplete,
  };
}
