// Memorization milestones: each surah is memorized on its own, and finishing a Mushaf
// page of a surah, or the whole surah, opens a review of it recited from memory.
import { getAyah } from '../quranText';
import { SURAHS } from '../../data/surahs';
import type { VerseMemory } from './srs';

export type ReviewPart = {
  scope: 'page' | 'surah';
  surah: number;
  page: number;
  keys: string[];
  /** 1-based part number; a surah review is split by Mushaf page */
  part: number;
  parts: number;
  /** stored in the app state once done, so a review is offered once */
  milestone: string;
};

/** A verse counts as learned once it was recited with a passing grade at least once. */
export const isLearned = (m: VerseMemory | undefined) => !!m && m.history.some((h) => h.grade >= 3);

/** Consecutive runs of keys from the same surah, in order ("2:1", "2:2", "3:1" → two groups). */
export function groupBySurah(keys: string[]): { surah: number; keys: string[] }[] {
  const out: { surah: number; keys: string[] }[] = [];
  for (const k of keys) {
    const su = Number(k.split(':')[0]);
    const last = out[out.length - 1];
    if (last && last.surah === su) last.keys.push(k);
    else out.push({ surah: su, keys: [k] });
  }
  return out;
}

/** The surah's verses, page by page as in the Mushaf. */
export function surahPages(surah: number): { page: number; keys: string[] }[] {
  const out: { page: number; keys: string[] }[] = [];
  for (let a = 1; a <= SURAHS[surah - 1].verses; a++) {
    const p = getAyah(surah, a).page;
    const last = out[out.length - 1];
    if (last && last.page === p) last.keys.push(`${surah}:${a}`);
    else out.push({ page: p, keys: [`${surah}:${a}`] });
  }
  return out;
}

/**
 * Reviews due after memorizing `touched` verses of `surah`:
 *  - the whole surah, split by page, once every verse of it is learned
 *  - otherwise each touched page whose verses of this surah are all learned
 */
export function milestoneReviews(surah: number, touched: string[], learned: (key: string) => boolean, done: Record<string, number>): ReviewPart[] {
  const pages = surahPages(surah);
  const surahKey = `surah:${surah}`;
  if (pages.every((p) => p.keys.every(learned))) {
    if (done[surahKey] != null) return [];
    return pages.map((p, i) => ({ scope: 'surah', surah, page: p.page, keys: p.keys, part: i + 1, parts: pages.length, milestone: surahKey }));
  }
  const touchedPages = new Set(touched.filter((k) => Number(k.split(':')[0]) === surah).map((k) => { const [s, a] = k.split(':').map(Number); return getAyah(s, a).page; }));
  return pages
    .filter((p) => touchedPages.has(p.page) && p.keys.every(learned) && done[`page:${surah}:${p.page}`] == null)
    .map((p) => ({ scope: 'page', surah, page: p.page, keys: p.keys, part: 1, parts: 1, milestone: `page:${surah}:${p.page}` }));
}
