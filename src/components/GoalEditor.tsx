import React from 'react';
import { Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import { totalReadingPages, memoSplit, MAX_DAILY_MEMO } from '../lib/plan';
import { Segmented } from './ui';
import type { Goals } from '../types';
import { Card, Chip, Row, Stepper, T } from './ui';
import { SurahPicker } from './SurahPicker';

/** Two simple journeys: Quran reading (wird) and memorization. Pick one or both. */
function Head({ on, icon, title, sub, color, toggle, locked }: { on: boolean; icon: any; title: string; sub: string; color: string; toggle: () => void; locked: boolean }) {
  const th = useTheme();
  return (
    <Pressable onPress={locked ? undefined : toggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: on ? color : th.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={24} color={on ? palette.ink : th.textMuted} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="h2">{title}</T>
        <T v="small" muted>{sub}</T>
      </View>
      <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: on ? color : th.border, backgroundColor: on ? color : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: locked ? 0.5 : 1 }}>
        {on ? <Feather name="check" size={18} color={palette.ink} /> : null}
      </View>
    </Pressable>
  );
}

export function GoalEditor({ goals, onChange, lockEnabled, monthDays = 30, learned }: { goals: Goals; onChange: (g: Goals) => void; lockEnabled?: boolean; monthDays?: number; learned?: Set<string> }) {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  const setR = (p: Partial<Goals['reading']>) => onChange({ ...goals, reading: { ...goals.reading, ...p } });
  const setM = (p: Partial<Goals['memorization']>) => onChange({ ...goals, memorization: { ...goals.memorization, ...p } });
  const onlyOne = [goals.reading.enabled, goals.memorization.enabled].filter(Boolean).length === 1;

  return (
    <View style={{ gap: 14 }}>
      <Card style={{ gap: 14, borderWidth: 2, borderColor: goals.reading.enabled ? th.primary : th.border }}>
        <Head on={goals.reading.enabled} icon="book-open" color={palette.gold} title={L('Daily reading (Wird)', 'الورد اليومي')} sub={L('Finish the Quran this month', 'ختم القرآن هالشهر')}
          toggle={() => setR({ enabled: !goals.reading.enabled })} locked={!!lockEnabled && goals.reading.enabled || (goals.reading.enabled && onlyOne)} />
        {goals.reading.enabled ? (
          <>
            <T v="body" w="semibold">{L(`How many times will you finish the Quran during the ${monthDays} days of the month?`, `كم مرة بدك تختم القرآن خلال ${monthDays} يوم من الشهر؟`)}</T>
            <View style={{ gap: 8 }}>
              {[1, 2, 3, 4].map((k) => {
                const on = !goals.reading.customPages && goals.reading.khatmas === k;
                const per = Math.ceil((604 * k) / Math.max(1, monthDays + 1 - (goals.reading.startDay ?? 1)));
                const names = ar ? ['ختمة واحدة', 'ختمتين', '٣ ختمات', '٤ ختمات'] : ['Once', 'Twice', '3 times', '4 times'];
                return (
                  <Pressable key={k} onPress={() => setR({ khatmas: k, customPages: undefined })} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: on ? palette.gold : th.border, backgroundColor: on ? th.primarySoft : th.surface }}>
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? palette.gold : th.border, alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: palette.gold }} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <T v="body" w="bold">{names[k - 1]} {L('this month', 'خلال الشهر')}</T>
                      <T v="small" muted>{L(`about ${per} pages a day`, `حوالي ${per} صفحة كل يوم`)}</T>
                    </View>
                  </Pressable>
                );
              })}
              <Chip label={L('Custom number of pages', 'عدد صفحات مخصص')} active={!!goals.reading.customPages} onPress={() => setR({ customPages: goals.reading.customPages ?? 300 })} />
            </View>
            {goals.reading.customPages ? (
              <>
                <Row justify="space-between"><T v="small" muted>{L('Total pages for the month', 'مجموع الصفحات خلال الشهر')}</T><Stepper value={goals.reading.customPages} onChange={(v) => setR({ customPages: v })} min={30} max={2416} step={30} /></Row>
                <T v="small" w="bold" c={palette.goldText}>≈ {Math.ceil(totalReadingPages(goals) / Math.max(1, monthDays + 1 - (goals.reading.startDay ?? 1)))} {L('pages a day', 'صفحة يومياً')}</T>
              </>
            ) : null}
          </>
        ) : null}
      </Card>

      <Card style={{ gap: 14, borderWidth: 2, borderColor: goals.memorization.enabled ? palette.sage : th.border }}>
        <Head on={goals.memorization.enabled} icon="layers" color={palette.sage} title={L('Memorization', 'الحفظ')} sub={L('A few new verses every day', 'آيات جديدة كل يوم')}
          toggle={() => setM({ enabled: !goals.memorization.enabled })} locked={!!lockEnabled && goals.memorization.enabled || (goals.memorization.enabled && onlyOne)} />
        {goals.memorization.enabled ? (() => {
          const scope = goals.memorization.scope ?? 'surahs';
          const sp = memoSplit(goals, { days: monthDays, learned });
          const total = sp.todo.length;
          return (
            <>
              <T v="body" w="semibold">{L('What do you want to memorize?', 'شو بدك تحفظ؟')}</T>
              <Segmented value={scope} onChange={(v) => setM({ scope: v, juz: v === 'juz' && !goals.memorization.juz?.length ? [30] : goals.memorization.juz })}
                options={[{ label: L('Surahs', 'سور'), value: 'surahs' }, { label: L('Juz', 'أجزاء'), value: 'juz' }, { label: L('Whole Quran', 'القرآن كاملاً'), value: 'all' }]} />
              {scope === 'surahs' ? <SurahPicker label={L('Choose Surah', 'اختر سورة')} value={goals.memorization.surahs} onChange={(v) => setM({ surahs: v })} /> : null}
              {scope === 'juz' ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
                    const on = goals.memorization.juz?.includes(j);
                    return (
                      <Pressable key={j} onPress={() => setM({ juz: on ? (goals.memorization.juz ?? []).filter((x) => x !== j) : [...(goals.memorization.juz ?? []), j] })}
                        accessibilityRole="checkbox" accessibilityState={{ checked: !!on }} accessibilityLabel={L(`Juz ${j}`, `الجزء ${j}`)}
                        style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? palette.sage : th.surface, borderWidth: 1, borderColor: on ? palette.sage : th.border }}>
                        <T v="body" w="bold">{j}</T>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              {total ? (
                <View style={{ backgroundColor: th.accentSoft, borderRadius: 12, padding: 10, gap: 4 }}>
                  {/* the daily amount is not chosen: the month's goal is split evenly over its days */}
                  <T v="body" w="bold">{L(`${sp.perDay} new verses a day`, `${sp.perDay} آيات جديدة كل يوم`)}</T>
                  <T v="small" w="semibold">
                    {sp.finishesInMonth
                      ? (sp.finishDays < sp.memoDays
                        ? L(`${total} verses, done in ${sp.finishDays} days. The days after that are for revising them.`, `${total} آية، بتخلصها خلال ${sp.finishDays} يوم، والأيام الباقية من الشهر مراجعة لها.`)
                        : L(`${total} verses, split over the ${sp.memoDays} days of the month.`, `${total} آية، مقسومة على ${sp.memoDays} يوم من الشهر.`))
                      : L(`${total} verses in total. At most ${MAX_DAILY_MEMO} a day, so this month covers ${sp.thisMonth} of them and the rest continues next month.`, `مجموعها ${total} آية. الحد ${MAX_DAILY_MEMO} آية باليوم، فهالشهر بتحفظ ${sp.thisMonth} منها والباقي بكمل الشهر الجاي.`)}
                  </T>
                </View>
              ) : sp.all.length ? (
                <View style={{ backgroundColor: th.accentSoft, borderRadius: 12, padding: 10 }}>
                  <T v="small" w="semibold">{L('You have memorized all of it. This month is for revising it.', 'حفظتها كلها، هالشهر للمراجعة.')}</T>
                </View>
              ) : null}
            </>
          );
        })() : null}
      </Card>

      {onlyOne ? (
        <T v="small" muted center>{L('You can add the other goal any time from your profile.', 'يمكنك إضافة الهدف الآخر في أي وقت من حسابك.')}</T>
      ) : (
        <T v="small" muted center>{L('Each level is complete when both goals are done.', 'يكتمل كل مستوى عند إنجاز الهدفين معاً.')}</T>
      )}
    </View>
  );
}
