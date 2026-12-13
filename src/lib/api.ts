// External data: prayer times from the AlAdhan API (with an on-device fallback).
// Quran text is never fetched: it comes from the bundled, verified Tanzil copy (lib/quranText).

export type PrayerKey = 'Fajr' | 'Sunrise' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';
export const PRAYERS: PrayerKey[] = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export type PrayerDay = { timings: Record<PrayerKey | 'Imsak', string>; hijri: string; gregorian: string; timezone: string; source?: 'api' | 'device' };

/** AlAdhan first (8 s timeout); on failure, compute on the device with the same method. */
export async function fetchPrayerTimes(city: string, country: string, method: number, date?: Date): Promise<PrayerDay> {
  try {
    return await fetchPrayerTimesApi(city, country, method, date);
  } catch (e) {
    const { computeLocal } = require('./prayerLocal') as typeof import('./prayerLocal');
    const local = computeLocal(city, method, date ?? new Date());
    if (local) return local;
    throw e;
  }
}

export async function fetchPrayerTimesApi(city: string, country: string, method: number, date?: Date): Promise<PrayerDay> {
  const d = date ?? new Date();
  const ds = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  const url = `https://api.aladhan.com/v1/timingsByCity/${ds}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${method}`;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 8000) : null;
  let j: any;
  try {
    const res = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    j = await res.json();
  } finally { if (timer) clearTimeout(timer); }
  if (j?.code !== 200 || !j?.data?.timings) throw new Error('Bad response');
  const t = j.data.timings;
  const clean = (x: string) => x.split(' ')[0];
  return {
    timings: { Imsak: clean(t.Imsak), Fajr: clean(t.Fajr), Sunrise: clean(t.Sunrise), Dhuhr: clean(t.Dhuhr), Asr: clean(t.Asr), Maghrib: clean(t.Maghrib), Isha: clean(t.Isha) },
    hijri: `${j.data.date.hijri.day} ${j.data.date.hijri.month.en} ${j.data.date.hijri.year}`,
    gregorian: j.data.date.readable,
    timezone: j.data.meta.timezone,
    source: 'api',
  };
}

// AlAdhan calculation methods (subset)
export const CALC_METHODS = [
  { id: 23, name: 'Ministry of Awqaf, Jordan' },
  { id: 4, name: 'Umm Al-Qura, Makkah' },
  { id: 3, name: 'Muslim World League' },
  { id: 5, name: 'Egyptian General Authority' },
  { id: 2, name: 'ISNA (North America)' },
  { id: 1, name: 'University of Islamic Sciences, Karachi' },
  { id: 8, name: 'Gulf Region' },
  { id: 9, name: 'Kuwait' },
  { id: 10, name: 'Qatar' },
  { id: 13, name: 'Diyanet, Turkey' },
];

/** Minutes until the next prayer (using device clock vs city times — assumes device is in the city's timezone). */
export function nextPrayer(day: PrayerDay, now = new Date()) {
  const mins = now.getHours() * 60 + now.getMinutes();
  for (const p of PRAYERS) {
    if (p === 'Sunrise') continue;
    const [h, m] = day.timings[p].split(':').map(Number);
    if (h * 60 + m > mins) return { name: p, at: day.timings[p], inMin: h * 60 + m - mins };
  }
  const [h, m] = day.timings.Fajr.split(':').map(Number);
  return { name: 'Fajr' as PrayerKey, at: day.timings.Fajr, inMin: 24 * 60 - mins + h * 60 + m };
}
