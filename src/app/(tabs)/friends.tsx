import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { groupStreak, todayDone, collectiveProgress } from '../../lib/challenge';
import { AvatarStack } from '../../components/AvatarStack';
import { Avatar, Button, Card, Empty, IconBtn, ProgressBar, Row, Screen, SectionTitle, T } from '../../components/ui';

export default function Friends() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const today = Math.max(1, Math.min(s.monthLength(), s.currentDay()));
  // Alphabetical on purpose: no rankings of worship.
  const friends = [...s.friends].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Screen>
      <Row justify="space-between" style={{ marginTop: 8, marginBottom: 8 }}>
        <View>
          <T v="h1">{ar ? 'الصحبة' : 'Your circle'}</T>
          <T v="small" muted>{ar ? 'أصحابك وتحدياتكم معاً، بلا مقارنات' : 'Your friends and shared challenges, no comparisons'}</T>
        </View>
        <IconBtn name="user-plus" badge={s.requests.length || undefined} onPress={() => router.push('/add-friends')} />
      </Row>

      {s.requests.length ? (
        <>
          <SectionTitle title={ar ? 'طلبات الصداقة' : 'Friend requests'} />
          <View style={{ gap: 10 }}>
            {s.requests.map((r) => (
              <Card key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={r.from.name} hue={r.from.hue} />
                <View style={{ flex: 1 }}><T v="h3">{r.from.name}</T><T v="small" muted>@{r.from.username}</T></View>
                <Button small title={ar ? 'قبول' : 'Accept'} onPress={() => s.acceptRequest(r.id)} />
                <IconBtn name="x" onPress={() => s.declineRequest(r.id)} />
              </Card>
            ))}
          </View>
        </>
      ) : null}

      <SectionTitle title={ar ? 'تحديات معاً' : 'Together Streaks'} action={ar ? '+ جديد' : '+ New'} onAction={() => router.push('/challenge/new')} />
      {!s.challenges.length ? (
        <Empty icon="users" title={ar ? 'ابدأ تحدياً جماعياً' : 'Start a group challenge'} sub={ar ? 'اختر هدفاً مشتركاً وادعُ أصدقاءك.' : 'Pick a shared goal and invite friends.'} action={ar ? 'تحدٍّ جديد' : 'New challenge'} onAction={() => router.push('/challenge/new')} />
      ) : (
        <View style={{ gap: 12 }}>
          {s.challenges.map((c) => {
            const mineToday = (c.completions.me ?? []).includes(today);
            return (
              <Card key={c.id} onPress={() => router.push(`/challenge/${c.id}`)} style={{ gap: 12 }}>
                <Row justify="space-between" align="flex-start">
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="h3">{c.name}</T>
                    <T v="small" muted>{c.goal}</T>
                  </View>
                  <View style={{ alignItems: 'center', backgroundColor: th.accentSoft, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}>
                    <Row gap={4}><Feather name="zap" size={14} color={palette.goldText} /><T v="h3">{groupStreak(c, today)}</T></Row>
                    <T v="caption" muted>{ar ? 'معاً' : 'together'}</T>
                  </View>
                </Row>
                <Row justify="space-between">
                  <AvatarStack ids={c.members} />
                  <T v="small" muted>{todayDone(c, today)}/{c.members.length} {ar ? 'أنجزوا اليوم' : 'done today'}</T>
                </Row>
                <ProgressBar value={collectiveProgress(c)} color={palette.gold} />
                <Button small kind={mineToday ? 'outline' : 'primary'} icon={mineToday ? 'check' : 'circle'} title={mineToday ? (ar ? 'أنجزت اليوم' : 'Done for today') : (ar ? 'سجّل إنجاز اليوم' : "Mark today's goal done")} onPress={() => s.toggleChallengeToday(c.id)} />
              </Card>
            );
          })}
        </View>
      )}

      <SectionTitle title={`${ar ? 'أصدقائي' : 'My friends'} (${friends.length})`} />
      {!friends.length ? (
        <Empty icon="user-plus" title={ar ? 'لا أصدقاء بعد' : 'No friends yet'} sub={ar ? 'ابحث باسم المستخدم أو شارك رمز الدعوة.' : 'Search by username or share your invite code.'} action={ar ? 'أضف أصدقاء' : 'Add friends'} onAction={() => router.push('/add-friends')} />
      ) : (
        <View style={{ gap: 10 }}>
          {friends.map((f) => (
            <Card key={f.id} onPress={() => router.push(`/friend/${f.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={f.name} hue={f.hue} size={48} />
              <View style={{ flex: 1, gap: 4 }}>
                <T v="h3">{f.name}</T>
                {f.shareActivity ? (
                  <Row gap={10}>
                    <Row gap={4}><Feather name="zap" size={12} color={palette.goldText} /><T v="small" muted>{f.streak} {ar ? 'يوم' : 'days'}</T></Row>
                    <T v="small" muted>· {ar ? 'اليوم' : 'Day'} {f.day}</T>
                  </Row>
                ) : <Row gap={4}><Feather name="lock" size={12} color={th.textMuted} /><T v="small" muted>{ar ? 'النشاط خاص' : 'Activity is private'}</T></Row>}
              </View>
              <Feather name={ar ? 'chevron-left' : 'chevron-right'} size={20} color={th.textMuted} />
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}
