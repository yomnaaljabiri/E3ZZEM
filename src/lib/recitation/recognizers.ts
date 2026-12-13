// Speech recognisers behind one small interface.
//
//  device – the phone's own speech engine (iOS SFSpeechRecognizer, Android
//           SpeechRecognizer) or the browser's Web Speech API, through
//           expo-speech-recognition. General Arabic speech-to-text: it gives
//           words, not pronunciation or tajweed.
//  remote – a Quran-tuned ASR model behind your own endpoint (see
//           supabase/functions/quran-asr). Web only for now: records short
//           chunks with MediaRecorder and posts them.

import { Platform } from 'react-native';

export type RecognizerId = 'device' | 'remote';

export type RecognizerEvent =
  | { type: 'start' }
  | { type: 'speech' }
  | { type: 'result'; transcript: string; isFinal: boolean; confidence?: number }
  | { type: 'error'; code: RecognizerErrorCode; message: string }
  | { type: 'end' };

export type RecognizerErrorCode = 'permission' | 'unavailable' | 'no-speech' | 'network' | 'audio' | 'language' | 'busy' | 'aborted' | 'unknown';

export interface Recognizer {
  id: RecognizerId;
  available(): Promise<{ ok: boolean; reason?: RecognizerErrorCode }>;
  requestPermission(): Promise<boolean>;
  start(onEvent: (e: RecognizerEvent) => void, opts: { contextualStrings?: string[]; expected?: string[]; from?: number }): void;
  stop(): void;
  abort(): void;
}

const LANG = 'ar-SA';

/* ---------------- device (expo-speech-recognition) ---------------- */
function mapCode(code: string): RecognizerErrorCode {
  switch (code) {
    case 'not-allowed': case 'service-not-allowed': return 'permission';
    case 'audio-capture': return 'audio';
    case 'network': return 'network';
    case 'no-speech': case 'speech-timeout': return 'no-speech';
    case 'language-not-supported': return 'language';
    case 'busy': return 'busy';
    case 'aborted': case 'interrupted': return 'aborted';
    default: return 'unknown';
  }
}

function deviceRecognizer(): Recognizer {
  let subs: { remove: () => void }[] = [];
  const mod = () => {
    try { return require('expo-speech-recognition').ExpoSpeechRecognitionModule; } catch { return null; }
  };
  const cleanup = () => { subs.forEach((s) => s.remove()); subs = []; };
  return {
    id: 'device',
    async available() {
      const m = mod();
      if (!m) return { ok: false, reason: 'unavailable' };
      try {
        if (!m.isRecognitionAvailable()) return { ok: false, reason: 'unavailable' };
      } catch { return { ok: false, reason: 'unavailable' }; }
      return { ok: true };
    },
    async requestPermission() {
      const m = mod();
      if (!m) return false;
      try { const r = await m.requestPermissionsAsync(); return !!r.granted; } catch { return false; }
    },
    start(onEvent, opts) {
      const m = mod();
      if (!m) { onEvent({ type: 'error', code: 'unavailable', message: 'speech module missing' }); return; }
      cleanup();
      subs.push(m.addListener('start', () => onEvent({ type: 'start' })));
      subs.push(m.addListener('speechstart', () => onEvent({ type: 'speech' })));
      subs.push(m.addListener('result', (ev: any) => {
        const r = ev?.results?.[0];
        if (r) onEvent({ type: 'result', transcript: r.transcript ?? '', isFinal: !!ev.isFinal, confidence: typeof r.confidence === 'number' && r.confidence >= 0 ? r.confidence : undefined });
      }));
      subs.push(m.addListener('error', (ev: any) => onEvent({ type: 'error', code: mapCode(ev?.error ?? ''), message: ev?.message ?? String(ev?.error ?? '') })));
      subs.push(m.addListener('end', () => { onEvent({ type: 'end' }); cleanup(); }));
      try {
        m.start({
          lang: LANG,
          interimResults: true,
          continuous: true,
          maxAlternatives: 1,
          addsPunctuation: false,
          // biases the engine toward the passage's words where supported (iOS / some Android)
          contextualStrings: (opts.contextualStrings ?? []).slice(0, 100),
          androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'free_form' },
          // long, continuous speech (a whole page), not short commands
          iosTaskHint: 'dictation',
        });
      } catch (e: any) {
        // usually "already started" while the last session is still closing: report it as a busy
        // engine and end this attempt, so the caller tries again a moment later
        cleanup();
        onEvent({ type: 'error', code: 'busy', message: String(e?.message ?? e) });
        onEvent({ type: 'end' });
      }
    },
    stop() { try { mod()?.stop(); } catch { /* ignore */ } },
    abort() { try { mod()?.abort(); } catch { /* ignore */ } cleanup(); },
  };
}

