import { surah, TOTAL_PAGES, juzOfPage, juzAyahs } from '../data/surahs';
import type { AyahRange, DayPlan, Goals } from '../types';

export const RAMADAN_DAYS = 30;

type Ayah = { s: number; a: number };

function flatten(surahs: number[]): Ayah[] {
  const out: Ayah[] = [];
  for (const s of surahs) for (let a = 1; a <= surah(s).verses; a++) out.push({ s, a });
  return out;
}

function toRanges(list: Ayah[]): AyahRange[] {
  const out: AyahRange[] = [];
  for (const { s, a } of list) {
    const last = out[out.length - 1];
    if (last && last.surah === s && last.to === a - 1) last.to = a;
    else out.push({ surah: s, from: a, to: a });
  }
  return out;
}

/** The verses the user wants to memorize, in order, from the chosen scope. */
export function memoAyahs(goals: Goals): Ayah[] {
  const m = goals.memorization;
  if (m.scope === 'all') return flatten(Array.from({ length: 114 }, (_, i) => i + 1));
  if (m.scope === 'juz') return [...(m.juz ?? [])].sort((a, b) => a - b).flatMap((j) => juzAyahs(j).map(([s, a]) => ({ s, a })));
  return flatten(m.surahs);
}

export function totalReadingPages(goals: Goals): number {
  if (!goals.reading.enabled) return 0;
  return goals.reading.customPages ?? TOTAL_PAGES * goals.reading.khatmas;
}

/** Evenly split `total` across `days`, front-loading the remainder. */
export function split(total: number, days: number): number[] {
  const base = Math.floor(total / days);
  const rem = total - base * days;
  return Array.from({ length: days }, (_, i) => base + (i < rem ? 1 : 0));
}

export function withReadingStarts(plan: DayPlan[]): DayPlan[] {
  let cursor = 1;
  return plan.map((d) => {
    const next = { ...d, readingStart: cursor };
    cursor += d.readingPages;
    return next;
  });
}

/** Most new verses one day may ask for. A bigger scope carries over to the next month. */
export const MAX_DAILY_MEMO = 20;

export type PlanOptions = {
  /** Days in this Hijri month (29 or 30). */
  days?: number;
  /** Verse keys ("s:a") already memorized in earlier months: not taught again, only revised. */
  learned?: Set<string>;
};

/**
 * How the month's memorization goal is split: the verses still to learn, divided evenly over the
 * memorization days of the month (capped at MAX_DAILY_MEMO). Shared by the plan and the goal editor.
 */
export function memoSplit(goals: Goals, opts: PlanOptions = {}) {
  const days = opts.days ?? RAMADAN_DAYS;
  const all = goals.memorization.enabled ? memoAyahs(goals) : [];
  const learnedBefore = opts.learned ? all.filter((x) => opts.learned!.has(`${x.s}:${x.a}`)) : [];
  const todo = opts.learned ? all.filter((x) => !opts.learned!.has(`${x.s}:${x.a}`)) : all;
  const mStart = Math.min(days, Math.max(1, goals.memorization.startDay ?? 1));
  const memoDays = Math.max(1, Math.min(days - mStart + 1, goals.memorization.days || days));
  const perDay = todo.length ? Math.min(MAX_DAILY_MEMO, Math.ceil(todo.length / memoDays)) : 0;
  const finishDays = perDay ? Math.ceil(todo.length / perDay) : 0;
  return { all, todo, learnedBefore, mStart, memoDays, perDay, finishDays, finishesInMonth: finishDays <= memoDays, thisMonth: Math.min(todo.length, perDay * memoDays) };
}

