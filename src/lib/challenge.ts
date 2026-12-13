import type { Challenge } from '../types';

/** A group day "counts" when at least half the members showed up, so one missed day never breaks the circle. */
export function groupDayKept(c: Challenge, day: number) {
  const done = c.members.filter((m) => (c.completions[m] ?? []).includes(day)).length;
  return done >= Math.ceil(c.members.length / 2);
}

export function groupStreak(c: Challenge, today: number) {
  let n = 0;
  for (let d = today; d >= c.startDay; d--) {
    if (groupDayKept(c, d)) n++;
    else if (d === today) continue; // today still open
    else break;
  }
  return n;
}

export function todayDone(c: Challenge, today: number) {
  return c.members.filter((m) => (c.completions[m] ?? []).includes(today)).length;
}

export function collectiveProgress(c: Challenge) {
  const total = c.members.length * c.days;
  const done = c.members.reduce((a, m) => a + (c.completions[m]?.length ?? 0), 0);
  return total ? done / total : 0;
}
