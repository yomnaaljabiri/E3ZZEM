import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT, toArabicDigits } from '../../i18n';
import { useApp } from '../../store/useApp';
import { getAyah, splitWords, ayahAudioUrl } from '../../lib/quranText';
import { SURAHS } from '../../data/surahs';
import { useRecitation } from '../../lib/recitation/useRecitation';
import { needsCorrection } from '../../lib/recitation/corrections';
import { dueVerses, hiddenMask, passMark, showsFirstLetters, Stage, isMastered } from '../../lib/memorize/srs';
import { groupBySurah, isLearned, milestoneReviews, ReviewPart } from '../../lib/memorize/milestones';
import { Button, Card, Chip, Header, ProgressBar, Row, T, haptic } from '../../components/ui';
import { WordFlow, FlowAyah } from '../../components/recitation/WordFlow';
import { MicPanel, MicStatus, ProviderChips, errorText, feedbackText } from '../../components/recitation/MicPanel';

const STAGE_NAME = {
  ar: ['', 'اقرأها وهي ظاهرة', 'بعض الكلمات مخفية', 'معظم الكلمات مخفية', 'الحروف الأولى فقط', 'الآية كلها مخفية', 'الآيات متصلة من الذاكرة'],
  en: ['', 'Read it with the text shown', 'Some words hidden', 'Most words hidden', 'Only first letters', 'The whole verse hidden', 'Connected verses from memory'],
};

type Outcome = { key: string; stage: Stage; passed: boolean; independentAccuracy: number; assisted: boolean; missed: number[] };

/**
 * One session is a queue of steps. Each surah is memorized on its own:
 *  verse  – one verse through the stages (1 visible … 5 hidden)
 *  joined – that surah's verses of today, connected from memory
 *  review – a finished Mushaf page of the surah, or the whole surah (by page), from memory
 *  fix    – "time to correct your mistakes": a verse that had mistakes, again from its start
 */
type Step =
  | { kind: 'verse'; key: string; surah: number; groupEnd: boolean }
  | { kind: 'joined'; keys: string[]; surah: number; groupEnd: true }
  | ({ kind: 'review' } & ReviewPart)
  | { kind: 'fix'; key: string; surah: number; n: number; of: number };

const keysOf = (st: Step | undefined): string[] => !st ? [] : st.kind === 'verse' || st.kind === 'fix' ? [st.key] : st.keys;

