// On-device prayer times with the adhan library, used when the AlAdhan API
// cannot be reached (offline, restricted networks). Same calculation methods
// as the API ids the app stores. Times are computed, never hardcoded.
import { CalculationMethod, CalculationParameters, Coordinates, Madhab, PrayerTimes } from 'adhan';
import type { PrayerDay } from './api';

export type City = { en: string; ar: string; country: string; lat: number; lng: number; tz: string };

export const CITIES: City[] = [
  { en: 'Amman', ar: 'عمّان', country: 'Jordan', lat: 31.9539, lng: 35.9106, tz: 'Asia/Amman' },
  { en: 'Zarqa', ar: 'الزرقاء', country: 'Jordan', lat: 32.0728, lng: 36.088, tz: 'Asia/Amman' },
  { en: 'Irbid', ar: 'إربد', country: 'Jordan', lat: 32.5556, lng: 35.85, tz: 'Asia/Amman' },
  { en: 'Aqaba', ar: 'العقبة', country: 'Jordan', lat: 29.532, lng: 35.0063, tz: 'Asia/Amman' },
  { en: 'Salt', ar: 'السلط', country: 'Jordan', lat: 32.0392, lng: 35.7272, tz: 'Asia/Amman' },
  { en: 'Madaba', ar: 'مادبا', country: 'Jordan', lat: 31.7167, lng: 35.8, tz: 'Asia/Amman' },
  { en: 'Jerash', ar: 'جرش', country: 'Jordan', lat: 32.2747, lng: 35.8961, tz: 'Asia/Amman' },
  { en: 'Karak', ar: 'الكرك', country: 'Jordan', lat: 31.1853, lng: 35.7047, tz: 'Asia/Amman' },
  { en: 'Mafraq', ar: 'المفرق', country: 'Jordan', lat: 32.3417, lng: 36.2083, tz: 'Asia/Amman' },
  { en: 'Ajloun', ar: 'عجلون', country: 'Jordan', lat: 32.3326, lng: 35.7517, tz: 'Asia/Amman' },
  { en: 'Makkah', ar: 'مكة', country: 'Saudi Arabia', lat: 21.4225, lng: 39.8262, tz: 'Asia/Riyadh' },
  { en: 'Madinah', ar: 'المدينة', country: 'Saudi Arabia', lat: 24.4672, lng: 39.6111, tz: 'Asia/Riyadh' },
  { en: 'Riyadh', ar: 'الرياض', country: 'Saudi Arabia', lat: 24.7136, lng: 46.6753, tz: 'Asia/Riyadh' },
  { en: 'Jeddah', ar: 'جدة', country: 'Saudi Arabia', lat: 21.4858, lng: 39.1925, tz: 'Asia/Riyadh' },
  { en: 'Jerusalem', ar: 'القدس', country: 'Palestine', lat: 31.7683, lng: 35.2137, tz: 'Asia/Hebron' },
  { en: 'Gaza', ar: 'غزة', country: 'Palestine', lat: 31.5017, lng: 34.4668, tz: 'Asia/Gaza' },
  { en: 'Damascus', ar: 'دمشق', country: 'Syria', lat: 33.5138, lng: 36.2765, tz: 'Asia/Damascus' },
  { en: 'Beirut', ar: 'بيروت', country: 'Lebanon', lat: 33.8938, lng: 35.5018, tz: 'Asia/Beirut' },
  { en: 'Baghdad', ar: 'بغداد', country: 'Iraq', lat: 33.3152, lng: 44.3661, tz: 'Asia/Baghdad' },
  { en: 'Cairo', ar: 'القاهرة', country: 'Egypt', lat: 30.0444, lng: 31.2357, tz: 'Africa/Cairo' },
  { en: 'Dubai', ar: 'دبي', country: 'United Arab Emirates', lat: 25.2048, lng: 55.2708, tz: 'Asia/Dubai' },
  { en: 'Abu Dhabi', ar: 'أبوظبي', country: 'United Arab Emirates', lat: 24.4539, lng: 54.3773, tz: 'Asia/Dubai' },
  { en: 'Doha', ar: 'الدوحة', country: 'Qatar', lat: 25.2854, lng: 51.531, tz: 'Asia/Qatar' },
  { en: 'Kuwait City', ar: 'الكويت', country: 'Kuwait', lat: 29.3759, lng: 47.9774, tz: 'Asia/Kuwait' },
  { en: 'Manama', ar: 'المنامة', country: 'Bahrain', lat: 26.2285, lng: 50.586, tz: 'Asia/Bahrain' },
  { en: 'Muscat', ar: 'مسقط', country: 'Oman', lat: 23.588, lng: 58.3829, tz: 'Asia/Muscat' },
  { en: 'Istanbul', ar: 'إسطنبول', country: 'Turkey', lat: 41.0082, lng: 28.9784, tz: 'Europe/Istanbul' },
  { en: 'Casablanca', ar: 'الدار البيضاء', country: 'Morocco', lat: 33.5731, lng: -7.5898, tz: 'Africa/Casablanca' },
  { en: 'Tunis', ar: 'تونس', country: 'Tunisia', lat: 36.8065, lng: 10.1815, tz: 'Africa/Tunis' },
  { en: 'Algiers', ar: 'الجزائر', country: 'Algeria', lat: 36.7538, lng: 3.0588, tz: 'Africa/Algiers' },
  { en: 'Khartoum', ar: 'الخرطوم', country: 'Sudan', lat: 15.5007, lng: 32.5599, tz: 'Africa/Khartoum' },
  { en: 'London', ar: 'لندن', country: 'United Kingdom', lat: 51.5072, lng: -0.1276, tz: 'Europe/London' },
  { en: 'New York', ar: 'نيويورك', country: 'United States', lat: 40.7128, lng: -74.006, tz: 'America/New_York' },
  { en: 'Kuala Lumpur', ar: 'كوالالمبور', country: 'Malaysia', lat: 3.139, lng: 101.6869, tz: 'Asia/Kuala_Lumpur' },
  { en: 'Jakarta', ar: 'جاكرتا', country: 'Indonesia', lat: -6.2088, lng: 106.8456, tz: 'Asia/Jakarta' },
];

