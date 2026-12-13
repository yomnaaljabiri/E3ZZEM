import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { Chip, Row, T } from '../ui';
import type { Phase } from '../../lib/recitation/useRecitation';
import type { RecognizerErrorCode, RecognizerId } from '../../lib/recitation/recognizers';
import type { AlignEvent } from '../../lib/recitation/align';

const native = Platform.OS !== 'web';

export function errorText(code: RecognizerErrorCode | null, ar: boolean) {
  switch (code) {
    case 'permission': return ar ? 'لا يوجد إذن للميكروفون. اسمح به من إعدادات الجهاز أو المتصفح ثم حاول مجدداً.' : 'No microphone permission. Allow it in your device or browser settings, then try again.';
    case 'unavailable': return ar ? 'التعرّف على الكلام غير متاح هنا. على الجوال يحتاج نسخة التطبيق (مش Expo Go)، وعلى الويب يعمل في Chrome وEdge وSafari.' : 'Speech recognition is not available here. On a phone it needs the app build (not Expo Go); on the web it works in Chrome, Edge and Safari.';
    case 'network': return ar ? 'يحتاج التعرّف على الكلام إلى الإنترنت على هذا الجهاز. تحقق من الاتصال.' : 'Speech recognition needs the internet on this device. Check your connection.';
    case 'language': return ar ? 'العربية غير مثبتة في محرك الكلام على جهازك. أضف لغة الإدخال الصوتي العربية.' : "Arabic isn't installed for your device's speech engine. Add Arabic voice input.";
    case 'audio': return ar ? 'لا يمكن الوصول للميكروفون. ربما يستخدمه تطبيق آخر.' : "Can't reach the microphone. Another app may be using it.";
    case 'busy': return ar ? 'محرك الكلام مشغول. انتظر لحظة وحاول مجدداً.' : 'The speech engine is busy. Wait a moment and try again.';
    default: return ar ? 'حدث خطأ في التعرّف على الكلام. حاول مجدداً.' : 'Something went wrong with speech recognition. Try again.';
  }
}

export function feedbackText(ev: AlignEvent | null, words: string[], ar: boolean, mode: 'reading' | 'memorization') {
  if (!ev) return null;
  const w = (i: number) => (mode === 'memorization' ? (ar ? 'الكلمة الحالية' : 'the current word') : `«${words[i]}»`);
  // reading: how many tries this word has left before it is marked red
  const tries = (left?: number) => (left === undefined ? '' : left === 1 ? (ar ? ' (آخر محاولة)' : ' (last try)') : ar ? ` (باقي ${left} محاولات)` : ` (${left} tries left)`);
  switch (ev.type) {
    case 'wrong': return { tone: 'bad', text: mode === 'memorization' ? (ar ? `سمعت «${ev.heard}» وليست هي. حاول مرة أخرى، الكلمة ما زالت مخفية.` : `I heard «${ev.heard}», that isn't it. Try again; the word stays hidden.`) : (ar ? `سمعت «${ev.heard}» بدل ${w(ev.index)}. أعِدها.${tries(ev.left)}` : `I heard «${ev.heard}» instead of ${w(ev.index)}. Say it again.${tries(ev.left)}`) };
    case 'uncertain': return { tone: 'warn', text: ar ? `لم أتأكد من ${w(ev.index)}. أعِدها بوضوح.${tries(ev.left)}` : `I wasn't sure about ${w(ev.index)}. Say it again clearly.${tries(ev.left)}` };
    case 'retry': return { tone: 'ok', text: mode === 'memorization' ? (ar ? 'سمّع الكلمة من جديد 🎙️' : 'Recite the word again 🎙️') : (ar ? `اقرأ ${w(ev.index)} من جديد 🎙️` : `Read ${w(ev.index)} again 🎙️`) };
    case 'missed': return { tone: 'bad', text: ar ? `${w(ev.index)} ما زبطت، علّمتها بالأحمر. كمّل، وبتقدر ترجعلها بالضغط عليها.` : `${w(ev.index)} didn't work out; it's marked red. Keep going, and tap it to go back any time.` };
    case 'skipped': return { tone: 'warn', text: ar ? `تجاوزتَ ${ev.indexes.length === 1 ? 'كلمة' : `${ev.indexes.length} كلمات`}. هي مظللة، ارجع لها متى شئت.` : `You skipped ${ev.indexes.length} word${ev.indexes.length > 1 ? 's' : ''}. They're marked; go back any time.` };
    case 'repeat': return { tone: 'ok', text: ar ? 'كرّرتَ كلمة، لا بأس.' : 'You repeated a word, no problem.' };
    default: return null;
  }
}

