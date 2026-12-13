import { describe, expect, it } from 'vitest';
import { groupBySurah, milestoneReviews, surahPages } from '../src/lib/memorize/milestones';
import { versesToCorrect } from '../src/lib/recitation/corrections';
import type { WordState } from '../src/lib/recitation/align';

describe('memorization milestones', () => {
  it('keeps each surah as its own block', () => {
    expect(groupBySurah(['66:12', '67:1', '67:2'])).toEqual([{ surah: 66, keys: ['66:12'] }, { surah: 67, keys: ['67:1', '67:2'] }]);
  });

  it('splits a surah by Mushaf page', () => {
    const pages = surahPages(67);
    expect(pages[0].page).toBe(562);
    expect(pages.flatMap((p) => p.keys).length).toBe(30);
  });

  it('offers a page review once every verse of the surah on that page is learned', () => {
    const [p1] = surahPages(67);
    const learned = new Set(p1.keys);
    const r = milestoneReviews(67, p1.keys.slice(-2), (k) => learned.has(k), {});
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ scope: 'page', page: p1.page, keys: p1.keys, milestone: `page:67:${p1.page}` });
    // not again once done
    expect(milestoneReviews(67, p1.keys.slice(-2), (k) => learned.has(k), { [`page:67:${p1.page}`]: 1 })).toHaveLength(0);
  });

  it('no page review while a verse of that page is still new', () => {
    const [p1] = surahPages(67);
    const learned = new Set(p1.keys.slice(0, -1));
    expect(milestoneReviews(67, p1.keys.slice(0, 2), (k) => learned.has(k), {})).toHaveLength(0);
  });

  it('a finished surah is reviewed in full, page by page', () => {
    const r = milestoneReviews(67, ['67:30'], () => true, {});
    expect(r.every((x) => x.scope === 'surah' && x.milestone === 'surah:67')).toBe(true);
    expect(r.map((x) => x.part)).toEqual(r.map((_, i) => i + 1));
    expect(r.flatMap((x) => x.keys).length).toBe(30);
    // a short surah on a shared page: only its own verses
    expect(milestoneReviews(112, ['112:4'], () => true, {})).toEqual([expect.objectContaining({ keys: ['112:1', '112:2', '112:3', '112:4'], parts: 1 })]);
  });
});

describe('correction round', () => {
  const w = (status: WordState['status'], attempts = 1, assisted = false): WordState => ({ status, attempts, assisted });
  it('picks only verses that had a mistake', () => {
    const flow = [{ key: '1:1', offset: 0, words: ['a', 'b'] }, { key: '1:2', offset: 2, words: ['c'] }, { key: '1:3', offset: 3, words: ['d', 'e'] }];
    const states = [w('correct'), w('correct'), w('correct', 3), w('correct'), w('revealed', 1, true)];
    expect(versesToCorrect(flow, states)).toEqual(['1:2', '1:3']);
  });
});
