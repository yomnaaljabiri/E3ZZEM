import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import { useApp } from '../store/useApp';
import { useStats } from '../lib/stats';
import { rangeLabel, readingLabel } from '../lib/plan';
import { Button, Card, Header, Row, Screen, Segmented, T } from '../components/ui';
import { GoalEditor } from '../components/GoalEditor';
import { HIJRI_MONTHS } from '../lib/hijri';

export default function PlanScreen() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const st = useStats();
  const [tab, setTab] = useState<'schedule' | 'goals'>('goals');
  const [draft, setDraft] = useState(s.goals);
  const [saved, setSaved] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(s.goals);
  const [learned] = useState(() => s.learnedBefore());
  const monthName = HIJRI_MONTHS[ar ? 'ar' : 'en'][(s.settings.hijri?.month ?? 1) - 1];

  return (
    <Screen header={<Header title={ar ? `خطة ${monthName}` : `My ${monthName} plan`} sub={ar ? 'خصص أهدافك وجدولك' : 'Customize goals and daily schedule'} onBack={() => router.back()} />}>
      <Segmented value={tab} onChange={setTab} options={[{ label: ar ? 'الأهداف' : 'Goals', value: 'goals' }, { label: ar ? 'الجدول' : 'Schedule', value: 'schedule' }]} />

      {tab === 'goals' ? (
        <View style={{ marginTop: 16, gap: 14 }}>
          <GoalEditor goals={draft} onChange={(g) => { setDraft(g); setSaved(false); }} monthDays={s.monthLength()} learned={learned} />
          <Card tone="gold" style={{ flexDirection: 'row', gap: 10 }}>
            <Feather name="info" size={16} color={th.text} />
            <T v="small" style={{ flex: 1 }}>{ar ? 'الهدف الجديد يبدأ من اليوم، وتبقى أيامك السابقة كما هي.' : 'A newly added goal starts today; your past days stay as they are.'}</T>
          </Card>
          <Button title={saved ? (ar ? 'تم الحفظ ✓' : 'Saved ✓') : (ar ? 'احفظ الأهداف' : 'Save goals')} disabled={!changed && !saved} onPress={() => { s.updateGoals(draft); setSaved(true); }} />
        </View>
      ) : (
        <View style={{ gap: 10, marginTop: 16 }}>
          <T v="small" muted>{ar ? 'الأيام الجاية بتتعدّل لحالها: إذا قرأت أو حفظت زيادة بتخف، وإذا قصّرت يوم بيتوزّع الناقص عليها. الأيام الماضية ما بتتغير.' : 'Coming days adjust by themselves: extra reading or memorizing makes them lighter, a short day is spread over them. Past days never change.'}</T>
          {s.plan.map((d) => {
            const past = d.day < st.today;
            const state = st.days[d.day - 1].state;
            return (
              <Card key={d.day} onPress={() => router.push(`/day/${d.day}`)} style={{ gap: 8, opacity: past ? 0.75 : 1 }}>
                <Row justify="space-between">
                  <Row gap={8}>
                    <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: state === 'complete' ? th.primary : state === 'today' ? th.accentSoft : th.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                      {state === 'complete' ? <Feather name="check" size={14} color="#fff" /> : <T v="small" w="bold">{d.day}</T>}
                    </View>
                    <T v="h3">{ar ? 'اليوم' : 'Day'} {d.day}</T>
                  </Row>
                  {s.goals.reading.enabled && d.readingPages ? <T v="small" w="bold" c={palette.goldText}>{d.readingPages} {ar ? 'صفحة' : 'pages'}</T> : null}
                </Row>
                {s.goals.reading.enabled ? <T v="small" muted>📖 {readingLabel(d, lang)}</T> : null}
                {d.memorization.length ? <T v="small" muted>🧠 {rangeLabel(d.memorization, lang)}</T> : null}
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
