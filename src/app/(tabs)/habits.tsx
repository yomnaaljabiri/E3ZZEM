import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { MAX_HABITS, useApp } from '../../store/useApp';
import { RAMADAN } from '../../lib/hijri';
import { Button, Card, Chip, Empty, Input, Row, Screen, SectionTitle, T, haptic } from '../../components/ui';

const ICONS = ['sunrise', 'moon', 'gift', 'heart', 'droplet', 'book', 'phone', 'coffee', 'smile', 'sun', 'activity', 'star'] as const;
const SUGGEST = {
  ar: [['أذكار الصباح', 'sunrise'], ['أذكار المساء', 'moon'], ['قيام الليل', 'star'], ['صدقة يومية', 'gift'], ['صلة الرحم', 'phone'], ['شرب ٨ أكواب ماء', 'droplet']],
  en: [['Morning adhkar', 'sunrise'], ['Evening adhkar', 'moon'], ['Night prayer', 'star'], ['Daily charity', 'gift'], ['Call family', 'phone'], ['8 glasses of water', 'droplet']],
};
// Only offered while the month being planned is Ramadan.
const RAMADAN_SUGGEST = {
  ar: [['صلاة التراويح', 'moon'], ['الدعاء قبل الإفطار', 'heart']],
  en: [['Taraweeh', 'moon'], ["Du'a before Iftar", 'heart']],
};

const DAY_W = 52;
const HEAD_H = 72;
const CELL_H = 44;

/**
 * Up to MAX_HABITS habits through the month, checked off day by day. The habit columns share
 * the width (flex), so a few habits still fill the table and six fit without sideways scrolling.
 */
