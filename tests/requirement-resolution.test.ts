import { describe, expect, it } from 'vitest';
import {
  inferSecondaryLoanPurposesFromUseOfFunds,
  requirementMatchesAnyPurpose,
} from '@/lib/loan-packaging/requirement-resolution';
import { filterApplicableRequirements } from '@/lib/admin/client-dashboard';

function requestWithUseOfFunds(descriptions: string[]) {
  return {
    cover_letter_inputs: {
      useOfFundsBreakdown: descriptions.map((description) => ({ description })),
    },
  };
}

describe('requirement resolution', () => {
  it('infers equipment as a secondary purpose from use-of-funds descriptions', () => {
    const matches = inferSecondaryLoanPurposesFromUseOfFunds(
      requestWithUseOfFunds(['Purchase delivery truck and kitchen equipment']),
      'Working Capital',
    );

    expect(matches.map((match) => match.loanPurpose)).toContain('Equipment Purchase');
    expect(matches.find((match) => match.loanPurpose === 'Equipment Purchase')?.reason).toContain('equipment');
  });

  it('does not infer the primary purpose as a secondary purpose', () => {
    const matches = inferSecondaryLoanPurposesFromUseOfFunds(
      requestWithUseOfFunds(['Buy manufacturing equipment']),
      'Equipment Purchase',
    );

    expect(matches.map((match) => match.loanPurpose)).not.toContain('Equipment Purchase');
  });

  it('matches purpose-specific and general requirements consistently', () => {
    expect(requirementMatchesAnyPurpose(null, ['Working Capital'])).toBe(true);
    expect(requirementMatchesAnyPurpose('Equipment Purchase', ['Working Capital', 'Equipment Purchase'])).toBe(true);
    expect(requirementMatchesAnyPurpose('Inventory Purchase', ['Working Capital'])).toBe(false);
  });
});


describe('admin/partner requirement filtering', () => {
  it('includes base packaging requirements for brokering requests', () => {
    const rows = filterApplicableRequirements([
      { requirement_key: 'balance_sheet', service_type: 'loan_packaging', loan_purpose: null, is_active: true },
      { requirement_key: 'broker_fee_agreement', service_type: 'loan_brokering', loan_purpose: null, is_active: true },
    ], 'loan_brokering', 'Working Capital');

    expect(rows.map((row) => row.requirement_key)).toEqual(['balance_sheet', 'broker_fee_agreement']);
  });

  it('includes secondary-purpose requirements when additional purposes are supplied', () => {
    const rows = filterApplicableRequirements([
      { requirement_key: 'equipment_quote', service_type: 'loan_packaging', loan_purpose: 'Equipment Purchase', is_active: true },
    ], 'loan_packaging', 'Working Capital', ['Equipment Purchase']);

    expect(rows).toHaveLength(1);
  });
});
