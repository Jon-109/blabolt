import { describe, expect, it } from 'vitest';
import { getSafeRedirectPath } from '@/lib/redirect';

describe('getSafeRedirectPath', () => {
  it('allows normal internal paths with query strings', () => {
    expect(getSafeRedirectPath('/loan-packaging?phase=validate')).toBe('/loan-packaging?phase=validate');
  });

  it('defaults missing or external targets to the loan workspace', () => {
    expect(getSafeRedirectPath(null)).toBe('/loan-packaging');
    expect(getSafeRedirectPath('https://evil.example')).toBe('/loan-packaging');
    expect(getSafeRedirectPath('//evil.example')).toBe('/loan-packaging');
  });

  it('rejects encoded protocol-relative and backslash redirect bypasses', () => {
    expect(getSafeRedirectPath('%2F%2Fevil.example')).toBe('/loan-packaging');
    expect(getSafeRedirectPath('/\\evil.example')).toBe('/loan-packaging');
    expect(getSafeRedirectPath('/%5Cevil.example')).toBe('/loan-packaging');
  });

  it('rejects control characters', () => {
    expect(getSafeRedirectPath('/loan-packaging%0A//evil.example')).toBe('/loan-packaging');
  });
});
