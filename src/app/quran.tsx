import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import { useApp } from '../store/useApp';
import { useStats } from '../lib/stats';
import { countVerses, rangeLabel, readingLabel } from '../lib/plan';
import { JUZ_START_PAGES, surah, TOTAL_PAGES } from '../data/surahs';
import { Button, Card, Empty, GeoPattern, Header, ProgressBar, ProgressRing, Row, Screen, SectionTitle, Segmented, T } from '../components/ui';

type Tab = 'reading' | 'memo';

export default function QuranHub() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const st = useStats();
  const [tab, setTab] = useState<Tab>('reading');
  const day = Math.max(1, Math.min(st.length, st.today));

  const both = s.goals.reading.enabled && s.goals.memorization.enabled;
  const shown: Tab = both ? tab : s.goals.reading.enabled ? 'reading' : 'memo';
  return (
    <Screen header={<Header title={ar ? 'تقدّمي في القرآن' : 'My Quran progress'} onBack={() => router.back()}
      right={<Pressable onPress={() => router.push('/plan')} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Feather name="sliders" size={16} color={palette.goldText} /><T v="small" w="bold" c={palette.goldText}>{ar ? 'الأهداف' : 'Goals'}</T></Pressable>} />}>
      {both ? (
        <Segmented<Tab> value={tab} onChange={setTab} options={[
          { label: ar ? 'الورد' : 'Reading', value: 'reading' },
          { label: ar ? 'الحفظ' : 'Memorize', value: 'memo' },
        ]} />
      ) : null}

      {shown === 'reading' ? readingTab() : memoTab()}
    </Screen>
  );

  function readingTab() {
    if (!s.goals.reading.enabled) return <Empty icon="book-open" title={ar ? 'لا توجد خطة تلاوة' : 'No reading plan yet'} action={ar ? 'إعداد' : 'Set up'} onAction={() => router.push('/plan')} />;
    const plan = s.plan[day - 1];
    const read = s.progress[day]?.tasks.reading?.value ?? 0;
    const maxDay = Math.max(...st.readingByDay, 1);
    return (
      <View>
        <View style={{ backgroundColor: th.hero, borderRadius: 24, padding: 20, marginTop: 16, overflow: 'hidden' }}>
          <GeoPattern opacity={0.1} />
          <Row gap={18}>
            <ProgressRing value={st.readingPct} size={104} stroke={9} color={palette.gold} track="rgba(61,52,39,0.12)">
              <T v="h1" c={palette.ink}>{Math.round(st.readingPct * 100)}%</T>
            </ProgressRing>
            <View style={{ flex: 1, gap: 6 }}>
              <T v="caption" upper c={palette.goldText}>{s.goals.reading.customPages ? (ar ? 'هدف مخصص' : 'Custom target') : `${s.goals.reading.khatmas}× ${ar ? 'ختمة' : 'Khatma'}`}</T>
              <T v="h2" c={palette.ink}>{st.pagesRead} / {st.totalPages} {ar ? 'صفحة' : 'pages'}</T>
              <T v="small" c="rgba(61,52,39,0.7)">{st.khatmasDone} {ar ? 'ختمات مكتملة' : 'khatmas completed'} · ≈{Math.ceil(st.totalPages / st.length)}/{ar ? 'يوم' : 'day'}</T>
            </View>
          </Row>
        </View>

        <Card style={{ marginTop: 14, gap: 10 }}>
          <T v="caption" upper c={palette.goldText}>{ar ? 'ورد اليوم' : "Today's portion"}</T>
          <T v="h3">{readingLabel(plan, lang)}</T>
          <ProgressBar value={read / Math.max(1, plan.readingPages)} />
          <Row justify="space-between">
            <T v="small" muted>{read}/{plan.readingPages} {ar ? 'صفحات' : 'pages'}</T>
            <Button small icon="book-open" title={read ? (ar ? 'تابع القراءة' : 'Continue reading') : (ar ? 'ابدأ القراءة' : 'Start reading')} onPress={() => router.push({ pathname: '/session/read', params: { day: String(day) } })} />
          </Row>
        </Card>

        <SectionTitle title={ar ? 'الأجزاء' : 'Juz progress'} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {JUZ_START_PAGES.map((start, i) => {
            const end = (JUZ_START_PAGES[i + 1] ?? TOTAL_PAGES + 1) - 1;
            let hit = 0; for (let pg = start; pg <= end; pg++) if (st.pageHits[pg] > 0) hit++;
            const covered = hit / (end - start + 1);
            const full = covered >= 1;
            return (
              <View key={i} style={{ width: '18%', flexGrow: 1, aspectRatio: 1, borderRadius: 14, backgroundColor: full ? th.primary : th.surface, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {!full && covered > 0 ? <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${covered * 100}%`, backgroundColor: th.primarySoft }} /> : null}
                <T v="h3" c={full ? palette.ink : th.text}>{i + 1}</T>
              </View>
            );
          })}
        </View>

        <SectionTitle title={ar ? 'سجل القراءة' : 'Reading history'} />
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 110, gap: 3 }}>
            {st.readingByDay.map((v, i) => (
              <Pressable key={i} onPress={() => router.push(`/day/${i + 1}`)} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <View style={{ width: '100%', borderRadius: 4, height: `${Math.max(4, (v / maxDay) * 100)}%`, backgroundColor: i + 1 === st.today ? palette.gold : v >= (s.plan[i]?.readingPages ?? 1) && v > 0 ? th.primary : v > 0 ? '#F9CF85' : th.surfaceAlt }} />
              </Pressable>
            ))}
          </View>
          <Row justify="space-between" style={{ marginTop: 8 }}>
            <T v="caption" muted>{ar ? 'اليوم ١' : 'Day 1'}</T>
            <T v="caption" muted>{ar ? `اليوم ${st.length}` : `Day ${st.length}`}</T>
          </Row>
        </Card>

      </View>
    );
  }

  function memoTab() {
    const g = s.goals.memorization;
    if (!g.enabled) return <Empty icon="layers" title={ar ? 'لا توجد خطة حفظ' : 'No memorization plan yet'} action={ar ? 'إعداد' : 'Set up'} onAction={() => router.push('/plan')} />;
    const planned = s.plan.reduce((a, d) => a + countVerses(d.memorization), 0);
    const plan = s.plan[day - 1];
    // memorized verses per surah (sequential plan)
    let left = st.memorized;
    const per = (g.scope ?? 'surahs') === 'surahs' ? g.surahs.map((n) => { const v = surah(n).verses; const m = Math.min(v, left); left -= m; return { n, v, m }; }) : [];
    return (
      <View>
        <Card tone="hero" style={{ marginTop: 16, overflow: 'hidden' }}>
          <GeoPattern opacity={0.1} />
          <Row gap={18}>
            <ProgressRing value={planned ? st.memorized / planned : 0} size={96} stroke={9} color={palette.gold} track="rgba(61,52,39,0.12)">
              <T v="h2" c={palette.ink}>{st.memorized}</T>
            </ProgressRing>
            <View style={{ flex: 1, gap: 4 }}>
              <T v="caption" upper c={palette.goldText}>{ar ? 'آيات محفوظة' : 'Verses memorized'}</T>
              <T v="h2" c={palette.ink}>{st.memorized} / {planned}</T>
              <T v="small" c="rgba(61,52,39,0.7)">{st.revision} {ar ? 'آية روجعت' : 'verses revised'} · {Math.max(0, ...s.plan.map((d) => countVerses(d.memorization)))}/{ar ? 'يوم' : 'day'}</T>
            </View>
          </Row>
        </Card>
        {plan?.memorization.length ? (
          <Card style={{ marginTop: 14, gap: 8 }}>
            <T v="caption" upper c={palette.goldText}>{ar ? 'حفظ اليوم' : "Today's new verses"}</T>
            <T v="h3">{rangeLabel(plan.memorization, lang)}</T>
            {plan.revision.length ? <T v="small" muted>{ar ? 'المراجعة:' : 'Revision:'} {rangeLabel(plan.revision, lang)}</T> : null}
            <Button small icon="layers" title={ar ? 'ابدأ جلسة الحفظ' : 'Start memorizing'} style={{ alignSelf: 'flex-start', marginTop: 4 }}
              onPress={() => router.push({ pathname: '/session/memorize', params: { day: String(day) } })} />
          </Card>
        ) : <Card style={{ marginTop: 14 }}><T v="small" muted>{ar ? 'لا حفظ جديد اليوم. ركّز على المراجعة.' : 'No new verses today. Focus on revision.'}</T></Card>}
        <SectionTitle title={ar ? 'السور' : 'Surahs'} />
        <View style={{ gap: 10 }}>
          {per.map(({ n, v, m }) => (
            <Card key={n} style={{ gap: 8 }}>
              <Row justify="space-between">
                <T v="h3">{ar ? surah(n).ar : surah(n).en}</T>
                <T v="small" muted>{m}/{v}</T>
              </Row>
              <ProgressBar value={m / v} color={m >= v ? palette.gold : th.primary} />
            </Card>
          ))}
        </View>
      </View>
    );
  }

}
