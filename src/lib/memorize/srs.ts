// Spaced repetition for memorised verses, driven only by measured recitation.
//
// A verse moves through six stages (1 = full text visible … 6 = recited with
// its neighbours from memory). Opening a verse or finishing a session never
// promotes it by itself: only a graded recitation does.

export type Stage = 1 | 2 | 3 | 4 | 5 | 6;

export type VerseMemory = {
  key: string; // "surah:ayah"
  stage: Stage;
  ease: number; // SM-2 easiness, 1.3 … 2.8
  interval: number; // days until next review
  due: number; // study-day number when the verse is next due
  reps: number; // consecutive successful reviews
  lapses: number;
  attempts: number;
  lastReviewed: number | null; // study day
  lastGrade: number | null;
  history: { day: number; grade: number; accuracy: number; assisted: boolean; stage: Stage }[];
  /** word index → number of times it was missed */
  mistakes: Record<number, number>;
};

export const MASTERED_STAGE: Stage = 5;

export const newVerse = (key: string, today: number): VerseMemory => ({
  key, stage: 1, ease: 2.5, interval: 0, due: today, reps: 0, lapses: 0, attempts: 0,
  lastReviewed: null, lastGrade: null, history: [], mistakes: {},
});

/**
 * Grade 0–5 from one recitation of a verse.
 *  independentAccuracy: share of words recited correctly with no hint or reveal
 *  assisted: any hint, reveal or "listen" was used
 */
export function gradeFrom(independentAccuracy: number, assisted: boolean): number {
  let g = independentAccuracy >= 0.97 ? 5 : independentAccuracy >= 0.9 ? 4 : independentAccuracy >= 0.75 ? 3 : independentAccuracy >= 0.5 ? 2 : independentAccuracy > 0 ? 1 : 0;
  if (assisted) g = Math.min(g, 3); // help is fine, but it is not independent recall
  return g;
}

/** Words the user has to recall at a stage. Deterministic so a verse looks the same each time. */
export function hiddenMask(wordCount: number, stage: Stage, seed = 0): boolean[] {
  const mask = Array.from({ length: wordCount }, () => false);
  if (stage <= 1) return mask;
  if (stage >= 5) return mask.map(() => true);
  const ratio = stage === 2 ? 0.34 : stage === 3 ? 0.7 : 1; // stage 4: hidden, with first-letter hints
  const order = Array.from({ length: wordCount }, (_, i) => i).sort((a, b) => ((a * 7919 + seed) % 97) - ((b * 7919 + seed) % 97));
  const n = Math.max(1, Math.round(wordCount * ratio));
  for (let i = 0; i < n; i++) mask[order[i]] = true;
  return mask;
}

/** Stage 4 keeps the first letter of each word visible as a cue. */
export const showsFirstLetters = (stage: Stage) => stage === 4;

/** Required independent accuracy to pass a stage inside a session. */
export const passMark = (stage: Stage) => (stage <= 2 ? 0.85 : 0.9);

/** Update after a graded recitation (SM-2 with stage moves). */
export function review(m: VerseMemory, today: number, r: { independentAccuracy: number; assisted: boolean; stage: Stage; missed: number[] }): VerseMemory {
  const grade = gradeFrom(r.independentAccuracy, r.assisted);
  const next: VerseMemory = { ...m, mistakes: { ...m.mistakes }, history: [...m.history] };
  next.attempts++;
  for (const i of r.missed) next.mistakes[i] = (next.mistakes[i] ?? 0) + 1;
  next.history.push({ day: today, grade, accuracy: r.independentAccuracy, assisted: r.assisted, stage: r.stage });
  if (next.history.length > 30) next.history.shift();

  next.ease = Math.min(2.8, Math.max(1.3, m.ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02))));
  if (grade >= 3) {
    next.reps = m.reps + 1;
    next.interval = next.reps === 1 ? 1 : next.reps === 2 ? 3 : Math.round(Math.max(1, m.interval) * next.ease);
    if (grade >= 4 && r.stage >= m.stage) next.stage = Math.min(6, r.stage + 1) as Stage;
  } else {
    next.reps = 0;
    next.lapses = m.lapses + (m.reps > 0 ? 1 : 0);
    next.interval = 0; // review again the same day
    if (r.stage <= m.stage && m.stage > 1) next.stage = (m.stage - 1) as Stage;
  }
  next.lastReviewed = today;
  next.lastGrade = grade;
  next.due = today + next.interval;
  return next;
}

/** Mastered = reached the hidden stages and held them on two different days. */
export function isMastered(m: VerseMemory): boolean {
  if (m.stage < MASTERED_STAGE) return false;
  const good = m.history.filter((h) => h.grade >= 4 && h.stage >= 4 && !h.assisted);
  return new Set(good.map((h) => h.day)).size >= 2;
}

/** Higher = review sooner. Overdue, weak and error-prone verses first. */
export function priority(m: VerseMemory, today: number): number {
  const overdue = Math.max(0, today - m.due);
  const weakness = 5 - (m.lastGrade ?? 0);
  const errors = Object.values(m.mistakes).reduce((a, b) => a + b, 0);
  return overdue * 3 + weakness * 2 + Math.min(errors, 10) + (m.due <= today ? 5 : 0);
}

export function dueVerses(all: Record<string, VerseMemory>, today: number): VerseMemory[] {
  return Object.values(all).filter((m) => m.lastReviewed !== null && m.due <= today).sort((a, b) => priority(b, today) - priority(a, today));
}

/** Retention: share of reviews in the last 7 study days passed without help. */
export function retention(all: Record<string, VerseMemory>, today: number): number | null {
  const recent = Object.values(all).flatMap((m) => m.history.filter((h) => h.day > today - 7));
  if (!recent.length) return null;
  return recent.filter((h) => h.grade >= 3 && !h.assisted).length / recent.length;
}
