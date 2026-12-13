import { useApp } from '../store/useApp';

// Shared labels only; screen-specific text sits next to its screen.
const en = {
  journey: 'Journey', moments: 'Moments', friends: 'Circle', profile: 'Profile',
  day: 'Day', today: 'Today',
  notStarted: 'Not started', inProgress: 'In progress', completed: 'Completed',
  ashra1: 'Mercy', ashra2: 'Forgiveness', ashra3: 'Salvation',
  ashraSub1: 'Days 1–10 · Rahmah', ashraSub2: 'Days 11–20 · Maghfirah', ashraSub3: 'Days 21–30 · Itq min an-Nar',
  locked: 'Locked', rest: 'Rest day', frozen: 'Streak freeze',
};
type Dict = typeof en;

const ar: Dict = {
  journey: 'الرحلة', moments: 'لحظات', friends: 'الصحبة', profile: 'حسابي',
  day: 'اليوم', today: 'اليوم',
  notStarted: 'لم يبدأ', inProgress: 'قيد التنفيذ', completed: 'مكتمل',
  ashra1: 'الرحمة', ashra2: 'المغفرة', ashra3: 'العتق من النار',
  ashraSub1: 'الأيام ١–١٠', ashraSub2: 'الأيام ١١–٢٠', ashraSub3: 'الأيام ٢١–٣٠',
  locked: 'مقفل', rest: 'يوم راحة', frozen: 'تجميد السلسلة',
};

export function useT() {
  const lang = useApp((s) => s.settings.lang);
  return { t: (k: keyof Dict) => (lang === 'ar' ? ar : en)[k], lang, rtl: lang === 'ar' };
}

export const toArabicDigits = (n: number | string) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
