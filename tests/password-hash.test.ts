import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/lib/server/password-hash';

describe('hashPassword / verifyPassword', () => {
  it('roundtrips a correct password', () => {
    const hash = hashPassword('correct-horse-battery-staple');
    expect(verifyPassword('correct-horse-battery-staple', hash)).toBe(true);
  });

  it('rejects a wrong password', () => {
    const hash = hashPassword('correct-password');
    expect(verifyPassword('wrong-password', hash)).toBe(false);
  });

  it('rejects passwords differing only by case or trailing characters', () => {
    const hash = hashPassword('Password1');
    expect(verifyPassword('password1', hash)).toBe(false);
    expect(verifyPassword('Password1 ', hash)).toBe(false);
    expect(verifyPassword('Password12', hash)).toBe(false);
  });

  it('produces unique salts — same password hashes differently each time', () => {
    const hash1 = hashPassword('same-password');
    const hash2 = hashPassword('same-password');
    expect(hash1).not.toBe(hash2);
    expect(verifyPassword('same-password', hash1)).toBe(true);
    expect(verifyPassword('same-password', hash2)).toBe(true);
  });

  it('uses the scrypt prefix format', () => {
    const hash = hashPassword('x');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(hash.split(':')).toHaveLength(3);
  });

  it('rejects malformed stored hashes', () => {
    expect(verifyPassword('pw', '')).toBe(false);
    expect(verifyPassword('pw', 'not-a-hash')).toBe(false);
    expect(verifyPassword('pw', 'bcrypt:salt:hash')).toBe(false);
    expect(verifyPassword('pw', 'scrypt::')).toBe(false);
    expect(verifyPassword('pw', 'scrypt:salt-only')).toBe(false);
  });

  it('handles empty and unicode passwords consistently', () => {
    const emptyHash = hashPassword('');
    expect(verifyPassword('', emptyHash)).toBe(true);
    expect(verifyPassword('x', emptyHash)).toBe(false);
    const unicodeHash = hashPassword('🔒');
    expect(verifyPassword('🔒', unicodeHash)).toBe(true);
  });
});
