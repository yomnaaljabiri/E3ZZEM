import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  AyahRange, Challenge, DayPlan, DayProgress, Friend, FriendRequest, Goals, Habit, Moment, MonthRecord, Profile, SessionRecord, Settings, XpEntry,
} from '../types';
import { generatePlan, rebalancePlan, totalReadingPages } from '../lib/plan';
import { isNextMonth, MonthInfo, monthFromStart, monthOf, nextMonth } from '../lib/hijri';
import { isLearned } from '../lib/memorize/milestones';
import { buildTasks, dayCompletion, statusFor, EMPTY_TASK } from '../lib/tasks';
import { DEFAULT_XP } from '../lib/gamification';
import { DIRECTORY, SAMPLE_FRIENDS, SAMPLE_REQUESTS, sampleChallenges, sampleMoments, localizeFriend } from '../data/sample';
import * as social from '../lib/social';
import { sync } from '../lib/sync';
import { newVerse, review as srsReview, Stage, VerseMemory } from '../lib/memorize/srs';
import { pageOf } from '../lib/plan';
import { canGift, FreezeGift, ledger, LedgerDay, MAX_FREEZES, monthCarry, NO_CARRY, spendDays, StreakCarry } from '../lib/streak';
import { contactHashes } from '../lib/contacts';

// Saved state lives under the app's new name; saves made under the old name are read once and moved.
const STORE_KEY = 'e3zzem-state-v1';
// Saves from when the app was called Qindeel are moved to the new key on first read.
const OLD_STORE_KEY = 'qindeel-state-v1';
const renamedStorage = {
  getItem: async (name: string) => {
    const v = await AsyncStorage.getItem(name);
    if (v != null || name !== STORE_KEY) return v;
    const old = await AsyncStorage.getItem(OLD_STORE_KEY);
    if (old != null) { await AsyncStorage.setItem(STORE_KEY, old); await AsyncStorage.removeItem(OLD_STORE_KEY); }
    return old;
  },
  setItem: (name: string, value: string) => AsyncStorage.setItem(name, value),
  removeItem: (name: string) => AsyncStorage.removeItem(name),
};

/** Most extra pages + verses that earn bonus XP on one day (the server holds the same cap). */
export const MAX_EXTRA_PER_DAY = 40;

/** Most habits a user can track: six columns still fit a phone-wide table next to the day column. */
export const MAX_HABITS = 6;

const uid = () => Math.random().toString(36).slice(2, 10);
/** RFC 4122 v4 id, so rows created offline keep the same id on the server. */
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (globalThis.crypto?.getRandomValues ? globalThis.crypto.getRandomValues(new Uint8Array(1))[0] : Math.floor(Math.random() * 256)) & 15;
  return (c === 'x' ? r : (r & 3) | 8).toString(16);
});
/** true when actions should also go to Supabase (real account, not sample data) */
const live = () => isSupabaseConfigured && !useApp.getState().demoMode;
const bg = (label: string, p: Promise<unknown>) => p.catch((e) => console.warn(`[social:${label}]`, e?.message ?? e));

export const DEFAULT_GOALS: Goals = {
  reading: { enabled: true, khatmas: 1, startDay: 1 },
  memorization: { enabled: false, surahs: [67, 36], dailyVerses: 3, revisionVerses: 0, days: 30, startDay: 1 },
};

// The journey follows the Hijri calendar: one road map per month, starting with the month we are in.
const THIS_MONTH = monthOf();

const DEFAULT_SETTINGS: Settings = {
  lang: 'en',
  privacy: { showXP: true, showBadges: true, showStreak: true, showJourney: true, momentsDefault: 'all', findByPhone: true },
  calcMethod: 23, // Ministry of Awqaf, Jordan (AlAdhan id 23)
  city: 'Amman',
  country: 'Jordan',
  // day 1 of the current Hijri month (Umm al-Qura); moon sighting may differ, so it is editable in Settings
  ramadanStart: THIS_MONTH.start,
  monthLength: THIS_MONTH.length,
  hijri: { year: THIS_MONTH.year, month: THIS_MONTH.month },
  demoDay: null,
  xp: DEFAULT_XP,
  notifications: { prayers: true, suhoor: true, iftar: true },
  recitation: { provider: 'device', reciter: 'ar.alafasy', playbackRate: 1, showHeard: true },
};

