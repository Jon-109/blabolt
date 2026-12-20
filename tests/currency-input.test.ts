import { describe, expect, it } from 'vitest';

import {
  formatCurrencyDisplay,
  formatCurrencyInput,
  parseCurrencyInputValue,
  sanitizeCurrencyInput,
} from '@/lib/currency-input';

describe('currency input helpers', () => {
  it('sanitizes non-numeric characters while preserving cents', () => {
    expect(sanitizeCurrencyInput('$12,345.67')).toBe('12345.67');
    expect(sanitizeCurrencyInput('abc123.4xyz')).toBe('123.4');
  });

  it('keeps only one decimal point and limits cents to two places', () => {
    expect(sanitizeCurrencyInput('1.2.3.456')).toBe('1.23');
    expect(sanitizeCurrencyInput('10.999')).toBe('10.99');
  });

  it('formats large numbers with commas without forcing decimals', () => {
    expect(formatCurrencyInput('1234567')).toBe('1,234,567');
    expect(formatCurrencyInput('1234567.5')).toBe('1,234,567.5');
    expect(formatCurrencyInput('1234567.50')).toBe('1,234,567.50');
  });

  it('supports negative values only when enabled', () => {
    expect(sanitizeCurrencyInput('-1234.56')).toBe('1234.56');
    expect(sanitizeCurrencyInput('-1234.56', { allowNegative: true })).toBe('-1234.56');
    expect(formatCurrencyInput('-1234.56', { allowNegative: true })).toBe('-1,234.56');
  });

  it('parses formatted currency values safely', () => {
    expect(parseCurrencyInputValue('$1,234.56')).toBe(1234.56);
    expect(parseCurrencyInputValue('not a number')).toBeNull();
    expect(parseCurrencyInputValue('')).toBeNull();
  });

  it('applies maximum bounds', () => {
    expect(sanitizeCurrencyInput('20000000', { max: 10_000_000 })).toBe('10000000');
  });

  it('can preserve additional decimal places for non-currency rates', () => {
    expect(sanitizeCurrencyInput('8.125', { maxDecimalPlaces: 4 })).toBe('8.125');
    expect(formatCurrencyInput('8.125', { maxDecimalPlaces: 4 })).toBe('8.125');
  });

  it('preserves a trailing decimal while the user is typing cents', () => {
    expect(formatCurrencyInput('1234.')).toBe('1,234.');
    expect(formatCurrencyInput('1234.5')).toBe('1,234.5');
  });

  it('displays whole-dollar values without decimals but preserves entered cents', () => {
    expect(formatCurrencyDisplay(1234567)).toBe('$1,234,567');
    expect(formatCurrencyDisplay(1234567.89)).toBe('$1,234,567.89');
  });
});