/* ---------------- remote Quran ASR (web) ---------------- */
const REMOTE_URL = process.env.EXPO_PUBLIC_QURAN_ASR_URL;

function remoteRecognizer(getToken?: () => Promise<string | null>): Recognizer {
  let rec: any = null;
  let stream: any = null;
  let stopped = true;
  return {
    id: 'remote',
    async available() {
      if (!REMOTE_URL) return { ok: false, reason: 'unavailable' };
      if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !(navigator as any).mediaDevices || typeof (globalThis as any).MediaRecorder === 'undefined') return { ok: false, reason: 'unavailable' };
      return { ok: true };
    },
    async requestPermission() {
      try { stream = await (navigator as any).mediaDevices.getUserMedia({ audio: true }); return true; } catch { return false; }
    },
    start(onEvent) {
      if (!REMOTE_URL) { onEvent({ type: 'error', code: 'unavailable', message: 'EXPO_PUBLIC_QURAN_ASR_URL is not set' }); return; }
      stopped = false;
      (async () => {
        try {
          if (!stream) stream = await (navigator as any).mediaDevices.getUserMedia({ audio: true });
        } catch { onEvent({ type: 'error', code: 'permission', message: 'microphone blocked' }); return; }
        onEvent({ type: 'start' });
        const chunkLoop = () => {
          if (stopped) return;
          const MR = (globalThis as any).MediaRecorder;
          rec = new MR(stream, { mimeType: MR.isTypeSupported?.('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : undefined });
          const parts: Blob[] = [];
          rec.ondataavailable = (e: any) => e.data?.size && parts.push(e.data);
          rec.onstop = async () => {
            const blob = new Blob(parts, { type: rec?.mimeType || 'audio/webm' });
            if (!stopped) chunkLoop();
            if (blob.size < 2000) return;
            try {
              const token = getToken ? await getToken() : null;
              const res = await fetch(REMOTE_URL, { method: 'POST', headers: { 'Content-Type': blob.type, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: blob });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const j = await res.json();
              if (j?.text) onEvent({ type: 'result', transcript: String(j.text), isFinal: true });
            } catch (e: any) {
              onEvent({ type: 'error', code: 'network', message: String(e?.message ?? e) });
            }
          };
          rec.start();
          setTimeout(() => rec?.state === 'recording' && rec.stop(), 3500);
        };
        chunkLoop();
      })();
    },
    stop() { stopped = true; try { rec?.state === 'recording' && rec.stop(); } catch { /* ignore */ } },
    abort() { stopped = true; try { rec?.stop(); } catch { /* ignore */ } stream?.getTracks?.().forEach((t: any) => t.stop()); stream = null; },
  };
}

export function makeRecognizer(id: RecognizerId): Recognizer {
  if (id === 'remote') return remoteRecognizer(async () => {
    try {
      const { supabase } = require('../supabase');
      const s = await supabase?.auth.getSession();
      return s?.data?.session?.access_token ?? null;
    } catch { return null; }
  });
  return deviceRecognizer();
}
