// Arabic normalisation used ONLY for matching speech-recognition output against
// the Quranic text. The displayed Quran text is never changed by this module.
//
// Speech-to-text engines return modern standard Arabic spelling without
// diacritics ("الصلاة"), while the Uthmani script has its own orthography
// ("ٱلصَّلَوٰةَ"). We reduce both sides to a comparable letter skeleton and,
// for words written with a dagger alif or a waw/ya carrying one, we build a
// second variant so either spelling can match.

const TASHKEEL = /[ً-ٟؐ-ؚۖ-ۜ۟-۪ۨ-ۭ࣓-ࣿ]/g;
const TATWEEL = /ـ/g;
const DAGGER = 'ٰ';

function baseFold(s: string): string {
  return s
    .replace(/[ٱأإآٲٳٵ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/ء/g, '')
    .replace(/[^ء-ي]/g, ''); // keep plain Arabic letters only
}

/** Plain skeleton: diacritics, Quranic marks and the dagger alif removed. */
export function foldPlain(word: string): string {
  return baseFold(word.normalize('NFC').replace(TATWEEL, '').replace(new RegExp(DAGGER, 'g'), '').replace(TASHKEEL, ''));
}

/** Variant where a dagger alif is pronounced as a long "a" (ٱلرَّحْمَٰنِ → الرحمان, ٱلصَّلَوٰةَ → الصلاه). */
export function foldWithAlif(word: string): string {
  const w = word.normalize('NFC').replace(TATWEEL, '')
    // waw or alif-maqsura that only carries a dagger alif is read as alif
    .replace(/[وى][ً-ْ]*ٰ/g, 'ا')
    .replace(new RegExp(DAGGER, 'g'), 'ا')
    .replace(TASHKEEL, '');
  return baseFold(w);
}

/** All the spellings of one Quranic word that speech output may produce. */
export function variantsOf(word: string): string[] {
  const a = foldPlain(word);
  const b = foldWithAlif(word);
  const out = [a];
  if (b !== a) out.push(b);
  // the vocative "يا" is often written joined in the Mushaf (يَٰٓأَيُّهَا) and split by speech engines
  return out.filter(Boolean);
}

/** Normalise a token returned by a speech engine. */
export function foldSpoken(token: string): string {
  return baseFold(token.normalize('NFC').replace(TATWEEL, '').replace(TASHKEEL, '').replace(new RegExp(DAGGER, 'g'), ''));
}

/** Split a transcript into normalised tokens, dropping punctuation, digits and empty pieces. */
export function tokenize(transcript: string): string[] {
  return transcript
    .split(/[\s،؛؟.,!?;:"'()\[\]{}«»\-–—]+/)
    .map(foldSpoken)
    .filter((t) => t.length > 0);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 0..1 similarity between a spoken token and the variants of a Quranic word. */
export function similarity(spoken: string, variants: string[]): number {
  let best = 0;
  for (const v of variants) {
    if (!v || !spoken) continue;
    const d = levenshtein(spoken, v);
    const s = 1 - d / Math.max(spoken.length, v.length);
    // short words (1–2 letters) must match exactly: "من" and "ما" are different words
    const adj = Math.max(spoken.length, v.length) <= 2 && d > 0 ? 0 : s;
    if (adj > best) best = adj;
  }
  return best;
}
