import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { useStats } from '../../lib/stats';
import { Avatar, IconBtn, Row, T, haptic } from '../../components/ui';
import { Roadmap } from '../../components/Roadmap';
import { PhotoSwiper } from '../../components/PhotoSwiper';
import { HIJRI_MONTHS } from '../../lib/hijri';

// The unseen-photos tray shows once each time the app is opened.
let trayShownThisSession = false;

/** Home: the road map, with a slim bar on top. */
export default function Journey() {
  const th = useTheme();
  const { lang, rtl } = useT();
  const ar = lang === 'ar';
  const insets = useSafeAreaInsets();
  const s = useApp();
  const stats = useStats();
  const scroll = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(false);
  const todayY = useRef(0);
  const [viewH, setViewH] = useState(700);
  const today = stats.today;

  const unseen = s.moments
    .filter((m) => m.expiresAt > Date.now() && m.authorId !== 'me' && !m.viewed && s.friends.some((f) => f.id === m.authorId))
    .sort((a, b) => b.createdAt - a.createdAt);
  const [tray, setTray] = useState(!trayShownThisSession && unseen.length > 0);
  // the tray keeps the photos it opened with, so swiping (which marks them seen) doesn't reshuffle it
  const [trayIds] = useState(() => unseen.map((m) => m.id));
  const trayList = trayIds.map((id) => s.moments.find((m) => m.id === id)).filter((m): m is NonNullable<typeof m> => !!m);
  useEffect(() => { if (tray) trayShownThisSession = true; }, [tray]);

  const len = stats.length;
  const monthName = HIJRI_MONTHS[ar ? 'ar' : 'en'][(s.settings.hijri?.month ?? 1) - 1];
  const daysToStart = Math.ceil((new Date(s.settings.ramadanStart + 'T00:00:00').getTime() - Date.now()) / 86400e3);
  const pct = Math.min(Math.max(today, 0), len) / len;
  const over = today > len;

  return (
    <View style={{ flex: 1, backgroundColor: th.bg, direction: rtl ? 'rtl' : 'ltr' }}>
      {/* Slim bar */}
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: palette.sky, gap: 8 }}>
        <Row gap={10}>
          <Avatar name={s.profile.name} uri={s.profile.photo} size={34} onPress={() => router.navigate('/profile')} />
          <View style={{ flex: 1 }}>
            <T v="h3" numberOfLines={1}>
              {today >= 1 && !over ? (ar ? `اليوم ${today} من ${len} · ${monthName}` : `Day ${today} of ${len} · ${monthName}`) : today === 0 ? (ar ? `${monthName} بعد ${daysToStart} يوم` : `${monthName} in ${daysToStart} days`) : (ar ? `انتهى ${monthName}` : `${monthName} is over`)}
            </T>
          </View>
          <Row gap={4} style={{ backgroundColor: palette.white, borderRadius: 999, paddingHorizontal: 10, height: 30 }}>
            <Feather name="zap" size={14} color={palette.goldText} />
            <T v="small" w="bold">{stats.streak}</T>
            {stats.freezes ? <><Feather name="cloud-snow" size={13} color="#4F8FA3" style={{ marginStart: 4 }} /><T v="small" w="bold">{stats.freezes}</T></> : null}
          </Row>
          <Row gap={4} style={{ backgroundColor: palette.white, borderRadius: 999, paddingHorizontal: 10, height: 30 }}>
            <Feather name="star" size={14} color={palette.goldText} />
            <T v="small" w="bold">{stats.xp}</T>
          </Row>
          {/* one tap to the camera from the main screen */}
          <Pressable onPress={() => { haptic(); router.push('/moment/new'); }} accessibilityRole="button" accessibilityLabel={ar ? 'صوّر لحظة' : 'Take a photo'} hitSlop={6}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: palette.gold, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.92 : 1 }] })}>
            <Feather name="camera" size={19} color={palette.ink} />
          </Pressable>
          <IconBtn name="clock" onPress={() => router.push('/prayer')} size={18} />
        </Row>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(61,52,39,0.10)', overflow: 'hidden' }}>
          <View style={{ height: 4, width: `${pct * 100}%`, backgroundColor: palette.gold, borderRadius: 2 }} />
        </View>
      </View>

      <ScrollView ref={scroll} onLayout={(e) => setViewH(e.nativeEvent.layout.height)} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 140 }}>
        <Roadmap days={stats.days.filter((d) => d.day >= (s.firstDay || 1))} today={today} month={s.settings.hijri}
          onTodayY={(y) => { todayY.current = y; if (!scrolled.current) { scrolled.current = true; setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - viewH / 2), animated: false }), 50); } }}
          onPressDay={(d) => router.push(`/day/${d}`)} />
        {/* the map ends with the month: the next one starts from here */}
        {over ? (
          <Pressable onPress={() => router.push('/new-month')} accessibilityRole="button"
            style={{ marginTop: 8, borderRadius: 22, padding: 18, backgroundColor: palette.sand, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: palette.white, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="moon" size={22} color={palette.goldText} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="h3">{ar ? 'بلّش الشهر الجديد' : 'Start the new month'}</T>
              <T v="small" muted>{ar ? 'كرّر أهداف هالشهر أو حط أهداف جديدة' : 'Repeat this month\'s goals or set new ones'}</T>
            </View>
            <Feather name={rtl ? 'chevron-left' : 'chevron-right'} size={20} color={palette.goldText} />
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Jump back to today */}
      <Pressable onPress={() => scroll.current?.scrollTo({ y: Math.max(0, todayY.current - viewH / 2), animated: true })} accessibilityRole="button" accessibilityLabel={ar ? 'اذهب لليوم' : 'Jump to today'}
        style={{ position: 'absolute', bottom: 104, [rtl ? 'left' : 'right']: 18, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: palette.white, flexDirection: 'row', alignItems: 'center', gap: 6, shadowColor: '#7A5A20', shadowOpacity: 0.15, shadowRadius: 10, elevation: 4 } as any}>
        <Feather name="navigation" size={15} color={palette.goldText} />
        <T v="small" w="bold">{ar ? 'اليوم' : 'Today'}</T>
      </Pressable>

      {/* Unseen photos: swipe one big square photo at a time over a dimmed, see-through backdrop */}
      {tray ? (
        <Pressable onPress={() => setTray(false)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(40,33,24,0.55)', justifyContent: 'center' }}
          accessibilityLabel={ar ? 'إغلاق' : 'Close'}>
          <View style={{ gap: 14 }}>
            <Row justify="space-between" style={{ paddingHorizontal: 20 }}>
              <T v="h2" c={palette.white}>{ar ? `لحظات ما شفتها (${trayList.length})` : `New moments (${trayList.length})`}</T>
              <Pressable onPress={() => setTray(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel={ar ? 'إغلاق' : 'Close'}
                style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="x" size={18} color={palette.white} />
              </Pressable>
            </Row>
            <PhotoSwiper moments={trayList} friends={s.friends} ar={ar} onSeen={(m) => s.viewMoment(m.id)}
              onOpen={(m) => { setTray(false); router.push({ pathname: '/moment/[id]', params: { id: m.id, list: trayList.map((x) => x.id).join(',') } }); }} />
            <Pressable onPress={() => { setTray(false); router.navigate('/photos'); }} style={{ alignSelf: 'center', paddingVertical: 8 }}>
              <T v="small" w="bold" c={palette.white}>{ar ? 'كل اللحظات ←' : 'All moments →'}</T>
            </Pressable>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}
