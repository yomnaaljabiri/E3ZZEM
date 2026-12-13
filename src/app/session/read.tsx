import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { fonts, palette, useTheme } from '../../theme';
import { useT, toArabicDigits } from '../../i18n';
import { useApp } from '../../store/useApp';
import { pageOf } from '../../lib/plan';
import { ayahAudioUrl, getAyah, getPageAyahs, juzOfGlobal, splitWords } from '../../lib/quranText';
import { versesToCorrect } from '../../lib/recitation/corrections';
import { SURAHS } from '../../data/surahs';
import { useRecitation } from '../../lib/recitation/useRecitation';
import { MAX_MISSES } from '../../lib/recitation/align';
import { Button, Card, Header, IconBtn, ProgressBar, QuranText, Row, T, haptic } from '../../components/ui';
import { WordFlow, FlowAyah } from '../../components/recitation/WordFlow';
import { MicPanel, MicStatus, ProviderChips, errorText, feedbackText } from '../../components/recitation/MicPanel';

/** Reading game: recite a Mushaf page aloud, word by word. */
export default function ReadSession() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ day?: string; page?: string }>();
  const s = useApp();
  const today = s.currentDay();
  const day = Math.max(1, Math.min(s.monthLength(), Number(p.day) || today || 1));
  const plan = s.plan[day - 1];
  const done = s.progress[day]?.tasks.reading?.value ?? 0;
  const target = plan?.readingPages ?? 0;
  const portionPage = plan && done < target ? pageOf(plan.readingStart + done) : null;
  // once the level is complete, reading on goes past the portion: each extra page earns bonus XP
  const levelDone = day <= today && s.levelDone(day);
  const extraPage = levelDone ? s.extraReadingPage(day) : null;
  const extrasToday = s.progress[day]?.extra?.reading?.length ?? 0;
  const [page, setPage] = useState<number>(Number(p.page) || portionPage || extraPage || (plan ? pageOf(plan.readingStart) : 1));
  const counts = portionPage !== null && page === portionPage && day <= today;
  const extraCounts = !counts && extraPage !== null && page === extraPage;
  const [bonus, setBonus] = useState(false);
  const [intro, setIntro] = useState(true);
  const [result, setResult] = useState<null | ReturnType<typeof makeResult>>(null);
  const t0 = useRef(Date.now());
  const saved = useRef(false);
  const provider = s.settings.recitation.provider;
  const remoteReady = !!process.env.EXPO_PUBLIC_QURAN_ASR_URL;

  // after the page: "time to correct your mistakes", each verse with a mistake read again from its start
  const [fix, setFix] = useState<{ keys: string[]; i: number } | null>(null);
  const [fixedCount, setFixedCount] = useState(0);
  // verses with mistakes, offered after the page; correcting them is the reader's choice
  const [toCorrect, setToCorrect] = useState<string[]>([]);

  const ayahs = useMemo(() => getPageAyahs(page), [page]);
  const pageFlow: FlowAyah[] = useMemo(() => {
    let off = 0;
    return ayahs.map((a) => { const words = splitWords(a.text); const f = { key: `${a.surah}:${a.ayah}`, surah: a.surah, ayah: a.ayah, words, offset: off }; off += words.length; return f; });
  }, [ayahs]);
  const fixKey = fix ? fix.keys[fix.i] : null;
  const flow: FlowAyah[] = useMemo(() => {
    if (!fixKey) return pageFlow;
    const [su, ay] = fixKey.split(':').map(Number);
    return [{ key: fixKey, surah: su, ayah: ay, words: splitWords(getAyah(su, ay).text), offset: 0 }];
  }, [pageFlow, fixKey]);
  const expected = useMemo(() => flow.flatMap((f) => f.words), [flow]);
  // during the correction round the mic stays on from verse to verse (Safari can't restart it by itself)
  const rc = useRecitation(expected, 'reading', provider, { stayOn: !!fix });

  // Listen: the reciter (Settings) reads from the current verse to the end of the page.
  // The mic is paused meanwhile, so it doesn't follow the reciter's voice.
  const player = useRef<any>(null);
  const [playing, setPlaying] = useState<number | null>(null); // index in `flow` of the verse being played
  const [audioErr, setAudioErr] = useState(false);
  const stopAudio = () => {
    try { player.current?.remove?.(); } catch { /* ignore */ }
    player.current = null;
    setPlaying(null);
  };
  const playFrom = async (i: number) => {
    const a = flow[i];
    if (!a) { stopAudio(); return; }
    try {
      const audio = require('expo-audio');
      // phones: play through the speaker even after the mic was used, and in silent mode
      if (Platform.OS !== 'web') await audio.setAudioModeAsync?.({ playsInSilentMode: true, allowsRecording: false });
      try { player.current?.remove?.(); } catch { /* ignore */ }
      const p = audio.createAudioPlayer(ayahAudioUrl(getAyah(a.surah, a.ayah).global, s.settings.recitation.reciter));
      player.current = p;
      p.setPlaybackRate?.(s.settings.recitation.playbackRate);
      p.addListener?.('playbackStatusUpdate', (st: any) => { if (st?.didJustFinish && player.current === p) playFrom(i + 1); });
      setPlaying(i);
      setAudioErr(false);
      p.play();
    } catch { stopAudio(); setAudioErr(true); }
  };
  const listen = () => {
    if (playing !== null) { stopAudio(); return; }
    rc.pause();
    haptic();
    playFrom(Math.max(0, flow.indexOf(curAyah)));
  };
  // the mic takes over from the reciter
  const startMic = () => { stopAudio(); rc.start(); };
  useEffect(() => stopAudio, [flow]);

  function makeResult() {
    const sm = rc.aligner.summary();
    const stars = sm.accuracy >= 0.97 && sm.skipped === 0 ? 3 : sm.accuracy >= 0.85 ? 2 : 1;
    return { ...sm, stars, ms: Date.now() - t0.current };
  }

  // a page finishes only by reading it aloud to the end
  const finish = () => {
    if (saved.current) return;
    saved.current = true;
    const toFix = versesToCorrect(pageFlow, rc.aligner.state.words);
    rc.markDone();
    setBonus(extraCounts);
    const r = makeResult();
    setResult(r);
    haptic('success');
    s.completeReadingPage(day, page, {
      durationMs: r.ms, words: r.total, correct: r.correct, independent: r.independent, mistakes: r.mistakes,
      repeats: r.repeats, skipped: r.skipped, verified: true,
    });
    setFixedCount(0);
    setToCorrect(toFix);
  };

  const nextFix = (counted: boolean) => {
    if (!fix) return;
    if (counted) setFixedCount((n) => n + 1);
    if (fix.i + 1 < fix.keys.length) setFix({ ...fix, i: fix.i + 1 });
    else { rc.pause(); setFix(null); setToCorrect([]); }
  };

  useEffect(() => {
    if (rc.phase !== 'done') return;
    // a correction counts only if no word in the verse was left red
    if (fix) { haptic('success'); nextFix(!rc.aligner.state.words.some((w) => w.failed)); return; }
    if (!saved.current) finish();
  }, [rc.phase]);
  // each correction verse starts listening by itself
  // (started by the button's tap; this only covers a mic that is off, e.g. on phones)
  useEffect(() => { if (fixKey && !rc.listening()) rc.start(); }, [fixKey, fix?.keys.join()]);

  const nextPage = (to?: number) => {
    const np = to ?? Math.min(604, page + 1);
    saved.current = false;
    t0.current = Date.now();
    setResult(null);
    setFix(null);
    setToCorrect([]);
    setBonus(false);
    setPage(np);
  };
  // the next extra page, read fresh from the store (it moves on after each extra page)
  const nextExtra = useApp((st) => (day <= st.currentDay() && st.levelDone(day) ? st.extraReadingPage(day) : null));

  const cur = rc.view.cursor;
  // keep the word being read in view: the page scrolls along with the reader
  const scroller = useRef<ScrollViewInstance>(null);
  const flowTop = useRef(0);
  const wordY = useRef<Record<number, number>>({});
  const lastY = useRef(-1);
  useEffect(() => { wordY.current = {}; lastY.current = -1; }, [flow]);
  useEffect(() => {
    const y = wordY.current[cur];
    if (y === undefined || y === lastY.current) return;
    lastY.current = y;
    scroller.current?.scrollTo({ y: Math.max(0, flowTop.current + y - 140), animated: true });
  }, [cur]);
  const curAyah = flow.find((f) => cur >= f.offset && cur < f.offset + f.words.length) ?? flow[flow.length - 1];
  const fb = feedbackText(rc.lastFeedback, expected, ar, 'reading');
  const correct = rc.view.words.filter((w) => w.status === 'correct').length;
  const surahNames = Array.from(new Set(ayahs.map((a) => (ar ? SURAHS[a.surah - 1].ar : SURAHS[a.surah - 1].en)))).join(' · ');
  const doneAfter = done + (result && counts ? 1 : 0);

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFDF7', paddingTop: insets.top }}>
      <Header title={ar ? `الورد · اليوم ${day}` : `Reading · Day ${day}`} sub={`${ar ? 'صفحة' : 'Page'} ${page} · ${surahNames}`} onBack={() => { rc.pause(); router.back(); }}
        right={counts ? <T v="small" w="bold" c={palette.goldText}>{done + 1}/{target}</T>
          : extraCounts || bonus ? <T v="small" w="bold" c={palette.goldText}>{ar ? `زيادة +${s.settings.xp.extra ?? 5}` : `Extra +${s.settings.xp.extra ?? 5}`}</T>
          : <T v="caption" muted>{ar ? 'تدريب' : 'Practice'}</T>} />
      <View style={{ paddingHorizontal: 20, gap: 4 }}>
        <ProgressBar value={expected.length ? correct / expected.length : 0} height={6} color={palette.sage} />
      </View>

      {intro ? (
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          <Card style={{ gap: 10 }}>
            <Row gap={10}><Feather name="target" size={18} color={palette.goldText} /><T v="h3">{ar ? 'هدف الجلسة' : 'Goal of this session'}</T></Row>
            <T v="body">{ar ? `اقرأ صفحة ${toArabicDigits(page)} بصوت مسموع. سأتابع معك كلمة بكلمة: الأخضر صحيح. إذا غلطت بكلمة إلك ${toArabicDigits(MAX_MISSES)} محاولات، وإذا ما زبطت بتتعلّم بالأحمر وبنكمل، وبتقدر ترجعلها بالضغط عليها.` : `Read page ${page} aloud. I follow you word by word: green is right. A wrong word gets ${MAX_MISSES} tries; if it still doesn't work it turns red and we move on. Tap it to go back any time.`}</T>
            {extraCounts ? <T v="small" w="semibold" c={palette.goldText}>{ar ? `خلّصت ورد اليوم، وهاي صفحة زيادة: +${s.settings.xp.extra ?? 5} نقاط، وبتنحسب من ختمتك فبتخفف الأيام الجاية.${extrasToday ? ` (قرأت ${extrasToday} زيادة اليوم)` : ''}` : `Today's portion is done; this is an extra page: +${s.settings.xp.extra ?? 5} XP, and it counts toward your khatma so coming days get lighter.${extrasToday ? ` (${extrasToday} extra today)` : ''}`}</T> : null}
            <T v="small" muted>{ar ? 'بدون عقوبات. هذه أداة لمتابعة القراءة، وليست تصحيحاً للتجويد.' : 'No penalties. This follows your reading; it does not assess tajweed.'}</T>
          </Card>
          {remoteReady ? (
            <>
              <T v="small" muted>{ar ? 'طريقة الاستماع' : 'Listening with'}</T>
              <ProviderChips value={provider} onChange={(v) => s.updateSettings({ recitation: { ...s.settings.recitation, provider: v } })} remoteReady />
            </>
          ) : null}
          <Button icon="mic" title={ar ? 'ابدأ القراءة' : 'Start reading'} onPress={() => { setIntro(false); t0.current = Date.now(); rc.start(); }} />
        </ScrollView>
      ) : result && !fix ? (
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          <Card style={{ alignItems: 'center', gap: 8, backgroundColor: palette.sky }}>
            <Row gap={6}>{[1, 2, 3].map((k) => <Feather key={k} name="star" size={30} color={k <= result.stars ? palette.gold : '#D8C9AC'} />)}</Row>
            <T v="h2" center>{ar ? 'أحسنت، أتممت الصفحة' : 'Page complete, well done'}</T>
          </Card>
          <Row gap={10}>
            <Stat label={ar ? 'كلمات صحيحة' : 'Words right'} value={`${result.correct}/${result.total}`} />
            <Stat label={ar ? 'أعدتها' : 'Retried'} value={String(result.mistakes)} />
          </Row>
          <T v="small" muted center>{ar ? `المدة ${Math.max(1, Math.round(result.ms / 60000))} د · التكرار لا يُحتسب خطأ` : `${Math.max(1, Math.round(result.ms / 60000))} min · repeats never count as mistakes`}</T>
          {counts ? <T v="body" center w="semibold">{ar ? `ورد اليوم: ${doneAfter} من ${target} صفحة` : `Today's portion: ${doneAfter} of ${target} pages`}</T> : null}
          {bonus ? <T v="body" center w="bold" c={palette.goldText}>{ar ? `صفحة زيادة: +${s.settings.xp.extra ?? 5} نقاط ✓` : `Extra page: +${s.settings.xp.extra ?? 5} XP ✓`}</T> : null}
          {toCorrect.length > 0 && !fixedCount ? (
            <Card style={{ gap: 8, backgroundColor: palette.sand }}>
              <Row gap={8}><Feather name="edit-3" size={18} color={palette.goldText} /><T v="h3">{ar ? 'بدك تصوّب أخطاءك؟' : 'Want to correct your mistakes?'}</T></Row>
              <T v="small" muted>{ar ? `في ${toCorrect.length} ${toCorrect.length === 1 ? 'آية' : 'آيات'} فيها أخطاء. تقدر تعيدها من بدايتها، والأمر اختياري.` : `${toCorrect.length} verse${toCorrect.length > 1 ? 's have' : ' has'} mistakes. You can read them again from the start; it's up to you.`}</T>
              <Button small icon="edit-3" title={ar ? 'صوّب أخطائي' : 'Correct my mistakes'} onPress={() => { setFix({ keys: toCorrect, i: 0 }); rc.start(); }} />
            </Card>
          ) : null}
          {fixedCount ? <T v="small" center c={th.success}>{ar ? `صوّبت ${fixedCount} ${fixedCount === 1 ? 'آية' : 'آيات'} ✓` : `You corrected ${fixedCount} verse${fixedCount > 1 ? 's' : ''} ✓`}</T> : null}
          {result.mistakeIndexes.length ? (
            <Card style={{ gap: 6 }}>
              <T v="small" w="bold">{ar ? 'كلمات راجعها' : 'Words to review'}</T>
              <QuranText size={22}>{result.mistakeIndexes.slice(0, 12).map((i) => expected[i]).join('  ·  ')}</QuranText>
            </Card>
          ) : null}
          {counts && doneAfter < target ? <Button icon="arrow-left" title={ar ? 'الصفحة التالية' : 'Next page'} onPress={() => { nextPage(); rc.start(); }} /> : null}
          {nextExtra !== null && !(counts && doneAfter < target) ? (
            <Button kind="gold" icon="plus-circle" title={ar ? `كمّل القراءة (+${s.settings.xp.extra ?? 5})` : `Keep reading (+${s.settings.xp.extra ?? 5})`} onPress={() => { nextPage(nextExtra); rc.start(); }} />
          ) : null}
          <Button kind="outline" title={ar ? 'رجوع لليوم' : 'Back to the day'} onPress={() => router.back()} />
        </ScrollView>
      ) : (
        <>
          <SurahBar surah={curAyah?.surah ?? ayahs[0]?.surah ?? 1} page={page} juz={juzOfGlobal(getAyah(curAyah?.surah ?? ayahs[0].surah, curAyah?.ayah ?? ayahs[0].ayah).global)} ar={ar} />
          <ScrollView ref={scroller} contentContainerStyle={{ padding: 20, paddingTop: 12, paddingBottom: 260 }}>
            {fix ? (
              <Card style={{ backgroundColor: palette.sand, gap: 4, marginBottom: 14 }}>
                <Row gap={8}><Feather name="edit-3" size={18} color={palette.goldText} /><T v="h3">{ar ? 'هلأ وقت تصويب أخطائك' : 'Now, time to correct your mistakes'}</T></Row>
                <T v="small" muted>{ar ? `أعد قراءة الآية من بدايتها · ${fix.i + 1} من ${fix.keys.length}` : `Read the verse again from its start · ${fix.i + 1} of ${fix.keys.length}`}</T>
              </Card>
            ) : null}
            <View onLayout={(e) => { flowTop.current = e.nativeEvent.layout.y; }}>
              <WordFlow ayahs={flow} states={rc.view.words} cursor={cur} mode="reading" onPressWord={(i) => {
                // tap a word to read it again: the mic switches on by itself if it was off
                haptic();
                stopAudio();
                rc.retryFrom(i);
                if (!rc.listening()) rc.start();
              }} onWordLayout={(i, y) => { wordY.current[i] = y; }} />
            </View>
          </ScrollView>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12, paddingTop: 12, paddingHorizontal: 16, backgroundColor: 'rgba(255,253,247,0.97)', borderTopWidth: 1, borderColor: th.border, gap: 10 }}>
            {rc.phase === 'error' ? (
              <View style={{ gap: 8 }}>
                <T v="small" c={th.danger}>{errorText(rc.error, ar)}</T>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  <Button small icon="refresh-cw" title={ar ? 'حاول مجدداً' : 'Try again'} onPress={startMic} />
                </Row>
              </View>
            ) : playing !== null ? (
              <T v="small" center c={palette.goldText}>{ar ? `🔊 عم تسمع الآية ${toArabicDigits(flow[playing]?.ayah ?? 0)} · اضغط «إيقاف» أو المايك لترجع تقرأ` : `🔊 Playing verse ${flow[playing]?.ayah} · tap Stop or the mic to read again`}</T>
            ) : audioErr ? (
              <T v="small" center c={th.danger}>{ar ? 'ما قدرنا نشغّل التلاوة. تأكد من الإنترنت.' : "Couldn't play the recitation. Check your connection."}</T>
            ) : fb ? (
              <T v="small" center c={fb.tone === 'bad' ? '#A8443C' : fb.tone === 'warn' ? palette.goldText : th.success}>{fb.text}</T>
            ) : null}
            {playing === null ? <MicStatus phase={rc.phase} heard={rc.heard} showHeard={s.settings.recitation.showHeard} interrupted={rc.interrupted} resumeWord={expected[cur]} /> : null}
            {/* the mic stays in the middle: the same number of tools on each side */}
            <Row justify="space-between" align="center">
              <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
                <Tool icon={playing !== null ? 'square' : 'volume-2'} label={playing !== null ? (ar ? 'إيقاف' : 'Stop') : (ar ? 'استمع' : 'Listen')} onPress={listen} />
                <Tool icon="repeat" label={ar ? 'الآية' : 'Verse'} onPress={() => curAyah && rc.repeat(curAyah.offset, curAyah.offset + curAyah.words.length)} />
              </View>
              <MicPanel phase={rc.phase} onStart={startMic} onPause={rc.pause} />
              <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-start' }}>
                {fix ? <Tool icon="skip-forward" label={ar ? 'تخطَّ' : 'Skip'} onPress={() => nextFix(false)} />
                  : <Tool icon="refresh-ccw" label={ar ? 'من جديد' : 'Restart'} onPress={() => { stopAudio(); rc.restart(); }} />}
              </View>
            </Row>
          </View>
        </>
      )}
    </View>
  );
}

