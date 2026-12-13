import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { collectiveProgress, groupDayKept, groupStreak, todayDone } from '../../lib/challenge';
import { Avatar, Button, Card, Chip, Empty, GeoPattern, Header, Input, ProgressBar, ProgressRing, Row, Screen, SectionTitle, T } from '../../components/ui';

const QUICK = { en: ['Keep going! 💚', 'MashaAllah 🌙', "We've got this 🤲", 'Just a little more 📖'], ar: ['استمروا! 💚', 'ما شاء الله 🌙', 'نقدر عليها 🤲', 'كمان شوي 📖'] };

export default function ChallengeScreen() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const c = s.challenges.find((x) => x.id === id);
  const [msg, setMsg] = useState('');
  if (!c) return <Screen header={<Header title="" onBack={() => router.back()} />}><Empty icon="users" title={ar ? 'غير موجود' : 'Challenge not found'} /></Screen>;
  const today = Math.max(1, Math.min(s.monthLength(), s.currentDay()));
  const name = (m: string) => (m === 'me' ? (ar ? 'أنت' : 'You') : s.friends.find((f) => f.id === m)?.name ?? m);
  const hue = (m: string) => s.friends.find((f) => f.id === m)?.hue ?? 152;
  const mineToday = (c.completions.me ?? []).includes(today);
  const last = c.startDay + c.days - 1;
  const window = Array.from({ length: Math.min(14, Math.max(1, today - c.startDay + 1)) }, (_, i) => Math.max(c.startDay, today - 13) + i).filter((d) => d <= today);

  return (
    <Screen header={<Header title={c.name} sub={c.goal} onBack={() => router.back()} />}>
      <View style={{ backgroundColor: th.hero, borderRadius: 24, padding: 20, overflow: 'hidden', gap: 16 }}>
        <GeoPattern opacity={0.1} />
        <Row gap={18}>
          <ProgressRing value={collectiveProgress(c)} size={92} stroke={9} color={palette.gold} track="rgba(61,52,39,0.12)">
            <T v="h2" c={palette.ink}>{Math.round(collectiveProgress(c) * 100)}%</T>
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="caption" upper c={palette.goldText}>{ar ? 'سلسلة مشتركة' : 'Shared streak'}</T>
            <Row gap={6}><Feather name="zap" size={22} color={palette.goldText} /><T v="display" c={palette.ink}>{groupStreak(c, today)}</T></Row>
            <T v="small" c="rgba(61,52,39,0.7)">{ar ? `اليوم ${today - c.startDay + 1} من ${c.days}` : `Day ${today - c.startDay + 1} of ${c.days}`} · {ar ? 'ينتهي اليوم' : 'ends day'} {last}</T>
          </View>
        </Row>
        <Button kind={mineToday ? 'ghost' : 'gold'} icon={mineToday ? 'check' : 'circle'} title={mineToday ? (ar ? 'أنجزت اليوم ✓' : "You're done for today ✓") : (ar ? 'سجّل إنجاز اليوم' : "Mark today's goal done")}
          onPress={() => s.toggleChallengeToday(c.id)} style={mineToday ? { backgroundColor: 'rgba(61,52,39,0.1)' } : undefined} />
      </View>

      <SectionTitle title={`${ar ? 'اليوم' : 'Today'} · ${todayDone(c, today)}/${c.members.length}`} />
      <Card style={{ gap: 14 }}>
        {c.members.map((m) => {
          const days = c.completions[m] ?? [];
          const done = days.includes(today);
          return (
            <Row key={m} gap={12}>
              <Avatar name={m === 'me' ? s.profile.name : name(m)} hue={hue(m)} uri={m === 'me' ? s.profile.photo : undefined} size={40} ring={done ? 'gold' : null} />
              <View style={{ flex: 1, gap: 6 }}>
                <Row justify="space-between">
                  <T v="body" w="semibold">{name(m)}</T>
                  <T v="small" c={done ? th.success : th.textMuted}>{done ? (ar ? 'أنجز ✓' : 'Done ✓') : (ar ? 'لم يُنجز بعد' : 'Not yet')}</T>
                </Row>
                <ProgressBar value={days.length / c.days} height={6} color={done ? th.success : th.primary} />
              </View>
            </Row>
          );
        })}
      </Card>

      <SectionTitle title={ar ? 'سجل المجموعة' : 'Group history'} />
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {window.map((d) => {
            const kept = groupDayKept(c, d);
            return (
              <View key={d} style={{ width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: kept ? th.primary : d === today ? th.accentSoft : th.surfaceAlt }}>
                <T v="caption" c={kept ? palette.ink : th.textMuted}>{d}</T>
              </View>
            );
          })}
        </View>
        <T v="small" muted style={{ marginTop: 10 }}>{ar ? 'يُحتسب اليوم للمجموعة عندما يُنجز نصف الأعضاء على الأقل.' : 'A day counts for the group when at least half the circle completes it.'}</T>
      </Card>

      <SectionTitle title={ar ? 'رسائل تشجيع' : 'Encouragement'} />
      <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        {QUICK[lang].map((q) => <Chip key={q} label={q} onPress={() => s.cheerChallenge(c.id, q)} />)}
      </Row>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Input value={msg} onChangeText={setMsg} placeholder={ar ? 'اكتب رسالة…' : 'Write a message…'} /></View>
        <Button small icon="send" title="" disabled={!msg.trim()} onPress={() => { s.cheerChallenge(c.id, msg.trim()); setMsg(''); }} style={{ height: 50, width: 50, paddingHorizontal: 0 }} />
      </Row>
      <View style={{ gap: 10, marginTop: 12 }}>
        {c.cheers.map((ch, i) => (
          <Row key={i} gap={10} align="flex-start">
            <Avatar name={ch.by === 'me' ? s.profile.name : name(ch.by)} hue={hue(ch.by)} uri={ch.by === 'me' ? s.profile.photo : undefined} size={32} />
            <Card style={{ flex: 1, padding: 12 }}>
              <T v="caption" muted>{name(ch.by)}</T>
              <T v="body">{ch.text}</T>
            </Card>
          </Row>
        ))}
      </View>
      <Button kind="outline" small title={ar ? 'مغادرة التحدي' : 'Leave challenge'} style={{ marginTop: 24, alignSelf: 'center' }} onPress={() => { s.leaveChallenge(c.id); router.back(); }} />
    </Screen>
  );
}
