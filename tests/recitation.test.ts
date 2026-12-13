import { describe, expect, it } from 'vitest';
import { MAX_MISSES, RecitationAligner } from '../src/lib/recitation/align';
import { freshPart } from '../src/lib/recitation/transcript';
import { foldPlain, foldWithAlif, similarity, tokenize, variantsOf } from '../src/lib/recitation/normalize';
import { getAyah, getPageAyahs, splitWords, BASMALAH, hasBasmalahBefore, pageOfGlobal, globalOf, QURAN_TEXT_SHA256 } from '../src/lib/quranText';
import { createHash } from 'node:crypto';
import data from '../src/data/quran/tanzil-uthmani.json';

const words = (s: number, a: number) => splitWords(getAyah(s, a).text);

describe('bundled Quran text', () => {
  it('has 6236 verses and an unchanged checksum', () => {
    expect((data as any).verses.length).toBe(6236);
    const sha = createHash('sha256').update((data as any).verses.join('\n')).digest('hex');
    expect(sha).toBe(QURAN_TEXT_SHA256);
  });
  it('knows pages and the basmalah line', () => {
    expect(getAyah(1, 1).text).toBe(BASMALAH);
    expect(hasBasmalahBefore(67, 1)).toBe(true);
    expect(hasBasmalahBefore(9, 1)).toBe(false);
    expect(hasBasmalahBefore(1, 1)).toBe(false);
    expect(pageOfGlobal(globalOf(2, 1))).toBe(2);
    expect(pageOfGlobal(globalOf(67, 1))).toBe(562);
    expect(pageOfGlobal(globalOf(114, 6))).toBe(604);
    expect(getPageAyahs(1).length).toBe(7);
    expect(getPageAyahs(604).at(-1)?.surah).toBe(114);
  });
});

describe('normalisation for matching', () => {
  it('reduces Uthmani words to what speech engines write', () => {
    expect(foldPlain('ٱلرَّحْمَٰنِ')).toBe('الرحمن');
    expect(foldWithAlif('ٱلرَّحْمَٰنِ')).toBe('الرحمان');
    expect(variantsOf('ٱلصَّلَوٰةَ')).toContain('الصلاه');
    expect(foldPlain('عَلَىٰ')).toBe('علي');
    expect(tokenize('بسم الله، الرحمن الرحيم!')).toEqual(['بسم', 'الله', 'الرحمن', 'الرحيم']);
    expect(tokenize('إِيَّاكَ نَعْبُدُ')).toEqual(['اياك', 'نعبد']);
  });
  it('keeps short words strict', () => {
    expect(similarity('ما', variantsOf('مِن'))).toBe(0);
    expect(similarity('من', variantsOf('مِنْ'))).toBe(1);
  });
  it('the dagger-alif spelling matches the modern one', () => {
    expect(similarity('الصلاه', variantsOf('ٱلصَّلَوٰةَ'))).toBeGreaterThanOrEqual(0.8);
    expect(similarity('السماوات', variantsOf('ٱلسَّمَٰوَٰتِ'))).toBeGreaterThanOrEqual(0.8);
  });
});

