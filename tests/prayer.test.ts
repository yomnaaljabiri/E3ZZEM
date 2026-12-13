import { describe, it, expect } from 'vitest';
import { computeLocal, findCity, paramsFor } from '../src/lib/prayerLocal';

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

describe('local prayer fallback', () => {
  it('finds cities in Arabic and English', () => {
    expect(findCity('Amman')?.ar).toBe('عمّان');
    expect(findCity('عمّان')?.en).toBe('Amman');
    expect(findCity('nowhere-ville')).toBeNull();
  });
  it('Jordan method uses 18/18 and maghrib +5', () => {
    const p = paramsFor(23);
    expect(p.fajrAngle).toBe(18); expect(p.ishaAngle).toBe(18);
    expect(p.methodAdjustments.maghrib).toBe(5);
  });
  it('Amman times are ordered and plausible', () => {
    const d = computeLocal('Amman', 23, new Date('2027-02-10T09:00:00Z'))!;
    expect(d.source).toBe('device');
    const t = d.timings;
    const seq = [t.Imsak, t.Fajr, t.Sunrise, t.Dhuhr, t.Asr, t.Maghrib, t.Isha].map(mins);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThan(seq[i - 1]);
    expect(mins(t.Dhuhr)).toBeGreaterThan(12 * 60 + 30); expect(mins(t.Dhuhr)).toBeLessThan(13 * 60);
    expect(mins(t.Fajr)).toBeGreaterThan(5 * 60 + 15); expect(mins(t.Fajr)).toBeLessThan(6 * 60 + 15);
  });
  it('Umm Al-Qura isha is 90 min after maghrib', () => {
    const t = computeLocal('Makkah', 4, new Date('2027-02-10T09:00:00Z'))!.timings;
    expect(mins(t.Isha) - mins(t.Maghrib)).toBe(90);
  });
});
