import type { WordState } from './align';

/** A word needs correcting if it was not recited right first time, without help. */
export const needsCorrection = (w: WordState | undefined) =>
  !!w && (w.attempts > 1 || w.assisted || w.status === 'wrong' || w.status === 'uncertain' || w.status === 'skipped' || w.status === 'revealed');

/**
 * Verses (keys) that had at least one mistake, in reading order.
 * Used for the "time to correct your mistakes" round: each one is recited again from its start.
 */
export function versesToCorrect(flow: { key: string; offset: number; words: string[] }[], words: WordState[]): string[] {
  return flow.filter((f) => words.slice(f.offset, f.offset + f.words.length).some(needsCorrection)).map((f) => f.key);
}