type State = {
  onboarded: boolean;
  demoMode: boolean;
  profile: Profile;
  settings: Settings;
  goals: Goals;
  plan: DayPlan[];
  progress: Record<number, DayProgress>;
  xpLog: XpEntry[];
  friends: Friend[];
  requests: FriendRequest[];
  outgoing: string[]; // usernames
  moments: Moment[];
  challenges: Challenge[];
  closeGroup: string[];
  habitList: Habit[];
  habitLog: Record<string, number[]>;
  memory: Record<string, VerseMemory>;
  sessions: SessionRecord[];
  /** streak freezes sent to / received from friends (the balance itself is derived, see lib/streak) */
  freezeGifts: FreezeGift[];
  /** memorization reviews already done: 'page:<surah>:<page>' / 'surah:<surah>' → study day */
  milestones: Record<string, number>;
  /** finished Hijri months, oldest first */
  history: MonthRecord[];
  /** streak state handed over by the previous month (freezes held, chain, counters) */
  carry: StreakCarry;
  /** first day of this month's journey: the day the user joined (1 from the next month on). Earlier days are not part of it. */
  firstDay: number;

  // derived helpers
  currentDay: () => number;
  /** days in the current month (29 or 30) */
  monthLength: () => number;
  /** the current month has ended: time to set the next month's goals */
  monthOver: () => boolean;
  /** verses memorized before the current month started (taught again only as revision) */
  learnedBefore: () => Set<string>;
  /** absolute day number of the (possibly simulated) date, for spaced repetition */
  studyDay: () => number;

  // actions
  completeOnboarding: (p: { profile: Partial<Profile>; goals: Goals; settings: Partial<Settings>; seedDemo: boolean; friends: string[] }) => void;
  setTaskValue: (day: number, taskId: string, value: number) => void;
  freezeBalance: () => number;
  sendFreeze: (friendId: string) => Promise<{ ok: boolean; message?: string }>;
  markMilestone: (key: string) => void;
  /** Re-plan today and the coming days from what was actually read and memorized (past days stay). */
  rebalance: () => void;
  /** is the day's level complete? */
  levelDone: (day: number) => boolean;
  /** the next page to read beyond the day's portion (null without a reading goal) */
  extraReadingPage: (day: number) => number | null;
  /** the next verses of the memorization goal beyond the day's share, not yet memorized */
  extraMemoKeys: (day: number, n: number) => string[];
  /** count a page / verse done beyond the plan (only after the level is complete): bonus XP */
  addExtra: (day: number, kind: 'reading' | 'memo', unit: number | string) => boolean;
  /** Close the finished month and open the next Hijri month with these goals. */
  startMonth: (goals: Goals) => void;
  updateGoals: (g: Goals) => void;
  searchUsers: (q: string) => Friend[];
  sendRequest: (f: Friend) => void;
  acceptRequest: (id: string) => void;
  acceptLocal: (id: string) => void;
  /** Pull friends, requests, photos and challenges from the server (real accounts only). */
  refreshSocial: () => Promise<void>;
  redeemInvite: (code: string) => Promise<{ ok: boolean; message?: string }>;
  searchUsersRemote: (q: string) => Promise<Friend[]>;
  declineRequest: (id: string) => void;
  removeFriend: (id: string) => void;
  /** people on E3ZZEM whose number is in this phone's contacts (real accounts only) */
  contactSuggestions: () => Promise<{ ok: boolean; friends: Friend[]; reason?: 'demo' | 'permission' | 'unsupported' | 'error' }>;
  addMoment: (m: Pick<Moment, 'uri' | 'caption' | 'prompt' | 'audience' | 'audienceIds'>) => void;
  viewMoment: (id: string) => void;
  reactMoment: (id: string, emoji: string) => void;
  deleteMoment: (id: string) => void;
  purgeExpired: () => void;
  setCloseGroup: (ids: string[]) => void;
  createChallenge: (c: Pick<Challenge, 'name' | 'type' | 'goal' | 'days' | 'members'>) => string;
  toggleChallengeToday: (id: string) => void;
  cheerChallenge: (id: string, text: string) => void;
  leaveChallenge: (id: string) => void;
  updateSettings: (s: Partial<Settings>) => void;
  updateProfile: (p: Partial<Profile>) => void;
  /** false when MAX_HABITS are already tracked */
  addHabit: (name: string, icon: string) => boolean;
  removeHabit: (id: string) => void;
  toggleHabitDay: (id: string, day: number) => void;
  completeReadingPage: (day: number, page: number, r: Omit<SessionRecord, 'id' | 'kind' | 'day' | 'studyDay' | 'at' | 'pages'>) => void;
  recordVerse: (day: number, key: string, r: { independentAccuracy: number; assisted: boolean; stage: Stage; missed: number[] }) => VerseMemory;
  logSession: (s: Omit<SessionRecord, 'id' | 'studyDay' | 'at'>) => void;
  reset: () => void;
  /** Replace local journey with the copy saved on the server (login on a new device). */
  restoreSnapshot: (snap: Record<string, any>) => void;
};

/** Days since 1970-01-01 of the date the app is living in (the simulated day when the demo clock is on). */
export function computeStudyDay(s: Settings): number {
  const start = Math.floor(new Date(s.ramadanStart + 'T00:00:00Z').getTime() / 86400e3);
  if (s.demoDay) return start + s.demoDay - 1;
  const now = new Date();
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400e3);
}

export function computeCurrentDay(s: Settings): number {
  if (s.demoDay) return s.demoDay;
  const start = new Date(s.ramadanStart + 'T00:00:00');
  const diff = Math.floor((Date.now() - start.getTime()) / 86400e3) + 1;
  if (diff < 1) return 0; // before the month starts
  return Math.min(diff, (s.monthLength || 30) + 1); // length + 1 = the month is over
}

/** The month that follows the current one, or (after a break of a month or more) the month we are in now. */
export function journeyNextMonth(st: Settings): MonthInfo {
  const after = nextMonth({ key: '', year: st.hijri.year, month: st.hijri.month, start: st.ramadanStart, length: st.monthLength || 30 });
  if (st.demoDay) return after; // the demo clock moves to the next month, whatever today is
  const now = monthOf();
  return now.start > after.start ? now : after;
}

/** keys of verses memorized before study day `before` */
function learnedKeys(memory: Record<string, VerseMemory>, before: number): Set<string> {
  return new Set(Object.values(memory).filter((m) => isLearned(m) && m.history.some((h) => h.day < before && h.grade >= 3)).map((m) => m.key));
}

