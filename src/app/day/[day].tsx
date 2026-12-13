import React, { useMemo } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { useStats } from '../../lib/stats';
import { monthName, RAMADAN } from '../../lib/hijri';
import { buildTasks, EMPTY_TASK } from '../../lib/tasks';
import { dueVerses } from '../../lib/memorize/srs';
import { Button, Card, Crescent, GeoPattern, Header, ProgressRing, Row, Screen, SectionTitle, T } from '../../components/ui';
import { TaskRow } from '../../components/TaskRow';

export default function DayScreen() {
  const th = useTheme();
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  // a day of this month only (a 29-day month has no day 30)
  const day = Math.max(1, Math.min(s.monthLength(), Number(useLocalSearchParams<{ day: string }>().day) || 1));
  const stats = useStats();
  const plan = s.plan[day - 1];
  const tasks = useMemo(() => buildTasks(plan, s.goals, lang), [plan, s.goals, lang]);
  const prog = s.progress[day];
  const info = stats.days[day - 1];
  const locked = day > stats.today;

  const xpFor = (k: string) => {
    const c = s.settings.xp;
    return k === 'reading' ? c.reading : k === 'memorization' ? c.memorization : Math.round(c.memorization / 2);
  };
  const dayXp = s.xpLog.filter((e) => e.key.startsWith(`task:${day}:`) || e.key.startsWith(`extra:${day}:`)).reduce((a, e) => a + e.amount, 0);
  const ashra = s.settings.hijri?.month === RAMADAN ? (day <= 10 ? t('ashraSub1') : day <= 20 ? t('ashraSub2') : t('ashraSub3')) : monthName(s.settings.hijri, lang);
  // beyond the plan, once the level is complete
  const extra = s.progress[day]?.extra;
  const extraCount = (extra?.reading?.length ?? 0) + (extra?.memo?.length ?? 0);
  const canReadMore = s.extraReadingPage(day) !== null;
  const canMemoMore = s.extraMemoKeys(day, 1).length > 0;
  const bonusXp = s.settings.xp.extra ?? 5;

  // every learning task opens its interactive session
  const open = (kind: string) => {
    if (kind === 'reading') router.push({ pathname: '/session/read', params: { day: String(day) } });
    if (kind === 'memorization') router.push({ pathname: '/session/memorize', params: { day: String(day) } });
    if (kind === 'revision') router.push({ pathname: '/session/memorize', params: { day: String(day), mode: 'review' } });
  };
  const due = day === stats.today ? dueVerses(s.memory, s.studyDay()).length : 0;

  const section = (title: string, list: typeof tasks) =>
    list.length ? (
      <>
        <SectionTitle title={title} />
        <View style={{ gap: 12 }}>
          {list.map((task) => (
            <TaskRow key={task.id} task={task} state={prog?.tasks[task.id] ?? EMPTY_TASK} locked={locked} xp={xpFor(task.kind)} onOpen={() => open(task.kind)} />
          ))}
        </View>
      </>
    ) : null;

  return (
    <Screen header={<Header title={`${t('day')} ${day}`} sub={ashra} onBack={() => router.back()} />}>
      {/* Summary */}
      <View style={{ backgroundColor: th.hero, borderRadius: 24, padding: 20, overflow: 'hidden', marginTop: 6 }}>
        <GeoPattern opacity={0.1} />
        <Row gap={16}>
          <ProgressRing value={info.ratio} size={84} stroke={8} color={info.state === 'complete' ? palette.gold : palette.sage} track="rgba(61,52,39,0.12)">
            {info.state === 'complete' ? <Crescent size={34} /> : <T v="h2" c={palette.ink}>{Math.round(info.ratio * 100)}%</T>}
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="caption" upper c={palette.goldText}>
              {locked ? t('locked') : info.state === 'complete' ? t('completed') : info.state === 'rest' ? t('rest') : day === stats.today ? t('today') : info.state === 'frozen' ? t('frozen') : t('inProgress')}
            </T>
            <T v="h2" c={palette.ink}>
              {locked ? (ar ? `يُفتح بعد ${day - stats.today} يوم` : `Unlocks in ${day - stats.today} day${day - stats.today > 1 ? 's' : ''}`)
                : info.state === 'complete' ? (extraCount ? (ar ? `ما شاء الله! زِدت الليلة ${extraCount}` : `MashaAllah! ${extraCount} extra tonight`) : (ar ? 'ما شاء الله! أتممت يومك' : 'MashaAllah, day complete!')) : (ar ? 'خطوة بخطوة' : 'One step at a time')}
            </T>
            <T v="small" c="rgba(61,52,39,0.7)">+{dayXp} XP {ar ? 'مكتسبة' : 'earned'}</T>
          </View>
        </Row>
      </View>

      {locked ? (
        <Card tone="soft" style={{ marginTop: 14, flexDirection: 'row', gap: 10 }}>
          <Feather name="eye" size={16} color={palette.goldText} />
          <T v="small" style={{ flex: 1 }}>{ar ? 'هذه معاينة لخطة هذا اليوم. ستتمكن من تسجيل التقدم عند حلول اليوم.' : "Here's a preview of this day's plan. You can log progress once the day arrives."}</T>
        </Card>
      ) : null}

      {section(ar ? 'أهداف اليوم' : "Today's goals", tasks)}
      {due > 0 ? (
        <Card onPress={() => open('revision')} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: th.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Feather name="repeat" size={18} color={palette.ink} /></View>
          <View style={{ flex: 1 }}>
            <T v="h3">{ar ? `مراجعة: ${due} آية حان وقتها` : `Review: ${due} verse${due > 1 ? 's' : ''} due`}</T>
            <T v="small" muted>{ar ? 'حسب أدائك في التسميع السابق' : 'Scheduled from how your last recitations went'}</T>
          </View>
          <Feather name={ar ? 'chevron-left' : 'chevron-right'} size={20} color={th.textMuted} />
        </Card>
      ) : null}

      {/* All of today's goals done: congratulate and lead back to the road map */}
      {!locked && info.state === 'complete' ? (
        <Card style={{ marginTop: 20, alignItems: 'center', gap: 10, backgroundColor: palette.sky, paddingVertical: 22 }}>
          <Crescent size={40} />
          <T v="h2" center>{ar ? 'ما شاء الله، أتممت هذا المستوى!' : 'MashaAllah, level complete!'}</T>
          <T v="small" muted center>{ar ? `تقبّل الله منك. سلسلتك الآن ${stats.streak} ${stats.streak === 1 ? 'يوم' : 'أيام'}.` : `May Allah accept it from you. Your streak is now ${stats.streak}.`}</T>
          <Button icon="map" title={ar ? 'تم، ارجع للخريطة' : 'Done, back to the map'} onPress={() => router.navigate('/')} style={{ alignSelf: 'stretch' }} />
        </Card>
      ) : null}

      {/* Want more? Extra pages / verses after the level, +XP each */}
      {!locked && info.state === 'complete' && (canReadMore || canMemoMore) ? (
        <Card style={{ marginTop: 12, gap: 10, backgroundColor: palette.sand }}>
          <Row gap={8}><Feather name="plus-circle" size={18} color={palette.goldText} /><T v="h3">{ar ? 'بدك تزيد؟' : 'Want to do more?'}</T></Row>
          <T v="small" muted>{ar ? `كمّل قد ما بدك: كل صفحة أو آية زيادة إلها +${bonusXp} نقاط، وبتنحسب من هدفك فبتخف الأيام الجاية.${extraCount ? ` زِدت ${extraCount} الليلة.` : ''}` : `Go on as much as you like: each extra page or verse earns +${bonusXp} XP and counts toward your goal, so the coming days get lighter.${extraCount ? ` ${extraCount} extra tonight.` : ''}`}</T>
          {canReadMore ? <Button kind="gold" icon="book-open" title={ar ? 'كمّل القراءة' : 'Keep reading'} onPress={() => router.push({ pathname: '/session/read', params: { day: String(day), page: String(s.extraReadingPage(day)) } })} /> : null}
          {canMemoMore ? <Button kind="outline" icon="layers" title={ar ? 'كمّل الحفظ' : 'Keep memorizing'} onPress={() => router.push({ pathname: '/session/memorize', params: { day: String(day), mode: 'extra' } })} /> : null}
        </Card>
      ) : null}

      {/* Freezes are automatic: a past day without its level shows what happened to the streak */}
      {!locked && day < stats.today && info.state !== 'complete' && info.state !== 'rest' ? (
        <Card tone="soft" style={{ marginTop: 16, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Feather name="cloud-snow" size={18} color="#4F8FA3" />
          <T v="small" style={{ flex: 1 }}>{info.state === 'frozen'
            ? (ar ? 'مرّ هذا اليوم دون إكمال المستوى، فاستُخدم تجميد تلقائياً وبقيت سلسلتك.' : 'This day ended without its level, so a freeze was used automatically and your streak was kept.')
            : (ar ? 'مرّ هذا اليوم دون إكمال المستوى ولم يكن عندك تجميد، فبدأت السلسلة من جديد.' : 'This day ended without its level and no freeze was left, so the streak started again.')}</T>
        </Card>
      ) : null}
    </Screen>
  );
}
