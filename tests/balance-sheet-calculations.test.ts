import { describe, expect, it } from 'vitest';
import { computeBalanceSheetTotals, sumFixedAssetBreakdown } from '@/lib/templates/balance-sheet-calculations';
import type { BalanceSheetData } from '@/lib/templates/types';

function makeForm(overrides: {
  assets?: BalanceSheetData['assets'];
  liabilities?: BalanceSheetData['liabilities'];
  equity?: BalanceSheetData['equity'];
}): BalanceSheetData {
  return {
    asOfDate: '2025-12-31',
    businessInfo: { legalName: 'Test Co' },
    assets: overrides.assets ?? {},
    liabilities: overrides.liabilities ?? {},
    equity: overrides.equity ?? {},
  };
}

describe('sumFixedAssetBreakdown', () => {
  it('sums all breakdown categories', () => {
    expect(
      sumFixedAssetBreakdown({
        businessRealEstate: 100,
        vehicles: 20,
        machineryEquipment: 30,
        furnitureFixtures: 10,
        leaseholdImprovements: 40,
      }),
    ).toBe(200);
  });

  it('returns 0 for undefined or empty breakdown', () => {
    expect(sumFixedAssetBreakdown(undefined)).toBe(0);
    expect(sumFixedAssetBreakdown({})).toBe(0);
  });
});

describe('computeBalanceSheetTotals', () => {
  it('computes a fully zeroed balance sheet', () => {
    const totals = computeBalanceSheetTotals(makeForm({}));
    expect(totals.totalAssets).toBe(0);
    expect(totals.totalLiabilities).toBe(0);
    expect(totals.totalEquity).toBe(0);
    expect(totals.balanceDelta).toBe(0);
  });

  it('sums current assets correctly', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: {
          cashAndCashEquivalents: 10,
          accountsReceivable: 20,
          inventory: 30,
          prepaidExpenses: 5,
          otherCurrentAssets: 5,
        },
      }),
    );
    expect(totals.totalCurrentAssets).toBe(70);
  });

  it('derives gross fixed assets from breakdown when present', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: {
          fixedAssetBreakdown: { businessRealEstate: 300, vehicles: 100 },
          grossFixedAssets: 999, // should be ignored when breakdown exists
          accumulatedDepreciation: 50,
        },
      }),
    );
    expect(totals.grossFixedAssets).toBe(400);
    expect(totals.netFixedAssets).toBe(350);
  });

  it('falls back to manual grossFixedAssets when breakdown is empty', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: { grossFixedAssets: 500, accumulatedDepreciation: 100 },
      }),
    );
    expect(totals.grossFixedAssets).toBe(500);
    expect(totals.netFixedAssets).toBe(400);
  });

  it('never lets net fixed assets go negative', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: { grossFixedAssets: 100, accumulatedDepreciation: 300 },
      }),
    );
    expect(totals.netFixedAssets).toBe(0);
  });

  it('the balance sheet always balances (retained earnings is the plug)', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: { cashAndCashEquivalents: 250, grossFixedAssets: 150, accumulatedDepreciation: 50 },
        liabilities: { accountsPayable: 40, longTermDebt: 100 },
        equity: { ownerContributions: 75 },
      }),
    );
    // Assets 350, liabilities 140, contributions 75 => RE = 350 - 140 - 75 = 135
    expect(totals.totalAssets).toBe(350);
    expect(totals.totalLiabilities).toBe(140);
    expect(totals.retainedEarnings).toBe(135);
    expect(totals.balanceDelta).toBe(0);
    expect(totals.liabilitiesAndEquity).toBe(totals.totalAssets);
  });

  it('owner distributions reduce equity', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: { cashAndCashEquivalents: 100 },
        equity: { ownerContributions: 100, ownerDistributions: 30 },
      }),
    );
    // RE = 100 - 0 - 100 + 30 = 30; equity = 100 + 30 - 30 = 100
    expect(totals.totalEquity).toBe(100);
    expect(totals.retainedEarnings).toBe(30);
  });

  it('handles negative net worth correctly', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: { cashAndCashEquivalents: 50 },
        liabilities: { longTermDebt: 200 },
      }),
    );
    expect(totals.netWorth).toBe(-150);
    expect(totals.retainedEarnings).toBe(-150);
  });

  it('treats null/undefined numeric inputs as zero', () => {
    const totals = computeBalanceSheetTotals(
      makeForm({
        assets: { cashAndCashEquivalents: null as unknown as undefined, accountsReceivable: 10 },
      }),
    );
    expect(totals.totalCurrentAssets).toBe(10);
  });
});
