import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { promptForDay } from '../../data/sample';
import { Avatar, Empty, Row, Screen, T, haptic } from '../../components/ui';
import { MomentImage } from '../../components/Scenes';

const ago = (t: number, now: number, ar: boolean) => {
  const m = Math.max(1, Math.round((now - t) / 60e3));
  if (m < 60) return ar ? `${m} د` : `${m}m`;
  return ar ? `${Math.round(m / 60)} س` : `${Math.round(m / 60)}h`;
};

/** Photos: one grid of everyone's photos by time, or one person's grid. */
export default function Photos() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const [who, setWho] = useState<string>('all'); // 'all' | 'me' | friend id
  const [gridW, setGridW] = useState(0);
  // Refreshed each time the tab is focused so expired moments drop out.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => { setNow(Date.now()); }, []));
  const GAP = 4;
  const tile = gridW ? Math.floor((gridW - GAP * 2) / 3) : 0;
  const day = Math.max(1, Math.min(s.monthLength(), s.currentDay()));
  const prompt = promptForDay(day, lang);
  const live = s.moments
    .filter((m) => m.expiresAt > now && (m.authorId === 'me' || s.friends.some((f) => f.id === m.authorId)))
    .sort((a, b) => b.createdAt - a.createdAt);
  const shown = who === 'all' ? live : live.filter((m) => m.authorId === who);
  const postedToday = live.some((m) => m.authorId === 'me' && m.prompt === prompt);
  const people = s.friends.filter((f) => live.some((m) => m.authorId === f.id));
  const nameOf = (id: string) => (id === 'me' ? (ar ? 'أنا' : 'Me') : s.friends.find((f) => f.id === id)?.name.split(' ')[0] ?? '');
  const shoot = (p?: string) => { haptic(); router.push({ pathname: '/moment/new', params: p ? { prompt: p } : {} }); };

  const filter = (id: string, label: string, hue?: number, isMe?: boolean) => {
    const on = who === id;
    return (
      <Pressable key={id} onPress={() => setWho(id)} accessibilityRole="tab" accessibilityState={{ selected: on }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: id === 'all' ? 16 : 6, paddingEnd: 14, borderRadius: 20, backgroundColor: on ? palette.gold : th.surface, borderWidth: 1, borderColor: on ? palette.gold : th.border }}>
        {id === 'all' ? <Feather name="grid" size={15} color={palette.ink} /> : <Avatar name={isMe ? s.profile.name : label} uri={isMe ? s.profile.photo : undefined} hue={hue} size={28} />}
        <T v="small" w="bold">{label}</T>
      </Pressable>
    );
  };

  return (
    <Screen>
      <Row justify="space-between" style={{ marginTop: 8, marginBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="h1">{ar ? 'لحظات' : 'Moments'}</T>
          <T v="small" muted>{ar ? 'كل لحظة بتختفي بعد ٢٤ ساعة' : 'Every moment disappears after 24h'}</T>
        </View>
        <Pressable onPress={() => shoot()} accessibilityRole="button" accessibilityLabel={ar ? 'صوّر' : 'Take a photo'}
          style={({ pressed }) => ({ height: 52, paddingHorizontal: 18, borderRadius: 26, backgroundColor: palette.gold, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
          <Feather name="camera" size={22} color={palette.ink} />
          <T v="body" w="bold">{ar ? 'صوّر' : 'Shoot'}</T>
        </Pressable>
      </Row>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }} style={{ marginHorizontal: -20, paddingHorizontal: 20 }}>
        {filter('all', ar ? 'الكل' : 'Everyone')}
        {filter('me', ar ? 'صوري' : 'Mine', undefined, true)}
        {people.map((f) => filter(f.id, f.name.split(' ')[0], f.hue))}
      </ScrollView>

      {who === 'all' || who === 'me' ? (
        <Pressable onPress={() => !postedToday && shoot(prompt)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.sky, borderRadius: 16, padding: 12, marginTop: 12 }}>
          <Feather name={postedToday ? 'check-circle' : 'sun'} size={18} color={palette.goldText} />
          <View style={{ flex: 1 }}>
            <T v="caption" c={palette.goldText}>{ar ? 'لحظة اليوم' : "Today's moment"}</T>
            <T v="small" w="semibold">{prompt}</T>
          </View>
          {!postedToday ? <Feather name="camera" size={16} color={palette.ink} /> : null}
        </Pressable>
      ) : null}

      <View onLayout={(e) => setGridW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginTop: 14 }}>
        {tile ? shown.map((m) => {
          const f = s.friends.find((x) => x.id === m.authorId);
          const mine = m.authorId === 'me';
          return (
            <Pressable key={m.id} onPress={() => router.push({ pathname: '/moment/[id]', params: { id: m.id, who } })} accessibilityLabel={`${nameOf(m.authorId)} · ${m.caption}`}
              style={{ width: tile, height: tile, borderRadius: 10, overflow: 'hidden', backgroundColor: palette.sky }}>
              <MomentImage uri={m.uri} scene={m.scene} />
              {!m.viewed && !mine ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: 10, borderWidth: 3, borderColor: palette.gold }} /> : null}
              <View style={{ position: 'absolute', bottom: 5, start: 5, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,251,243,0.9)', borderRadius: 999, padding: 2, paddingEnd: 6 }}>
                {who === 'all' ? <Avatar name={mine ? s.profile.name : f?.name ?? ''} hue={f?.hue} uri={mine ? s.profile.photo : undefined} size={18} /> : null}
                <T v="caption" muted style={{ paddingStart: who === 'all' ? 0 : 4 }}>{ago(m.createdAt, now, ar)}</T>
              </View>
            </Pressable>
          );
        }) : null}
      </View>
      {!shown.length ? (
        <Empty icon="image" title={who === 'me' ? (ar ? 'ما شاركت صور اليوم' : "You haven't shared yet") : (ar ? 'لا صور بعد' : 'No photos yet')}
          sub={ar ? 'الصور بتختفي بعد ٢٤ ساعة.' : 'Photos disappear after 24 hours.'}
          action={who === 'me' ? (ar ? 'التقط صورة' : 'Take a photo') : (ar ? 'أضف أصدقاء' : 'Add friends')} onAction={() => (who === 'me' ? shoot() : router.push('/add-friends'))} />
      ) : null}
    </Screen>
  );
}