const norm = (s: string) => s.trim().toLowerCase().replace(/[ً-ْ]/g, '').replace(/^al[- ]/, '');

export function findCity(name: string): City | null {
  const n = norm(name);
  if (!n) return null;
  return CITIES.find((c) => norm(c.en) === n || norm(c.ar) === n || norm(c.en).startsWith(n)) ?? null;
}

/** AlAdhan method id → adhan parameters (same angles; Jordan: Fajr 18°, Isha 18°, Maghrib +5 min). */
export function paramsFor(method: number): CalculationParameters {
  let p: CalculationParameters;
  switch (method) {
    case 1: p = CalculationMethod.Karachi(); break;
    case 2: p = CalculationMethod.NorthAmerica(); break;
    case 3: p = CalculationMethod.MuslimWorldLeague(); break;
    case 4: p = CalculationMethod.UmmAlQura(); break;
    case 5: p = CalculationMethod.Egyptian(); break;
    case 8: p = CalculationMethod.Other(); p.fajrAngle = 19.5; p.ishaInterval = 90; break;
    case 9: p = CalculationMethod.Kuwait(); break;
    case 10: p = CalculationMethod.Qatar(); break;
    case 13: p = CalculationMethod.Turkey(); break;
    case 23:
    default:
      p = CalculationMethod.Other();
      p.fajrAngle = 18;
      p.ishaAngle = 18;
      p.methodAdjustments = { ...p.methodAdjustments, maghrib: 5 };
  }
  p.madhab = Madhab.Shafi;
  return p;
}

function hhmm(d: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);
  } catch {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

/** Compute today's times on the device. Returns null if the city is not in the built-in list. */
export function computeLocal(cityName: string, method: number, date = new Date()): (PrayerDay & { source: 'device' }) | null {
  const c = findCity(cityName);
  if (!c) return null;
  const pt = new PrayerTimes(new Coordinates(c.lat, c.lng), date, paramsFor(method));
  const imsak = new Date(pt.fajr.getTime() - 10 * 60e3);
  let hijri = '';
  try { hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: c.tz }).format(date); } catch { /* not supported */ }
  return {
    source: 'device',
    timings: { Imsak: hhmm(imsak, c.tz), Fajr: hhmm(pt.fajr, c.tz), Sunrise: hhmm(pt.sunrise, c.tz), Dhuhr: hhmm(pt.dhuhr, c.tz), Asr: hhmm(pt.asr, c.tz), Maghrib: hhmm(pt.maghrib, c.tz), Isha: hhmm(pt.isha, c.tz) },
    hijri,
    gregorian: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: c.tz }).format(date),
    timezone: c.tz,
  };
}
