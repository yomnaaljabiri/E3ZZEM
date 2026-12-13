import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette } from '../theme';
import { useT } from '../i18n';
import { journeyNextMonth, useApp } from '../store/useApp';
import { useStats } from '../lib/stats';
import { monthName } from '../lib/hijri';
import { isLearned } from '../lib/memorize/milestones';
import { Button, Card, Header, Row, Screen, SectionTitle, T } from '../components/ui';
import { GoalEditor } from '../components/GoalEditor';

/** The month is over: a short look back, then repeat its goals or set new ones for the next Hijri month. */
export default function NewMonth() {
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const st = useStats();
  const [mode, setMode] = useState<'choose' | 'edit'>('choose');
  const [draft, setDraft] = useState(s.goals);
  // everything memorized so far: next month teaches only what is left of the scope
  const [learned] = useState(() => new Set(Object.values(s.memory).filter(isLearned).map((m) => m.key)));
  const next = journeyNextMonth(s.settings);
  const now = monthName(s.settings.hijri, lang);
  const upcoming = monthName(next, lang);

  if (!s.monthOver()) {
    return (
      <Screen header={<Header title={ar ? 'الشهر الجديد' : 'New month'} onBack={() => router.back()} />}>
        <Card style={{ marginTop: 16, gap: 8 }}>
          <T v="h3">{ar ? `${now} لسا ما خلص` : `${now} is not over yet`}</T>
          <T v="small" muted>{ar ? `بتقدر تحط أهداف ${upcoming} لما يخلص آخر يوم بالشهر.` : `You can set the goals for ${upcoming} once the last day of the month is over.`}</T>
        </Card>
      </Screen>
    );
  }

  const start = (goals: typeof s.goals) => { s.startMonth(goals); router.navigate('/'); };
  const stat = (icon: any, value: string, label: string) => (
    <Card style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 14 }}>
      <Feather name={icon} size={18} color={palette.goldText} />
      <T v="h2">{value}</T>
      <T v="caption" muted center>{label}</T>
    </Card>
  );
  const g = s.goals;
  const goalLine = [
    g.reading.enabled ? (ar ? `الورد: ${g.reading.customPages ? `${g.reading.customPages} صفحة` : `${g.reading.khatmas} ختمة`}` : `Reading: ${g.reading.customPages ? `${g.reading.customPages} pages` : `${g.reading.khatmas} khatma`}`) : null,
    g.memorization.enabled ? (ar ? 'الحفظ: نفس المقطع، من وين ما وقفت' : 'Memorization: same scope, from where you stopped') : null,
  ].filter(Boolean).join(' · ');

  return (
    <Screen header={<Header title={ar ? `بداية ${upcoming}` : `Welcome to ${upcoming}`} onBack={() => router.back()} />}>
      <SectionTitle title={ar ? `شهرك في ${now}` : `Your ${now}`} />
      <Row gap={10}>
        {stat('check-circle', `${st.completedDays}/${st.length}`, ar ? 'مستوى مكتمل' : 'levels done')}
        {g.reading.enabled ? stat('book-open', String(st.pagesRead), ar ? 'صفحة' : 'pages') : null}
        {g.memorization.enabled ? stat('layers', String(st.memorized), ar ? 'آية حفظتها' : 'verses learned') : null}
      </Row>
      <Card tone="soft" style={{ marginTop: 10, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Feather name="zap" size={16} color={palette.goldText} />
        <T v="small" style={{ flex: 1 }}>{ar ? 'الاستمرارية والتجميدات بتكمل معك للشهر الجاي، والعادات بتبقى بس جدولها بيبدأ من جديد.' : 'Your streak and freezes carry on into the next month; your habits stay, with a fresh table.'}</T>
      </Card>

      {mode === 'choose' ? (
        <View style={{ gap: 12, marginTop: 18 }}>
          <Card style={{ gap: 10 }}>
            <T v="h3">{ar ? 'كرّر أهداف الشهر الماضي' : "Repeat last month's goals"}</T>
            {goalLine ? <T v="small" muted>{goalLine}</T> : null}
            <Button icon="repeat" title={ar ? 'كرّر وابدأ' : 'Repeat and start'} onPress={() => start(s.goals)} />
          </Card>
          <Card style={{ gap: 10 }}>
            <T v="h3">{ar ? 'أهداف جديدة' : 'New goals'}</T>
            <T v="small" muted>{ar ? `اختار شو بدك تقرأ وتحفظ خلال ${next.length} يوم.` : `Choose what to read and memorize over ${next.length} days.`}</T>
            <Button kind="outline" icon="edit-2" title={ar ? 'حط أهداف جديدة' : 'Set new goals'} onPress={() => setMode('edit')} />
          </Card>
        </View>
      ) : (
        <View style={{ gap: 14, marginTop: 18 }}>
          <GoalEditor goals={draft} onChange={setDraft} monthDays={next.length} learned={learned} />
          <Button title={ar ? `ابدأ ${upcoming}` : `Start ${upcoming}`} onPress={() => start(draft)} />
          <Button kind="outline" title={ar ? 'رجوع' : 'Back'} onPress={() => setMode('choose')} />
        </View>
      )}
    </Screen>
  );
}
