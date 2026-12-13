import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { Avatar, Button, Card, Empty, Header, Row, Screen, SectionTitle, T, haptic } from '../../components/ui';
import { useStats } from '../../lib/stats';
import { MAX_FREEZES } from '../../lib/streak';

export default function FriendProfile() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const st = useStats();
  const [giftMsg, setGiftMsg] = useState('');
  const [sending, setSending] = useState(false);
  const f = s.friends.find((x) => x.id === id);
  if (!f) return <Screen header={<Header title="" onBack={() => router.back()} />}><Empty icon="user" title={ar ? 'غير موجود' : 'Not found'} /></Screen>;
  const today = Math.max(1, Math.min(s.monthLength(), s.currentDay()));
  const shared = s.challenges.filter((c) => c.members.includes(f.id));

  return (
    <Screen header={<Header title={f.name} sub={`@${f.username}`} onBack={() => router.back()} />}>
      <View style={{ alignItems: 'center', gap: 8, marginTop: 8 }}>
        <Avatar name={f.name} hue={f.hue} size={96} ring="gold" />
        <T v="h2">{f.name}</T>
        <T v="small" muted>{f.city}</T>
      </View>

      {f.shareActivity ? (
        <>
          <Row gap={10} style={{ marginTop: 20 }}>
            <Card style={{ flex: 1, alignItems: 'center', gap: 2 }}><Row gap={4}><Feather name="zap" size={16} color={palette.goldText} /><T v="h2">{f.streak}</T></Row><T v="caption" muted>{ar ? 'استمرارية' : 'streak'}</T></Card>
            <Card style={{ flex: 1, alignItems: 'center', gap: 2 }}><T v="h2">{f.day}</T><T v="caption" muted>{ar ? 'أيام هالشهر' : 'days this month'}</T></Card>
          </Row>
          <SectionTitle title={ar ? 'رحلته هالشهر' : 'This month\'s journey'} />
          <Card>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {Array.from({ length: s.monthLength() }, (_, i) => i + 1).map((d) => (
                <View key={d} style={{ width: '12.5%', flexGrow: 1, aspectRatio: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: d <= f.day ? th.primary : d === today ? th.accentSoft : th.surfaceAlt }}>
                  {d <= f.day ? <Feather name="check" size={12} color="#fff" /> : <T v="caption" muted>{d}</T>}
                </View>
              ))}
            </View>
          </Card>
        </>
      ) : (
        <Card tone="soft" style={{ marginTop: 20, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Feather name="lock" size={18} color={palette.goldText} />
          <T v="small" style={{ flex: 1 }}>{ar ? `اختار ${f.name.split(' ')[0]} إبقاء نشاطه خاصاً.` : `${f.name.split(' ')[0]} keeps their activity private.`}</T>
        </Card>
      )}

      <SectionTitle title={ar ? 'أهدِ تجميد سلسلة' : 'Gift a streak freeze'} />
      <Card style={{ gap: 8 }}>
        <Row gap={10}>
          <Feather name="cloud-snow" size={22} color="#4F8FA3" />
          <View style={{ flex: 1 }}>
            <T v="small">{ar ? `يحمي سلسلة ${f.name.split(' ')[0]} يوماً واحداً. يُخصم من تجميداتك (عندك ${st.freezes} من ${MAX_FREEZES}).` : `Protects ${f.name.split(' ')[0]}'s streak for one day. It comes out of yours (${st.freezes} of ${MAX_FREEZES}).`}</T>
          </View>
        </Row>
        <Button small icon="gift" title={ar ? 'أرسل تجميداً' : 'Send a freeze'} disabled={st.freezes <= 0 || sending}
          onPress={async () => {
            setSending(true);
            const r = await s.sendFreeze(f.id);
            setSending(false);
            if (r.ok) haptic('success');
            setGiftMsg(r.ok ? (ar ? 'أُرسل التجميد ❄️' : 'Freeze sent ❄️')
              : r.message === 'full' ? (ar ? `عنده ${MAX_FREEZES} تجميد، وهذا الحد الأقصى.` : `They already hold ${MAX_FREEZES}, the maximum.`)
              : r.message === 'none' ? (ar ? 'ما عندك تجميد لترسله.' : 'You have no freeze to send.')
              : (ar ? 'تعذّر الإرسال، حاول لاحقاً.' : 'Could not send, try again later.'));
          }} />
        {giftMsg ? <T v="caption" c={palette.goldText}>{giftMsg}</T> : null}
      </Card>

      {shared.length ? (
        <>
          <SectionTitle title={ar ? 'تحديات مشتركة' : 'Shared challenges'} />
          <View style={{ gap: 10 }}>
            {shared.map((c) => <Card key={c.id} onPress={() => router.push(`/challenge/${c.id}`)}><T v="h3">{c.name}</T><T v="small" muted>{c.goal}</T></Card>)}
          </View>
        </>
      ) : null}

      <Button kind="outline" small title={ar ? 'إزالة الصديق' : 'Remove friend'} style={{ marginTop: 24, alignSelf: 'center' }} onPress={() => { s.removeFriend(f.id); router.back(); }} />
    </Screen>
  );
}