const initial = () => ({
  onboarded: false,
  demoMode: true,
  profile: { id: 'me', name: '', username: '', city: '', inviteCode: 'E3Z-' + uid().slice(0, 5).toUpperCase() } as Profile,
  settings: DEFAULT_SETTINGS,
  goals: DEFAULT_GOALS,
  plan: generatePlan(DEFAULT_GOALS, { days: THIS_MONTH.length }),
  progress: {} as Record<number, DayProgress>,
  xpLog: [] as XpEntry[],
  friends: [] as Friend[],
  requests: [] as FriendRequest[],
  outgoing: [] as string[],
  moments: [] as Moment[],
  challenges: [] as Challenge[],
  closeGroup: [] as string[],
  habitList: [] as Habit[],
  habitLog: {} as Record<string, number[]>,
  memory: {} as Record<string, VerseMemory>,
  sessions: [] as SessionRecord[],
  freezeGifts: [] as FreezeGift[],
  milestones: {} as Record<string, number>,
  history: [] as MonthRecord[],
  carry: NO_CARRY as StreakCarry,
  firstDay: 1,
});

/** complete / rest / frozen / open for each day of the month */
function ledgerDaysOf(state: Pick<State, 'plan' | 'goals' | 'settings' | 'progress' | 'firstDay'>): LedgerDay[] {
  return Array.from({ length: state.settings.monthLength || 30 }, (_, i) => {
    // days before the user joined are not part of the journey: they neither add to nor break the streak
    if (i + 1 < (state.firstDay || 1)) return 'rest';
    const p = state.progress[i + 1];
    const tasks = buildTasks(state.plan[i], state.goals, 'en');
    if (dayCompletion(tasks, p).complete) return 'complete';
    if (p?.rest) return 'rest';
    if (p?.frozen) return 'frozen';
    return 'open';
  });
}
/** is verse "s:a" inside one of the ranges? */
function inRanges(ranges: AyahRange[], key: string) {
  const [su, ay] = key.split(':').map(Number);
  return ranges.some((r) => r.surah === su && ay >= r.from && ay <= r.to);
}

/** day on which each freeze was spent, for the ledger */
const spendsOf = (progress: Record<number, DayProgress>) =>
  spendDays(Object.entries(progress).filter(([, p]) => p?.frozen).map(([d, p]) => ({ day: Number(d), on: p.frozenOn })));