/** Always-visible Mushaf-style band: the surah being read now, with juz and page. */
function SurahBar({ surah, page, juz, ar }: { surah: number; page: number; juz: number; ar: boolean }) {
  const info = SURAHS[surah - 1];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 8, paddingHorizontal: 14, paddingVertical: 4, borderRadius: 14, borderWidth: 1.5, borderColor: palette.gold, backgroundColor: palette.sand }}
      accessibilityRole="header" accessibilityLabel={`سورة ${info.ar}، الجزء ${juz}، صفحة ${page}`}>
      <T v="caption" c={palette.goldText}>{ar ? `الجزء ${toArabicDigits(juz)}` : `Juz ${juz}`}</T>
      <Text style={{ fontFamily: fonts.quran, fontSize: 21, lineHeight: 36, color: palette.goldText, textAlign: 'center' }}>سُورَةُ {info.ar}</Text>
      <T v="caption" c={palette.goldText}>{ar ? `صفحة ${toArabicDigits(page)}` : `Page ${page}`}</T>
    </View>
  );
}

function Tool({ icon, label, onPress }: { icon: React.ComponentProps<typeof Feather>['name']; label: string; onPress: () => void }) {
  return (
    <View style={{ alignItems: 'center', gap: 4, width: 62 }}>
      <IconBtn name={icon} onPress={onPress} />
      <T v="caption" muted>{label}</T>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 2, padding: 12 }}>
      <T v="h2">{value}</T>
      <T v="caption" muted center>{label}</T>
    </Card>
  );
}
