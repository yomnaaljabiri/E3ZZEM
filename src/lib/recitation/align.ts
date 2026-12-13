// Word-level alignment of live recitation against the expected Quranic words.
//
// Speech engines stream "interim" transcripts that grow and get revised, then a
// "final" transcript per utterance. Each utterance is aligned against the
// expected words from the position confirmed before it began, so re-processing
// a growing interim transcript is idempotent. Only final results are committed.
//
// Rules that matter for honesty:
//  - A word is marked correct only above CORRECT_AT similarity. Anything weaker
//    is "uncertain" and the position does not advance.
//  - Nothing is ever treated as correct just because speech was detected.
//  - Memorization: the position never moves past a word that was not recited
//    correctly; a mistake stays open until the word is read right.
//  - Reading: a word gets MAX_MISSES tries. If it is still not right, it is
//    marked red (status 'wrong', failed) and the position catches up with the
//    reader. Tapping the word goes back to it with fresh tries.

import { similarity, tokenize, variantsOf } from './normalize';

export type WordStatus = 'pending' | 'correct' | 'uncertain' | 'wrong' | 'skipped' | 'revealed';

export type AlignMode = 'reading' | 'memorization';

export type WordState = {
  status: WordStatus;
  /** what the engine heard when this word was wrong/uncertain */
  heard?: string;
  attempts: number;
  /** the user needed a hint (first letter) or a manual reveal for this word */
  assisted: boolean;
  /** misses since the reader last came to this word (reset when going back to it) */
  misses?: number;
  /** reading: still wrong after all its tries, so the reader moved on (shown red) */
  failed?: boolean;
};

/** Reading: tries a word gets before it is marked red and the reader moves on. */
export const MAX_MISSES = 3;

export type AlignEvent =
  | { type: 'correct'; index: number }
  | { type: 'skipped'; indexes: number[] }
  | { type: 'repeat'; index: number }
  | { type: 'wrong'; index: number; heard: string; left?: number }
  | { type: 'uncertain'; index: number; heard: string; score: number; left?: number }
  | { type: 'missed'; index: number }
  /** the reader tapped a word to read it again */
  | { type: 'retry'; index: number };

export type AlignerOptions = {
  mode: AlignMode;
  /** similarity needed to accept a word */
  correctAt?: number;
  /** similarity from which a mismatch is reported as "uncertain" rather than "wrong" */
  uncertainAt?: number;
  /** how far ahead (in words) a reader may jump past unread words; 0 (default) = never, a mistake must be fixed first */
  lookahead?: number;
  /** reading: tries before a word is given up on (default MAX_MISSES); memorization never gives up */
  maxMisses?: number;
};

export type AlignerState = {
  words: WordState[];
  cursor: number; // first word not yet confirmed
  repeats: number;
  events: AlignEvent[];
};

// hesitation sounds only; short real words (هم، ام، ها) must never be dropped
const NOISE = new Set(['اا', 'ااا', 'مم', 'ممم', 'امم', 'اممم', 'اه', 'اهه']);

export class RecitationAligner {
  readonly expected: string[];
  private readonly vars: string[][];
  private readonly opts: Required<AlignerOptions>;
  private committed: AlignerState;
  private anchor: number; // cursor when the current utterance started

  constructor(expectedWords: string[], options: AlignerOptions) {
    this.expected = expectedWords;
    this.vars = expectedWords.map(variantsOf);
    this.opts = {
      mode: options.mode,
      correctAt: options.correctAt ?? 0.8,
      uncertainAt: options.uncertainAt ?? 0.55,
      lookahead: options.mode === 'memorization' ? 0 : options.lookahead ?? 0,
      maxMisses: options.mode === 'memorization' ? Infinity : options.maxMisses ?? MAX_MISSES,
    };
    this.committed = {
      words: expectedWords.map(() => ({ status: 'pending', attempts: 0, assisted: false })),
      cursor: 0,
      repeats: 0,
      events: [],
    };
    this.anchor = 0;
  }

  get state(): AlignerState { return this.committed; }
  get done(): boolean { return this.committed.cursor >= this.expected.length && !this.committed.words.some((w) => w.status === 'skipped'); }

  /** Align one utterance. Interim results return a preview without committing. */
  process(transcript: string, isFinal: boolean): AlignerState {
    const base = this.clone(this.committed);
    base.cursor = this.anchor;
    const tokens = tokenize(transcript).filter((t) => !NOISE.has(t));
    const next = this.alignTokens(base, tokens);
    if (isFinal) {
      this.committed = next;
      this.anchor = next.cursor;
    }
    return next;
  }

