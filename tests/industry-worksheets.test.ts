import { describe, expect, it } from 'vitest';
import { getWorksheet, type WorksheetId } from '@/lib/industry-worksheets';

function results(id: WorksheetId, ...values: number[]) {
  const output = getWorksheet(id).calculate(...values);
  if (typeof output === 'string') throw new Error(output);
  return Object.fromEntries(output);
}

describe('borrower article scenarios', () => {
  it('preserves a loss when the latest partial period replaces a profitable one', () => {
    expect(results('trailingYear', 900000, 810000, 360000, 342000, 420000, 411000)['Trailing profit or loss']).toBe('$81,000');
    expect(results('trailingYear', 900000, 810000, 360000, 342000, 300000, 411000)['Trailing profit or loss']).toBe('-$39,000');
  });

  it('separates customer loss from invoice default and handles no outstanding invoices', () => {
    expect(results('concentration', 1200000, 420000, 180000, 108000, 270000, 210000, 96000)).toMatchObject({
      'Share of sales': '35.0%', 'Share of open invoices': '60.0%', 'Cash after debt if buyer leaves': '-$36,000',
    });
    expect(results('concentration', 1200000, 420000, 0, 0, 270000, 210000, 96000)['Share of open invoices']).toBe('No open invoices');
    expect(getWorksheet('concentration').calculate(1000, 1200, 0, 0, 0, 0, 0)).toBeTypeOf('string');
  });

  it('uses distinct denominators and allows a negative conversion cycle', () => {
    expect(results('cashCycle', 10000, 365000, 20000, 730000, 45000, 547500)['Cash conversion cycle']).toBe('-10.0 days');
    expect(getWorksheet('cashCycle').calculate(10000, 365000, 20000, 0, 45000, 547500)).toBeTypeOf('string');
  });

  it('shows the difference between payment relief and total interest for Riverbend Laundry', () => {
    expect(results('loanComparison', 250000, 4300, 8, 5, 10, 10)).toMatchObject({
      'Conventional cash left each month': '-$769.10',
      'SBA cash left each month': '$996.23',
      'Conventional total interest': '$54,146',
      'SBA total interest': '$146,452',
    });
    expect(results('loanComparison', 120000, 3000, 0, 5, 0, 10)['SBA monthly payment']).toBe('$1,000.00');
    expect(getWorksheet('loanComparison').calculate(250000, 4000, 8, 0, 10, 10)).toBeTypeOf('string');
  });
  it('distinguishes a two-point prime cost change from a two-percent sales change', () => {
    expect(results('restaurant', 100000, 32000, 34000, 27000)).toMatchObject({
      'Share of sales': '66.0%', 'Cash before debt': '$7,000',
    });
  });

  it('uses only paid miles for revenue and rejects a route with no paid miles', () => {
    expect(results('trucking', 18000, 10000, 3000, 2.50)['Monthly surplus']).toBe('-$500');
    expect(getWorksheet('trucking').calculate(18000, 10000, 10000, 2.50)).toBeTypeOf('string');
  });

  it('moves a job from underbilling to overbilling on revised costs alone', () => {
    expect(results('construction', 600000, 240000, 240000, 270000).Underbilling).toBe('$30,000');
    expect(results('construction', 600000, 240000, 300000, 270000).Overbilling).toBe('$3,333');
  });

  it('rounds a franchise sales target up and rejects fees that consume the margin', () => {
    expect(results('franchise', 32000, 35, 6, 2)['Monthly sales needed']).toBe('$56,141');
    expect(getWorksheet('franchise').calculate(32000, 92, 6, 2)).toBeTypeOf('string');
  });

  it('allows collecting older receivables to take the ratio above 100%', () => {
    expect(results('dental', 120000, 20000, 75000, 60000)['Period collection ratio']).toBe('115.0%');
  });

  it('limits reimbursement to eligible work without reducing the upfront need', () => {
    expect(results('salon', 150000, 30000, 45000, 35000)).toMatchObject({
      'Peak financing need': '$115,000', 'Need after payment': '$85,000',
    });
  });

  it('shows when even selling the entire inventory cannot fund the loan', () => {
    expect(results('inventory', 1000, 30000, 25, 1000)).toMatchObject({
      'Required share of stock': '120.0%', 'Cash after payoff': '-$5,000',
    });
  });

  it('distinguishes the balloon principal from the final installment and handles zero interest', () => {
    expect(results('property', 500000, 7.2, 25, 5)).toMatchObject({
      'Remaining principal after last installment': '$456,969.16', 'Total due in final month': '$460,567.10',
    });
    expect(results('property', 120000, 0, 10, 5)['Total due in final month']).toBe('$61,000.00');
    expect(results('property', 120000, 6, 10, 10)['Remaining principal after last installment']).toBe('$0.00');
  });

  it('captures the higher peak even when the delayed collection clears in month three', () => {
    expect(results('landscaping', 24000, 10000, 18000, 47000, 41000)).toMatchObject({
      'Peak draw': '$51,000', 'Still outstanding': '$10,000',
    });
  });

  it('prices the stake from equity rather than enterprise value', () => {
    expect(results('buyout', 900000, 240000, 40000, 40)['Pro rata share before adjustments']).toBe('$280,000');
  });
});