export function generatePlan(goals: Goals, opts: PlanOptions = {}): DayPlan[] {
  const days = opts.days ?? RAMADAN_DAYS;
  const rStart = goals.reading.enabled ? Math.max(1, goals.reading.startDay ?? 1) : days + 1;
  const rDays = Math.max(1, days - rStart + 1);
  const rSplit = split(totalReadingPages(goals), rDays);
  const pages = Array.from({ length: days }, (_, i) => (i + 1 >= rStart ? rSplit[i + 1 - rStart] ?? 0 : 0));

  const m = memoSplit(goals, opts);
  const memo = m.todo;
  const n = m.perDay;

  const plan: DayPlan[] = [];
  for (let d = 1; d <= days; d++) {
    const md = d - m.mStart; // 0-based memorization day
    const start = Math.max(0, md) * n;
    const learning = md >= 0 && md < m.memoDays && start < memo.length;
    const todaysMemo = learning ? memo.slice(start, start + n) : [];
    let revision: Ayah[] = [];
    if (md >= 0 && !learning) {
      // The scope is done (or this month's share is): keep the level alive by revising what is
      // memorized, a day's chunk at a time, cycling through it.
      const known = [...m.learnedBefore, ...memo.slice(0, Math.min(memo.length, md * n))];
      const chunk = Math.max(1, n || Math.min(MAX_DAILY_MEMO, Math.ceil(known.length / m.memoDays)));
      if (known.length) {
        const past = Math.max(0, md - (n ? m.finishDays : 0));
        const from = (past * chunk) % known.length;
        revision = [...known, ...known].slice(from, from + Math.min(chunk, known.length));
        revision.sort((a, b) => a.s - b.s || a.a - b.a);
      }
    } else if (md > 0 && goals.memorization.revisionVerses > 0) {
      const rev = goals.memorization.revisionVerses;
      revision = memo.slice(Math.max(0, Math.min(start, memo.length) - rev), Math.min(start, memo.length));
    }

    plan.push({
      day: d,
      readingPages: pages[d - 1],
      readingStart: 1,
      memorization: toRanges(todaysMemo),
      revision: toRanges(revision),
    });
  }
  return withReadingStarts(plan);
}

/** A day's wird never drops below this (pages), so the night still has a portion when far ahead. */
export const MIN_DAILY_PAGES = 2;

export type RebalanceInput = {
  plan: DayPlan[];
  goals: Goals;
  /** day of the month today (1..days) */
  today: number;
  days: number;
  /** pages read (portion + extra) on the days before today */
  readBefore: number;
  /** pages read today (portion + extra) */
  readToday: number;
  /** verse keys memorized before today (earlier days and months) */
  learnedBefore: Set<string>;
  /** verse keys memorized today */
  learnedToday: Set<string>;
};

/**
 * Re-plan today and the coming days from what was actually done; past days never change.
 *  - Reading: what is left of the month's pages, from the page reached, split over today and
 *    the days after it. Today's portion depends only on the days before it, so it stays put
 *    during the day; pages read beyond it (extra) make the coming days lighter, pages missed
 *    on earlier days make them heavier. At least MIN_DAILY_PAGES a day (past the goal, reading
 *    simply goes on into the next khatma).
 *  - Memorization: the verses of the goal not memorized yet, split the same way (max
 *    MAX_DAILY_MEMO a day); verses memorized today beyond today's share come off the coming
 *    days. When nothing is left, a day gets a revision chunk of what is memorized.
 */