  private alignTokens(st: AlignerState, tokens: string[]): AlignerState {
    const { correctAt, uncertainAt, lookahead, mode, maxMisses } = this.opts;
    const n = this.expected.length;
    const score = (tok: string, idx: number) => (idx < n ? similarity(tok, this.vars[idx]) : 0);
    const scoreJoined = (tok: string, idx: number) => (idx + 1 < n ? similarity(tok, this.vars[idx].map((v, k) => v + (this.vars[idx + 1][k] ?? this.vars[idx + 1][0]))) : 0);

    // the first token of this utterance that matched a later word while stuck on the cursor:
    // when the word is given up, the reader is already there, so alignment resumes from it
    let stuckOn = -1;
    let firstJump: { t: number; k: number } | null = null;
    // one more miss on word i; true when it has used all its tries
    const miss = (i: number, tok: string, kind: 'wrong' | 'uncertain', s0: number) => {
      const w = st.words[i];
      if (w.status !== 'revealed') w.status = kind;
      w.heard = tok; w.attempts++; w.misses = (w.misses ?? 0) + 1;
      const left = Number.isFinite(maxMisses) ? Math.max(0, maxMisses - w.misses) : undefined;
      st.events.push(kind === 'wrong' ? { type: 'wrong', index: i, heard: tok, left } : { type: 'uncertain', index: i, heard: tok, score: s0, left });
      return w.misses >= maxMisses;
    };
    // give up on word i (and the words the reader jumped over); returns the token to continue from
    const giveUp = (i: number, t: number) => {
      const upto = firstJump ? i + firstJump.k : i + 1;
      for (let q = i; q < upto; q++) {
        const w = st.words[q];
        if (w.status === 'correct' || w.status === 'revealed') continue;
        w.status = 'wrong'; w.failed = true;
        st.events.push({ type: 'missed', index: q });
      }
      st.cursor = upto;
      this.skipClosed(st);
      return firstJump ? firstJump.t : t + 1;
    };

    let t = 0;
    while (t < tokens.length) {
      const i = st.cursor;
      if (i !== stuckOn) { stuckOn = i; firstJump = null; }
      if (i >= n) {
        // reading past the end: treat as repetition of the last words
        st.repeats++;
        t++;
        continue;
      }
      const tok = tokens[t];
      const two = t + 1 < tokens.length ? tok + tokens[t + 1] : null;

      // 1. exact position
      const s0 = score(tok, i);
      if (s0 >= correctAt) { this.accept(st, i); t++; continue; }
      // 2. engine split one Quranic word into two tokens (يا أيها → يٰأيها)
      //    (not when the second token alone already is this word: then the first one was a repeat or noise)
      if (two && score(two, i) >= correctAt && score(tokens[t + 1], i) < correctAt) { this.accept(st, i); t += 2; continue; }
      // 3. engine merged two Quranic words into one token
      if (scoreJoined(tok, i) >= correctAt) { this.accept(st, i); this.accept(st, i + 1); t++; continue; }

      // 4. a repeat of something just confirmed (people often restart a phrase)
      let repeated = -1;
      for (let j = Math.max(0, i - 4); j < i; j++) if (st.words[j].status === 'correct' && score(tok, j) >= correctAt) repeated = j;
      if (repeated >= 0) { st.repeats++; st.events.push({ type: 'repeat', index: repeated }); t++; continue; }

      // 5. jumped ahead: a confident match a few words later
      let jump = -1;
      for (let k = 1; k <= 3 && i + k < n; k++) {
        if (score(tok, i + k) >= Math.max(correctAt, 0.85)) {
          // require the following token to agree too when jumping more than one word
          const follow = t + 1 < tokens.length ? score(tokens[t + 1], i + k + 1) : 1;
          if (k === 1 || follow >= correctAt) { jump = k; break; }
        }
      }
      if (jump > 0 && mode === 'reading' && lookahead > 0 && jump <= lookahead) {
        const skipped = Array.from({ length: jump }, (_, q) => i + q);
        for (const q of skipped) st.words[q].status = 'skipped';
        st.events.push({ type: 'skipped', indexes: skipped });
        this.accept(st, i + jump, true);
        t++;
        continue;
      }
      if (jump > 0) {
        // The word was left out: flag it and stay on it (in memorization it stays hidden).
        // In reading, once its tries are used up it turns red and the reader moves on.
        if (!firstJump) firstJump = { t, k: jump };
        t = miss(i, tok, 'wrong', s0) ? giveUp(i, t) : t + 1;
        continue;
      }

      // 6. close but not confident enough → uncertain, do not advance
      if (s0 >= uncertainAt) {
        t = miss(i, tok, 'uncertain', s0) ? giveUp(i, t) : t + 1;
        continue;
      }

      // 7. a substitution (a different word) – ignore stray very short sounds
      if (tok.length >= 2 && miss(i, tok, 'wrong', s0)) { t = giveUp(i, t); continue; }
      t++;
    }
    return st;
  }

