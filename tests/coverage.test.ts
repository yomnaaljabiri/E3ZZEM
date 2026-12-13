import { describe, expect, it } from 'vitest';
import { RecitationAligner } from '../src/lib/recitation/align';
import { getAyah, splitWords } from '../src/lib/quranText';
import { SURAHS } from '../src/data/surahs';

// A stand-in for speech-engine output that is independent of our own normaliser:
// strip every combining mark, keep hamza forms and ta marbuta as an engine writes them,
// and spell dagger-alif words both ways (السماوات / الرحمن) alternately.
function engineSpelling(word: string, k: number): string {
  let w = word.normalize('NFD');
  w = k % 2 ? w.replace(/[وى]ٰ/g, 'ا').replace(/ٰ/g, 'ا') : w.replace(/ٰ/g, '');
  w = w.replace(/[̀-ًͯ-ٟۖ-ۭـ]/g, '').replace(/ٱ/g, 'ا');
  return w.normalize('NFC');
}

function recite(surah: number) {
  let total = 0, ok = 0; const misses: string[] = [];
  for (let a = 1; a <= SURAHS[surah - 1].verses; a++) {
    const words = splitWords(getAyah(surah, a).text);
    const al = new RecitationAligner(words, { mode: 'reading' });
    al.process(words.map((w, i) => engineSpelling(w, i + a)).join(' '), true);
    total += words.length;
    al.state.words.forEach((w, i) => (w.status === 'correct' ? ok++ : misses.push(`${surah}:${a} ${words[i]} → ${engineSpelling(words[i], i + a)}`)));
  }
  return { total, ok, misses };
}

describe('coverage on real surahs with engine-style spelling', () => {
  for (const s of [1, 18, 36, 67, 78, 112]) {
    it(`surah ${s}`, () => {
      const r = recite(s);
      if (r.misses.length) console.log(r.misses.slice(0, 8).join('\n'));
      expect(r.ok / r.total).toBeGreaterThan(0.98);
    });
  }
});
