import { tokenize } from './normalize';

/**
 * Some browsers (Safari) send, in every later result of one listening session, the words they
 * already finalised before. `prev` are the words this session already finalised. Returns the new
 * part of `transcript` and what the session has finalised once this result is final.
 * A one- or two-word respelling inside the repeated part is tolerated.
 */
export function freshPart(prev: string[], transcript: string, isFinal: boolean): { fresh: string; session: string[] } {
  const all = tokenize(transcript);
  const same = prev.filter((w, k) => all[k] === w).length;
  const repeated = prev.length > 0 && prev.length <= all.length && same >= Math.max(1, Math.ceil(prev.length * 0.8));
  const fresh = repeated ? all.slice(prev.length).join(' ') : transcript;
  const session = !isFinal ? prev : repeated ? all : [...prev, ...all];
  return { fresh, session };
}
