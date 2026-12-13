import { describe, expect, it } from 'vitest';
import { generatePlan, totalReadingPages, memoAyahs, countVerses, memoSplit, MAX_DAILY_MEMO, rebalancePlan, MIN_DAILY_PAGES } from '../src/lib/plan';
import { buildTasks, dayCompletion } from '../src/lib/tasks';
import { groupStreak, groupDayKept } from '../src/lib/challenge';
import type { Goals, Challenge } from '../src/types';

const base: Goals = {
  reading: { enabled: true, khatmas: 1, startDay: 1 },
  memorization: { enabled: false, surahs: [67], dailyVerses: 3, revisionVerses: 0, days: 30, startDay: 1 },
};

describe('plan', () => {
  it('splits one khatma over 30 days', () => {
    const p = generatePlan(base);
    expect(p.reduce((a, d) => a + d.readingPages, 0)).toBe(604);
    expect(p[0].readingStart).toBe(1);
    expect(Math.max(...p.map((d) => d.readingPages)) - Math.min(...p.map((d) => d.readingPages))).toBeLessThanOrEqual(1);
  });
  it('a goal added on day 12 leaves days 1–11 untouched', () => {
    const g: Goals = { ...base, memorization: { ...base.memorization, enabled: true, startDay: 12 } };
    const p = generatePlan(g);
    expect(p.slice(0, 11).every((d) => d.memorization.length === 0)).toBe(true);
    // al-Mulk (30 verses) over the 19 days left: 2 a day
    expect(countVerses(p[11].memorization)).toBe(2);
  });
  it('reading added late is spread over the remaining days only', () => {
    const g: Goals = { ...base, reading: { ...base.reading, startDay: 21 } };
    const p = generatePlan(g);
    expect(p.slice(0, 20).every((d) => d.readingPages === 0)).toBe(true);
    expect(p.slice(20).reduce((a, d) => a + d.readingPages, 0)).toBe(604);
  });
  it('memorization scopes', () => {
    expect(memoAyahs({ ...base, memorization: { ...base.memorization, enabled: true, scope: 'juz', juz: [30] } }).length).toBe(564);
    expect(memoAyahs({ ...base, memorization: { ...base.memorization, enabled: true, scope: 'all' } }).length).toBe(6236);
  });
});

describe('memorization split over the month', () => {
  const memo = (m: Partial<Goals['memorization']>): Goals => ({ ...base, memorization: { ...base.memorization, enabled: true, ...m } });
  it('the daily amount comes from the goal, not a setting', () => {
    const p = generatePlan(memo({ surahs: [2], dailyVerses: 1 })); // al-Baqarah: 286 verses / 30 days
    expect(countVerses(p[0].memorization)).toBe(10);
    expect(p.reduce((a, d) => a + countVerses(d.memorization), 0)).toBe(286);
  });
  it('a 29-day month spreads over 29 days', () => {
    const p = generatePlan(memo({ surahs: [67] }), { days: 29 });
    expect(p.length).toBe(29);
    expect(p.reduce((a, d) => a + countVerses(d.memorization), 0)).toBe(30);
  });
  it('a short goal finished early turns into daily revision of it', () => {
    const g = memo({ surahs: [112] }); // al-Ikhlas: 4 verses → 1 a day, done on day 4
    const p = generatePlan(g);
    expect(p.slice(0, 4).every((d) => countVerses(d.memorization) === 1)).toBe(true);
    expect(p.slice(4).every((d) => d.memorization.length === 0 && countVerses(d.revision) === 1)).toBe(true);
    // every later day still has a memorization-side task
    const t = buildTasks(p[10], g, 'en');
    expect(t.some((x) => x.kind === 'revision')).toBe(true);
    // the revision cycles through all four verses
    const seen = new Set(p.slice(4, 8).map((d) => d.revision[0].from));
    expect(seen.size).toBe(4);
  });
  it('a big scope is capped per day and continues next month', () => {
    const sp = memoSplit(memo({ scope: 'all' }));
    expect(sp.perDay).toBe(MAX_DAILY_MEMO);
    expect(sp.finishesInMonth).toBe(false);
    expect(sp.thisMonth).toBe(MAX_DAILY_MEMO * 30);
  });
  it('verses learned in earlier months are not taught again, only revised', () => {
    const learned = new Set(Array.from({ length: 20 }, (_, i) => `67:${i + 1}`));
    const p = generatePlan(memo({ surahs: [67] }), { learned });
    expect(p[0].memorization[0]).toEqual({ surah: 67, from: 21, to: 21 });
    expect(p.reduce((a, d) => a + countVerses(d.memorization), 0)).toBe(10);
    expect(p[15].revision.length).toBeGreaterThan(0);
  });
  it('a fully memorized goal is a month of revision', () => {
    const learned = new Set(Array.from({ length: 4 }, (_, i) => `112:${i + 1}`));
    const p = generatePlan(memo({ surahs: [112] }), { learned });
    expect(p.every((d) => d.memorization.length === 0 && d.revision.length > 0)).toBe(true);
  });
});

