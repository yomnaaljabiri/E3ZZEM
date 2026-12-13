import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { AlignerState, AlignMode, RecitationAligner } from './align';
import { makeRecognizer, Recognizer, RecognizerErrorCode, RecognizerId } from './recognizers';
import { foldPlain, tokenize } from './normalize';
import { freshPart } from './transcript';

export type Phase = 'idle' | 'starting' | 'listening' | 'paused' | 'error' | 'done';

/** How long without any recognised speech before we call it an interruption. */
const SILENCE_MS = 7000;
/**
 * Pause before listening again after the engine ends an utterance. Kept tiny on phones so no words
 * are lost; browsers (Safari especially) refuse a new session while the last one is still closing.
 */
const RESTART_MS = Platform.OS === 'web' ? 300 : 30;
/** Errors that a new attempt cannot fix: everything else (network blips, a busy engine, silence) is retried. */
const FATAL = new Set<RecognizerErrorCode>(['permission', 'language', 'unavailable']);
/** Failed attempts in a row (with no speech heard in between) before the mic gives up and says why. */
const MAX_RETRIES = 6;

/**
 * Live recitation against a list of expected words.
 * Keeps the microphone session, the aligner and the UI state in one place.
 */
export function useRecitation(expected: string[], mode: AlignMode, provider: RecognizerId, opts: {
  /**
   * Keep the mic on when a passage is finished, so the next passage (set by the caller) is heard
   * without starting the mic again. Safari only lets a page start the mic from a tap: a mic started
   * by the app on its own looks on but hears nothing.
   */
  stayOn?: boolean;
} = {}) {
  const stayOn = useRef(!!opts.stayOn);
  useEffect(() => { stayOn.current = !!opts.stayOn; }, [opts.stayOn]);
  const aligner = useRef<RecitationAligner>(new RecitationAligner(expected, { mode }));
  const rec = useRef<Recognizer>(makeRecognizer(provider));
  const want = useRef(false); // the user wants the mic on (we restart after engine timeouts)
  const silenceTimer = useRef<any>(null);
  const startTimer = useRef<any>(null);
  const restartTimer = useRef<any>(null);
  const failures = useRef(0); // failed attempts in a row
  const lastError = useRef<RecognizerErrorCode | null>(null);
  // words this engine session already sent as final: some browsers (Safari) repeat them at the start of every later result
  const sessionWords = useRef<string[]>([]);
  // every word of the latest result of this session (interim included), to skip them after a tap to re-read
  const lastWords = useRef<string[]>([]);
  // each engine session gets a number; events from an older session are ignored
  const gen = useRef(0);
  const beginning = useRef(false);
  const [view, setView] = useState<AlignerState>(aligner.current.state);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<RecognizerErrorCode | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [heard, setHeard] = useState('');
  const [lastFeedback, setLastFeedback] = useState<AlignerState['events'][number] | null>(null);

  const armSilence = () => {
    clearTimeout(silenceTimer.current);
    silenceTimer.current = setTimeout(() => want.current && setInterrupted(true), SILENCE_MS);
  };

  // new passage → new aligner
  const key = expected.join(' ') + mode;
  useEffect(() => {
    aligner.current = new RecitationAligner(expected, { mode });
    setView(aligner.current.state);
    setHeard('');
    setLastFeedback(null);
    setInterrupted(false);
    if (want.current) {
      // the mic is still on (stayOn): carry on with the new passage, skipping what was heard before it
      sessionWords.current = lastWords.current;
      setPhase('listening');
      armSilence();
    } else setPhase('idle');
  }, [key]);

  // provider switch
  useEffect(() => {
    rec.current.abort();
    rec.current = makeRecognizer(provider);
    want.current = false;
    setPhase((p) => (p === 'done' ? p : 'idle'));
    setError(null);
  }, [provider]);


  const begin = useCallback(async () => {
    // already on, or a start is under way: never run two mic sessions at once
    if (want.current || beginning.current) return;
    beginning.current = true;
    try { await beginNow(); } finally { beginning.current = false; }
  }, [key, provider]);
  const beginNow = async () => {
    setError(null);
    setInterrupted(false);
    const r = rec.current;
    const av = await r.available();
    if (!av.ok) { setError(av.reason ?? 'unavailable'); setPhase('error'); return; }
    const ok = await r.requestPermission();
    if (!ok) { setError('permission'); setPhase('error'); return; }
    want.current = true;
    failures.current = 0;
    setPhase('starting');
    let firstStart = true;
    const giveUp = (code: RecognizerErrorCode) => {
      want.current = false;
      clearTimeout(restartTimer.current);
      clearTimeout(startTimer.current);
      r.abort();
      setError(code);
      setPhase('error');
    };
    // one place that starts the engine again (after it ends by itself, or after a passing error)
    const restartSoon = () => {
      clearTimeout(restartTimer.current);
      if (!want.current || (aligner.current.done && !stayOn.current)) return;
      // wait a little longer after each failure in a row
      restartTimer.current = setTimeout(() => want.current && rec.current === r && startEngine(), RESTART_MS + failures.current * 400);
    };
    const startEngine = () => {
      const from = aligner.current.state.cursor;
      const my = ++gen.current;
      sessionWords.current = [];
      lastWords.current = [];
      // some engines (e.g. a browser without access to its speech service) never start and never fail
      clearTimeout(startTimer.current);
      startTimer.current = setTimeout(() => {
        if (!want.current || rec.current !== r) return;
        if (firstStart) { giveUp('unavailable'); return; }
        // a restart that hangs: try again rather than switching the mic off
        failures.current++;
        if (failures.current > MAX_RETRIES) { giveUp(lastError.current ?? 'unavailable'); return; }
        r.abort();
        restartSoon();
      }, 8000);
      r.start((e) => {
        // events from a recogniser that was replaced (provider switch) or an older session are ignored
        if (rec.current !== r || gen.current !== my) return;
        if (e.type !== 'start' && e.type !== 'end') clearTimeout(startTimer.current);
        if (e.type === 'start') { clearTimeout(startTimer.current); firstStart = false; setPhase('listening'); armSilence(); }
        if (e.type === 'speech') { failures.current = 0; setInterrupted(false); armSilence(); }
        if (e.type === 'result') {
          failures.current = 0;
          setInterrupted(false);
          armSilence();
          // drop what this session already finalised if the engine repeats it at the start
          const { fresh, session } = freshPart(sessionWords.current, e.transcript, e.isFinal);
          sessionWords.current = session;
          lastWords.current = tokenize(e.transcript);
          setHeard(fresh);
          let st = aligner.current.process(fresh, e.isFinal);
          // an interim result that already reaches the end with every word right is committed at once:
          // no waiting for the engine's final result (which can lag a second or more after the last word)
          const previewDone = !e.isFinal && st.cursor >= st.words.length && st.words.every((w) => w.status === 'correct' || w.status === 'revealed');
          if (previewDone) st = aligner.current.process(fresh, true);
          setView({ ...st, words: st.words.map((w) => ({ ...w })) });
          const ev = st.events.at(-1);
          if (ev) setLastFeedback(ev);
          if ((e.isFinal || previewDone) && aligner.current.done) {
            if (!stayOn.current) { want.current = false; r.stop(); }
            setPhase('done');
          }
        }
        if (e.type === 'error') {
          if (!want.current) return;
          // a blocked mic or a missing language can't be fixed by trying again
          if (FATAL.has(e.code)) { giveUp(e.code); return; }
          // silence, time-outs, a busy engine, a network blip: keep listening (the 'end' that follows restarts it)
          if (e.code !== 'no-speech' && e.code !== 'aborted') {
            failures.current++;
            lastError.current = e.code;
            if (failures.current > MAX_RETRIES) { giveUp(e.code); return; }
          }
          setInterrupted(true);
          restartSoon();
        }
        if (e.type === 'end') {
          // engines stop after silence (especially Android and Safari); continue while the user wants to recite
          if (want.current && (!aligner.current.done || stayOn.current)) restartSoon();
          else setPhase((p) => (p === 'done' || p === 'error' ? p : 'paused'));
        }
      }, {
        expected: aligner.current.expected,
        from,
        contextualStrings: Array.from(new Set(aligner.current.expected.slice(from, from + 60).map(foldPlain))),
      });
    };
    startEngine();
  };

  const pause = useCallback(() => {
    want.current = false;
    clearTimeout(silenceTimer.current);
    clearTimeout(startTimer.current);
    clearTimeout(restartTimer.current);
    rec.current.stop();
    setPhase((p) => (p === 'done' ? p : 'paused'));
    setInterrupted(false);
  }, []);

  // leaving the app pauses the microphone
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active' && want.current) pause(); });
    return () => { sub.remove(); want.current = false; clearTimeout(silenceTimer.current); clearTimeout(restartTimer.current); clearTimeout(startTimer.current); rec.current.abort(); };
  }, [pause]);

  const refresh = () => setView({ ...aligner.current.state, words: aligner.current.state.words.map((w) => ({ ...w })) });

  return {
    view, phase, error, interrupted, heard, lastFeedback,
    aligner: aligner.current,
    start: begin,
    pause,
    resume: begin,
    /**
     * Go back to a word and recite from there. The mic keeps running (restarting it on a tap is what
     * Safari refuses); instead, everything it heard up to the tap is skipped, so those words are
     * not counted again from the new place.
     */
    retryFrom: (i: number) => {
      aligner.current.moveTo(i);
      if (want.current) sessionWords.current = lastWords.current;
      refresh();
      setLastFeedback({ type: 'retry', index: i });
      setHeard('');
      if (phase === 'done') setPhase('paused');
    },
    /** is the mic on (or starting)? */
    listening: () => want.current,
    /** clear a span (a verse) and recite it again */
    repeat: (from: number, to: number) => { aligner.current.resetRange(from, to); refresh(); if (phase === 'done') setPhase('paused'); },
    restart: () => { pause(); aligner.current = new RecitationAligner(expected, { mode }); refresh(); setPhase('idle'); setHeard(''); setLastFeedback(null); },
    reveal: (i: number) => { aligner.current.reveal(i); refresh(); if (aligner.current.done) { pause(); setPhase('done'); } },
    hint: (i: number) => { aligner.current.markHinted(i); refresh(); },
    markDone: () => { pause(); setPhase('done'); },
  };
}