describe('reading alignment', () => {
  const fatiha2 = words(1, 2); // ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ

  it('accepts a clean recitation word by word', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    a.process('الحمد لله رب العالمين', true);
    expect(a.state.words.every((w) => w.status === 'correct')).toBe(true);
    expect(a.done).toBe(true);
  });

  it('interim results preview without committing, then final commits', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    const preview = a.process('الحمد لله', false);
    expect(preview.cursor).toBe(2);
    expect(a.state.cursor).toBe(0);
    a.process('الحمد لله رب', false);
    a.process('الحمد لله رب', true);
    expect(a.state.cursor).toBe(3);
    a.process('العالمين', true);
    expect(a.done).toBe(true);
  });

  it('stays on a left-out word while it still has tries', () => {
    const w = words(2, 255);
    const a = new RecitationAligner(w, { mode: 'reading' });
    // leaves out "لَآ إِلَٰهَ": the position stays on لَآ, nothing after it is accepted yet
    a.process('الله الا', true);
    expect(a.state.words[0].status).toBe('correct');
    expect(a.state.words[1].status).toBe('wrong');
    expect(a.state.words[1].failed).toBeFalsy();
    expect(a.state.cursor).toBe(1);
    expect(a.state.words.slice(2).every((x) => x.status === 'pending')).toBe(true);
    // reading it right releases it, and the passage continues from there
    a.process('لا اله الا هو الحي القيوم', true);
    expect(a.state.words[1].status).toBe('correct');
    expect(a.state.cursor).toBe(7);
    expect(a.summary().mistakeIndexes).toContain(1);
  });

  it(`after ${MAX_MISSES} tries a left-out word turns red and the reader moves on`, () => {
    const w = words(2, 255);
    const a = new RecitationAligner(w, { mode: 'reading' });
    a.process('الله الا هو الحي القيوم', true);
    const st = a.state.words;
    expect(st[1].status).toBe('wrong');
    expect(st[1].failed).toBe(true);
    expect(st[2].failed).toBe(true);
    expect(st.slice(3, 7).every((x) => x.status === 'correct')).toBe(true);
    expect(a.state.cursor).toBe(7); // caught up with the reader
    expect(a.summary().mistakeIndexes).toEqual(expect.arrayContaining([1, 2]));
    // the reader can still go back to the red words with fresh tries
    a.moveTo(1);
    a.process('لا اله', true);
    expect(a.state.words[1].status).toBe('correct');
    expect(a.state.words[2].status).toBe('correct');
    expect(a.state.cursor).toBe(7);
  });

  it(`a word said wrong ${MAX_MISSES} times turns red and the next one opens`, () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    a.process('الحمد لله سبحان', true);
    for (let k = 1; k < MAX_MISSES; k++) {
      expect(a.state.cursor).toBe(2);
      a.process('سبحان', true);
    }
    expect(a.state.words[2].status).toBe('wrong');
    expect(a.state.words[2].failed).toBe(true);
    expect(a.state.cursor).toBe(3);
        a.process('العالمين', true);
    expect(a.done).toBe(true);
  });

  it('memorization never gives up on a word', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'memorization' });
    for (let k = 0; k < MAX_MISSES + 3; k++) a.process(k ? 'سبحان' : 'الحمد لله سبحان', true);
    expect(a.state.cursor).toBe(2);
    expect(a.state.words[2].failed).toBeFalsy();
  });

  it('with skipping switched on, marks skipped words and keeps them open', () => {
    const w = words(2, 255);
    const a = new RecitationAligner(w, { mode: 'reading', lookahead: 6 });
    // skip "لَآ إِلَٰهَ" — jump from ٱللَّهُ straight to إِلَّا هُوَ
    a.process('الله الا هو الحي القيوم', true);
    const st = a.state.words.map((x) => x.status);
    expect(st[0]).toBe('correct');
    expect(st[1]).toBe('skipped');
    expect(st[2]).toBe('skipped');
    expect(st[3]).toBe('correct');
    expect(a.done).toBe(false);
    expect(a.firstOpen()).toBe(1);
    // retry the skipped words
    a.moveTo(1);
    a.process('لا اله', true);
    expect(a.state.words[1].status).toBe('correct');
    expect(a.state.words[2].status).toBe('correct');
    expect(a.state.cursor).toBe(7); // jumps over the already confirmed words
  });

  it('counts repeated words without penalty', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    a.process('الحمد لله رب', true);
    a.process('رب العالمين', true);
    expect(a.state.repeats).toBe(1);
    expect(a.done).toBe(true);
    expect(a.summary().mistakes).toBe(0);
  });

  it('flags a substitution and does not advance', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    a.process('الحمد لله سبحان', true);
    expect(a.state.cursor).toBe(2);
    expect(a.state.words[2].status).toBe('wrong');
    expect(a.state.words[2].heard).toBe('سبحان');
    a.process('رب العالمين', true);
    expect(a.state.words[2].status).toBe('correct');
    expect(a.summary().mistakeIndexes).toEqual([2]);
  });

  it('treats a near miss as uncertain, never as correct', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    a.process('الحمد لله رب العالم', true); // last word cut short
    expect(a.state.words[3].status).toBe('uncertain');
    expect(a.state.cursor).toBe(3);
    expect(a.done).toBe(false);
  });

  it('handles an engine that splits the joined vocative يَٰٓأَيُّهَا', () => {
    const w = words(2, 21).slice(0, 2); // يَٰٓأَيُّهَا ٱلنَّاسُ
    const a = new RecitationAligner(w, { mode: 'reading' });
    a.process('يا أيها الناس', true);
    expect(a.done).toBe(true);
  });

  it('ignores silence and filler sounds', () => {
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    a.process('', true);
    a.process('امم', true);
    expect(a.state.cursor).toBe(0);
    expect(a.state.words.every((x) => x.status === 'pending')).toBe(true);
  });

  it('aligns a full page read in several utterances', () => {
    const ayahs = getPageAyahs(562); // start of Al-Mulk
    const all = ayahs.flatMap((x) => splitWords(x.text));
    const a = new RecitationAligner(all, { mode: 'reading' });
    // simulate an engine output: plain spelling without diacritics, 5 words per utterance
    const plain = all.map((w) => variantsOf(w)[0]);
    for (let i = 0; i < plain.length; i += 5) a.process(plain.slice(i, i + 5).join(' '), true);
    expect(a.summary().correct).toBe(all.length);
    expect(a.done).toBe(true);
  });
});

