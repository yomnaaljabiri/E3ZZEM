import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { AlignerState, AlignMode, RecitationAligner } from './align';
import { makeRecognizer, Recognizer, RecognizerErrorCode, RecognizerId } from './recognizers';
import { foldPlain } from './normalize';

export type Phase = 'idle' | 'starting' | 'listening' | 'paused' | 'error' | 'done';

/** How long without any recognised speech before we call it an interruption. */
const SILENCE_MS = 7000;
/** Pause before listening again after the engine ends an utterance (kept tiny so no words are lost). */
const RESTART_MS = 30;

/**
 * Live recitation against a list of expected words.
 * Keeps the microphone session, the aligner and the UI state in one place.
 */
export function useRecitation(expected: string[], mode: AlignMode, provider: RecognizerId) {
  const aligner = useRef<RecitationAligner>(new RecitationAligner(expected, { mode }));
  const rec = useRef<Recognizer>(makeRecognizer(provider));
  const want = useRef(false); // the user wants the mic on (we restart after engine timeouts)
  const silenceTimer = useRef<any>(null);
  const startTimer = useRef<any>(null);
  const [view, setView] = useState<AlignerState>(aligner.current.state);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<RecognizerErrorCode | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [heard, setHeard] = useState('');
  const [lastFeedback, setLastFeedback] = useState<AlignerState['events'][number] | null>(null);

  // new passage → new aligner
  const key = expected.join(' ') + mode;
  useEffect(() => {
    aligner.current = new RecitationAligner(expected, { mode });
    setView(aligner.current.state);
    setPhase('idle');
    setHeard('');
    setLastFeedback(null);
  }, [key]);

  // provider switch
  useEffect(() => {
    rec.current.abort();
    rec.current = makeRecognizer(provider);
    want.current = false;
    setPhase((p) => (p === 'done' ? p : 'idle'));
    setError(null);
  }, [provider]);

  const armSilence = () => {
    clearTimeout(silenceTimer.current);
    silenceTimer.current = setTimeout(() => want.current && setInterrupted(true), SILENCE_MS);
  };

  const begin = useCallback(async () => {
    setError(null);
    setInterrupted(false);
    const r = rec.current;
    const av = await r.available();
    if (!av.ok) { setError(av.reason ?? 'unavailable'); setPhase('error'); return; }
    const ok = await r.requestPermission();
    if (!ok) { setError('permission'); setPhase('error'); return; }
    want.current = true;
    setPhase('starting');
    const startEngine = () => {
      const from = aligner.current.state.cursor;
      // some engines (e.g. a browser without access to its speech service) never start and never fail
      clearTimeout(startTimer.current);
      startTimer.current = setTimeout(() => {
        if (!want.current || rec.current !== r) return;
        want.current = false;
        r.abort();
        setError('unavailable');
        setPhase('error');
      }, 8000);
      r.start((e) => {
        // events from a recogniser that was replaced (provider switch) are ignored
        if (rec.current !== r) return;
        if (e.type !== 'start' && e.type !== 'end') clearTimeout(startTimer.current);
        if (e.type === 'start') { clearTimeout(startTimer.current); setPhase('listening'); armSilence(); }
        if (e.type === 'speech') { setInterrupted(false); armSilence(); }
        if (e.type === 'result') {
          setInterrupted(false);
          armSilence();
          setHeard(e.transcript);
          let st = aligner.current.process(e.transcript, e.isFinal);
          // an interim result that already reaches the end with every word right is committed at once:
          // no waiting for the engine's final result (which can lag a second or more after the last word)
          const previewDone = !e.isFinal && st.cursor >= st.words.length && st.words.every((w) => w.status === 'correct' || w.status === 'revealed');
          if (previewDone) st = aligner.current.process(e.transcript, true);
          setView({ ...st, words: st.words.map((w) => ({ ...w })) });
          const ev = st.events.at(-1);
          if (ev) setLastFeedback(ev);
          if ((e.isFinal || previewDone) && aligner.current.done) {
            want.current = false;
            r.stop();
            setPhase('done');
          }
        }
        if (e.type === 'error') {
          // "no speech" and engine time-outs are normal pauses, not failures
          if (e.code === 'no-speech' || e.code === 'aborted') { setInterrupted(true); return; }
          setError(e.code);
          setPhase('error');
          want.current = false;
        }
        if (e.type === 'end') {
          // engines stop after silence (especially Android); continue while the user wants to recite
          if (want.current && !aligner.current.done) setTimeout(() => want.current && rec.current === r && startEngine(), RESTART_MS);
          else setPhase((p) => (p === 'done' || p === 'error' ? p : 'paused'));
        }
      }, {
        expected: aligner.current.expected,
        from,
        contextualStrings: Array.from(new Set(aligner.current.expected.slice(from, from + 60).map(foldPlain))),
      });
    };
    startEngine();
  }, [key, provider]);

  const pause = useCallback(() => {
    want.current = false;
    clearTimeout(silenceTimer.current);
    clearTimeout(startTimer.current);
    rec.current.stop();
    setPhase((p) => (p === 'done' ? p : 'paused'));
    setInterrupted(false);
  }, []);

  // leaving the app pauses the microphone
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active' && want.current) pause(); });
    return () => { sub.remove(); want.current = false; clearTimeout(silenceTimer.current); rec.current.abort(); };
  }, [pause]);

  const refresh = () => setView({ ...aligner.current.state, words: aligner.current.state.words.map((w) => ({ ...w })) });

  return {
    view, phase, error, interrupted, heard, lastFeedback,
    aligner: aligner.current,
    start: begin,
    pause,
    resume: begin,
    /** go back to a word and recite from there */
    retryFrom: (i: number) => { aligner.current.moveTo(i); refresh(); if (phase === 'done') setPhase('paused'); },
    /** clear a span (a verse) and recite it again */
    repeat: (from: number, to: number) => { aligner.current.resetRange(from, to); refresh(); if (phase === 'done') setPhase('paused'); },
    restart: () => { pause(); aligner.current = new RecitationAligner(expected, { mode }); refresh(); setPhase('idle'); setHeard(''); setLastFeedback(null); },
    reveal: (i: number) => { aligner.current.reveal(i); refresh(); if (aligner.current.done) { pause(); setPhase('done'); } },
    hint: (i: number) => { aligner.current.markHinted(i); refresh(); },
    markDone: () => { pause(); setPhase('done'); },
  };
}
