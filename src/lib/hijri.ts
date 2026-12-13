// Hijri months for the journey: every Islamic month is one road map of 29 or 30 days.
// Uses the Umm al-Qura calendar from Intl when the engine has it, otherwise the tabular
// (arithmetic) Islamic calendar. Either may differ by a day from local moon sighting,
// so the month start stays editable in Settings.

export const HIJRI_MONTHS = {
  ar: ['محرّم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوّال', 'ذو القعدة', 'ذو الحجة'],
  en: ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Akhir', 'Jumada al-Ula', 'Jumada al-Akhira', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qa'dah", 'Dhu al-Hijjah'],
};

export const RAMADAN = 9;

export type HijriDate = { year: number; month: number; day: number };

export type MonthInfo = {
  /** 'YYYY-MM' in the Hijri calendar, e.g. '1448-09' */
  key: string;
  year: number;
  month: number;
  /** ISO date (local) of day 1 */
  start: string;
  /** 29 or 30 */
  length: number;
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const atNoon = (isoDate: string) => new Date(isoDate + 'T12:00:00');
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

let fmt: Intl.DateTimeFormat | null | undefined;
function intlHijri(d: Date): HijriDate | null {
  if (fmt === undefined) {
    try {
      fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' });
      // engines without the calendar silently fall back to Gregorian: detect that
      const probe = fmt.formatToParts(new Date(2026, 0, 1)).find((p) => p.type === 'year')?.value;
      if (!probe || Number(probe) > 1600) fmt = null;
    } catch { fmt = null; }
  }
  if (!fmt) return null;
  const parts = fmt.formatToParts(d);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const r = { year: n('year'), month: n('month'), day: n('day') };
  return r.year && r.month && r.day ? r : null;
}

/** Tabular Islamic calendar (civil epoch), from the Julian day number. */
export function tabularHijri(d: Date): HijriDate {
  const jd = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) + 2440588;
  const l0 = jd - 1948440 + 10632;
  const n = Math.floor((l0 - 1) / 10631);
  const l1 = l0 - 10631 * n + 354;
  const j = Math.floor((10985 - l1) / 5316) * Math.floor((50 * l1) / 17719) + Math.floor(l1 / 5670) * Math.floor((43 * l1) / 15238);
  const l2 = l1 - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const month = Math.floor((24 * l2) / 709);
  const day = l2 - Math.floor((709 * month) / 24);
  const year = 30 * n + j - 30;
  return { year, month, day };
}

export const hijriOf = (d: Date): HijriDate => intlHijri(d) ?? tabularHijri(d);

const keyOf = (h: { year: number; month: number }) => `${h.year}-${String(h.month).padStart(2, '0')}`;

/** The Hijri month that contains `date`: its start and its length. */
export function monthOf(date: Date = new Date()): MonthInfo {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const h = hijriOf(d);
  const start = addDays(d, -(h.day - 1));
  // day 30 exists only if it is still the same month
  const length = hijriOf(addDays(start, 29)).day === 30 ? 30 : 29;
  return { key: keyOf(h), year: h.year, month: h.month, start: iso(start), length };
}

/** The month that follows `m`. */
export const nextMonth = (m: MonthInfo): MonthInfo => monthOf(addDays(atNoon(m.start), m.length));

/** Month info for a given start date (e.g. one adjusted by the user for moon sighting). */
export function monthFromStart(startIso: string): MonthInfo {
  const m = monthOf(addDays(atNoon(startIso), 14));
  return { ...m, start: startIso };
}

export const monthName = (m: { month: number; year: number }, lang: 'ar' | 'en') =>
  lang === 'ar' ? `${HIJRI_MONTHS.ar[m.month - 1]} ${m.year}` : `${HIJRI_MONTHS.en[m.month - 1]} ${m.year}`;

/** true when `b` is the month right after `a` (no month skipped). */
export function isNextMonth(a: { year: number; month: number }, b: { year: number; month: number }) {
  return a.month === 12 ? b.year === a.year + 1 && b.month === 1 : b.year === a.year && b.month === a.month + 1;
}