/** Memorization game: recall hidden words aloud; a word appears only once it was recited correctly. */
export default function MemorizeSession() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ day?: string; mode?: string }>();
  const s = useApp();
  const todayN = s.currentDay();
  const day = Math.max(1, Math.min(s.monthLength(), Number(p.day) || todayN || 1));
  const review = p.mode === 'review';
  // after the level is complete: the goal's next verses, for bonus XP
  const extraMode = p.mode === 'extra';
  const provider = s.settings.recitation.provider;
  const sName = (n: number) => (ar ? SURAHS[n - 1].ar : SURAHS[n - 1].en);

  // the verses of this session, kept in Mushaf order so each surah forms one block
  const keys = useMemo(() => {
    if (review) {
      // a day with a planned revision chunk (the goal is memorized, or a "revise N" setting) recites
      // that chunk; otherwise the verses the spaced-repetition schedule says are due
      const planned = (s.plan[day - 1]?.revision ?? []).flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.surah}:${r.from + i}`));
      if (planned.length) return planned;
      const due = dueVerses(s.memory, s.studyDay()).slice(0, 10).map((m) => m.key);
      return due.sort((a, b) => { const [x, y] = a.split(':').map(Number); const [u, v] = b.split(':').map(Number); return x - u || y - v; });
    }
    const plan = s.plan[day - 1];
    if (extraMode) {
      const share = (plan?.memorization ?? []).reduce((a, r) => a + r.to - r.from + 1, 0);
      return s.levelDone(day) ? s.extraMemoKeys(day, Math.max(3, share)) : [];
    }
    return (plan?.memorization ?? []).flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.surah}:${r.from + i}`));
  }, [day, review, extraMode]);

  const [steps, setSteps] = useState<Step[]>(() => groupBySurah(keys).flatMap((g) => [
    ...g.keys.map((k, i): Step => ({ kind: 'verse', key: k, surah: g.surah, groupEnd: g.keys.length === 1 && i === 0 })),
    ...(g.keys.length > 1 ? [{ kind: 'joined', keys: g.keys, surah: g.surah, groupEnd: true } as Step] : []),
  ]));
  const startStage = (k: string): Stage => {
    const m = s.memory[k];
    if (!m) return 1;
    return review ? (Math.max(3, Math.min(5, m.stage)) as Stage) : (Math.min(5, m.stage) as Stage);
  };

  const [si, setSi] = useState(0);
  const step = steps[si];
  const [stage, setStage] = useState<Stage>(step?.kind === 'verse' ? startStage(step.key) : 1);
  const [intro, setIntro] = useState(true);
  const [attemptResult, setAttemptResult] = useState<Outcome | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [finished, setFinished] = useState(false);
  const [hinted, setHinted] = useState<Set<number>>(new Set());
  const [listened, setListened] = useState(false);
  const [audioErr, setAudioErr] = useState(false);
  const [fixedCount, setFixedCount] = useState(0);
  const [reviewsDone, setReviewsDone] = useState<string[]>([]);
  // verse → did its latest recitation in this session have mistakes?
  const lastBad = useRef<Record<string, boolean>>({});
  const fixQueued = useRef(false);
  const [offer, setOffer] = useState<{ keys: string[]; at: number; queue: Step[] } | null>(null);
  const startCorrections = () => {
    if (!offer) return;
    const extra: Step[] = offer.keys.map((k, i) => ({ kind: 'fix', key: k, surah: Number(k.split(':')[0]), n: i + 1, of: offer.keys.length }));
    setSteps([...offer.queue, ...extra]);
    setSi(offer.at);
    setOffer(null);
    rc.restart();
  };
  const player = useRef<any>(null);

  const passageKeys = keysOf(step);
  const passageId = passageKeys.join('|');
  const flow: FlowAyah[] = useMemo(() => {
    let off = 0;
    return passageKeys.map((k) => {
      const [su, ay] = k.split(':').map(Number);
      const words = splitWords(getAyah(su, ay).text);
      const f = { key: k, surah: su, ayah: ay, words, offset: off };
      off += words.length;
      return f;
    });
  }, [si, passageId]);
  const expected = useMemo(() => flow.flatMap((f) => f.words), [flow]);
  const effStage: Stage = !step ? 1 : step.kind === 'verse' ? stage : step.kind === 'fix' ? 5 : 6;
  const mask = useMemo(() => flow.flatMap((f, n) => hiddenMask(f.words.length, effStage === 6 ? 5 : effStage, f.ayah * 31 + n)), [flow, effStage]);
  const rc = useRecitation(expected, 'memorization', provider);

  useEffect(() => { setHinted(new Set()); setListened(false); setAttemptResult(null); setAudioErr(false); }, [si, stage]);
  useEffect(() => () => { try { player.current?.remove?.(); } catch { /* ignore */ } }, []);

  const listen = async () => {
    setListened(true);
    try {
      const { createAudioPlayer } = require('expo-audio');
      try { player.current?.remove?.(); } catch { /* ignore */ }
      const first = flow[0];
      player.current = createAudioPlayer(ayahAudioUrl(getAyah(first.surah, first.ayah).global, s.settings.recitation.reciter));
      player.current.setPlaybackRate?.(s.settings.recitation.playbackRate);
      player.current.play();
    } catch { setAudioErr(true); }
  };

  /** Move to step `n`, or (when the queue ends) add the correction round once, then finish. */
  const goTo = (n: number, queue: Step[] = steps) => {
    if (n >= queue.length) {
      if (!fixQueued.current) {
        fixQueued.current = true;
        const bad = Array.from(new Set(queue.flatMap(keysOf))).filter((k) => lastBad.current[k]);
        if (bad.length) {
          // correcting is optional: ask first
          rc.pause();
          setOffer({ keys: bad, at: n, queue });
          return;
        }
      }
      rc.pause();
      setFinished(true);
      return;
    }
    const st = queue[n];
    setSi(n);
    if (st.kind === 'verse') setStage(startStage(st.key));
    rc.restart();
  };

  /** After a surah's block (and after each review), queue the page / surah reviews it completed. */
  const withMilestones = (queue: Step[], after: number, surah: number): Step[] => {
    if (review) return queue;
    const st = useApp.getState();
    const queued = new Set(queue.filter((x) => x.kind === 'review').map((x) => (x as ReviewPart).milestone));
    const touched = keys.filter((k) => Number(k.split(':')[0]) === surah);
    const joined = (queue.find((x) => x.kind === 'joined' && x.surah === surah) as { keys: string[] } | undefined)?.keys.join('|');
    const parts = milestoneReviews(surah, touched, (k) => isLearned(st.memory[k]), st.milestones).filter((r) => !queued.has(r.milestone));
    // a page that was exactly today's connected round was just recited from memory: no second time
    const fresh = parts.filter((r) => {
      if (r.scope === 'page' && r.keys.join('|') === joined) { s.markMilestone(r.milestone); return false; }
      return true;
    });
    if (!fresh.length) return queue;
    const extra: Step[] = fresh.map((r) => ({ kind: 'review', ...r }));
    return [...queue.slice(0, after + 1), ...extra, ...queue.slice(after + 1)];
  };

  // finish an attempt (automatically when every word is recited, or by the user)
  const endAttempt = () => {
    if (!step) return;
    rc.pause();
    const sm = rc.aligner.summary();
    if (step.kind === 'fix') {
      // corrections are practice right after seeing the mistake: not graded again
      if (rc.aligner.done) { setFixedCount((n) => n + 1); haptic('success'); }
      goTo(si + 1);
      return;
    }
    const assisted = listened || hinted.size > 0 || sm.revealed > 0;
    const ia = sm.independentAccuracy;
    const passed = ia >= passMark(effStage);
    if (step.kind === 'joined' || step.kind === 'review') {
      // record the connected recall per verse
      const per = flow.map((f) => {
        const ws = rc.view.words.slice(f.offset, f.offset + f.words.length);
        const ok = ws.filter((w) => w.status === 'correct' && !w.assisted).length / f.words.length;
        const missed = ws.map((w, i) => (w.status !== 'correct' || w.attempts > 1 ? i : -1)).filter((i) => i >= 0);
        lastBad.current[f.key] = ws.some(needsCorrection) || assisted;
        s.recordVerse(day, f.key, { independentAccuracy: ok, assisted, stage: 6, missed });
        return { key: f.key, stage: 6 as Stage, passed: ok >= passMark(6), independentAccuracy: ok, assisted, missed };
      });
      setOutcomes((o) => [...o, ...per]);
      setAttemptResult({ key: step.kind, stage: 6, passed, independentAccuracy: ia, assisted, missed: sm.mistakeIndexes });
      if (step.kind === 'review' && step.part === step.parts) { s.markMilestone(step.milestone); setReviewsDone((r) => [...r, step.milestone]); }
    } else {
      const key = step.key;
      lastBad.current[key] = sm.mistakeIndexes.length > 0 || assisted;
      s.recordVerse(day, key, { independentAccuracy: ia, assisted, stage: effStage, missed: sm.mistakeIndexes });
      const o: Outcome = { key, stage: effStage, passed, independentAccuracy: ia, assisted, missed: sm.mistakeIndexes };
      setOutcomes((x) => [...x, o]);
      setAttemptResult(o);
    }
    if (passed) haptic('success');
  };

  useEffect(() => { if (rc.phase === 'done' && !attemptResult && !intro) endAttempt(); }, [rc.phase]);

  const nextStep = () => {
    if (!attemptResult || !step) return;
    if (step.kind === 'verse' && attemptResult.passed && stage < 5) { setStage((stage + 1) as Stage); rc.restart(); return; }
    // the surah's block is done: queue the page / surah reviews it completed
    const queue = step.kind === 'verse' || step.kind === 'joined' ? (step.groupEnd ? withMilestones(steps, si, step.surah) : steps) : steps;
    if (queue !== steps) setSteps(queue);
    goTo(si + 1, queue);
  };
  const retry = () => { setAttemptResult(null); rc.restart(); };

  const sNames = Array.from(new Set(keys.map((k) => Number(k.split(':')[0])))).map(sName).join(' · ');
  const cur = rc.view.cursor;
  const fb = feedbackText(rc.lastFeedback, expected, ar, 'memorization');
  const progress = steps.length ? (si + (step?.kind === 'verse' ? (stage - 1) / 5 : 0)) / steps.length : 0;

  const stepLabel = (): string => {
    if (!step) return '';
    if (step.kind === 'verse') { const a = Number(step.key.split(':')[1]); return ar ? `سورة ${sName(step.surah)} · الآية ${toArabicDigits(a)}` : `${sName(step.surah)} · verse ${a}`; }
    if (step.kind === 'joined') return ar ? `سورة ${sName(step.surah)} · الآيات متصلة` : `${sName(step.surah)} · connected`;
    if (step.kind === 'review') return step.scope === 'page'
      ? (ar ? `مراجعة الصفحة ${toArabicDigits(step.page)}` : `Page ${step.page} review`)
      : (ar ? `مراجعة سورة ${sName(step.surah)} · ${toArabicDigits(step.part)} من ${toArabicDigits(step.parts)}` : `${sName(step.surah)} review · part ${step.part} of ${step.parts}`);
    return ar ? `تصويب الأخطاء · ${toArabicDigits(step.n)} من ${toArabicDigits(step.of)}` : `Corrections · ${step.n} of ${step.of}`;
  };

  if (!keys.length) {
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top }}>
        <Header title={review ? (ar ? 'المراجعة' : 'Review') : extraMode ? (ar ? 'حفظ زيادة' : 'Extra memorization') : (ar ? 'الحفظ' : 'Memorization')} onBack={() => router.back()} />
        <Card style={{ margin: 20, gap: 8 }}>
          <T v="h3">{review ? (ar ? 'لا آيات مستحقة للمراجعة الآن' : 'Nothing is due for review now') : extraMode ? (ar ? 'ما ضل آيات زيادة بهدفك هالشهر' : 'No more verses left in this month\'s goal') : (ar ? 'لا حفظ جديد لهذا اليوم' : 'No new verses for this day')}</T>
          <T v="small" muted>{ar ? 'تظهر الآيات هنا حسب جدول التكرار المتباعد بناءً على أدائك.' : 'Verses come back here on a spaced-repetition schedule based on how you recited them.'}</T>
        </Card>
      </View>
    );
  }

  if (offer) {
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top }}>
        <Header title={ar ? 'تصويب الأخطاء' : 'Corrections'} sub={sNames} onBack={() => router.back()} />
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          <Card style={{ gap: 10, backgroundColor: palette.sand }}>
            <Row gap={8}><Feather name="edit-3" size={20} color={palette.goldText} /><T v="h2">{ar ? 'بدك تصوّب أخطاءك؟' : 'Want to correct your mistakes?'}</T></Row>
            <T v="body">{ar ? `في ${offer.keys.length} ${offer.keys.length === 1 ? 'آية' : 'آيات'} أخطأت فيها. تقدر تسمّعها من بدايتها مرة ثانية، والأمر اختياري.` : `You made mistakes in ${offer.keys.length} verse${offer.keys.length > 1 ? 's' : ''}. You can recite them again from the start; it's up to you.`}</T>
            <T v="small" muted>{offer.keys.map((k) => { const [a, b] = k.split(':').map(Number); return `${sName(a)} ${b}`; }).join(' · ')}</T>
          </Card>
          <Button icon="edit-3" title={ar ? 'صوّب أخطائي' : 'Correct my mistakes'} onPress={startCorrections} />
          <Button kind="outline" title={ar ? 'لا، أنهِ الجلسة' : 'No, finish the session'} onPress={() => { setOffer(null); setFinished(true); }} />
        </ScrollView>
      </View>
    );
  }

  if (finished) {
    const byVerse = keys.map((k) => ({ k, m: s.memory[k] }));
    const bonusVerses = (s.progress[day]?.extra?.memo ?? []).filter((k) => keys.includes(k)).length;
    const moreExtra = day <= todayN && s.levelDone(day) && s.extraMemoKeys(day, 1).length > 0;
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top }}>
        <Header title={ar ? 'نتيجة الجلسة' : 'Session summary'} sub={sNames} onBack={() => router.back()} />
        <ScrollView contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 60 }}>
          <Card style={{ backgroundColor: palette.sky, alignItems: 'center', gap: 6 }}>
            <Feather name="award" size={30} color={palette.goldText} />
            <T v="h2" center>{ar ? 'بارك الله في حفظك' : 'May Allah bless your memorization'}</T>
            <T v="small" muted center>{ar ? `${outcomes.length} محاولة · ${outcomes.filter((o) => o.passed).length} ناجحة` : `${outcomes.length} attempts · ${outcomes.filter((o) => o.passed).length} passed`}</T>
            {fixedCount ? <T v="small" center c={th.success}>{ar ? `صوّبت ${fixedCount} ${fixedCount === 1 ? 'آية' : 'آيات'} ✓` : `You corrected ${fixedCount} verse${fixedCount > 1 ? 's' : ''} ✓`}</T> : null}
            {bonusVerses ? <T v="body" w="bold" center c={palette.goldText}>{ar ? `${bonusVerses} آيات زيادة: +${bonusVerses * (s.settings.xp.extra ?? 5)} نقاط ✓` : `${bonusVerses} extra verse${bonusVerses > 1 ? 's' : ''}: +${bonusVerses * (s.settings.xp.extra ?? 5)} XP ✓`}</T> : null}
          </Card>
          {reviewsDone.length ? (
            <Card style={{ gap: 6, backgroundColor: palette.sand }}>
              <Row gap={8}><Feather name="book-open" size={16} color={palette.goldText} /><T v="h3">{ar ? 'مراجعات أتممتها' : 'Reviews completed'}</T></Row>
              {reviewsDone.map((m) => {
                const [kind, su, pg] = m.split(':').map((x, i) => (i ? Number(x) : x)) as [string, number, number];
                return <T key={m} v="small">• {kind === 'surah' ? (ar ? `سورة ${sName(su)} كاملة` : `The whole of ${sName(su)}`) : (ar ? `الصفحة ${toArabicDigits(pg)} من سورة ${sName(su)}` : `Page ${pg} of ${sName(su)}`)}</T>;
              })}
            </Card>
          ) : null}
          {groupBySurah(keys).map((g) => (
            <View key={g.surah} style={{ gap: 8 }}>
              <T v="caption" c={palette.goldText}>{ar ? `سورة ${sName(g.surah)}` : sName(g.surah)}</T>
              {g.keys.map((k) => {
                const m = byVerse.find((x) => x.k === k)?.m;
                return (
                  <Card key={k} style={{ gap: 6 }}>
                    <Row justify="space-between">
                      <T v="h3">{`${sName(g.surah)} ${k.split(':')[1]}`}</T>
                      {m && isMastered(m) ? <Chip label={ar ? 'متقنة' : 'Mastered'} icon="check" active /> : null}
                    </Row>
                    <T v="small" muted>{ar ? `المرحلة ${m?.stage ?? 1} من ٦ · المراجعة القادمة بعد ${Math.max(0, (m?.due ?? 0) - s.studyDay())} يوم` : `Stage ${m?.stage ?? 1} of 6 · next review in ${Math.max(0, (m?.due ?? 0) - s.studyDay())} day(s)`}</T>
                    <ProgressBar value={(m?.stage ?? 1) / 6} color={palette.sage} height={6} />
                  </Card>
                );
              })}
            </View>
          ))}
          <T v="small" muted center>{ar ? 'لا تُعدّ الآية متقنة إلا بعد تسميعها مخفيةً في يومين مختلفين.' : 'A verse counts as mastered only after you recite it hidden on two different days.'}</T>
          {moreExtra ? (
            <Button kind="gold" icon="plus-circle" title={ar ? `احفظ آيات زيادة (+${s.settings.xp.extra ?? 5} لكل آية)` : `Memorize extra verses (+${s.settings.xp.extra ?? 5} each)`}
              onPress={() => router.replace({ pathname: '/session/memorize', params: { day: String(day), mode: 'extra' } })} />
          ) : null}
          <Button title={ar ? 'رجوع لليوم' : 'Back to the day'} onPress={() => router.back()} />
        </ScrollView>
      </View>
    );
  }

  const isLast = si === steps.length - 1 && (step?.kind !== 'verse' || stage === 5);

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFDF7', paddingTop: insets.top }}>
      <Header title={review ? (ar ? 'المراجعة' : 'Review') : extraMode ? (ar ? `حفظ زيادة · اليوم ${day}` : `Extra memorization · Day ${day}`) : (ar ? `الحفظ · اليوم ${day}` : `Memorization · Day ${day}`)} sub={sNames} onBack={() => { rc.pause(); router.back(); }} />
      <View style={{ paddingHorizontal: 20, gap: 6 }}>
        <ProgressBar value={progress} height={6} color={palette.sage} />
        <Row justify="space-between">
          <T v="caption" muted>{stepLabel()}</T>
          <T v="caption" c={palette.goldText}>{step?.kind === 'fix' ? (ar ? 'من الذاكرة' : 'From memory') : ar ? `المرحلة ${effStage}: ${STAGE_NAME.ar[effStage]}` : `Stage ${effStage}: ${STAGE_NAME.en[effStage]}`}</T>
        </Row>
      </View>

      {intro ? (
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          <Card style={{ gap: 10 }}>
            <Row gap={10}><Feather name="layers" size={18} color={palette.goldText} /><T v="h3">{ar ? 'كيف تعمل الجلسة' : 'How this session works'}</T></Row>
            <T v="body">{ar ? 'تحفظ كل سورة وحدها. تبدأ الآية ظاهرة، ثم تختفي كلماتها مرحلة بعد مرحلة. سمّعها بصوتك، ولن تظهر الكلمة المخفية إلا إذا قلتها صحيحة، وتبقى عندها حتى تقولها صحيحة.' : 'Each surah is memorized on its own. A verse starts visible, then its words disappear stage by stage. Recite aloud: a hidden word appears only when you say it correctly, and you stay on it until you do.'}</T>
            <T v="body">{ar ? 'كلما أتممت صفحة من السورة راجعتها من الذاكرة، وكلما أتممت السورة راجعتها كاملة. وفي آخر الجلسة تقدر تختار تعيد الآيات التي أخطأت فيها من بدايتها.' : 'Each finished page of a surah is reviewed from memory, and a finished surah is reviewed in full. At the end you can choose to recite the verses you made mistakes in again, from their start.'}</T>
            <T v="small" muted>{ar ? 'المساعدة متاحة دائماً (الحرف الأول، الاستماع، كشف كلمة)، لكنها تُحتسب تسميعاً بمساعدة لا من الذاكرة. المحاولات بلا حدود.' : 'Help is always there (first letter, listen, reveal a word), but it counts as assisted recall, not memory. Unlimited attempts.'}</T>
          </Card>
          {process.env.EXPO_PUBLIC_QURAN_ASR_URL ? <ProviderChips value={provider} onChange={(v) => s.updateSettings({ recitation: { ...s.settings.recitation, provider: v } })} remoteReady /> : null}
          <Button icon="mic" title={ar ? 'ابدأ' : 'Start'} onPress={() => { setIntro(false); rc.start(); }} />
        </ScrollView>
      ) : attemptResult ? (
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          <Card style={{ alignItems: 'center', gap: 8, backgroundColor: attemptResult.passed ? palette.sky : th.surfaceAlt }}>
            <Feather name={attemptResult.passed ? 'check-circle' : 'refresh-cw'} size={30} color={attemptResult.passed ? th.success : palette.goldText} />
            <T v="h2" center>{attemptResult.passed ? (step?.kind === 'verse' && stage < 5 ? (ar ? 'ممتاز، انتقل للمرحلة التالية' : 'Great, on to the next stage') : (ar ? 'ممتاز' : 'Excellent')) : (ar ? 'قريب! جرّب مرة أخرى' : 'Close! Try once more')}</T>
            <T v="body" center>{ar ? `من الذاكرة: ${Math.round(attemptResult.independentAccuracy * 100)}٪ من الكلمات${attemptResult.assisted ? ' · بمساعدة' : ''}` : `From memory: ${Math.round(attemptResult.independentAccuracy * 100)}% of words${attemptResult.assisted ? ' · assisted' : ''}`}</T>
            <T v="small" muted center>{ar ? `المطلوب للعبور ${Math.round(passMark(effStage) * 100)}٪ دون مساعدة` : `${Math.round(passMark(effStage) * 100)}% unassisted is needed to pass`}</T>
          </Card>
          <WordFlow ayahs={flow} states={rc.view.words} cursor={-1} mode="reading" size={22} />
          {attemptResult.passed ? <Button icon="arrow-left" title={isLast ? (ar ? 'إنهاء' : 'Finish') : (ar ? 'متابعة' : 'Continue')} onPress={nextStep} /> : null}
          <Button kind={attemptResult.passed ? 'outline' : 'primary'} icon="refresh-cw" title={ar ? 'حاول مجدداً' : 'Try again'} onPress={retry} />
          {!attemptResult.passed ? <Button kind="ghost" title={ar ? 'انتقل وعُد لاحقاً' : 'Move on and come back later'} onPress={nextStep} /> : null}
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 300 }}>
            {step?.kind === 'review' ? (
              <Card style={{ backgroundColor: palette.sky, gap: 4, marginBottom: 14 }}>
                <Row gap={8}><Feather name="book-open" size={18} color={palette.goldText} /><T v="h3">{step.scope === 'page' ? (ar ? `أتممت حفظ الصفحة ${toArabicDigits(step.page)}، وقت المراجعة` : `Page ${step.page} memorized: time to review`) : (ar ? `أتممت حفظ سورة ${sName(step.surah)}، راجعها كاملة` : `${sName(step.surah)} memorized: review it in full`)}</T></Row>
                <T v="small" muted>{ar ? 'سمّعها من الذاكرة متصلة.' : 'Recite it from memory, connected.'}</T>
              </Card>
            ) : step?.kind === 'fix' ? (
              <Card style={{ backgroundColor: palette.sand, gap: 4, marginBottom: 14 }}>
                <Row gap={8}><Feather name="edit-3" size={18} color={palette.goldText} /><T v="h3">{ar ? 'هلأ وقت تصويب أخطائك' : 'Now, time to correct your mistakes'}</T></Row>
                <T v="small" muted>{ar ? 'سمّع الآية من بدايتها.' : 'Recite the verse from its start.'}</T>
              </Card>
            ) : null}
            <WordFlow ayahs={flow} states={rc.view.words} cursor={cur} mode="memorization" hidden={mask} firstLetters={showsFirstLetters(effStage)} hinted={hinted} />
          </ScrollView>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12, paddingTop: 12, paddingHorizontal: 16, backgroundColor: 'rgba(255,253,247,0.97)', borderTopWidth: 1, borderColor: th.border, gap: 10 }}>
            {rc.phase === 'error' ? (
              <View style={{ gap: 8 }}>
                <T v="small" c={th.danger}>{errorText(rc.error, ar)}</T>
                <Button small icon="refresh-cw" title={ar ? 'حاول مجدداً' : 'Try again'} onPress={rc.start} style={{ alignSelf: 'flex-start' }} />
              </View>
            ) : fb ? <T v="small" center c={fb.tone === 'bad' ? '#A8443C' : fb.tone === 'warn' ? palette.goldText : th.success}>{fb.text}</T> : null}
            <Row gap={8} justify="center" style={{ flexWrap: 'wrap' }}>
              <Chip icon="type" label={ar ? 'الحرف الأول' : 'First letter'} onPress={() => { if (cur < expected.length) { rc.hint(cur); setHinted(new Set(hinted).add(cur)); } }} />
              <Chip icon="eye" label={ar ? 'اكشف الكلمة' : 'Reveal word'} onPress={() => cur < expected.length && rc.reveal(cur)} />
              <Chip icon="volume-2" label={ar ? 'استمع' : 'Listen'} onPress={listen} />
            </Row>
            {audioErr ? <T v="caption" center c={th.danger}>{ar ? 'تعذّر تشغيل التلاوة، تحتاج اتصالاً بالإنترنت.' : 'Could not play the recitation; it needs an internet connection.'}</T> : null}
            <MicStatus phase={rc.phase} heard={rc.heard} showHeard={false} interrupted={rc.interrupted} />
            <Row justify="space-between" align="center">
              {/* equal sides keep the mic in the middle */}
              <View style={{ flex: 1, alignItems: 'flex-start' }}>
                <Button small kind="outline" icon="repeat" title={ar ? 'من البداية' : 'Restart'} onPress={() => { rc.restart(); setHinted(new Set()); setListened(false); }} />
              </View>
              <MicPanel phase={rc.phase} onStart={rc.start} onPause={rc.pause} />
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Button small kind="outline" icon={step?.kind === 'fix' ? 'skip-forward' : 'flag'} title={step?.kind === 'fix' ? (ar ? 'تخطَّ' : 'Skip') : (ar ? 'أنهِ المحاولة' : 'End attempt')} onPress={endAttempt} />
              </View>
            </Row>
          </View>
        </>
      )}
    </View>
  );
}