describe('memorization alignment', () => {
  const v = words(112, 1); // قُلْ هُوَ ٱللَّهُ أَحَدٌ

  it('never jumps ahead: a skipped word stays hidden and is flagged', () => {
    const a = new RecitationAligner(v, { mode: 'memorization' });
    a.process('قل الله احد', true);
    expect(a.state.words[0].status).toBe('correct');
    expect(a.state.words[1].status).toBe('wrong'); // هُوَ was skipped
    expect(a.state.words[2].status).toBe('pending'); // not revealed
    expect(a.state.cursor).toBe(1);
  });

  it('revealed words count as assisted, not independent', () => {
    const a = new RecitationAligner(v, { mode: 'memorization' });
    a.process('قل', true);
    a.reveal(1);
    a.process('الله احد', true);
    const s = a.summary();
    expect(a.done).toBe(true);
    expect(s.revealed).toBe(1);
    expect(s.independent).toBe(3);
    expect(s.independentAccuracy).toBeCloseTo(0.75);
  });

  it('a first-letter hint still requires recitation', () => {
    const a = new RecitationAligner(v, { mode: 'memorization' });
    a.markHinted(0);
    expect(a.state.words[0].status).toBe('pending');
    a.process('قل هو الله احد', true);
    expect(a.summary().independent).toBe(3);
  });
});

describe('repeated transcripts (Safari)', () => {
  it('keeps only the new words when the engine repeats what it already finalised', () => {
    let r = freshPart([], 'الحمد لله', true);
    expect(r.fresh).toBe('الحمد لله');
    r = freshPart(r.session, 'الحمد لله رب العالمين', false);
    expect(tokenize(r.fresh)).toEqual(tokenize('رب العالمين'));
  });
  it('passes results through when the engine sends each phrase on its own (Chrome)', () => {
    const r = freshPart(tokenize('الحمد لله'), 'رب العالمين', true);
    expect(r.fresh).toBe('رب العالمين');
    expect(r.session).toEqual(tokenize('الحمد لله رب العالمين'));
  });
  it('a repeated phrase that feeds the aligner twice is harmless', () => {
    const fatiha2 = words(1, 2);
    const a = new RecitationAligner(fatiha2, { mode: 'reading' });
    let prev: string[] = [];
    for (const [t, fin] of [['الحمد لله', true], ['الحمد لله رب', false], ['الحمد لله رب العالمين', true]] as const) {
      const r = freshPart(prev, t, fin);
      prev = r.session;
      a.process(r.fresh, fin);
    }
    expect(a.done).toBe(true);
    expect(a.summary().mistakes).toBe(0);
  });
});

describe('tap a word to read it again while the mic keeps running', () => {
  // what useRecitation does: results go through freshPart; a tap moves the cursor and skips all heard so far
  const run = (steps: ([string, boolean] | ['tap', number])[]) => {
    const a = new RecitationAligner(words(1, 2), { mode: 'reading' });
    let session: string[] = [];
    let last: string[] = [];
    for (const st of steps) {
      if (st[0] === 'tap') { a.moveTo(st[1] as number); session = last; continue; }
      const [t, fin] = st as [string, boolean];
      const r = freshPart(session, t, fin);
      session = r.session;
      last = tokenize(t);
      a.process(r.fresh, fin);
    }
    return a;
  };
  it('Safari (each result repeats the whole session)', () => {
    const a = run([['الحمد لله', true], ['الحمد لله سبحان', false], ['tap', 2], ['الحمد لله سبحان رب', false], ['الحمد لله سبحان رب العالمين', true]]);
    expect(a.state.words[2].status).toBe('correct');
    expect(a.done).toBe(true);
  });
  it('Chrome (each phrase on its own)', () => {
    const a = run([['الحمد لله', true], ['سبحان', false], ['tap', 2], ['سبحان رب', false], ['سبحان رب العالمين', true]]);
    expect(a.state.words[2].status).toBe('correct');
    expect(a.done).toBe(true);
  });
  it('going back to an earlier word does not re-count what was said before the tap', () => {
    const a = run([['الحمد لله رب', false], ['tap', 0], ['الحمد لله رب الحمد', false], ['الحمد لله رب الحمد لله رب العالمين', true]]);
    expect(a.done).toBe(true);
    expect(a.state.words.every((w) => w.status === 'correct')).toBe(true);
  });
});