/** Recompute XP ledger entries that depend on overall progress (idempotent, no double rewards). */
function reconcileXp(state: State, xpLog: XpEntry[], progress: Record<number, DayProgress>): XpEntry[] {
  const cfg = state.settings.xp;
  // streak milestones: award once per 7 consecutive kept days (same ledger as the streak, automatic freezes included)
  const best = ledger(ledgerDaysOf({ ...state, progress }), state.currentDay(), state.freezeGifts, spendsOf(progress), state.carry).best;
  const filtered = xpLog.filter((e) => !e.key.startsWith('streak7:'));
  for (let m = 7; m <= best; m += 7)
    filtered.push(xpLog.find((e) => e.key === `streak7:${m}`) ?? { key: `streak7:${m}`, amount: cfg.streak7, reason: `${m}-day consistency`, at: Date.now() });
  return filtered;
}

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),

      currentDay: () => computeCurrentDay(get().settings),
      monthLength: () => get().settings.monthLength || 30,
      monthOver: () => computeCurrentDay(get().settings) > (get().settings.monthLength || 30),
      learnedBefore: () => learnedKeys(get().memory, Math.floor(new Date(get().settings.ramadanStart + 'T00:00:00Z').getTime() / 86400e3)),
      studyDay: () => computeStudyDay(get().settings),

      completeOnboarding: ({ profile, goals, settings, seedDemo, friends }) => {
        const s = get();
        const mergedSettings = { ...s.settings, ...settings };
        // A new account starts its journey today: today is its first level (keeping its day number),
        // earlier days are not part of it, and the streak starts at 0 with two freezes in hand.
        // The demo (sample progress) keeps a history from day 1.
        const len = mergedSettings.monthLength || 30;
        const firstDay = seedDemo ? 1 : Math.max(1, Math.min(len, computeCurrentDay(mergedSettings)));
        goals = {
          ...goals,
          reading: { ...goals.reading, startDay: Math.max(firstDay, goals.reading.startDay ?? 1) },
          memorization: { ...goals.memorization, startDay: Math.max(firstDay, goals.memorization.startDay ?? 1) },
        };
        const plan = generatePlan(goals, { days: mergedSettings.monthLength });
        let progress: Record<number, DayProgress> = {};
        let xpLog: XpEntry[] = [];
        if (seedDemo) {
          mergedSettings.demoDay = 12;
          const now = Date.now();
          for (let d = 1; d <= 11; d++) {
            if (d === 6) continue; // a missed day: the automatic freeze covers it
            const map: DayProgress['tasks'] = {};
            for (const t of buildTasks(plan[d - 1], goals, 'en')) {
              map[t.id] = { status: 'completed', value: t.target, updatedAt: now };
              xpLog.push({ key: `task:${d}:${t.id}`, amount: xpForTask(t.kind, mergedSettings), reason: t.title, at: now });
            }
            progress[d] = { tasks: map };
          }
          const t12 = buildTasks(plan[11], goals, 'en').find((t) => t.id === 'reading');
          if (t12) progress[12] = { tasks: { reading: { status: 'in_progress', value: Math.ceil(t12.target / 2), updatedAt: now } } };
        }
        const pickedFriends = SAMPLE_FRIENDS.filter((f) => friends.includes(f.id));
        set({
          onboarded: true,
          // sample data is never synced to a real account
          demoMode: seedDemo || !isSupabaseConfigured,
          profile: { ...s.profile, ...profile },
          goals,
          plan,
          firstDay,
          carry: seedDemo ? s.carry : { ...NO_CARRY, balance: MAX_FREEZES },
          settings: mergedSettings,
          progress,
          xpLog,
          friends: (seedDemo ? SAMPLE_FRIENDS : pickedFriends).map((f) => localizeFriend(f, mergedSettings.lang)),
          requests: seedDemo ? SAMPLE_REQUESTS.map((r) => ({ ...r, from: localizeFriend(r.from, mergedSettings.lang) })) : [],
          moments: seedDemo ? sampleMoments(Date.now(), mergedSettings.lang) : [],
          challenges: seedDemo ? sampleChallenges(12, mergedSettings.lang) : [],
          closeGroup: seedDemo ? ['f1', 'f3', 'f5'] : [],
          habitList: seedDemo ? [
            { id: 'h1', name: mergedSettings.lang === 'ar' ? 'أذكار الصباح والمساء' : 'Morning & evening adhkar', icon: 'sunrise', createdAt: Date.now() },
            { id: 'h2', name: mergedSettings.lang === 'ar' ? 'قيام الليل' : 'Night prayer', icon: 'moon', createdAt: Date.now() },
            { id: 'h3', name: mergedSettings.lang === 'ar' ? 'صدقة يومية' : 'Daily charity', icon: 'gift', createdAt: Date.now() },
          ] : [],
          habitLog: seedDemo ? { h1: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11], h2: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11], h3: [2, 4, 5, 8, 9, 11] } : {},
        });
        const st = get();
        set({ xpLog: reconcileXp(st, st.xpLog, st.progress) });
        sync.pushProfile(get());
        sync.pushPhone(get().profile.phone, get().settings.privacy.findByPhone);
      },

      setTaskValue: (day, taskId, value) => {
        const s = get();
        if (day > s.currentDay()) return; // future days are locked: no fake completions
        const tasks = buildTasks(s.plan[day - 1], s.goals, s.settings.lang);
        const def = tasks.find((t) => t.id === taskId);
        if (!def) return;
        const v = Math.max(0, Math.min(value, def.target));
        const status = statusFor(v, def.target);
        const dayP = s.progress[day] ?? { tasks: {} };
        const progress = { ...s.progress, [day]: { ...dayP, tasks: { ...dayP.tasks, [taskId]: { status, value: v, updatedAt: Date.now() } } } };
        const key = `task:${day}:${taskId}`;
        let xpLog = s.xpLog.filter((e) => e.key !== key);
        if (status === 'completed') {
          xpLog.push(s.xpLog.find((e) => e.key === key) ?? { key, amount: xpForTask(def.kind, s.settings), reason: def.title, at: Date.now() });
        }
        xpLog = reconcileXp(s, xpLog, progress);
        set({ progress, xpLog });
        sync.pushTask(s.settings.ramadanStart, day, taskId, progress[day].tasks[taskId]);
      },

      freezeBalance: () => { const s = get(); return ledger(ledgerDaysOf(s), s.currentDay(), s.freezeGifts, spendsOf(s.progress), s.carry).balance; },
      sendFreeze: async (friendId) => {
        const s = get();
        const today = s.currentDay();
        if (!canGift(ledgerDaysOf(s), today, s.freezeGifts, spendsOf(s.progress), s.carry)) return { ok: false, message: 'none' };
        if (live()) {
          try { await social.sendStreakFreeze(friendId); }
          catch (e: any) { const m = String(e?.message ?? e); return { ok: false, message: /full/.test(m) ? 'full' : m }; }
        }
        set((st) => ({ freezeGifts: [...st.freezeGifts, { id: uuid(), dir: 'out', friendId, day: Math.max(1, Math.min(st.monthLength(), today)), at: Date.now() }] }));
        if (live()) get().refreshSocial();
        return { ok: true };
      },
      markMilestone: (key) => set((s) => ({ milestones: { ...s.milestones, [key]: s.studyDay() } })),

      rebalance: () => {
        const s = get();
        const today = s.currentDay();
        const len = s.monthLength();
        if (today < 1 || today > len) return;
        const read = (d: number) => (s.progress[d]?.tasks.reading?.value ?? 0) + (s.progress[d]?.extra?.reading?.length ?? 0);
        let readBefore = 0;
        for (let d = 1; d < today; d++) readBefore += read(d);
        // memorized = recited with most words hidden (stage ≥ 3) and graded ≥ 3, the same rule as the task
        const sd = s.studyDay();
        const learnedBefore = new Set<string>();
        const learnedToday = new Set<string>();
        for (const m of Object.values(s.memory)) {
          const ok = m.history.filter((h) => h.stage >= 3 && h.grade >= 3);
          if (ok.some((h) => h.day < sd)) learnedBefore.add(m.key);
          else if (ok.some((h) => h.day === sd)) learnedToday.add(m.key);
        }
        const plan = rebalancePlan({ plan: s.plan, goals: s.goals, today, days: len, readBefore, readToday: read(today), learnedBefore, learnedToday });
        if (JSON.stringify(plan) === JSON.stringify(s.plan)) return;
        set({ plan });
        sync.pushPlan(get());
      },
      levelDone: (day) => {
        const s = get();
        return dayCompletion(buildTasks(s.plan[day - 1], s.goals, 'en'), s.progress[day]).complete;
      },
      extraReadingPage: (day) => {
        const s = get();
        const plan = s.plan[day - 1];
        if (!plan || !s.goals.reading.enabled) return null;
        const done = s.progress[day]?.extra?.reading?.length ?? 0;
        return pageOf(plan.readingStart + plan.readingPages + done);
      },
      extraMemoKeys: (day, n) => {
        const s = get();
        if (!s.goals.memorization.enabled) return [];
        const done = new Set(s.progress[day]?.extra?.memo ?? []);
        // the goal's next verses: those planned for the coming days, in order
        const ahead = s.plan.filter((d) => d.day > day).flatMap((d) => d.memorization.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.surah}:${r.from + i}`)));
        return ahead.filter((k) => !done.has(k) && !isLearned(s.memory[k])).slice(0, n);
      },
      addExtra: (day, kind, unit) => {
        const s = get();
        if (day < 1 || day > s.currentDay() || day > s.monthLength() || !s.levelDone(day)) return false;
        const dayP = s.progress[day] ?? { tasks: {} };
        const ex = dayP.extra ?? {};
        const list = (kind === 'reading' ? ex.reading ?? [] : ex.memo ?? []) as (number | string)[];
        if (list.includes(unit) || (ex.reading?.length ?? 0) + (ex.memo?.length ?? 0) >= MAX_EXTRA_PER_DAY) return false;
        const extra = kind === 'reading' ? { ...ex, reading: [...(ex.reading ?? []), unit as number] } : { ...ex, memo: [...(ex.memo ?? []), unit as string] };
        const key = `extra:${day}:${kind}:${unit}`;
        set({
          progress: { ...s.progress, [day]: { ...dayP, extra } },
          xpLog: [...s.xpLog, { key, amount: s.settings.xp.extra ?? 5, reason: kind === 'reading' ? 'extra page' : 'extra verse', at: Date.now() }],
        });
        // the server grants the same XP from this row, and only for a completed level
        sync.pushTask(s.settings.ramadanStart, day, `extra:${kind}:${unit}`, { status: 'completed', value: 1, updatedAt: Date.now() });
        return true;
      },

      startMonth: (incoming) => {
        const s = get();
        const len = s.monthLength();
        const prev = { key: '', year: s.settings.hijri.year, month: s.settings.hijri.month, start: s.settings.ramadanStart, length: len };
        const demo = !!s.settings.demoDay;
        const target = journeyNextMonth(s.settings);
        const days = ledgerDaysOf(s);
        const carry = monthCarry(days, s.freezeGifts, spendsOf(s.progress), s.carry, isNextMonth(prev, target));
        const record: MonthRecord = {
          year: prev.year, month: prev.month, start: prev.start, length: len, goals: s.goals,
          levelsDone: days.filter((d) => d === 'complete').length,
          pagesRead: Object.values(s.progress).reduce((a, p) => a + (p?.tasks.reading?.value ?? 0), 0),
          versesMemorized: Object.values(s.progress).reduce((a, p) => a + (p?.tasks.memo?.value ?? 0), 0),
          habits: s.habitList.map((h) => ({ name: h.name, days: (s.habitLog[h.id] ?? []).length })),
          bestStreak: carry.best,
        };
        // day-numbered XP keys would clash with the new month's days: file them under the old month
        const xpLog = s.xpLog.map((e) => (/^(task|habit|extra):/.test(e.key) ? { ...e, key: `${prev.start}|${e.key}` } : e));
        const goals: Goals = {
          ...incoming,
          reading: { ...incoming.reading, startDay: 1 },
          memorization: { ...incoming.memorization, startDay: 1, days: target.length },
        };
        const startDay = Math.floor(new Date(target.start + 'T00:00:00Z').getTime() / 86400e3);
        const plan = generatePlan(goals, { days: target.length, learned: learnedKeys(s.memory, startDay) });
        const startMs = new Date(target.start + 'T00:00:00').getTime();
        set({
          history: [...s.history, record].slice(-36),
          carry, goals, plan, xpLog, firstDay: 1,
          progress: {}, habitLog: {}, freezeGifts: [],
          challenges: s.challenges.filter((c) => c.createdAt >= startMs),
          settings: { ...s.settings, ramadanStart: target.start, monthLength: target.length, hijri: { year: target.year, month: target.month }, demoDay: demo ? 1 : null },
        });
        sync.pushPlan(get());
      },

      updateGoals: (incoming) => {
        const s = get();
        const day = Math.max(1, Math.min(s.monthLength(), s.currentDay()));
        // A goal switched on mid-month starts today, so past days stay as they were.
        const goals: Goals = {
          ...incoming,
          reading: { ...incoming.reading, startDay: incoming.reading.enabled && !s.goals.reading.enabled ? day : incoming.reading.startDay },
          memorization: { ...incoming.memorization, startDay: incoming.memorization.enabled && !s.goals.memorization.enabled ? day : incoming.memorization.startDay },
        };
        let plan = generatePlan(goals, { days: s.monthLength(), learned: s.learnedBefore() });
        // keep the user's own per-day page edits when the reading goal itself didn't change
        if (JSON.stringify(goals.reading) === JSON.stringify(s.goals.reading))
          plan = plan.map((d, i) => ({ ...d, readingPages: s.plan[i]?.readingPages ?? d.readingPages, readingStart: s.plan[i]?.readingStart ?? d.readingStart }));
        set({ goals, plan });
        get().rebalance();
        const st = get();
        set({ xpLog: reconcileXp(st, st.xpLog, st.progress) });
        sync.pushPlan(get());
      },

      searchUsers: (q) => {
        const s = get();
        const query = q.trim().toLowerCase().replace(/^@/, '');
        if (!query) return [];
        const known = new Set(s.friends.map((f) => f.id));
        return [...DIRECTORY, ...SAMPLE_FRIENDS]
          .filter((f) => !known.has(f.id))
          .map((f) => localizeFriend(f, s.settings.lang))
          .filter((f) => f.username.includes(query) || f.name.toLowerCase().includes(query));
      },
      sendRequest: (f) => { set((s) => ({ outgoing: Array.from(new Set([...s.outgoing, f.username])) })); if (live()) bg('request', social.sendFriendRequest(f.id).then(() => get().refreshSocial())); },
      acceptRequest: (id) => { if (live()) bg('accept', social.acceptFriendRequest(id).then(() => get().refreshSocial())); get().acceptLocal(id); },
      acceptLocal: (id) => set((s) => {
        const r = s.requests.find((x) => x.id === id);
        return r ? { friends: [...s.friends, r.from], requests: s.requests.filter((x) => x.id !== id) } : {};
      }),
      declineRequest: (id) => { set((s) => ({ requests: s.requests.filter((x) => x.id !== id) })); if (live()) bg('decline', social.declineFriendRequest(id)); },
      removeFriend: (id) => { set((s) => ({ friends: s.friends.filter((f) => f.id !== id), closeGroup: s.closeGroup.filter((x) => x !== id) })); if (live()) bg('unfriend', social.removeFriend(id)); },
      contactSuggestions: async () => {
        if (!live()) return { ok: false, friends: [], reason: 'demo' };
        const r = await contactHashes(get().profile.phone);
        if (!r.ok) return { ok: false, friends: [], reason: r.reason };
        try {
          const known = new Set(get().friends.map((f) => f.id));
          return { ok: true, friends: (await social.matchContacts(r.hashes)).filter((f) => !known.has(f.id)) };
        } catch { return { ok: false, friends: [], reason: 'error' }; }
      },

      addMoment: (m) => {
        const now = Date.now();
        const moment: Moment = { ...m, id: uuid(), authorId: 'me', createdAt: now, expiresAt: now + 24 * 3600e3, viewed: true, reactions: [] };
        set((s) => ({ moments: [moment, ...s.moments] }));
        sync.pushMoment(moment);
      },
      viewMoment: (id) => { set((s) => ({ moments: s.moments.map((m) => (m.id === id ? { ...m, viewed: true } : m)) })); if (live()) bg('view', social.markViewed(id)); },
      reactMoment: (id, emoji) => {
        set((s) => ({ moments: s.moments.map((m) => (m.id === id ? { ...m, reactions: [...m.reactions.filter((r) => r.by !== 'me'), { by: 'me', emoji }] } : m)) }));
        if (live()) bg('react', social.react(id, emoji));
      },
      deleteMoment: (id) => { set((s) => ({ moments: s.moments.filter((m) => m.id !== id) })); sync.deleteMoment(id); },
      // Real deletion (not just hiding): expired moments are removed from storage.
      // The server does the same with a pg_cron job + storage cleanup (see supabase/migrations).
      purgeExpired: () => set((s) => ({ moments: s.moments.filter((m) => m.expiresAt > Date.now()) })),
      setCloseGroup: (ids) => { set({ closeGroup: ids }); if (live()) bg('close', social.setCloseFriends(ids)); },

      createChallenge: (c) => {
        const id = uuid();
        const s = get();
        const day = Math.max(1, s.currentDay());
        // the server row gets the same id, so this screen still finds it after the next refresh
        if (live()) bg('challenge', social.createChallenge({ ...c, id, startDay: day }).then(() => get().refreshSocial()));
        const ch: Challenge = { ...c, id, startDay: day, completions: Object.fromEntries(c.members.map((m) => [m, []])), cheers: [], createdAt: Date.now() };
        set({ challenges: [ch, ...s.challenges] });
        return id;
      },
      toggleChallengeToday: (id) => {
        const s = get();
        const day = s.currentDay();
        if (day < 1) return;
        let xpLog = s.xpLog;
        const challenges = s.challenges.map((c) => {
          if (c.id !== id) return c;
          const mine = c.completions.me ?? [];
          const has = mine.includes(day);
          const next = has ? mine.filter((d) => d !== day) : [...mine, day];
          const key = `challenge:${c.id}`;
          xpLog = xpLog.filter((e) => e.key !== key);
          if (next.length >= c.days) xpLog = [...xpLog, { key, amount: s.settings.xp.challenge, reason: c.name, at: Date.now() }];
          return { ...c, completions: { ...c.completions, me: next } };
        });
        set({ challenges, xpLog });
        if (live()) {
          const on = (challenges.find((c) => c.id === id)?.completions.me ?? []).includes(day);
          bg('checkin', social.setCheckin(id, day, on));
        }
      },
      cheerChallenge: (id, text) => {
        set((s) => ({ challenges: s.challenges.map((c) => (c.id === id ? { ...c, cheers: [{ by: 'me', text, at: Date.now() }, ...c.cheers] } : c)) }));
        if (live()) bg('message', social.postChallengeMessage(id, text));
      },
      leaveChallenge: (id) => { set((s) => ({ challenges: s.challenges.filter((c) => c.id !== id) })); if (live()) bg('leave', social.leaveChallenge(id)); },

      updateSettings: (p) => {
        const s = get();
        const settings = { ...s.settings, ...p, privacy: { ...s.settings.privacy, ...(p.privacy ?? {}) }, xp: { ...s.settings.xp, ...(p.xp ?? {}) }, recitation: { ...s.settings.recitation, ...(p.recitation ?? {}) } };
        set({ settings });
        sync.pushSettings(settings);
        if (p.privacy && 'findByPhone' in p.privacy) sync.pushPhone(get().profile.phone, settings.privacy.findByPhone);
        // the month start (moon sighting) decides the server's day numbers
        if (p.ramadanStart || p.monthLength) sync.pushPlan(get());
        if ('demoDay' in p || p.ramadanStart) get().rebalance();
      },
      updateProfile: (p) => {
        set((s) => ({ profile: { ...s.profile, ...p } }));
        sync.pushProfile(get());
        if ('phone' in p) sync.pushPhone(get().profile.phone, get().settings.privacy.findByPhone);
      },
      addHabit: (name, icon) => {
        if (get().habitList.length >= MAX_HABITS) return false;
        set((s) => ({ habitList: [...s.habitList, { id: uid(), name, icon, createdAt: Date.now() }] }));
        return true;
      },
      removeHabit: (id) => set((s) => {
        const { [id]: _drop, ...habitLog } = s.habitLog;
        return { habitList: s.habitList.filter((h) => h.id !== id), habitLog, xpLog: s.xpLog.filter((e) => !e.key.startsWith(`habit:${id}:`)) };
      }),
      completeReadingPage: (day, page, r) => {
        const s = get();
        if (day > s.currentDay()) return;
        const plan = s.plan[day - 1];
        const cur = s.progress[day]?.tasks.reading?.value ?? 0;
        // a page counts toward today's portion only if it is the next page of that portion
        const expected = plan ? pageOf(plan.readingStart + cur) : -1;
        if (plan && cur < plan.readingPages && page === expected) s.setTaskValue(day, 'reading', cur + 1);
        // beyond the portion, once the level is complete: an extra page for bonus XP
        else if (page === s.extraReadingPage(day)) s.addExtra(day, 'reading', page);
        get().rebalance();
        get().logSession({ ...r, kind: 'reading', day, pages: [page] });
      },
      recordVerse: (day, key, r) => {
        const s = get();
        const today = s.studyDay();
        const before = s.memory[key] ?? newVerse(key, today);
        const after = srsReview(before, today, r);
        const memory = { ...s.memory, [key]: after };
        set({ memory });
        // today's memorization task: a verse counts once it was recited with most words hidden (stage ≥ 3) and graded ≥ 3
        const plan = get().plan[day - 1];
        if (plan && day <= get().currentDay()) {
          // the same rule for new verses (memo) and for the day's revision chunk
          for (const [task, ranges] of [['memo', plan.memorization], ['revision', plan.revision]] as const) {
            const keys = ranges.flatMap((rg) => Array.from({ length: rg.to - rg.from + 1 }, (_, i) => `${rg.surah}:${rg.from + i}`));
            if (!keys.includes(key)) continue;
            const passed = keys.filter((k) => memory[k]?.history.some((h) => h.day === today && h.stage >= 3 && h.grade >= 3)).length;
            const prev = get().progress[day]?.tasks[task]?.value ?? 0;
            if (passed > prev) get().setTaskValue(day, task, passed);
          }
          // a next verse of the goal, learned after the level is complete: bonus XP
          const learnedToday = after.history.some((h) => h.day === today && h.stage >= 3 && h.grade >= 3);
          const inToday = inRanges([...plan.memorization, ...plan.revision], key);
          const ahead = get().plan.some((d) => d.day > day && inRanges(d.memorization, key));
          if (learnedToday && !inToday && ahead) get().addExtra(day, 'memo', key);
        }
        get().rebalance();
        return after;
      },
      logSession: (rec) => set((s) => ({ sessions: [{ ...rec, id: uid(), studyDay: s.studyDay(), at: Date.now() }, ...s.sessions].slice(0, 300) })),
      toggleHabitDay: (id, day) => {
        const s = get();
        if (day < 1 || day > s.currentDay()) return; // future days stay locked
        const days = s.habitLog[id] ?? [];
        const on = days.includes(day);
        const key = `habit:${id}:${day}`;
        set({
          habitLog: { ...s.habitLog, [id]: on ? days.filter((d) => d !== day) : [...days, day] },
          xpLog: on ? s.xpLog.filter((e) => e.key !== key) : [...s.xpLog, { key, amount: s.settings.xp.habit, reason: s.habitList.find((h) => h.id === id)?.name ?? 'habit', at: Date.now() }],
        });
      },
      reset: () => set({ ...initial() }),
      refreshSocial: async () => {
        if (!live()) return;
        try {
          const r = await social.loadSocial();
          // challenges and gifts are numbered by day of the month: only this month's count
          const since = new Date(get().settings.ramadanStart + 'T00:00:00').getTime();
          set((s) => ({ friends: r.friends, requests: r.requests, closeGroup: r.closeGroup,
            challenges: r.challenges.filter((c) => c.createdAt >= since), freezeGifts: r.freezeGifts.filter((g) => g.at >= since),
            // keep local photos that have not reached the server yet
            moments: [...r.moments, ...s.moments.filter((m) => m.authorId === 'me' && !r.moments.some((x) => x.id === m.id) && m.expiresAt > Date.now())],
            profile: r.inviteCode ? { ...s.profile, inviteCode: r.inviteCode } : s.profile }));
        } catch (e: any) { console.warn('[social:refresh]', e?.message ?? e); }
      },
      redeemInvite: async (code) => {
        if (!live()) return { ok: false, message: 'demo' };
        try { await social.redeemInvite(code); await get().refreshSocial(); return { ok: true }; }
        catch (e: any) { return { ok: false, message: String(e?.message ?? e) }; }
      },
      searchUsersRemote: async (q) => {
        if (!live() || q.trim().length < 3) return get().searchUsers(q);
        try { const known = new Set(get().friends.map((f) => f.id)); return (await social.findUsers(q)).filter((f) => !known.has(f.id)); }
        catch { return []; }
      },
      restoreSnapshot: (snap) => {
        const keys = ['goals', 'plan', 'progress', 'habitList', 'habitLog', 'memory', 'sessions', 'milestones', 'history', 'carry', 'firstDay'] as const;
        const patch: Record<string, any> = {};
        for (const k of keys) if (snap[k] != null) patch[k] = snap[k];
        if (snap.settings) patch.settings = cleanSettings({ ...get().settings, ...snap.settings });
        if (snap.profile) patch.profile = { ...get().profile, ...snap.profile };
        set({ ...patch, onboarded: true, demoMode: false });
      },
    }),
    {
      name: STORE_KEY,
      version: 7,
      // older saved states get the new keys with safe defaults (progress is kept)
      migrate: (persisted: any) => {
        // v6: personal goals, notes, cheers, tafsir and the settings habit switches are gone
        const { personalGoals: _g, notes: _n, cheersSent: _c, lastPromptDay: _l, ...rest } = persisted ?? {};
        return {
        ...rest,
        goals: rest.goals ? { reading: rest.goals.reading, memorization: rest.goals.memorization } : DEFAULT_GOALS,
        // v4: the journey is every Hijri month, not only Ramadan; v5: XP for extra pages/verses (settings.xp.extra)
        history: persisted?.history ?? [],
        carry: persisted?.carry ?? NO_CARRY,
        // v7: the journey can start on the day the user joined
        firstDay: persisted?.firstDay ?? 1,
        memory: persisted?.memory ?? {},
        sessions: persisted?.sessions ?? [],
        habitList: persisted?.habitList ?? [],
        habitLog: persisted?.habitLog ?? {},
        // v3: freezes are a ledger (earned / gifted / spent), no longer a stored counter
        freezeGifts: persisted?.freezeGifts ?? [],
        milestones: persisted?.milestones ?? {},
        settings: migrateMonth(cleanSettings(persisted?.settings ?? {})),
        };
      },
      storage: createJSONStorage(() => renamedStorage),
      partialize: (s) => {
        const { currentDay, ...rest } = s as any;
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as any;
      },
    },
  ),
);

/**
 * Saves from the Ramadan-only version have no Hijri month. A start date still in the future (the
 * old default was 1 Ramadan 1448) moves to the month we are in; otherwise that date's month is used.
 */
function migrateMonth(st: Settings): Settings {
  if (st.hijri?.year && st.monthLength) return st;
  const today = new Date();
  const m = new Date(st.ramadanStart + 'T00:00:00') > today ? monthOf(today) : monthFromStart(st.ramadanStart);
  return { ...st, ramadanStart: m.start, monthLength: m.length, hijri: { year: m.year, month: m.month } };
}

/** Saved or restored settings with today's shape: defaults for new keys, removed keys dropped. */
function cleanSettings(st: any): Settings {
  const { theme: _t, habits: _h, streakFreezes: _f, ...rest } = st ?? {};
  const { friends: _fr, ...notifications } = { ...DEFAULT_SETTINGS.notifications, ...(rest.notifications ?? {}) };
  const recitation = { ...DEFAULT_SETTINGS.recitation, ...(rest.recitation ?? {}) };
  if (recitation.provider !== 'remote') recitation.provider = 'device'; // the demo simulator is gone
  const { tafsir: _x, goal: _y, ...xp } = { ...DEFAULT_SETTINGS.xp, ...(rest.xp ?? {}) };
  return { ...DEFAULT_SETTINGS, ...rest, notifications, recitation, xp, privacy: { ...DEFAULT_SETTINGS.privacy, ...(rest.privacy ?? {}) } };
}

/** XP for completing a task of this kind (revision earns half of memorization). */
function xpForTask(kind: string, st: Settings): number {
  return kind === 'reading' ? st.xp.reading : kind === 'memorization' ? st.xp.memorization : Math.round(st.xp.memorization / 2);
}

// Push the journey to the server shortly after it changes (no-op in demo mode).
import { pushSnapshotSoon } from '../lib/sync';
import { isSupabaseConfigured } from '../lib/supabase';
if (isSupabaseConfigured) {
  const snap = () => {
    const s = useApp.getState();
    const { demoDay, ...settings } = s.settings as any; // simulated day stays on the device
    return { goals: s.goals, plan: s.plan, progress: s.progress, habitList: s.habitList, habitLog: s.habitLog, memory: s.memory, milestones: s.milestones,
      sessions: s.sessions.slice(-200), settings, history: s.history, carry: s.carry, firstDay: s.firstDay, profile: { name: s.profile.name, username: s.profile.username, city: s.profile.city, phone: s.profile.phone } };
  };
  useApp.subscribe((s, prev) => {
    if (!s.onboarded || s.demoMode) return;
    if (s.progress !== prev.progress || s.memory !== prev.memory || s.habitLog !== prev.habitLog || s.goals !== prev.goals || s.habitList !== prev.habitList || s.settings !== prev.settings || s.milestones !== prev.milestones || s.history !== prev.history)
      pushSnapshotSoon(snap);
  });
}
