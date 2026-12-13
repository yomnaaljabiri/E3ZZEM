// Verified offline Quran text (Tanzil Uthmani), the same source that
// api.alquran.cloud serves as "quran-uthmani". The text is never generated or
// edited by the app; see src/data/quran/tanzil-uthmani.json for provenance and
// the cross-check against the King Fahd Complex Hafs text.
import data from '../data/quran/tanzil-uthmani.json';
import { SURAHS } from '../data/surahs';

export type QAyah = {
  surah: number;
  ayah: number;
  /** global 1-based number (1..6236), used for audio URLs */
  global: number;
  text: string;
  page: number;
  juz: number;
};

const VERSES: string[] = (data as any).verses;
const PAGE_START: number[] = (data as any).pageStart; // global index where page p (1..604) starts
const JUZ_START: number[] = (data as any).juzStart;
export const BASMALAH: string = (data as any).basmalah;
export const QURAN_TEXT_SHA256: string = (data as any).sha256;
const PREFIXED = new Set<number>((data as any).basmalahPrefixed);

// global offset of each surah's first ayah (0-based)
const SURAH_OFFSET: number[] = [];
{
  let acc = 0;
  for (const s of SURAHS) { SURAH_OFFSET.push(acc); acc += s.verses; }
}

export const globalOf = (surah: number, ayah: number) => SURAH_OFFSET[surah - 1] + ayah; // 1-based

function upperBound(arr: number[], x: number) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] <= x) lo = mid + 1; else hi = mid; }
  return lo; // count of starts <= x
}

export const pageOfGlobal = (g: number) => Math.max(1, upperBound(PAGE_START, g));
export const juzOfGlobal = (g: number) => Math.max(1, upperBound(JUZ_START, g));

export function fromGlobal(g: number): { surah: number; ayah: number } {
  const s = Math.max(1, upperBound(SURAH_OFFSET.map((o) => o + 1), g));
  return { surah: s, ayah: g - SURAH_OFFSET[s - 1] };
}

export function getAyah(surah: number, ayah: number): QAyah {
  const g = globalOf(surah, ayah);
  return { surah, ayah, global: g, text: VERSES[g - 1], page: pageOfGlobal(g), juz: juzOfGlobal(g) };
}

/** Does this verse start a surah that is preceded by a basmalah line (not part of the verse)? */
export const hasBasmalahBefore = (surah: number, ayah: number) => ayah === 1 && PREFIXED.has(surah);

export function getPageAyahs(page: number): QAyah[] {
  const from = PAGE_START[page - 1];
  const to = page < 604 ? PAGE_START[page] - 1 : 6236;
  const out: QAyah[] = [];
  for (let g = from; g <= to; g++) {
    const { surah, ayah } = fromGlobal(g);
    out.push({ surah, ayah, global: g, text: VERSES[g - 1], page, juz: juzOfGlobal(g) });
  }
  return out;
}

/** Split a verse into display words exactly as written (no characters changed). */
export const splitWords = (text: string) => text.split(' ').filter(Boolean);

/** Reciters served by cdn.islamic.network (alquran.cloud audio editions) at 128 kbps. */
export const RECITERS = [
  { id: 'ar.alafasy', ar: 'مشاري العفاسي', en: 'Mishary Alafasy' },
  { id: 'ar.husary', ar: 'محمود خليل الحصري', en: 'Mahmoud Khalil Al-Husary' },
  { id: 'ar.minshawi', ar: 'محمد صديق المنشاوي', en: 'Mohamed Siddiq Al-Minshawi' },
  { id: 'ar.mahermuaiqly', ar: 'ماهر المعيقلي', en: 'Maher Al-Muaiqly' },
  { id: 'ar.muhammadayyoub', ar: 'محمد أيوب', en: 'Muhammad Ayyoub' },
] as const;

export const ayahAudioUrl = (global: number, reciter = 'ar.alafasy') => `https://cdn.islamic.network/quran/audio/128/${reciter}/${global}.mp3`;
