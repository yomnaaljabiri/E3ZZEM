import React, { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../theme';
import { useT } from '../i18n';
import { useApp } from '../store/useApp';
import type { Friend } from '../types';
import { Avatar, Button, Card, Chip, Header, Input, Row, Screen, SectionTitle, T } from '../components/ui';
import { ContactSuggestions } from '../components/ContactSuggestions';

const inviteMessage = (code: string, ar: boolean) =>
  ar ? `انضم إليّ في رحلتي مع القرآن على E3ZZEM! رمز الدعوة: ${code}` : `Join my Quran journey on E3ZZEM! Invite code: ${code}`;

export default function AddFriends() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState(false);
  const [results, setResults] = useState<Friend[]>([]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { s.searchUsersRemote(q).then((r) => alive && setResults(r)); }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q, s.friends]);
  const [code, setCode] = useState('');
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const redeem = async () => {
    setCodeMsg(null);
    const r = await s.redeemInvite(code);
    if (r.ok) { setCodeMsg({ ok: true, t: ar ? 'أصبحتما صديقين ✓' : 'You are now friends ✓' }); setCode(''); }
    else setCodeMsg({ ok: false, t: r.message === 'demo' ? (ar ? 'رموز الدعوة تحتاج حساباً حقيقياً (خادم).' : 'Invite codes need a real account (backend).') : /own code/.test(r.message ?? '') ? (ar ? 'هذا رمزك أنت.' : 'That is your own code.') : (ar ? 'الرمز غير صحيح.' : 'Invalid code.') });
  };

  const share = async () => {
    try {
      const r = await Share.share({ message: inviteMessage(s.profile.inviteCode, ar) });
      if (r.action === Share.sharedAction) setCopied(true);
    } catch { /* sharing unavailable or cancelled */ }
  };

  return (
    <Screen header={<Header title={ar ? 'إضافة أصدقاء' : 'Add friends'} onBack={() => router.back()} />}>
      <Card tone="hero" style={{ gap: 10 }}>
        <T v="caption" upper c="#9A5C0C">{ar ? 'رمز الدعوة' : 'Your invite code'}</T>
        <T v="h1" c="#3D3427" style={{ letterSpacing: 3 }}>{s.profile.inviteCode}</T>
        <T v="small" c="rgba(61,52,39,0.7)">{ar ? 'صاحبك بيكتب الرمز بصفحة "إضافة أصدقاء" عنده.' : 'Your friend types this code on their "Add friends" page.'}</T>
        <Button kind="gold" small icon="share-2" title={copied ? (ar ? 'تمت المشاركة ✓' : 'Shared ✓') : (ar ? 'شارك رمز الدعوة' : 'Share invite code')} onPress={share} style={{ alignSelf: 'flex-start' }} />
      </Card>

      {/* phone contacts exist only in the phone app, not in the browser */}
      {Platform.OS !== 'web' ? (
        <>
          <SectionTitle title={ar ? 'من جهات الاتصال' : 'From your contacts'} />
          <ContactSuggestions load={s.contactSuggestions} isAdded={(f) => s.outgoing.includes(f.username)} onAdd={(f) => s.sendRequest(f)} />
        </>
      ) : null}

      <SectionTitle title={ar ? 'عندك رمز دعوة؟' : 'Have an invite code?'} />
      <Row gap={8}>
        <View style={{ flex: 1 }}><Input value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="ABC123" autoCapitalize="characters" icon="key" /></View>
        <Button small kind="primary" title={ar ? 'استخدام' : 'Redeem'} disabled={code.trim().length < 4} onPress={redeem} />
      </Row>
      {codeMsg ? <T v="small" c={codeMsg.ok ? '#2F7F69' : th.danger} style={{ marginTop: 6 }}>{codeMsg.t}</T> : null}

      <SectionTitle title={ar ? 'ابحث باسم المستخدم' : 'Search by username'} />
      <Input value={q} onChangeText={setQ} placeholder="@username" autoCapitalize="none" icon="search" />
      <View style={{ gap: 10, marginTop: 12 }}>
        {q && !results.length ? <T v="small" muted>{s.demoMode ? (ar ? 'لا نتائج. بالوضع التجريبي جرّب "rania" أو "khaled".' : 'No matches. In demo mode try "rania" or "khaled".') : (ar ? 'لا نتائج. اكتب اسم المستخدم كامل أو أول ٣ أحرف منه.' : 'No matches. Type the username or its first 3 letters.')}</T> : null}
        {results.map((f) => {
          const sent = s.outgoing.includes(f.username);
          return (
            <Card key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={f.name} hue={f.hue} />
              <View style={{ flex: 1 }}><T v="h3">{f.name}</T><T v="small" muted>@{f.username} · {f.city}</T></View>
              <Button small kind={sent ? 'outline' : 'primary'} icon={sent ? 'clock' : 'user-plus'} title={sent ? (ar ? 'أُرسل' : 'Requested') : (ar ? 'إضافة' : 'Add')} disabled={sent} onPress={() => s.sendRequest(f)} />
            </Card>
          );
        })}
      </View>

      {s.friends.length ? (
        <>
          <SectionTitle title={ar ? 'الأصدقاء المقربون' : 'Close friends group'} />
          <T v="small" muted style={{ marginBottom: 10 }}>{ar ? 'شارك لحظاتك الخاصة مع هذه المجموعة فقط.' : 'Share private moments with just this group.'}</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {s.friends.map((f) => {
              const on = s.closeGroup.includes(f.id);
              return <Chip key={f.id} label={f.name.split(' ')[0]} icon={on ? 'star' : 'plus'} active={on} onPress={() => s.setCloseGroup(on ? s.closeGroup.filter((x) => x !== f.id) : [...s.closeGroup, f.id])} />;
            })}
          </Row>
        </>
      ) : null}
    </Screen>
  );
}
