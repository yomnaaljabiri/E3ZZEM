import { useMemo } from 'react';
import { useApp, computeCurrentDay } from '../store/useApp';
import { buildTasks, dayCompletion } from './tasks';
import { totalReadingPages } from './plan';
import { RAMADAN } from './hijri';
import { BADGES, BadgeId, levelFor, totalXp } from './gamification';
import { TOTAL_PAGES } from '../data/surahs';
import { ledger, spendDays } from './streak';

export type DayState = 'complete' | 'today' | 'partial' | 'missed' | 'rest' | 'frozen' | 'locked';

export function useStats() {
  const s = useApp();
  return useMemo(() => {
    const today = computeCurrentDay(s.settings);
    const length = s.settings.monthLength || 30;
    const days: { day: number; state: DayState; ratio: number; parts: { kind: string; done: boolean; ratio: number }[]; extra: number }[] = [];
    let pagesRead = 0, memorized = 0, revision = 0, completedDays = 0, tasksDone = 0;
    const readingByDay: number[] = [];
    const pageHits = new Array(TOTAL_PAGES + 1).fill(0);

    for (let d = 1; d <= length; d++) {
      const p = s.progress[d];
      const tasks = buildTasks(s.plan[d - 1], s.goals, s.settings.lang);
      const c = dayCompletion(tasks, p);
      const read = p?.tasks.reading?.value ?? 0;
      readingByDay.push(read);
      const start = s.plan[d - 1]?.readingStart ?? 1;
      for (let k = 0; k < read; k++) pageHits[((start + k - 1) % TOTAL_PAGES) + 1]++;
      pagesRead += read + (p?.extra?.reading?.length ?? 0);
      memorized += (p?.tasks.memo?.value ?? 0) + (p?.extra?.memo?.length ?? 0);
      revision += p?.tasks.revision?.value ?? 0;
      tasksDone += Object.values(p?.tasks ?? {}).filter((t) => t.status === 'completed').length;
      if (c.complete) completedDays++;
      let state: DayState;
      // before the user joined: not part of the journey (hidden on the map, a bridge for the streak)
      if (d < (s.firstDay || 1)) state = 'rest';
      else if (d > today) state = 'locked';
      else if (c.complete) state = 'complete';
      else if (p?.rest) state = 'rest';
      else if (p?.frozen) state = 'frozen';
      else if (d === today) state = 'today';
      else state = c.ratio > 0 ? 'partial' : 'missed';
      const each = tasks.map((t) => {
        const done = p?.tasks[t.id]?.status === 'completed';
        return { kind: t.kind, done, ratio: done ? 1 : Math.min(1, (p?.tasks[t.id]?.value ?? 0) / Math.max(1, t.target)) };
      });
      // the ring has two halves, reading and memorization: revision belongs to the memorization half
      const parts: typeof each = [];
      const count: Record<string, number> = {};
      for (const x of each) {
        const kind = x.kind === 'revision' ? 'memorization' : x.kind;
        const prev = parts.find((q) => q.kind === kind);
        const n = count[kind] ?? 0;
        count[kind] = n + 1;
        if (!prev) parts.push({ ...x, kind });
        else { prev.ratio = (prev.ratio * n + x.ratio) / (n + 1); prev.done = prev.done && x.done; }
      }
      days.push({ day: d, state, ratio: c.ratio, parts, extra: (p?.extra?.reading?.length ?? 0) + (p?.extra?.memo?.length ?? 0) });
    }

    // Streak + freezes from one ledger (lib/streak): a completed level adds a point,
    // rest/frozen days keep the chain, a missed day uses a freeze by itself, one is earned every 4 levels in a row (max 2 held).
    const lg = ledger(days.map((x) => (x.state === 'complete' ? 'complete' : x.state === 'rest' ? 'rest' : x.state === 'frozen' ? 'frozen' : 'open')), today, s.freezeGifts,
      spendDays(Object.entries(s.progress).filter(([, p]) => p?.frozen).map(([d, p]) => ({ day: Number(d), on: p.frozenOn }))), s.carry);
    const streak = lg.current, best = lg.best;
    // missed days covered by an automatic freeze show as frozen on the map
    for (const d of lg.autoFrozen) if (days[d - 1]) days[d - 1].state = 'frozen';

    const xp = totalXp(s.xpLog);
    const lvl = levelFor(xp);
    const totalPages = totalReadingPages(s.goals);
    const earned = new Set<BadgeId>();
    if (tasksDone > 0) earned.add('first_step');
    if (best >= 7) earned.add('seven_flame');
    if (pagesRead >= 200) earned.add('quran_explorer');
    if (s.challenges.length > 0) earned.add('together_strong');
    // every level of Ramadan, this year or an earlier one
    if ((s.settings.hijri?.month === RAMADAN && completedDays >= length) || s.history.some((h) => h.month === RAMADAN && h.levelsDone >= h.length)) earned.add('ramadan_finisher');

    const missedYesterday = today > 1 && days[today - 2]?.state === 'missed';

    return {
      today, length, days, streak, best, xp, lvl, pagesRead, totalPages, memorized, revision, completedDays,
      khatmasDone: Math.floor(pagesRead / TOTAL_PAGES), readingPct: totalPages ? pagesRead / totalPages : 0,
      readingByDay, pageHits, freezes: lg.balance, towardFreeze: lg.towardNext, badges: BADGES.map((b) => {
        // how far along a locked badge is, for its progress bar
        const pr: Record<BadgeId, [number, number]> = {
          first_step: [Math.min(1, tasksDone), 1],
          seven_flame: [Math.min(7, best), 7],
          quran_explorer: [Math.min(200, pagesRead), 200],
          together_strong: [Math.min(1, s.challenges.length), 1],
          ramadan_finisher: [s.settings.hijri?.month === RAMADAN ? Math.min(length, completedDays) : 0, length],
        };
        const [have, need] = pr[b.id];
        return { ...b, earned: earned.has(b.id), have, need };
      }), missedYesterday,
    };
  }, [s.progress, s.plan, s.goals, s.settings, s.xpLog, s.challenges, s.freezeGifts, s.carry, s.history, s.firstDay]);
}
