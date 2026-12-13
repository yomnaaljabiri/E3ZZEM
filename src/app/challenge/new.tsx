import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme, palette } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { CHALLENGE_TEMPLATES } from '../../data/sample';
import { Avatar, Button, Card, Header, Input, Screen, SectionTitle, Segmented, T } from '../../components/ui';
import type { ChallengeType } from '../../types';

export default function NewChallenge() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const [type, setType] = useState<ChallengeType>('juz_daily');
  const tpl = CHALLENGE_TEMPLATES.find((x) => x.type === type)!;
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  // A challenge lives inside this month, so it can't run past its last day.
  const left = Math.max(1, s.monthLength() - Math.max(1, s.currentDay()) + 1);
  const lengths = [...new Set([3, 7, 10, 20, left].filter((d) => d <= left))].sort((a, b) => a - b);
  const [days, setDays] = useState(Math.min(10, left));
  const [members, setMembers] = useState<string[]>([]);

  const create = () => {
    const id = s.createChallenge({
      name: name.trim() || (ar ? tpl.ar : tpl.en),
      type,
      goal: type === 'custom' ? goal.trim() : (ar ? tpl.ar : tpl.en),
      days,
      members: ['me', ...members],
    });
    router.replace(`/challenge/${id}`);
  };

  return (
    <Screen header={<Header title={ar ? 'تحدٍّ جديد' : 'New challenge'} onBack={() => router.back()} />}>
      <SectionTitle title={ar ? 'الهدف المشترك' : 'Shared goal'} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {CHALLENGE_TEMPLATES.map((t) => {
          const on = t.type === type;
          return (
            <Pressable key={t.type} onPress={() => setType(t.type)} style={{ width: '47%', flexGrow: 1, padding: 14, borderRadius: 18, gap: 10, backgroundColor: on ? th.primary : th.surface, borderWidth: 1, borderColor: on ? th.primary : th.border }}>
              <Feather name={t.icon as any} size={20} color={on ? '#fff' : th.primary} />
              <T v="small" w="bold" c={on ? '#fff' : th.text}>{ar ? t.ar : t.en}</T>
            </Pressable>
          );
        })}
      </View>
      {type === 'custom' ? <View style={{ marginTop: 12 }}><Input label={ar ? 'صف الهدف' : 'Describe the goal'} value={goal} onChangeText={setGoal} placeholder={ar ? 'مثال: صلاة الضحى يومياً' : 'e.g. Pray Duha every day'} /></View> : null}

      <SectionTitle title={ar ? 'الاسم والمدة' : 'Name & duration'} />
      <Input value={name} onChangeText={setName} placeholder={ar ? tpl.ar : `${tpl.en} — e.g. "Family Juz Circle"`} icon="edit-3" />
      <View style={{ marginTop: 12 }}>
        <Segmented<number> value={days} onChange={setDays} options={lengths.map((d) => ({ label: d === left && d > 3 ? (ar ? `للآخر (${d})` : `To the end (${d})`) : ar ? `${d} أيام` : `${d} days`, value: d }))} />
      </View>

      <SectionTitle title={`${ar ? 'ادعُ أصدقاء' : 'Invite friends'} (${members.length})`} />
      <Card style={{ gap: 4 }}>
        {s.friends.length ? s.friends.map((f) => {
          const on = members.includes(f.id);
          return (
            <Pressable key={f.id} onPress={() => setMembers(on ? members.filter((x) => x !== f.id) : [...members, f.id])} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Avatar name={f.name} hue={f.hue} size={38} />
              <View style={{ flex: 1 }}><T v="body" w="semibold">{f.name}</T><T v="small" muted>@{f.username}</T></View>
              <Feather name={on ? 'check-circle' : 'circle'} size={22} color={on ? th.primary : th.textMuted} />
            </Pressable>
          );
        }) : <T v="small" muted>{ar ? 'أضف أصدقاء أولاً، أو أنشئ التحدي وشارك رمز الدعوة.' : 'Add friends first, or create it and share your invite code.'}</T>}
      </Card>
      <Card tone="soft" style={{ marginTop: 14, flexDirection: 'row', gap: 10 }}>
        <Feather name="heart" size={16} color={palette.goldText} />
        <T v="small" style={{ flex: 1 }}>{ar ? 'تستمر سلسلة المجموعة طالما أنجز نصف الأعضاء على الأقل، فلا يُعاقب أحد على يوم فائت.' : 'The group streak holds as long as at least half the circle shows up, so nobody is punished for a missed day.'}</T>
      </Card>
      <Button style={{ marginTop: 20 }} icon="users" title={ar ? 'أنشئ التحدي' : 'Create challenge'} disabled={type === 'custom' && !goal.trim()} onPress={create} />
    </Screen>
  );
}
