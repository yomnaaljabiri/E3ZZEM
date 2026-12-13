import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { PrayerDay, PrayerKey } from './api';
import type { Settings } from '../types';
import { RAMADAN } from './hijri';

const AR_NAME: Record<string, string> = { Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' };

export const notificationsSupported = Platform.OS !== 'web';

if (notificationsSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

const at = (hhmm: string, offsetMin = 0) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m + offsetMin, 0, 0);
  return d;
};

/** Schedules today's remaining prayer reminders (plus Suhoor and Iftar in Ramadan) from live AlAdhan times. Returns how many were scheduled. */
export async function scheduleDay(day: PrayerDay, s: Settings): Promise<number> {
  if (!notificationsSupported) return 0;
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const ar = s.lang === 'ar';
  const items: { when: Date; title: string; body: string }[] = [];
  if (s.notifications.prayers)
    (['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as PrayerKey[]).forEach((p) =>
      items.push({ when: at(day.timings[p]), title: ar ? `حان وقت صلاة ${AR_NAME[p]}` : `It's time for ${p}`, body: `${s.city} · ${day.timings[p]}` }));
  const ramadan = s.hijri.month === RAMADAN;
  if (ramadan && s.notifications.suhoor) items.push({ when: at(day.timings.Imsak, -30), title: ar ? 'السحور' : 'Suhoor reminder', body: ar ? 'بقي ٣٠ دقيقة على الإمساك' : '30 minutes until Imsak' });
  if (ramadan && s.notifications.iftar) items.push({ when: at(day.timings.Maghrib, -15), title: ar ? 'اقترب الإفطار' : 'Iftar is near', body: ar ? '١٥ دقيقة على المغرب. وقت الدعاء 🤲' : '15 minutes to Maghrib. A good time for du\'a 🤲' });
  let n = 0;
  for (const it of items) {
    if (it.when.getTime() <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: it.title, body: it.body, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: it.when },
    });
    n++;
  }
  return n;
}
