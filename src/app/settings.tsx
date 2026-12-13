import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useTheme, palette } from '../theme';
import { useT } from '../i18n';
import { useApp } from '../store/useApp';
import { monthName, monthOf } from '../lib/hijri';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { Avatar, Button, Card, Chip, Header, Input, Row, Screen, SectionTitle, Segmented, Stepper, T, ToggleRow } from '../components/ui';
import type { Lang, XpConfig, RecitationSettings } from '../types';
import { RECITERS } from '../lib/quranText';
import { changeEmail, changePassword, currentEmail, deleteAccount, signOut } from '../lib/auth';
import { PasswordRules } from '../components/PasswordRules';
import { normalizePhone } from '../lib/phone';

export default function Settings() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const p = s.settings.privacy;
  const [name, setName] = useState(s.profile.name);
  const [username, setUsername] = useState(s.profile.username);
  const [city, setCity] = useState(s.profile.city);
  const [phone, setPhone] = useState(s.profile.phone ?? '');
  const phoneE164 = phone.trim() ? normalizePhone(phone) : null;
  const phoneBad = !!phone.trim() && !phoneE164;
  const [confirm, setConfirm] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => { currentEmail().then(setEmail); }, []);
  const [newEmail, setNewEmail] = useState('');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [delPw, setDelPw] = useState('');
  const [msg, setMsg] = useState<{ k: string; ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState('');
  const rs = s.settings.recitation;
  const setRec = (patch: Partial<RecitationSettings>) => s.updateSettings({ recitation: { ...rs, ...patch } } as any);
  const asrRemote = Boolean(process.env.EXPO_PUBLIC_QURAN_ASR_URL);
  const run = async (k: string, fn: () => Promise<{ ok: boolean; message?: string; needsConfirmation?: boolean }>, okText: string) => {
    setBusy(k); setMsg(null);
    const r: any = await fn();
    setBusy('');
    setMsg({ k, ok: r.ok, t: r.ok ? okText : r.message });
    return r.ok as boolean;
  };
  const msgFor = (k: string) => (msg?.k === k ? <T v="small" c={msg.ok ? '#2F7F69' : th.danger}>{msg.t}</T> : null);

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (!r.canceled) s.updateProfile({ photo: r.assets[0].uri });
  };
  const xpLabels: Partial<Record<keyof XpConfig, string>> = {
    reading: ar ? 'الورد اليومي' : 'Daily Quran reading', memorization: ar ? 'مهمة حفظ' : 'Memorization task',
    streak7: ar ? 'إنجاز ٧ أيام' : '7-day milestone', challenge: ar ? 'إتمام تحدٍّ' : 'Completed challenge', habit: ar ? 'عادة يومية' : 'Daily habit', extra: ar ? 'صفحة أو آية زيادة بعد إنهاء المستوى' : 'Extra page or verse after the level',
  };

  return (
    <Screen header={<Header title={ar ? 'الإعدادات' : 'Settings'} onBack={() => router.back()} />}>
      <SectionTitle title={ar ? 'الحساب' : 'Profile'} />
      <Card style={{ gap: 12 }}>
        <Pressable onPress={pickPhoto} style={{ alignItems: 'center', gap: 6 }}>
          <Avatar name={s.profile.name} uri={s.profile.photo} size={80} ring="gold" />
          <T v="small" w="bold" c={palette.goldText}>{ar ? 'تغيير الصورة' : 'Change photo'}</T>
        </Pressable>
        <Input label={ar ? 'الاسم' : 'Name'} value={name} onChangeText={setName} />
        <Input label={ar ? 'اسم المستخدم' : 'Username'} value={username} onChangeText={setUsername} autoCapitalize="none" />
        <Input label={ar ? 'المدينة' : 'City'} value={city} onChangeText={setCity} />
        <Input label={ar ? 'رقم الجوال' : 'Mobile number'} icon="phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+962 7X XXX XXXX" />
        {phoneBad ? <T v="small" c={th.danger}>{ar ? 'الرقم مش صحيح.' : 'That number does not look right.'}</T> : null}
        <Button small title={ar ? 'حفظ' : 'Save profile'} disabled={phoneBad || (name === s.profile.name && username === s.profile.username && city === s.profile.city && (phoneE164 ?? '') === (s.profile.phone ?? ''))}
          onPress={() => s.updateProfile({ name: name.trim(), username: username.trim().toLowerCase().replace(/[^a-z0-9._]/g, ''), city: city.trim(), phone: phoneE164 ?? undefined })} />
      </Card>

      <SectionTitle title={ar ? 'الأمان وتسجيل الدخول' : 'Sign-in & security'} />
      {supabase ? (
        <Card style={{ gap: 12 }}>
          <T v="small" muted>{ar ? 'البريد الحالي' : 'Current email'}</T>
          <T v="body" w="semibold">{email ?? '—'}</T>
          <Input label={ar ? 'بريد جديد' : 'New email'} icon="mail" value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" keyboardType="email-address" />
          <Button small kind="outline" title={ar ? 'تغيير البريد' : 'Change email'} disabled={!newEmail || busy === 'email'}
            onPress={() => run('email', () => changeEmail(newEmail, ar), ar ? 'أرسلنا رابط تأكيد إلى البريد الجديد. لن يتغير البريد حتى تفتحه.' : 'Confirmation link sent to the new address. The email changes once you open it.')} />
          {msgFor('email')}
          <View style={{ height: 1, backgroundColor: th.border, marginVertical: 4 }} />
          <Input label={ar ? 'كلمة المرور الحالية' : 'Current password'} icon="lock" value={curPw} onChangeText={setCurPw} secureTextEntry />
          <Input label={ar ? 'كلمة المرور الجديدة' : 'New password'} icon="lock" value={newPw} onChangeText={setNewPw} secureTextEntry />
          {newPw ? <PasswordRules pw={newPw} ar={ar} /> : null}
          <Button small kind="outline" title={ar ? 'تغيير كلمة المرور' : 'Change password'} disabled={!curPw || !newPw || busy === 'pw'}
            onPress={async () => { if (await run('pw', () => changePassword(curPw, newPw, ar), ar ? 'تم تغيير كلمة المرور.' : 'Password changed.')) { setCurPw(''); setNewPw(''); } }} />
          {msgFor('pw')}
        </Card>
      ) : (
        <Card tone="gold" style={{ gap: 6 }}>
          <T v="body" w="semibold">{ar ? 'الوضع التجريبي' : 'Demo mode'}</T>
          <T v="small">{ar ? 'تغيير البريد وكلمة المرور وحذف الحساب تحتاج خادم Supabase. بياناتك الآن محفوظة على هذا الجهاز فقط.' : 'Changing email or password and deleting the account need a Supabase backend. Your data is on this device only.'}</T>
        </Card>
      )}

      <SectionTitle title={ar ? 'اللغة' : 'Language'} />
      <Card style={{ gap: 12 }}>
        <Segmented<Lang> value={s.settings.lang} onChange={(v) => s.updateSettings({ lang: v })} options={[{ label: 'English', value: 'en' }, { label: 'العربية', value: 'ar' }]} />
      </Card>

      <SectionTitle title={ar ? 'الصوت والتلاوة' : 'Audio & recitation'} />
      <Card style={{ gap: 10 }}>
        {asrRemote ? (
          <>
            <T v="small" muted>{ar ? 'طريقة التعرف على الصوت' : 'Speech recognition'}</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip label={ar ? 'الجهاز' : 'Device'} active={rs.provider === 'device'} onPress={() => setRec({ provider: 'device' })} />
              <Chip label={ar ? 'خادم قرآني' : 'Quran ASR server'} active={rs.provider === 'remote'} onPress={() => setRec({ provider: 'remote' })} />
            </Row>
          </>
        ) : null}
        <T v="caption" muted>{ar ? 'يتحقق من الكلمات المنطوقة فقط، ولا يقيّم أحكام التجويد.' : 'Checks the words you say only. It does not assess tajweed.'}</T>
        <T v="small" muted style={{ marginTop: 6 }}>{ar ? 'القارئ (زر الاستماع)' : 'Reciter (listen button)'}</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {RECITERS.map((r) => <Chip key={r.id} label={ar ? r.ar : r.en} active={rs.reciter === r.id} onPress={() => setRec({ reciter: r.id })} />)}
        </Row>
        <T v="small" muted style={{ marginTop: 6 }}>{ar ? 'سرعة التشغيل' : 'Playback speed'}</T>
        <Segmented<string> value={String(rs.playbackRate)} onChange={(v) => setRec({ playbackRate: Number(v) })}
          options={[{ label: '0.75×', value: '0.75' }, { label: '1×', value: '1' }, { label: '1.25×', value: '1.25' }]} />
        <ToggleRow icon="type" label={ar ? 'إظهار ما سمعه التطبيق' : 'Show what the app heard'} value={rs.showHeard} onChange={(v) => setRec({ showHeard: v })} />
      </Card>

      <SectionTitle title={ar ? 'الخصوصية' : 'Privacy'} />
      <Card>
        <ToggleRow icon="star" label={ar ? 'إظهار النقاط' : 'Show my XP to friends'} value={p.showXP} onChange={(v) => s.updateSettings({ privacy: { ...p, showXP: v } })} />
        <ToggleRow icon="award" label={ar ? 'إظهار الأوسمة' : 'Show my badges'} value={p.showBadges} onChange={(v) => s.updateSettings({ privacy: { ...p, showBadges: v } })} />
        <ToggleRow icon="zap" label={ar ? 'إظهار الاستمرارية' : 'Show my streak'} value={p.showStreak} onChange={(v) => s.updateSettings({ privacy: { ...p, showStreak: v } })} />
        <ToggleRow icon="map" label={ar ? 'إظهار رحلتي' : 'Show my journey & activity'} value={p.showJourney} onChange={(v) => s.updateSettings({ privacy: { ...p, showJourney: v } })} />
        <ToggleRow icon="phone" label={ar ? 'أصحابي يلاقوني برقمي' : 'Friends can find me by my number'} sub={ar ? 'إذا رقمك عندهم بجهات الاتصال. الرقم نفسه ما بيظهر لحدا.' : 'If they have it in their contacts. Your number is never shown.'} value={p.findByPhone} onChange={(v) => s.updateSettings({ privacy: { ...p, findByPhone: v } })} />
        <T v="small" muted style={{ marginTop: 8 }}>{ar ? 'الجمهور الافتراضي للحظات' : 'Default audience for Moments'}</T>
        <Row gap={8} style={{ marginTop: 8 }}>
          <Chip label={ar ? 'كل الأصدقاء' : 'All friends'} active={p.momentsDefault === 'all'} onPress={() => s.updateSettings({ privacy: { ...p, momentsDefault: 'all' } })} />
          <Chip label={ar ? 'المقربون' : 'Close friends'} active={p.momentsDefault === 'group'} onPress={() => s.updateSettings({ privacy: { ...p, momentsDefault: 'group' } })} />
        </Row>
      </Card>

      <SectionTitle title={ar ? 'الاستمرارية' : 'Streaks'} />
      <Card style={{ gap: 6 }}>
        <Row justify="space-between">
          <View style={{ flex: 1 }}><T v="body" w="semibold">{ar ? 'تجميد السلسلة المتاح' : 'Streak Freezes available'}</T><T v="small" muted>{ar ? 'تربح تجميداً كل ٤ أيام مكتملة متتالية، أو يهديك صديق. الحد الأقصى ٢.' : 'Earn one for every 4 levels in a row, or get one from a friend. Max 2.'}</T></View>
          <T v="h3" c={palette.goldText}>{s.freezeBalance()}/2</T>
        </Row>
      </Card>

      <SectionTitle title={ar ? 'نقاط الخبرة' : 'XP rewards'} />
      <Card style={{ gap: 8 }}>
        {(Object.keys(xpLabels) as (keyof XpConfig)[]).map((k) => (
          <Row key={k} justify="space-between"><T v="small" style={{ flex: 1 }}>{xpLabels[k]}</T><T v="small" w="bold">+{s.settings.xp[k]}</T></Row>
        ))}
        <T v="caption" muted>{ar ? 'تُمنح النقاط مرة واحدة لكل مهمة وتُسحب إذا أُلغي الإنجاز. مع الخادم تُحسب النقاط على الخادم فقط.' : 'XP is granted once per task and removed if you un-complete it. With a backend, XP is computed on the server only.'}</T>
      </Card>

      <SectionTitle title={ar ? 'الشهر الهجري' : 'Hijri month'} />
      <Card style={{ gap: 10 }}>
        {(() => {
          // moon sighting can differ from the calendar by a day: allow moving day 1 by up to 2 days
          const mid = new Date(s.settings.ramadanStart + 'T12:00:00'); mid.setDate(mid.getDate() + 14);
          const base = monthOf(mid).start; // the calendar's day 1 of this month
          const shift = (n: number) => {
            const d = new Date(s.settings.ramadanStart + 'T12:00:00');
            d.setDate(d.getDate() + n);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const off = Math.round((d.getTime() - new Date(base + 'T12:00:00').getTime()) / 86400e3);
            if (Math.abs(off) <= 2) s.updateSettings({ ramadanStart: iso });
          };
          return (
            <>
              <Row justify="space-between">
                <View style={{ flex: 1 }}>
                  <T v="body" w="semibold">{monthName(s.settings.hijri, lang)}</T>
                  <T v="small" muted>{ar ? `أول يوم: ${s.settings.ramadanStart} · ${s.monthLength()} يوم` : `Day 1: ${s.settings.ramadanStart} · ${s.monthLength()} days`}</T>
                </View>
                <Row gap={6}>
                  <Chip label={ar ? 'يوم قبل' : 'A day earlier'} onPress={() => shift(-1)} />
                  <Chip label={ar ? 'يوم بعد' : 'A day later'} onPress={() => shift(1)} />
                </Row>
              </Row>
              <T v="caption" muted>{ar ? 'حسب تقويم أم القرى. إذا اختلفت رؤية الهلال عندك، حرّك أول الشهر يوم.' : 'From the Umm al-Qura calendar. If the moon was sighted a day apart where you live, move day 1.'}</T>
            </>
          );
        })()}
        <Row justify="space-between">
          <View style={{ flex: 1 }}>
            <T v="body" w="semibold">{ar ? 'محاكاة يوم (للعرض)' : 'Demo clock'}</T>
            <T v="small" muted>{s.settings.demoDay ? (s.settings.demoDay > s.monthLength() ? (ar ? 'يحاكي نهاية الشهر' : 'Simulating the end of the month') : (ar ? `يحاكي اليوم ${s.settings.demoDay}` : `Simulating Day ${s.settings.demoDay}`)) : (ar ? 'يتبع التاريخ الحقيقي' : 'Following the real date')}</T>
          </View>
          <Stepper value={s.settings.demoDay ?? 0} onChange={(v) => s.updateSettings({ demoDay: v || null })} min={0} max={s.monthLength() + 1} />
        </Row>
      </Card>

      <SectionTitle title={ar ? 'الخادم' : 'Backend'} />
      <Card style={{ gap: 6 }}>
        <T v="body" w="semibold">{isSupabaseConfigured ? 'Supabase connected' : (ar ? 'وضع تجريبي' : 'Demo mode (on-device)')}</T>
        <T v="small" muted>{isSupabaseConfigured ? (ar ? 'تُزامَن بياناتك مع حسابك.' : 'Your progress syncs to your account.') : (ar ? 'أضف EXPO_PUBLIC_SUPABASE_URL وEXPO_PUBLIC_SUPABASE_ANON_KEY لتفعيل الحسابات الحقيقية.' : 'Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to enable real accounts, friends and photo storage.')}</T>
      </Card>

      <View style={{ gap: 10, marginTop: 24 }}>
        {supabase ? <Button kind="outline" title={ar ? 'تسجيل الخروج' : 'Sign out'} onPress={async () => { await signOut(); s.reset(); }} /> : null}
        {supabase ? (
          <Card style={{ gap: 8 }}>
            <T v="body" w="semibold" c={th.danger}>{ar ? 'حذف الحساب نهائياً' : 'Delete account permanently'}</T>
            <T v="small" muted>{ar ? 'يحذف حسابك وصورك وتقدمك من الخادم. لا يمكن التراجع.' : 'Removes your account, photos and progress from the server. This cannot be undone.'}</T>
            <Input label={ar ? 'أدخل كلمة المرور للتأكيد' : 'Enter your password to confirm'} icon="lock" value={delPw} onChangeText={setDelPw} secureTextEntry />
            <Button kind="danger" title={ar ? 'حذف الحساب' : 'Delete account'} disabled={!delPw || busy === 'del'}
              onPress={async () => { if (await run('del', () => deleteAccount(delPw, ar), ar ? 'تم حذف الحساب.' : 'Account deleted.')) s.reset(); }} />
            {msgFor('del')}
          </Card>
        ) : null}
        <Button kind={confirm ? 'danger' : 'outline'} title={confirm ? (ar ? 'اضغط للتأكيد: حذف كل البيانات' : 'Tap again to erase all data') : (ar ? (supabase ? 'مسح بيانات هذا الجهاز' : 'إعادة ضبط التطبيق') : 'Reset app & start over')} onPress={() => (confirm ? s.reset() : setConfirm(true))} />
      </View>
    </Screen>
  );
}
