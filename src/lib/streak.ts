// Streak + streak-freeze ledger. Pure, so the app and the tests share one rule set,
// and supabase/migrations/20261211000000_qindeel_streak_freezes.sql mirrors it on the server.
//
// Rules
//  - Every completed level (night) adds one point to the streak.
//  - A rest day or a frozen day keeps the chain but adds nothing.
//  - One freeze covers one day; at most MAX_FROZEN_RUN days in a row can be frozen.
//  - A user holds at most MAX_FREEZES freezes.
//  - A freeze is earned for every EARN_EVERY completed levels in a row.
//  - Friends can gift a freeze: it moves from the sender's balance to the receiver's.
//  - Freezes are used automatically: when a day ends (24 h pass) without its level being
//    completed, one freeze is spent on it. With no freeze left, the streak goes back to 0.

export const MAX_FREEZES = 2;
export const EARN_EVERY = 4;
export const MAX_FROZEN_RUN = 2;

export type LedgerDay = 'complete' | 'rest' | 'frozen' | 'open';

export type FreezeGift = {
  id: string;
  /** 'in' = received, 'out' = sent */
  dir: 'in' | 'out';
  friendId: string;
  /** day of the month (of this user) on which the gift happened */
  day: number;
  at: number;
};

/** What a finished month hands to the next one (see `ledger(..., carry)`). */
export type StreakCarry = { balance: number; run: number; earnRun: number; frozenRun: number; best: number };

export const NO_CARRY: StreakCarry = { balance: 0, run: 0, earnRun: 0, frozenRun: 0, best: 0 };

export type Ledger = {
  /** freezes held now */
  balance: number;
  /** false if some step would have spent a freeze that was not there */
  ok: boolean;
  current: number;
  best: number;
  /** completed levels in a row towards the next earned freeze (0..EARN_EVERY-1) */
  towardNext: number;
  /** days on which a freeze was earned */
  earnedOn: number[];
  /** missed days that a freeze covered automatically */
  autoFrozen: number[];
  /** the state at the end of the walk, to start the next month from */
  carryOut: StreakCarry;
};

/**
 * Walk days 1..today in order. Per day: gifts and freezes spent that day, then the day's
 * completion (which may earn a freeze). The balance may dip inside a day but must not end
 * a day below zero. `days[i]` is day i+1; `spentOn` lists, per frozen day, the day the
 * freeze was spent (a missed day is often frozen the day after). Today does not break the
 * chain while it is still open.
 */
export function ledger(days: LedgerDay[], today: number, gifts: FreezeGift[] = [], spentOn?: number[], carry: StreakCarry = NO_CARRY): Ledger {
  const spends = spentOn ?? days.flatMap((st, i) => (st === 'frozen' ? [i + 1] : []));
  // a month starts where the previous one ended: freezes held, the chain and the counters
  let balance = carry.balance, ok = true, run = carry.run, best = Math.max(carry.best, carry.run), earnRun = carry.earnRun;
  const earnedOn: number[] = [];
  const autoFrozen: number[] = [];
  let frozenRun = carry.frozenRun; // frozen days in a row so far
  const last = Math.min(today, days.length);
  const dayEvents = (d: number, tail: boolean) => {
    for (const g of gifts) if (tail ? g.day > last : g.day === d) balance = g.dir === 'in' ? Math.min(MAX_FREEZES, balance + 1) : balance - 1;
    for (const u of spends) if (tail ? u > last : u === d) balance--;
  };
  for (let d = 1; d <= last; d++) {
    dayEvents(d, false);
    const st = days[d - 1];
    if (st === 'complete') {
      run++; earnRun++; frozenRun = 0;
      if (earnRun % EARN_EVERY === 0) { balance = Math.min(MAX_FREEZES, balance + 1); earnedOn.push(d); }
    } else if (st === 'frozen') {
      frozenRun++; // bridge: chain kept, nothing added
    } else if (st === 'rest') {
      // bridge: chain kept, nothing added
    } else if (d < today) {
      // the day ended without its level: a freeze covers it automatically, if there is one
      if (balance > 0 && frozenRun < MAX_FROZEN_RUN) { balance--; frozenRun++; autoFrozen.push(d); }
      else { run = 0; earnRun = 0; frozenRun = 0; }
    }
    if (balance < 0) { ok = false; balance = 0; }
    best = Math.max(best, run);
  }
  // events dated after the walked days (e.g. before the month starts)
  dayEvents(0, true);
  if (balance < 0) { ok = false; balance = 0; }
  return { balance, ok, current: run, best, towardNext: earnRun % EARN_EVERY, earnedOn, autoFrozen, carryOut: { balance, run, earnRun, frozenRun, best } };
}

/**
 * The carry into the next month: walk the finished month to its end. If one or more months
 * were skipped (the app was not used), the chain is broken but the freezes held stay.
 */
export function monthCarry(days: LedgerDay[], gifts: FreezeGift[], spentOn: number[] | undefined, carry: StreakCarry, consecutive: boolean): StreakCarry {
  const out = ledger(days, days.length + 1, gifts, spentOn, carry).carryOut;
  return consecutive ? out : { ...out, run: 0, earnRun: 0, frozenRun: 0 };
}

/** Day each frozen day's freeze was spent on (older saves did not record it: the day itself). */
export function spendDays(frozen: { day: number; on?: number }[]): number[] {
  return frozen.map((f) => f.on ?? f.day);
}

export type FreezeCheck = { ok: true } | { ok: false; reason: 'none' | 'future' | 'done' | 'already' | 'rest' | 'run' };

/** Can `day` be frozen now? */
export function canFreeze(days: LedgerDay[], today: number, gifts: FreezeGift[], day: number, spentOn?: number[], carry: StreakCarry = NO_CARRY): FreezeCheck {
  if (day < 1 || day > Math.min(today, days.length)) return { ok: false, reason: 'future' };
  const st = days[day - 1];
  if (st === 'complete') return { ok: false, reason: 'done' };
  if (st === 'frozen') return { ok: false, reason: 'already' };
  if (st === 'rest') return { ok: false, reason: 'rest' };
  const next = days.slice();
  next[day - 1] = 'frozen';
  // no more than MAX_FROZEN_RUN frozen days in a row
  let runLen = 1;
  for (let d = day - 1; d >= 1 && next[d - 1] === 'frozen'; d--) runLen++;
  for (let d = day + 1; d <= next.length && next[d - 1] === 'frozen'; d++) runLen++;
  if (runLen > MAX_FROZEN_RUN) return { ok: false, reason: 'run' };
  const spends = [...(spentOn ?? days.flatMap((x, i) => (x === 'frozen' ? [i + 1] : []))), Math.max(1, Math.min(today, days.length))];
  return ledger(next, today, gifts, spends, carry).ok ? { ok: true } : { ok: false, reason: 'none' };
}

/** Can one freeze be sent today? (The receiver's cap is checked by the server.) */
export function canGift(days: LedgerDay[], today: number, gifts: FreezeGift[], spentOn?: number[], carry: StreakCarry = NO_CARRY): boolean {
  const l = ledger(days, today, [...gifts, { id: '_', dir: 'out', friendId: '_', day: Math.max(1, Math.min(today, days.length)), at: 0 }], spentOn, carry);
  return l.ok;
}