export function rebalancePlan(x: RebalanceInput): DayPlan[] {
  const { goals, today, days } = x;
  if (today < 1 || today > days) return x.plan;
  const plan = Array.from({ length: days }, (_, i) => x.plan[i] ?? { day: i + 1, readingPages: 0, readingStart: 1, memorization: [], revision: [] });
  const out = plan.slice(0, today - 1);

  // reading
  const rStart = Math.max(today, goals.reading.startDay ?? 1);
  const total = totalReadingPages(goals);
  const min = Math.min(MIN_DAILY_PAGES, Math.max(1, Math.ceil(total / days)));
  let left = total - x.readBefore;
  let cursor = 1 + x.readBefore;
  const pagesFor: number[] = [];
  const startFor: number[] = [];
  for (let d = today; d <= days; d++) {
    startFor.push(cursor);
    if (!goals.reading.enabled || d < rStart) { pagesFor.push(0); continue; }
    const n = Math.max(min, Math.ceil(Math.max(0, left) / (days - d + 1)));
    pagesFor.push(n);
    const done = d === today ? Math.max(n, x.readToday) : n; // today's extra pages count already
    left -= done;
    cursor += done;
  }

  // memorization
  const m = goals.memorization;
  const all = m.enabled ? memoAyahs(goals).map((a) => `${a.s}:${a.a}`) : [];
  const known = all.filter((k) => x.learnedBefore.has(k));
  let rest = all.filter((k) => !x.learnedBefore.has(k));
  const mStart = Math.max(today, m.startDay ?? 1);
  let lastN = 0;
  const toAyah = (k: string) => { const [su, a] = k.split(':').map(Number); return { s: su, a }; };

  for (let d = today; d <= days; d++) {
    const i = d - today;
    let memo: string[] = [];
    let revision: string[] = [];
    if (m.enabled && d >= mStart) {
      if (rest.length) {
        const n = Math.min(MAX_DAILY_MEMO, Math.ceil(rest.length / (days - d + 1)));
        memo = rest.slice(0, n);
        rest = rest.slice(n);
        lastN = n;
        if (m.revisionVerses > 0 && known.length) revision = known.slice(-m.revisionVerses);
        known.push(...memo);
      } else if (known.length) {
        const chunk = Math.max(1, Math.min(known.length, lastN || Math.min(MAX_DAILY_MEMO, Math.ceil(known.length / (days - mStart + 1)))));
        const from = (d * chunk) % known.length; // by day number, so it moves on from day to day
        revision = [...known, ...known].slice(from, from + chunk);
      }
      // verses memorized today beyond today's share come off the coming days
      if (d === today) {
        const extra = rest.filter((k) => x.learnedToday.has(k));
        rest = rest.filter((k) => !x.learnedToday.has(k));
        known.push(...extra);
      }
    }
    out.push({
      ...plan[d - 1],
      day: d,
      readingPages: pagesFor[i],
      readingStart: startFor[i],
      memorization: toRanges(memo.map(toAyah)),
      revision: toRanges(revision.map(toAyah).sort((a, b) => a.s - b.s || a.a - b.a)),
    });
  }
  return out;
}

/** Mushaf page of a reading position (positions go past 604 for a second khatma). */
export const pageOf = (globalIndex: number) => ((globalIndex - 1) % TOTAL_PAGES) + 1;

export function readingLabel(d: DayPlan, lang: 'en' | 'ar' = 'en'): string {
  if (d.readingPages <= 0) return lang === 'ar' ? 'لا قراءة مجدولة' : 'No reading scheduled';
  const a = pageOf(d.readingStart);
  const b = pageOf(d.readingStart + d.readingPages - 1);
  const ja = juzOfPage(a);
  const jb = juzOfPage(b);
  const juz = ja === jb ? `${lang === 'ar' ? 'الجزء' : 'Juz'} ${ja}` : `${lang === 'ar' ? 'الجزء' : 'Juz'} ${ja}–${jb}`;
  return lang === 'ar' ? `الصفحات ${a}–${b} · ${juz}` : `Pages ${a}–${b} · ${juz}`;
}

export function rangeLabel(rs: AyahRange[], lang: 'en' | 'ar' = 'en'): string {
  if (!rs.length) return '';
  return rs
    .map((r) => {
      const s = surah(r.surah);
      const name = lang === 'ar' ? s.ar : s.en;
      return r.from === r.to ? `${name} ${r.from}` : `${name} ${r.from}–${r.to}`;
    })
    .join(', ');
}

export const countVerses = (rs: AyahRange[]) => rs.reduce((a, r) => a + (r.to - r.from + 1), 0);