export default function Habits() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const len = s.monthLength();
  const today = Math.max(1, Math.min(len, s.currentDay()));
  const live = s.currentDay() >= 1 && s.currentDay() <= len;
  const full = s.habitList.length >= MAX_HABITS;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>('star');
  const [editing, setEditing] = useState(false);
  const doneToday = s.habitList.filter((h) => s.habitLog[h.id]?.includes(today)).length;

  const add = (n: string, i: string) => { if (!n.trim()) return; s.addHabit(n.trim(), i); setName(''); setAdding(false); };
  const existing = new Set(s.habitList.map((h) => h.name));

  return (
    <Screen>
      <Row justify="space-between" style={{ marginTop: 8, marginBottom: 4 }}>
        <View style={{ flex: 1 }}>
          <T v="h1">{ar ? 'عاداتي' : 'My habits'}</T>
          <T v="small" muted>{s.habitList.length ? (ar ? `أنجزت ${doneToday} من ${s.habitList.length} اليوم` : `${doneToday} of ${s.habitList.length} done today`) : (ar ? `تابع عاداتك خلال ${len} يوم من الشهر` : `Track your habits through the ${len} days of the month`)}</T>
        </View>
        {s.habitList.length ? <Chip label={editing ? (ar ? 'تم' : 'Done') : (ar ? 'تعديل' : 'Edit')} icon={editing ? 'check' : 'edit-2'} active={editing} onPress={() => setEditing(!editing)} /> : null}
      </Row>

      {!s.habitList.length && !adding ? (
        <Empty icon="check-square" title={ar ? 'أضف أول عادة' : 'Add your first habit'} sub={ar ? `أذكار، صدقة، ماء، صلة رحم… لحد ${MAX_HABITS} عادات، وعلّم عليها كل يوم.` : `Adhkar, charity, water, calling family… up to ${MAX_HABITS} habits, ticked daily.`}
          action={ar ? 'أضف عادة' : 'Add a habit'} onAction={() => setAdding(true)} />
      ) : null}

      {/* One table: a column per habit, a row per day. Tap a cell to check it (future days stay locked). */}
      {s.habitList.length ? (
        <Card style={{ marginTop: 14, padding: 0, overflow: 'hidden' }}>
            <View>
              {/* header: the habits */}
              <View style={{ flexDirection: 'row', backgroundColor: palette.sand }}>
                <View style={{ width: DAY_W, height: HEAD_H, alignItems: 'center', justifyContent: 'center' }}>
                  <T v="caption" muted>{ar ? 'اليوم' : 'Day'}</T>
                </View>
                {s.habitList.map((h) => (
                  <View key={h.id} style={{ flex: 1, minWidth: 0, height: HEAD_H, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2 }}>
                    {editing ? (
                      <Pressable onPress={() => s.removeHabit(h.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={ar ? `حذف ${h.name}` : `Delete ${h.name}`}
                        style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(181,82,74,0.12)' }}>
                        <Feather name="trash-2" size={15} color={th.danger} />
                      </Pressable>
                    ) : <Feather name={h.icon as any} size={18} color={palette.goldText} />}
                    <T v="caption" w="semibold" center numberOfLines={2}>{h.name}</T>
                  </View>
                ))}
              </View>
              {/* rows: the days of the month */}
              {Array.from({ length: len }, (_, i) => i + 1).map((d) => {
                const isToday = live && d === today;
                const future = d > s.currentDay();
                return (
                  <View key={d} style={{ flexDirection: 'row', backgroundColor: isToday ? 'rgba(245,165,36,0.12)' : d % 2 ? palette.white : palette.cream, borderTopWidth: 1, borderColor: th.border }}>
                    <View style={{ width: DAY_W, height: CELL_H, alignItems: 'center', justifyContent: 'center' }}>
                      <T v="small" w={isToday ? 'heavy' : 'semibold'} c={isToday ? palette.goldText : future ? th.textMuted : palette.ink}>{isToday ? (ar ? 'اليوم' : 'Today') : d}</T>
                    </View>
                    {s.habitList.map((h) => {
                      const on = (s.habitLog[h.id] ?? []).includes(d);
                      return (
                        <Pressable key={h.id} disabled={future} onPress={() => { haptic(on ? 'light' : 'success'); s.toggleHabitDay(h.id, d); }}
                          accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: future }} accessibilityLabel={`${h.name} · ${ar ? 'اليوم' : 'day'} ${d}`}
                          style={{ flex: 1, minWidth: 0, height: CELL_H, alignItems: 'center', justifyContent: 'center' }}>
                          <View style={{ width: 30, height: 30, borderRadius: 9, borderWidth: on ? 0 : 1.5, borderColor: isToday ? palette.gold : th.border, backgroundColor: on ? palette.sage : 'transparent', opacity: future ? 0.35 : 1, alignItems: 'center', justifyContent: 'center' }}>
                            {on ? <Feather name="check" size={18} color={palette.ink} /> : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                );
              })}
              {/* totals */}
              <View style={{ flexDirection: 'row', backgroundColor: palette.sand, borderTopWidth: 1, borderColor: th.border }}>
                <View style={{ width: DAY_W, height: CELL_H, alignItems: 'center', justifyContent: 'center' }}><T v="caption" muted>{ar ? 'المجموع' : 'Total'}</T></View>
                {s.habitList.map((h) => (
                  <View key={h.id} style={{ flex: 1, minWidth: 0, height: CELL_H, alignItems: 'center', justifyContent: 'center' }}>
                    <T v="caption" w="bold">{(s.habitLog[h.id] ?? []).length}/{len}</T>
                  </View>
                ))}
              </View>
            </View>
        </Card>
      ) : null}
      {s.habitList.length ? (
        <Row gap={8} style={{ marginTop: 10 }}>
          <Feather name="smartphone" size={14} color={palette.goldText} />
          <T v="caption" muted style={{ flex: 1 }}>{ar ? 'أضف ويدجت E3ZZEM على شاشة تلفونك لتعلّم على عادات اليوم من غير ما تفتح التطبيق.' : 'Add the E3ZZEM widget to your home screen to tick today\'s habits without opening the app.'}</T>
        </Row>
      ) : null}

      {adding ? (
        <Card style={{ gap: 12, marginTop: 14 }}>
          <Input label={ar ? 'اسم العادة' : 'Habit name'} value={name} onChangeText={setName} placeholder={ar ? 'مثال: قراءة ورد الأذكار' : 'e.g. Evening adhkar'} />
          <T v="small" muted>{ar ? 'الأيقونة' : 'Icon'}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ICONS.map((i) => (
              <Pressable key={i} onPress={() => setIcon(i)} accessibilityRole="radio" accessibilityState={{ selected: icon === i }} accessibilityLabel={i}
                style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: icon === i ? palette.gold : th.surfaceAlt }}>
                <Feather name={i} size={18} color={palette.ink} />
              </Pressable>
            ))}
          </View>
          <Row gap={10}>
            <Button title={ar ? 'أضف' : 'Add'} disabled={!name.trim()} onPress={() => add(name, icon)} style={{ flex: 1 }} />
            <Button kind="outline" title={ar ? 'إلغاء' : 'Cancel'} onPress={() => setAdding(false)} />
          </Row>
        </Card>
      ) : full ? (
        <T v="small" muted center style={{ marginTop: 14 }}>{ar ? `وصلت للحد: ${MAX_HABITS} عادات. احذف وحدة من "تعديل" لتضيف غيرها.` : `That's the limit of ${MAX_HABITS} habits. Delete one under "Edit" to add another.`}</T>
      ) : s.habitList.length ? (
        <Button kind="outline" icon="plus" title={ar ? `أضف عادة (${s.habitList.length}/${MAX_HABITS})` : `Add a habit (${s.habitList.length}/${MAX_HABITS})`} onPress={() => setAdding(true)} style={{ marginTop: 14 }} />
      ) : null}

      {!full ? (
        <>
          <SectionTitle title={ar ? 'اقتراحات' : 'Ideas'} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[...SUGGEST[lang], ...(s.settings.hijri.month === RAMADAN ? RAMADAN_SUGGEST[lang] : [])].filter(([n]) => !existing.has(n)).map(([n, i]) => <Chip key={n} label={n} icon="plus" onPress={() => s.addHabit(n, i)} />)}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
