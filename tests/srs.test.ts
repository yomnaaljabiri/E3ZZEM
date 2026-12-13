import { describe, expect, it } from 'vitest';
import { dueVerses, gradeFrom, hiddenMask, isMastered, newVerse, review, retention, type VerseMemory } from '../src/lib/memorize/srs';

describe('spaced repetition', () => {
  it('grades only independent recall highly', () => {
    expect(gradeFrom(1, false)).toBe(5);
    expect(gradeFrom(1, true)).toBe(3);
    expect(gradeFrom(0.6, false)).toBe(2);
    expect(gradeFrom(0, false)).toBe(0);
  });

  it('opening a verse does not change it; a good recitation promotes one stage', () => {
    let m = newVerse('67:1', 100);
    expect(m.stage).toBe(1);
    m = review(m, 100, { independentAccuracy: 1, assisted: false, stage: 1, missed: [] });
    expect(m.stage).toBe(2);
    expect(m.due).toBe(101);
  });

  it('a weak recitation demotes and is due again the same day', () => {
    let m: VerseMemory = { ...newVerse('67:1', 100), stage: 4 };
    m = review(m, 100, { independentAccuracy: 0.4, assisted: false, stage: 4, missed: [2, 3] });
    expect(m.stage).toBe(3);
    expect(m.due).toBe(100);
    expect(m.mistakes[2]).toBe(1);
  });

  it('assisted success keeps the verse moving but never promotes it', () => {
    let m: VerseMemory = { ...newVerse('67:1', 100), stage: 3 };
    m = review(m, 100, { independentAccuracy: 1, assisted: true, stage: 3, missed: [] });
    expect(m.stage).toBe(3);
    expect(m.reps).toBe(1);
  });

  it('mastery needs the hidden stages on two different days', () => {
    let m = newVerse('112:1', 1);
    for (const s of [1, 2, 3, 4] as const) m = review(m, 1, { independentAccuracy: 1, assisted: false, stage: s, missed: [] });
    expect(m.stage).toBe(5);
    expect(isMastered(m)).toBe(false);
    m = review(m, 2, { independentAccuracy: 1, assisted: false, stage: 5, missed: [] });
    expect(isMastered(m)).toBe(true);
  });

  it('intervals grow with success', () => {
    let m = newVerse('1:1', 0);
    const days: number[] = [];
    let d = 0;
    for (let i = 0; i < 5; i++) { m = review(m, d, { independentAccuracy: 1, assisted: false, stage: m.stage, missed: [] }); days.push(m.interval); d = m.due; }
    expect(days[0]).toBe(1);
    expect(days[1]).toBe(3);
    expect(days[4]).toBeGreaterThan(days[2]);
  });

  it('hides more words at each stage, deterministically', () => {
    const n = 10;
    const count = (s: 1 | 2 | 3 | 4 | 5) => hiddenMask(n, s).filter(Boolean).length;
    expect(count(1)).toBe(0);
    expect(count(2)).toBeGreaterThan(0);
    expect(count(3)).toBeGreaterThan(count(2));
    expect(count(5)).toBe(n);
    expect(hiddenMask(n, 3, 7)).toEqual(hiddenMask(n, 3, 7));
  });

  it('due list and retention', () => {
    const a = review(newVerse('1:1', 0), 0, { independentAccuracy: 1, assisted: false, stage: 1, missed: [] });
    const b = review(newVerse('1:2', 0), 0, { independentAccuracy: 0.3, assisted: false, stage: 1, missed: [0] });
    const due = dueVerses({ a, b }, 0);
    expect(due.map((x) => x.key)).toEqual(['1:2']);
    expect(retention({ a, b }, 0)).toBeCloseTo(0.5);
  });
});