describe('rebalancing from what was actually done', () => {
  const plan = generatePlan(base); // 604 pages: 21 a day on days 1-4, then 20
  const none = new Set<string>();
  const re = (today: number, readBefore: number, readToday = 0, goals: Goals = base, p = plan, learnedBefore = none, learnedToday = none) =>
    rebalancePlan({ plan: p, goals, today, days: 30, readBefore, readToday, learnedBefore, learnedToday });
  const pages = (p: typeof plan, from: number) => p.slice(from - 1).reduce((a, d) => a + d.readingPages, 0);

  it('on plan: the same split as the start of the month', () => {
    const p = re(5, 84);
    expect(p.map((d) => d.readingPages)).toEqual(plan.map((d) => d.readingPages));
    expect(p[4].readingStart).toBe(85);
  });
  it('extra pages today count toward the khatma and lighten the coming days; today stays put', () => {
    const p = re(5, 84, 31); // today's portion (20) + 11 extra
    expect(p[4].readingPages).toBe(20);
    expect(pages(p, 6)).toBe(604 - 84 - 31);
    expect(p[5].readingStart).toBe(1 + 84 + 31);
    expect(p[5].readingPages).toBeLessThan(plan[5].readingPages + 1);
  });
  it('a missed day is spread over today and the coming days; past days never change', () => {
    const p = re(5, 63); // day 4 not read
    expect(p.slice(0, 4)).toEqual(plan.slice(0, 4));
    expect(pages(p, 5)).toBe(604 - 63);
    expect(p[4].readingPages).toBe(21);
  });
  it('far ahead: still a small portion each night (into the next khatma)', () => {
    const p = re(10, 600);
    expect(p.slice(9).every((d) => d.readingPages === MIN_DAILY_PAGES)).toBe(true);
  });
  it('memorization: extra verses today come off the coming days', () => {
    const g: Goals = { ...base, memorization: { ...base.memorization, enabled: true, surahs: [67] } };
    const before = new Set(['67:1', '67:2', '67:3', '67:4']);
    const todayL = new Set(['67:5', '67:6', '67:7']); // today's share is 67:5; 6 and 7 are extra
    const p = re(5, 84, 0, g, generatePlan(g), before, todayL);
    expect(p[4].memorization).toEqual([{ surah: 67, from: 5, to: 5 }]);
    const later = p.slice(5).flatMap((d) => d.memorization.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i)));
    expect(later).not.toContain(6);
    expect(later).not.toContain(7);
    expect(later.length).toBe(30 - 7);
  });
  it('memorization finished: a revision chunk every day, moving on', () => {
    const g: Goals = { ...base, memorization: { ...base.memorization, enabled: true, surahs: [112] } };
    const all = new Set(['112:1', '112:2', '112:3', '112:4']);
    const p = re(10, 0, 0, g, generatePlan(g), all, none);
    expect(p.slice(9).every((d) => d.memorization.length === 0 && d.revision.length > 0)).toBe(true);
    expect(new Set(p.slice(9, 13).map((d) => d.revision[0].from)).size).toBeGreaterThan(1);
  });
});

describe('day completion', () => {
  const both: Goals = { ...base, memorization: { ...base.memorization, enabled: true } };
  const plan = generatePlan(both);
  const tasks = buildTasks(plan[0], both, 'en');
  it('needs every active goal', () => {
    const reading = tasks.find((t) => t.id === 'reading')!;
    const one = dayCompletion(tasks, { tasks: { reading: { status: 'completed', value: reading.target, updatedAt: 0 } } });
    expect(one.complete).toBe(false);
    expect(one.done).toBe(1);
    const memo = tasks.find((t) => t.id === 'memo')!;
    const two = dayCompletion(tasks, { tasks: { reading: { status: 'completed', value: reading.target, updatedAt: 0 }, memo: { status: 'completed', value: memo.target, updatedAt: 0 } } });
    expect(two.complete).toBe(true);
  });
});

describe('group streaks', () => {
  const c: Challenge = { id: 'c', name: '', type: 'custom', goal: '', days: 30, startDay: 1, members: ['me', 'a', 'b', 'c'],
    completions: { me: [1, 2, 3], a: [1, 2], b: [1, 3], c: [] }, cheers: [], createdAt: 0 };
  it('a day counts when half the circle shows up', () => {
    expect(groupDayKept(c, 1)).toBe(true);
    expect(groupDayKept(c, 2)).toBe(true);
    expect(groupDayKept(c, 3)).toBe(true);
    expect(groupStreak(c, 4)).toBe(3); // today (4) still open
  });
});