  private accept(st: AlignerState, idx: number, afterSkip = false) {
    const w = st.words[idx];
    w.status = w.status === 'revealed' ? 'revealed' : 'correct';
    w.attempts++;
    w.heard = undefined;
    w.failed = false;
    w.misses = 0;
    st.events.push({ type: 'correct', index: idx });
    // the position moves past this word; skipped words behind it stay marked
    st.cursor = Math.max(st.cursor, idx + 1);
    // advance over any words already done earlier (e.g. after retrying a skipped or red word)
    if (!afterSkip) this.skipClosed(st);
  }

  /**
   * Moves the cursor over words already right or revealed. It stops at a red word, so a reader
   * who went back can fix a run of red words in one go; a red word whose tries are used up turns
   * red again at the next miss, so a reader who just carries on is never held there.
   */
  private skipClosed(st: AlignerState) {
    while (st.cursor < st.words.length && ['correct', 'revealed'].includes(st.words[st.cursor].status)) st.cursor++;
  }

  /** Go back to a word (retry a skipped/wrong word, repeat a verse, restart). */
  moveTo(index: number) {
    const i = Math.max(0, Math.min(index, this.expected.length));
    // going back to a word gives it fresh tries
    const w = this.committed.words[i];
    if (w) w.misses = 0;
    this.committed.cursor = i;
    this.anchor = i;
  }

  /** Reset a range to pending (repeat a verse / restart the passage). */
  resetRange(from: number, to: number) {
    for (let i = from; i < to && i < this.committed.words.length; i++) this.committed.words[i] = { status: 'pending', attempts: 0, assisted: false };
    this.moveTo(from);
  }

  /** Learning aid: show a word without recitation. Counted as assisted, never as independent recall. */
  reveal(index: number) {
    const w = this.committed.words[index];
    if (!w) return;
    w.status = 'revealed';
    w.assisted = true;
    if (index === this.committed.cursor) {
      this.committed.cursor++;
      while (this.committed.cursor < this.committed.words.length && ['correct', 'revealed'].includes(this.committed.words[this.committed.cursor].status)) this.committed.cursor++;
      this.anchor = this.committed.cursor;
    }
  }

  /** Learning aid: the first letter was shown. The word still has to be recited. */
  markHinted(index: number) {
    const w = this.committed.words[index];
    if (w) w.assisted = true;
  }

  /** Index of the first word still needing attention (skipped first, then the cursor). */
  firstOpen(): number {
    const sk = this.committed.words.findIndex((w) => w.status === 'skipped');
    return sk >= 0 ? sk : this.committed.cursor;
  }

  summary() {
    const w = this.committed.words;
    const total = w.length;
    const correct = w.filter((x) => x.status === 'correct').length;
    const independent = w.filter((x) => x.status === 'correct' && !x.assisted).length;
    const revealed = w.filter((x) => x.status === 'revealed').length;
    const skipped = w.filter((x) => x.status === 'skipped').length;
    const mistakes = w.filter((x) => x.attempts > 1 || x.status === 'wrong' || x.status === 'uncertain').length;
    return {
      total, correct, independent, revealed, skipped, mistakes,
      repeats: this.committed.repeats,
      accuracy: total ? correct / total : 0,
      independentAccuracy: total ? independent / total : 0,
      mistakeIndexes: w.map((x, i) => (x.attempts > 1 || x.status === 'wrong' || x.status === 'uncertain' ? i : -1)).filter((i) => i >= 0),
    };
  }

  private clone(s: AlignerState): AlignerState {
    return { words: s.words.map((w) => ({ ...w })), cursor: s.cursor, repeats: s.repeats, events: [] };
  }
}
