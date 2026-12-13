// Keeps the home-screen habits widget and the app's habit log in step.
//
//  app → widget: whenever habits or today's ticks change (and when the app comes to the
//                foreground), the widget gets today's list. On iOS a second timeline entry at
//                midnight already shows the next day's list, unticked.
//  widget → app: a tap in the widget updates the widget at once (its own props) and records
//                the habit in `changed`.
//                iOS: the app reads the widget's current entry back when it becomes active
//                (or hears the tap while running) and applies the ticks.
//                Android: the app hears the tap while its process is alive and applies it.
//                A tap made while the Android app process is not running cannot be read back
//                (expo-widgets has no read API on Android) and is replaced at the next sync.
//
// expo-widgets is native only and is missing from Expo Go: importing it there crashes the app
// at start. So it is loaded lazily, and only when its native module exists.
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Widget } from 'expo-widgets';
import { useApp, computeCurrentDay } from '../store/useApp';
import { HABITS_WIDGET, type HabitsWidgetProps } from './habitsWidget.types';

let HabitsWidget: Widget<HabitsWidgetProps> | null = null;

type S = ReturnType<typeof useApp.getState>;

function propsFor(s: S, day: number): HabitsWidgetProps {
  const ar = s.settings.lang === 'ar';
  const live = day >= 1 && day <= (s.settings.monthLength || 30);
  return {
    day: live ? day : 0,
    title: live ? (ar ? `عادات اليوم ${day}` : `Day ${day} habits`) : ar ? 'عاداتي' : 'My habits',
    empty: !live ? (ar ? 'افتح E3ZZEM وابدأ الشهر الجديد' : 'Open E3ZZEM to start the new month') : ar ? 'أضف عاداتك من E3ZZEM' : 'Add your habits in E3ZZEM',
    habits: live ? s.habitList.map((h) => ({ id: h.id, name: h.name, done: (s.habitLog[h.id] ?? []).includes(day) })) : [],
    changed: [],
  };
}

function push() {
  if (!HabitsWidget) return;
  const s = useApp.getState();
  if (!s.onboarded) return;
  const day = computeCurrentDay(s.settings);
  const now = propsFor(s, day);
  if (Platform.OS === 'ios' && !s.settings.demoDay && day >= 0 && day < (s.settings.monthLength || 30)) {
    const midnight = new Date();
    midnight.setHours(24, 0, 5, 0);
    const next = propsFor(s, day + 1);
    HabitsWidget.updateTimeline([{ date: new Date(), props: now }, { date: midnight, props: { ...next, habits: next.habits.map((h) => ({ ...h, done: false })) } }]);
  } else {
    HabitsWidget.updateSnapshot(now);
  }
}

/** iOS: apply ticks made in the widget (its current timeline entry) to the app. */
async function pullFromWidget() {
  if (!HabitsWidget || Platform.OS !== 'ios') return;
  try {
    const entries = await HabitsWidget.getTimeline();
    const current = entries.filter((e) => e.date.getTime() <= Date.now()).sort((a, b) => b.date.getTime() - a.date.getTime())[0];
    const p = current?.props;
    if (!p?.changed?.length) return;
    const s = useApp.getState();
    const day = computeCurrentDay(s.settings);
    if (p.day !== day) return; // ticks for another day are stale
    for (const id of p.changed) {
      const want = p.habits.find((h) => h.id === id)?.done;
      const has = (useApp.getState().habitLog[id] ?? []).includes(day);
      if (want !== undefined && want !== has) useApp.getState().toggleHabitDay(id, day);
    }
  } catch (e: any) { console.warn('[widget:pull]', e?.message ?? e); }
}

let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const pushSoon = () => { if (timer) clearTimeout(timer); timer = setTimeout(push, 400); };

/** Call once at app start (root layout). No-op on web. */
export function startHabitsWidgetSync() {
  if (started || Platform.OS === 'web') return;
  started = true;
  if (!requireOptionalNativeModule('ExpoWidgets')) return; // Expo Go: no widgets
  let addUserInteractionListener: typeof import('expo-widgets').addUserInteractionListener;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: native only
    HabitsWidget = require('./HabitsWidget').HabitsWidget;
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: native only
    addUserInteractionListener = require('expo-widgets').addUserInteractionListener;
  } catch (e: any) { console.warn('[widget:load]', e?.message ?? e); return; }
  if (!HabitsWidget) return;
  const sync = async () => { await pullFromWidget(); push(); };
  sync();
  AppState.addEventListener('change', (st) => { if (st === 'active') sync(); });
  addUserInteractionListener((e) => {
    if (e.source !== HABITS_WIDGET) return;
    if (Platform.OS === 'ios') { sync(); return; }
    // Android: the widget flipped this habit; flip it in the app too
    const s = useApp.getState();
    const day = computeCurrentDay(s.settings);
    if (day >= 1 && day <= 30 && s.habitList.some((h) => h.id === e.target)) s.toggleHabitDay(e.target, day);
  });
  useApp.subscribe((s, prev) => {
    if (s.habitList !== prev.habitList || s.habitLog !== prev.habitLog || s.settings.demoDay !== prev.settings.demoDay || s.settings.ramadanStart !== prev.settings.ramadanStart || s.settings.lang !== prev.settings.lang || s.onboarded !== prev.onboarded) pushSoon();
  });
}
