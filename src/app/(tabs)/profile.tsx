import React from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { useStats } from '../../lib/stats';
import { Avatar, Card, GeoPattern, ProgressBar, Row, SectionTitle, T } from '../../components/ui';
import { BadgeArt, BADGE_COLORS } from '../../components/BadgeArt';

export default function Profile() {
  const th = useTheme();
  const { lang, rtl } = useT();
  const ar = lang === 'ar';
  const insets = useSafeAreaInsets();
  const s = useApp();
  const st = useStats();
  // memorization target of the month: the verses planned as new memorization
  const memoTarget = s.plan.reduce((a, d) => a + d.memorization.reduce((b, r) => b + r.to - r.from + 1, 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: th.bg, direction: rtl ? 'rtl' : 'ltr' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        <View style={{ backgroundColor: th.hero, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 28, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}>
          <GeoPattern opacity={0.1} size={60} />
          <T v="h2" c={palette.ink}>{ar ? 'حسابي' : 'Profile'}</T>
          <Row gap={16} style={{ marginTop: 16 }}>
            <Avatar name={s.profile.name} uri={s.profile.photo} size={84} ring="gold" />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h1" c={palette.ink}>{s.profile.name}</T>
              <T v="small" c="rgba(61,52,39,0.7)">@{s.profile.username} · {s.profile.city}</T>
              <Row gap={6} style={{ marginTop: 6, alignSelf: 'flex-start', backgroundColor: 'rgba(214,182,117,0.18)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
                <Feather name="award" size={12} color={palette.goldText} />
                <T v="caption" c={palette.goldText}>{ar ? st.lvl.level.ar : st.lvl.level.en}</T>
              </Row>
            </View>
          </Row>
          <View style={{ marginTop: 18, gap: 6 }}>
            <ProgressBar value={st.lvl.progress} color={palette.gold} track="rgba(61,52,39,0.12)" />
            <Row justify="space-between">
              <T v="caption" c="rgba(61,52,39,0.6)">{st.xp} XP</T>
              <T v="caption" c="rgba(61,52,39,0.6)">{st.lvl.next ? `${st.lvl.next.min - st.xp} XP ${ar ? 'إلى' : 'to'} ${ar ? st.lvl.next.ar : st.lvl.next.en}` : (ar ? 'أعلى مستوى' : 'Max level')}</T>
            </Row>
          </View>
        </View>

        <View style={{ paddingHorizontal: 20 }}>
          <Row gap={10} style={{ marginTop: 18 }}>
            <Stat icon="zap" value={st.streak} label={ar ? 'الاستمرارية' : 'Streak'} />
            <Stat icon="trending-up" value={st.best} label={ar ? 'الأفضل' : 'Best'} />
            <Stat icon="check-circle" value={st.completedDays} label={ar ? 'أيام' : 'Days'} />
          </Row>

          {/* the one way into Quran progress, goals and the plan */}
          <SectionTitle title={ar ? 'تقدّمي في القرآن' : 'My Quran progress'} />
          <Card onPress={() => router.push('/quran')} style={{ gap: 14 }}>
            {s.goals.reading.enabled ? <QRow icon="book-open" label={ar ? 'صفحات مقروءة' : 'Pages read'} value={`${st.pagesRead}/${st.totalPages}`} pct={st.readingPct} /> : null}
            {s.goals.memorization.enabled ? <QRow icon="layers" label={ar ? 'آيات محفوظة' : 'Verses memorized'} value={`${st.memorized}/${memoTarget}`} pct={memoTarget ? st.memorized / memoTarget : 0} /> : null}
            <Row justify="space-between">
              <T v="small" w="bold" c={palette.goldText}>{ar ? 'التفاصيل والأهداف' : 'Details & goals'}</T>
              <Feather name={rtl ? 'chevron-left' : 'chevron-right'} size={18} color={palette.goldText} />
            </Row>
          </Card>

          <SectionTitle title={`${ar ? 'الأوسمة' : 'Badges'} · ${st.badges.filter((b) => b.earned).length}/${st.badges.length}`} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {st.badges.map((b) => (
              <Card key={b.id} style={{ width: '30%', flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 8,
                backgroundColor: b.earned ? BADGE_COLORS[b.id]?.light : th.surface, borderWidth: b.earned ? 1.5 : 0, borderColor: BADGE_COLORS[b.id]?.main }}>
                <BadgeArt id={b.id} earned={b.earned} size={64} />
                <T v="small" w="bold" center numberOfLines={2} muted={!b.earned}>{ar ? b.ar : b.en}</T>
                <T v="caption" muted center numberOfLines={2}>{ar ? b.descAr : b.descEn}</T>
                {/* a locked badge shows how close it is */}
                {!b.earned && b.need > 1 ? (
                  <View style={{ alignSelf: 'stretch', gap: 3, marginTop: 2 }}>
                    <ProgressBar value={b.have / b.need} height={5} color={BADGE_COLORS[b.id]?.main} />
                    <T v="caption" muted center style={{ fontSize: 10 }}>{b.have}/{b.need}</T>
                  </View>
                ) : null}
              </Card>
            ))}
          </View>

          <Card onPress={() => router.push('/settings')} style={{ marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="settings" size={18} color={palette.goldText} />
            <T v="body" w="semibold" style={{ flex: 1 }}>{ar ? 'الإعدادات والخصوصية' : 'Settings & privacy'}</T>
            <Feather name={rtl ? 'chevron-left' : 'chevron-right'} size={18} color={th.textMuted} />
          </Card>
          <T v="caption" muted center style={{ marginTop: 18 }}>{s.settings.privacy.showXP ? (ar ? 'نقاطك مرئية للأصدقاء' : 'Your XP is visible to friends') : (ar ? 'نقاطك مخفية عن الأصدقاء' : 'Your XP is hidden from friends')} · {ar ? 'لا توجد لوحات ترتيب' : 'No leaderboards, ever'}</T>
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ icon, value, label }: { icon: any; value: number; label: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 14, paddingHorizontal: 4 }}>
      <Feather name={icon} size={16} color={palette.goldText} />
      <T v="h2">{value}</T>
      <T v="caption" muted>{label}</T>
    </Card>
  );
}

function QRow({ icon, label, value, pct }: { icon: any; label: string; value: string; pct: number }) {
  return (
    <View style={{ gap: 6 }}>
      <Row justify="space-between">
        <Row gap={8}><Feather name={icon} size={15} color={palette.goldText} /><T v="small" w="semibold">{label}</T></Row>
        <T v="small" muted>{value}</T>
      </Row>
      <ProgressBar value={pct} height={6} />
    </View>
  );
}
