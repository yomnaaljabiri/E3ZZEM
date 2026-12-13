import { describe, expect, it } from 'vitest';
import { hijriOf, isNextMonth, monthOf, nextMonth, tabularHijri } from '../src/lib/hijri';

describe('hijri months', () => {
  it('finds Ramadan 1448 (expected 1 Ramadan around 8 Feb 2027)', () => {
    const m = monthOf(new Date(2027, 1, 20));
    expect(m.key).toBe('1448-09');
    expect(['2027-02-07', '2027-02-08', '2027-02-09']).toContain(m.start);
    expect([29, 30]).toContain(m.length);
  });
  it('months follow each other with no gap', () => {
    const m = monthOf(new Date(2027, 1, 20));
    const n = nextMonth(m);
    expect(n.key).toBe('1448-10');
    const end = new Date(m.start + 'T12:00:00'); end.setDate(end.getDate() + m.length);
    expect(n.start).toBe(`${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`);
    expect(isNextMonth(m, n)).toBe(true);
    expect(isNextMonth({ year: 1448, month: 12 }, { year: 1449, month: 1 })).toBe(true);
    expect(isNextMonth(m, nextMonth(n))).toBe(false);
  });
  it('the arithmetic fallback stays within a day or two of Umm al-Qura', () => {
    for (let k = 0; k < 24; k++) {
      const d = new Date(2026, k, 15);
      const a = hijriOf(d), b = tabularHijri(d);
      const pos = (h: { year: number; month: number; day: number }) => (h.year * 12 + h.month) * 29.53 + h.day;
      expect(Math.abs(pos(a) - pos(b))).toBeLessThanOrEqual(2.5);
    }
  });
});
