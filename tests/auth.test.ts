import { describe, it, expect, vi } from 'vitest';
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('../src/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }));
import { passwordChecks, passwordValid, emailValid, signUp, changePassword, deleteAccount, requestPasswordReset } from '../src/lib/auth';

describe('password rules', () => {
  it('requires length, upper, lower and digit', () => {
    expect(passwordValid('Ramadan2027')).toBe(true);
    expect(passwordValid('ramadan2027')).toBe(false); // no upper
    expect(passwordValid('RAMADAN2027')).toBe(false); // no lower
    expect(passwordValid('Ramadanxx')).toBe(false); // no digit
    expect(passwordValid('Rm2027a')).toBe(false); // 7 chars
    expect(passwordChecks('Ab1')).toEqual({ length: false, upper: true, lower: true, digit: true });
  });
  it('validates emails', () => {
    expect(emailValid('a@b.co')).toBe(true);
    expect(emailValid('a@b')).toBe(false);
    expect(emailValid('a b@c.com')).toBe(false);
  });
});

describe('demo mode is honest', () => {
  it('rejects weak passwords before any network call', async () => {
    const r = await signUp('x@y.com', 'weak', true);
    expect(r.ok).toBe(false);
  });
  it('backend-only actions say so instead of pretending', async () => {
    for (const r of [await changePassword('Old12345a', 'New12345a'), await deleteAccount('x'), await requestPasswordReset('x@y.com')]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('demo');
    }
  });
});
