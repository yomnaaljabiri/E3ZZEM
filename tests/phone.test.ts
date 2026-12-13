import { describe, expect, it } from 'vitest';
import { callingCode, normalizePhone } from '../src/lib/phone';

describe('normalizePhone', () => {
  const same = '+962791234567';
  it.each([
    '+962 79 123 4567',
    '00962791234567',
    '0791234567',
    '791234567',
    '+962 (0) 79 123 4567',
    '+9620791234567',
    '٠٧٩١٢٣٤٥٦٧',
    '۰۷۹۱۲۳۴۵۶۷',
    '079-123-4567',
  ])('%s → one E.164 number', (raw) => {
    expect(normalizePhone(raw)).toBe(same);
  });

  it('uses the given country code for local numbers', () => {
    expect(normalizePhone('0501234567', '966')).toBe('+966501234567');
  });

  it('keeps numbers that already carry another country code', () => {
    expect(normalizePhone('+966 50 123 4567')).toBe('+966501234567');
    expect(normalizePhone('+44 7700 900123')).toBe('+447700900123');
  });

  it('rejects things that are not phone numbers', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone('+1234567890123456')).toBeNull();
  });
});

describe('callingCode', () => {
  it('finds the longest known code', () => {
    expect(callingCode('+962791234567')).toBe('962');
    expect(callingCode('+201001234567')).toBe('20');
    expect(callingCode('+12025550123')).toBe('1');
  });
  it('falls back to Jordan', () => {
    expect(callingCode(undefined)).toBe('962');
    expect(callingCode('0791234567')).toBe('962');
  });
});