/** The big round microphone button (its status line is MicStatus, centered above the controls). */
export function MicPanel({ phase, onStart, onPause }: { phase: Phase; onStart: () => void; onPause: () => void }) {
  const { lang } = useT();
  const ar = lang === 'ar';
  const pulse = useState(() => new Animated.Value(0))[0];
  const live = phase === 'listening' || phase === 'starting';
  useEffect(() => {
    if (!live) { pulse.stopAnimation(); pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [live]);
  return (
    <View style={{ width: 84, height: 84, alignItems: 'center', justifyContent: 'center' }}>
      {live ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: palette.gold, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] }} />
      ) : null}
      <Pressable onPress={live ? onPause : onStart} disabled={phase === 'done'} accessibilityRole="button" accessibilityLabel={live ? (ar ? 'إيقاف مؤقت' : 'Pause') : (ar ? 'ابدأ الاستماع' : 'Start listening')}
        style={{ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: live ? palette.gold : palette.white, borderWidth: live ? 0 : 2, borderColor: palette.gold, opacity: phase === 'done' ? 0.4 : 1 }}>
        <Feather name={live ? 'pause' : 'mic'} size={28} color={palette.ink} />
      </Pressable>
    </View>
  );
}

/** What the microphone is doing, one centered line, plus the "I can't hear you" hint and the live transcript. */
export function MicStatus({ phase, heard, showHeard, interrupted, resumeWord }: {
  phase: Phase; heard: string; showHeard: boolean; interrupted: boolean; resumeWord?: string;
}) {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const live = phase === 'listening' || phase === 'starting';
  const label = phase === 'listening' ? (ar ? 'أستمع… اقرأ بصوت مسموع' : 'Listening… recite aloud') : phase === 'starting' ? (ar ? 'جارٍ التشغيل…' : 'Starting…') : phase === 'paused' ? (ar ? 'متوقف مؤقتاً' : 'Paused') : phase === 'done' ? (ar ? 'انتهيت' : 'Done') : (ar ? 'اضغط الميكروفون وابدأ التلاوة' : 'Tap the mic and start reciting');
  return (
    <View style={{ alignItems: 'center', alignSelf: 'stretch', gap: 6 }}>
      <T v="small" w="semibold" center>{label}</T>
      {interrupted && live ? (
        <View style={{ backgroundColor: th.accentSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
          <T v="small" center>{ar ? `لم أسمع شيئاً. تابع من «${resumeWord ?? ''}» عندما تكون جاهزاً.` : `I can't hear you. Continue from «${resumeWord ?? ''}» when ready.`}</T>
        </View>
      ) : null}
      {showHeard && heard && live ? <T v="caption" muted center numberOfLines={1} style={{ maxWidth: 300 }}>{ar ? 'سمعت: ' : 'Heard: '}{heard}</T> : null}
    </View>
  );
}

export function ProviderChips({ value, onChange, remoteReady }: { value: RecognizerId; onChange: (v: RecognizerId) => void; remoteReady: boolean }) {
  const { lang } = useT();
  const ar = lang === 'ar';
  return (
    <Row gap={8} style={{ flexWrap: 'wrap' }}>
      <Chip icon="mic" label={ar ? 'ميكروفون الجهاز' : 'Device microphone'} active={value === 'device'} onPress={() => onChange('device')} />
      {remoteReady ? <Chip icon="cpu" label={ar ? 'نموذج القرآن' : 'Quran model'} active={value === 'remote'} onPress={() => onChange('remote')} /> : null}
    </Row>
  );
}
