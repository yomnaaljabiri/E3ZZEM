import type { XpConfig, XpEntry } from '../types';

export const DEFAULT_XP: XpConfig = {
  reading: 20,
  memorization: 15,
  streak7: 50,
  challenge: 30,
  habit: 5,
  extra: 5,
};

export const LEVELS = [
  { min: 0, en: 'New Beginning', ar: 'بداية جديدة' },
  { min: 150, en: 'Consistent Soul', ar: 'روحٌ ثابتة' },
  { min: 400, en: 'Quran Explorer', ar: 'مستكشف القرآن' },
  { min: 800, en: 'Steady Companion', ar: 'رفيق ثابت' },
  { min: 1300, en: 'Quran Companion', ar: 'صاحب القرآن' },
];

export function levelFor(xp: number) {
  let i = 0;
  LEVELS.forEach((l, idx) => { if (xp >= l.min) i = idx; });
  const cur = LEVELS[i];
  const next = LEVELS[i + 1];
  const progress = next ? (xp - cur.min) / (next.min - cur.min) : 1;
  return { index: i, level: cur, next, progress };
}

export const totalXp = (log: XpEntry[]) => log.reduce((a, e) => a + e.amount, 0);

export type BadgeId = 'first_step' | 'seven_flame' | 'quran_explorer' | 'together_strong' | 'ramadan_finisher';
export const BADGES: { id: BadgeId; en: string; ar: string; descEn: string; descAr: string; icon: string }[] = [
  { id: 'first_step', en: 'First Step', ar: 'الخطوة الأولى', descEn: 'Complete your first task', descAr: 'أكمل أول مهمة', icon: 'feather' },
  { id: 'seven_flame', en: 'Seven Day Flame', ar: 'شعلة السبعة أيام', descEn: 'Keep a 7-day streak', descAr: 'حافظ على ٧ أيام متتالية', icon: 'zap' },
  { id: 'quran_explorer', en: 'Quran Explorer', ar: 'مستكشف القرآن', descEn: 'Read 10 Juz worth of pages', descAr: 'اقرأ ما يعادل ١٠ أجزاء', icon: 'book-open' },
  { id: 'together_strong', en: 'Together Strong', ar: 'معاً أقوى', descEn: 'Join a group challenge', descAr: 'انضم إلى تحدٍّ جماعي', icon: 'users' },
  { id: 'ramadan_finisher', en: 'Ramadan Finisher', ar: 'خاتم رمضان', descEn: 'Complete every level of a Ramadan', descAr: 'أكمل كل مستويات شهر رمضان', icon: 'award' },
];
