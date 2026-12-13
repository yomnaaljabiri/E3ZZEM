export type Lang = 'en' | 'ar';
export type TaskStatus = 'not_started' | 'in_progress' | 'completed';
export type TaskKind = 'reading' | 'memorization' | 'revision';

export type ReadingGoal = { enabled: boolean; khatmas: number; customPages?: number; startDay: number };
export type MemorizationGoal = {
  enabled: boolean;
  scope?: 'surahs' | 'juz' | 'all';
  juz?: number[];
  surahs: number[];
  dailyVerses: number;
  revisionVerses: number;
  days: number; // completion period
  startDay: number; // day of the month the goal was added
};

export type Goals = { reading: ReadingGoal; memorization: MemorizationGoal };

export type AyahRange = { surah: number; from: number; to: number };

export type DayPlan = {
  day: number;
  readingPages: number; // target pages for this day (customisable)
  readingStart: number; // global page index (1-based, can exceed 604 for multiple khatmas)
  memorization: AyahRange[];
  revision: AyahRange[];
};

export type TaskState = { status: TaskStatus; value: number; updatedAt: number };

export type DayProgress = {
  tasks: Record<string, TaskState>;
  /** rest day (older saves only; the streak ledger still honours it) */
  rest?: boolean;
  frozen?: boolean; // streak freeze used
  frozenOn?: number; // day the freeze was spent (often the day after the missed one)
  /** done beyond the plan, after the level was complete: pages read, verse keys memorized */
  extra?: { reading?: number[]; memo?: string[] };
};

export type XpEntry = { key: string; amount: number; reason: string; at: number };

export type Friend = {
  id: string;
  name: string;
  username: string;
  city: string;
  hue: number; // avatar color
  streak: number;
  day: number; // days completed
  xp: number;
  shareActivity: boolean;
};

export type Moment = {
  id: string;
  authorId: string; // 'me' or friend id
  uri?: string; // real photo uri (user's own)
  scene?: number; // illustrated placeholder for sample friends
  caption: string;
  prompt?: string;
  createdAt: number;
  expiresAt: number;
  audience: 'all' | 'group' | 'selected';
  audienceIds: string[];
  viewed: boolean;
  reactions: { by: string; emoji: string }[];
};

export type ChallengeType = 'juz_daily' | 'memorize_5' | 'kahf' | 'tafsir_daily' | 'adhkar' | 'custom';
export type Challenge = {
  id: string;
  name: string;
  type: ChallengeType;
  goal: string;
  days: number;
  startDay: number;
  members: string[]; // includes 'me'
  // memberId -> list of days completed
  completions: Record<string, number[]>;
  cheers: { by: string; text: string; at: number }[];
  createdAt: number;
};

export type FriendRequest = { id: string; from: Friend; at: number };

export type Privacy = {
  showXP: boolean;
  showBadges: boolean;
  showStreak: boolean;
  showJourney: boolean;
  momentsDefault: 'all' | 'group';
  /** friends who have my number in their contacts can find me */
  findByPhone: boolean;
};

export type RecitationSettings = {
  provider: 'device' | 'remote';
  reciter: string; // alquran.cloud audio edition id
  playbackRate: number;
  showHeard: boolean; // show the live transcript under the text
};

export type SessionRecord = {
  id: string;
  kind: 'reading' | 'memorization' | 'review';
  day: number; // Ramadan day it counted for
  studyDay: number;
  at: number;
  durationMs: number;
  words: number;
  correct: number;
  independent: number;
  mistakes: number;
  repeats: number;
  skipped: number;
  verified: boolean; // checked by voice
  pages?: number[];
  verses?: string[];
};

export type Settings = {
  lang: Lang;
  privacy: Privacy;
  calcMethod: number; // AlAdhan method id
  city: string;
  country: string;
  /** ISO date of day 1 of the current Hijri month (the name is kept from the Ramadan-only version; it is synced as is) */
  ramadanStart: string;
  /** days in the current Hijri month: 29 or 30 */
  monthLength: number;
  /** the current Hijri month */
  hijri: { year: number; month: number };
  demoDay: number | null; // simulate a day of the month for demos
  xp: XpConfig;
  notifications: { prayers: boolean; suhoor: boolean; iftar: boolean };
  recitation: RecitationSettings;
};

export type XpConfig = {
  reading: number;
  memorization: number;
  streak7: number;
  challenge: number;
  habit: number;
  /** per page read or verse memorized beyond the day's plan */
  extra: number;
};

export type Habit = { id: string; name: string; icon: string; createdAt: number };

export type Profile = {
  id: string;
  name: string;
  username: string;
  city: string;
  photo?: string;
  /** own number, E.164 (+9627…); only its hash leaves the phone */
  phone?: string;
  inviteCode: string;
};

/** A finished Hijri month, kept as a short summary (its day-by-day progress is not kept). */
export type MonthRecord = {
  year: number;
  month: number;
  start: string;
  length: number;
  goals: Goals;
  levelsDone: number;
  pagesRead: number;
  versesMemorized: number;
  habits: { name: string; days: number }[];
  bestStreak: number;
};
