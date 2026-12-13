import { describe, expect, it } from 'vitest';
import { canFreeze, canGift, ledger, LedgerDay, FreezeGift, MAX_FREEZES, monthCarry, NO_CARRY } from '../src/lib/streak';

const D = (s: string): LedgerDay[] => {
  // c = complete, r = rest, f = frozen, o = open; padded to 30 days
  const m: Record<string, LedgerDay> = { c: 'complete', r: 'rest', f: 'frozen', o: 'open' };
  const out = [...s].map((ch) => m[ch]);
  while (out.length < 30) out.push('open');
  return out;
};
const gift = (dir: 'in' | 'out', day: number): FreezeGift => ({ id: `${dir}${day}`, dir, friendId: 'x', day, at: 0 });

describe('streak ledger', () => {
  it('a completed level adds one point; a missed day breaks the chain', () => {
    expect(ledger(D('ccc'), 4).current).toBe(3);
    expect(ledger(D('ccoc'), 5).current).toBe(1);
    expect(ledger(D('ccoc'), 5).best).toBe(2);
  });
  it('today still open does not break the chain', () => {
    expect(ledger(D('ccco'), 4).current).toBe(3);
  });
  it('rest and frozen days keep the chain but add nothing', () => {
    const l = ledger(D('cccc' + 'f' + 'c'), 6, [], [5]);
    expect(l.current).toBe(5);
  });
  it('earns one freeze for every 4 levels in a row, capped at 2', () => {
    expect(ledger(D('ccc'), 4).balance).toBe(0);
    expect(ledger(D('cccc'), 5).balance).toBe(1);
    expect(ledger(D('cccccccc'), 9).balance).toBe(2);
    expect(ledger(D('cccccccccccc'), 13).balance).toBe(MAX_FREEZES);
  });
  it('a broken run starts the count again', () => {
    expect(ledger(D('ccco' + 'ccc'), 8).balance).toBe(0);
  });
  it('gifts move a freeze between friends', () => {
    expect(ledger(D(''), 3, [gift('in', 3)]).balance).toBe(1);
    expect(ledger(D('ccccc'), 6, [gift('out', 6)]).balance).toBe(0);
    expect(ledger(D(''), 3, [gift('in', 3), gift('in', 3), gift('in', 3)]).balance).toBe(2);
    // a gift that arrives before an empty day is spent on it automatically
    expect(ledger(D(''), 3, [gift('in', 2)]).autoFrozen).toEqual([2]);
  });
});

describe('automatic freezes', () => {
  it('a day that ends without its level uses a freeze by itself', () => {
    const l = ledger(D('cccc' + 'o' + 'c'), 7);
    expect(l.autoFrozen).toEqual([5]);
    expect(l.current).toBe(5);
    expect(l.balance).toBe(0);
  });
  it('with no freeze left the streak goes back to 0', () => {
    const l = ledger(D('cccc' + 'oo' + 'c'), 8);
    expect(l.autoFrozen).toEqual([5]);
    expect(l.current).toBe(1);
  });
  it('today still open never uses a freeze', () => {
    expect(ledger(D('cccco'), 5).autoFrozen).toEqual([]);
  });
  it('never more than two frozen days in a row', () => {
    const l = ledger(D('cccccccc' + 'ooo'), 12, [gift('in', 10)]);
    expect(l.autoFrozen).toEqual([9, 10]);
    expect(l.current).toBe(0);
  });
});

describe('using freezes', () => {
  it('needs a freeze in hand', () => {
    expect(canFreeze(D('cco'), 4, [], 3)).toEqual({ ok: false, reason: 'none' });
    expect(canFreeze(D('cccco'), 6, [], 5)).toEqual({ ok: true });
  });
  it('a freeze gifted today can save yesterday', () => {
    expect(canFreeze(D('cco'), 4, [gift('in', 4)], 3)).toEqual({ ok: true });
  });
  it('only past or current, unfinished, non-rest days', () => {
    expect(canFreeze(D('cccc'), 5, [], 7)).toMatchObject({ reason: 'future' });
    expect(canFreeze(D('cccc'), 5, [], 2)).toMatchObject({ reason: 'done' });
    expect(canFreeze(D('ccccr'), 6, [], 5)).toMatchObject({ reason: 'rest' });
  });
  it('at most two frozen days in a row', () => {
    const days = D('cccccccc' + 'ff' + 'o');
    expect(canFreeze(days, 11, [gift('in', 11)], 11, [9, 10])).toEqual({ ok: false, reason: 'run' });
  });
  it('cannot send a freeze you do not have', () => {
    expect(canGift(D('cc'), 3, [])).toBe(false);
    expect(canGift(D('cccc'), 5, [])).toBe(true);
  });
});

describe('streak across Hijri months', () => {
  const full = (n: number): LedgerDay[] => Array.from({ length: n }, () => 'complete');
  it('a fully kept 29-day month carries its chain and freezes into the next', () => {
    const c = monthCarry(full(29), [], [], NO_CARRY, true);
    expect(c.run).toBe(29);
    expect(c.balance).toBe(MAX_FREEZES);
    // day 1 of the new month continues the chain
    const next = ledger(D('c'), 2, [], [], c);
    expect(next.current).toBe(30);
    expect(next.best).toBe(30);
  });
  it('the last day of a month missed: a carried freeze is not lost, the next month starts from it', () => {
    const days = [...full(28), 'open', 'open'] as LedgerDay[];
    const c = monthCarry(days, [], [], NO_CARRY, true);
    // 28 levels earned 2 freezes (capped), both spent automatically on days 29 and 30
    expect(c.run).toBe(28);
    expect(c.balance).toBe(0);
    expect(c.frozenRun).toBe(2);
    // a third missed day in a row (day 1 of the next month) cannot be frozen: the chain breaks
    expect(ledger(D('o'), 2, [], [], c).current).toBe(0);
  });
  it('a skipped month breaks the chain but keeps the freezes held', () => {
    const c = monthCarry(full(30), [], [], NO_CARRY, false);
    expect(c.run).toBe(0);
    expect(c.balance).toBe(MAX_FREEZES);
    expect(c.best).toBe(30);
  });
});


describe('joining in the middle of a month', () => {
  it('days before the first day neither break the streak nor use freezes', () => {
    // joined on day 12: days 1-11 are not part of the journey (the store marks them 'rest')
    const days: LedgerDay[] = Array.from({ length: 30 }, (_, i) => (i < 11 ? 'rest' : i === 11 ? 'complete' : 'open'));
    const lg = ledger(days, 13, [], [], { ...NO_CARRY, balance: MAX_FREEZES });
    expect(lg.current).toBe(1);
    expect(lg.balance).toBe(MAX_FREEZES);
  });
});
