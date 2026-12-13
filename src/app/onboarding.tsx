import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import { Avatar, Button, Card, Chip, GeoPattern, Input, Lantern, Row, Segmented, T, ToggleRow } from '../components/ui';
import { GoalEditor } from '../components/GoalEditor';
import { monthOf } from '../lib/hijri';
import { DEFAULT_GOALS, useApp } from '../store/useApp';
import { generatePlan, readingLabel, rangeLabel, memoAyahs } from '../lib/plan';
import { SAMPLE_FRIENDS, localizeFriend } from '../data/sample';
import { normalizePhone } from '../lib/phone';
import { contactHashes } from '../lib/contacts';
import { matchContacts } from '../lib/social';
import { ContactSuggestions } from '../components/ContactSuggestions';
import { CALC_METHODS } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { signUp, signIn, requestPasswordReset, resendConfirmation, passwordValid, emailValid } from '../lib/auth';
import { pullSnapshot } from '../lib/sync';
import { PasswordRules } from '../components/PasswordRules';
import type { Friend, Goals, Lang } from '../types';

const STEPS = ['welcome', 'account', 'profile', 'place', 'goals', 'friends', 'plan'] as const;

export default function Onboarding() {
  const th = useTheme();
  const insets = useSafeAreaInsets();
  const { rtl } = useT();
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const complete = useApp((s) => s.completeOnboarding);
  const inviteCode = useApp((s) => s.profile.inviteCode);

  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [city, setCity] = useState('Amman');
  const [country, setCountry] = useState('Jordan');
  const [method, setMethod] = useState(23);
  const [photo, setPhoto] = useState<string | undefined>();
  const [phone, setPhone] = useState('');
  const phoneE164 = normalizePhone(phone);
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [friends, setFriends] = useState<string[]>([]); // sample friends (demo mode)
  const [found, setFound] = useState<Friend[]>([]); // real people from contacts, requested after sign-up
  // sample data only without a backend: a real account starts clean
  const [seed, setSeed] = useState(!isSupabaseConfigured);
  const lang = settings.lang;
  const ar = lang === 'ar';
  const L = (en: string, arT: string) => (ar ? arT : en);

  const next = () => { setErr(''); setStep((s) => Math.min(STEPS.length - 1, s + 1)); };
  const prev = () => setStep((s) => Math.max(0, s - 1));

  const restore = useApp((s) => s.restoreSnapshot);
  const [pending, setPending] = useState(false); // waiting for email confirmation
  const [info, setInfo] = useState('');

  const doAuth = async () => {
    setErr(''); setInfo('');
    if (!emailValid(email)) return setErr(L('Enter a valid email address.', 'أدخل بريداً إلكترونياً صحيحاً.'));
    if (mode === 'signup' && !passwordValid(password)) return setErr(L('Password does not meet the requirements below.', 'كلمة المرور لا تحقق الشروط أدناه.'));
    if (mode === 'login' && !password) return setErr(L('Enter your password.', 'أدخل كلمة المرور.'));
    if (!supabase) return next(); // demo mode: account kept on this device
    setBusy(true);
    const res = mode === 'signup' ? await signUp(email, password, ar) : await signIn(email, password, ar);
    if (!res.ok) { setBusy(false); return setErr(res.message); }
    if (mode === 'signup' && res.needsConfirmation) { setBusy(false); setPending(true); return; }
    if (mode === 'login') {
      // returning user: bring their journey back from the server
      const snap = await pullSnapshot();
      setBusy(false);
      if (snap && (snap as any).goals) { restore(snap as any); return; }
    }
    setBusy(false);
    next();
  };

  const forgot = async () => {
    setErr(''); setInfo('');
    const r = await requestPasswordReset(email, ar);
    if (r.ok) setInfo(L('If this email has an account, a reset link is on its way.', 'إذا كان لهذا البريد حساب، فسيصلك رابط إعادة التعيين.'));
    else setErr(r.message);
  };

  const confirmedContinue = async () => {
    setBusy(true); setErr('');
    const r = await signIn(email, password, ar);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setPending(false); next();
  };

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (!r.canceled) setPhoto(r.assets[0].uri);
  };

  // the journey starts with the Hijri month we are in
  const [month] = useState(() => monthOf());
  // a new account starts on today's day of the month (the demo keeps a history from day 1)
  const [joinDay] = useState(() => Math.max(1, Math.min(month.length, Math.floor((Date.now() - new Date(month.start + 'T00:00:00').getTime()) / 86400e3) + 1)));
  const startAt = seed ? 1 : joinDay;
  const effGoals: Goals = useMemo(() => ({
    ...goals,
    reading: { ...goals.reading, startDay: Math.max(startAt, goals.reading.startDay ?? 1) },
    memorization: { ...goals.memorization, startDay: Math.max(startAt, goals.memorization.startDay ?? 1) },
  }), [goals, startAt]);
  const preview = useMemo(() => generatePlan(effGoals, { days: month.length }), [effGoals, month]);
  const previewDays = [startAt, startAt + 1, startAt + 2].filter((d) => d <= month.length);
  const uname = username.trim().toLowerCase().replace(/[^a-z0-9._]/g, '');
  const anyGoal = goals.reading.enabled || goals.memorization.enabled;

  const finish = () => {
    complete({
      profile: { name: name.trim() || 'Friend', username: uname || 'me', city, photo, phone: phoneE164 ?? undefined },
      goals: { ...effGoals, memorization: { ...effGoals.memorization, days: month.length } }, seedDemo: seed, friends,
      settings: { city, country, calcMethod: method, ramadanStart: month.start, monthLength: month.length, hijri: { year: month.year, month: month.month } },
    });
    // people picked from the contacts get a friend request once the account exists
    for (const f of found) useApp.getState().sendRequest(f);
  };
  const findContacts = async () => {
    const r = await contactHashes(phoneE164 ?? undefined);
    if (!r.ok) return { ok: false, friends: [], reason: r.reason };
    try { return { ok: true, friends: await matchContacts(r.hashes) }; } catch { return { ok: false, friends: [], reason: 'error' as const }; }
  };
  const shareCode = async () => { try { await Share.share({ message: ar ? `انضم إليّ في رحلتي مع القرآن على E3ZZEM! رمز الدعوة: ${inviteCode}` : `Join my Quran journey on E3ZZEM! Invite code: ${inviteCode}` }); } catch { /* cancelled */ } };


  /* ---------------- Welcome ---------------- */
  if (STEPS[step] === 'welcome')
    return (
      <View style={{ flex: 1, backgroundColor: palette.cream, direction: rtl ? 'rtl' : 'ltr' }}>
        <LinearGradient colors={['#FFF1D6', '#FFF8EA', palette.sky]} style={{ position: 'absolute', inset: 0 } as any} />
        <GeoPattern opacity={0.1} size={64} />
        <View style={{ position: 'absolute', top: insets.top + 10, left: 30 }}><Lantern size={34} /></View>
        <View style={{ position: 'absolute', top: insets.top + 40, right: 40 }}><Lantern size={24} color={palette.sage} /></View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28, gap: 14 }}>
          <Lantern size={70} />
          <T v="display" c={palette.ink} style={{ fontSize: 56, lineHeight: 72, letterSpacing: 2 }}>E3ZZEM</T>
          <T v="body" c="rgba(61,52,39,0.8)" center style={{ maxWidth: 300 }}>{L('Your Quran, month by month. Together.', 'قرآنك، شهر بشهر. معاً.')}</T>
        </View>
        <View style={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 24, gap: 12 }}>
          <Segmented<Lang> value={lang} onChange={(v) => updateSettings({ lang: v })} options={[{ label: 'English', value: 'en' }, { label: 'العربية', value: 'ar' }]} />
          <Button kind="gold" title={L('Begin my journey', 'ابدأ رحلتي')} onPress={() => { setMode('signup'); next(); }} />
          <Button kind="ghost" title={L('I already have an account', 'لدي حساب بالفعل')} onPress={() => { setMode('login'); next(); }} style={{ backgroundColor: 'rgba(61,52,39,0.08)' }} />
        </View>
      </View>
    );

  /* ---------------- Steps ---------------- */
  let body: React.ReactNode = null;
  let cta = L('Continue', 'متابعة');
  let onCta: () => void = next;
  let ctaDisabled = false;

  switch (STEPS[step]) {
    case 'account':
      body = (
        <View style={{ gap: 14 }}>
          <Segmented value={mode} onChange={setMode} options={[{ label: L('Sign up', 'إنشاء حساب'), value: 'signup' }, { label: L('Log in', 'تسجيل الدخول'), value: 'login' }]} />
          <Input label={L('Email', 'البريد الإلكتروني')} icon="mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
          <Input label={L('Password', 'كلمة المرور')} icon="lock" value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••••" />
          {mode === 'signup' ? <PasswordRules pw={password} ar={ar} /> : (
            <Pressable onPress={forgot} accessibilityRole="button"><T v="small" w="bold" c={palette.goldText}>{L('Forgot password?', 'نسيت كلمة المرور؟')}</T></Pressable>
          )}
          {err ? <T v="small" c={th.danger}>{err}</T> : null}
          {info ? <T v="small" c="#2F7F69">{info}</T> : null}
          {pending ? (
            <Card tone="soft" style={{ gap: 8 }}>
              <T v="body" w="bold">{L('Check your inbox', 'تحقق من بريدك')}</T>
              <T v="small">{L(`We sent a confirmation link to ${email}. Open it, then tap continue.`, `أرسلنا رابط تأكيد إلى ${email}. افتحه ثم اضغط متابعة.`)}</T>
              <Row gap={8}>
                <Button small kind="gold" title={L('I confirmed, continue', 'أكدت، متابعة')} onPress={confirmedContinue} />
                <Button small kind="ghost" title={L('Resend', 'إعادة الإرسال')} onPress={async () => { const r = await resendConfirmation(email, ar); if (r.ok) setInfo(L('Sent again.', 'أُعيد الإرسال.')); else setErr(r.message); }} />
              </Row>
            </Card>
          ) : null}
          {!isSupabaseConfigured ? (
            <Card tone="gold" style={{ flexDirection: 'row', gap: 10 }}>
              <Feather name="info" size={16} color={th.text} />
              <T v="small" style={{ flex: 1 }}>{L('Demo mode: no backend is connected, so your account and progress are saved on this device. Add your Supabase keys to enable real accounts (see README).', 'وضع تجريبي: لا يوجد خادم متصل، لذا يُحفظ حسابك وتقدمك على هذا الجهاز.')}</T>
            </Card>
          ) : null}
        </View>
      );
      cta = mode === 'signup' ? L('Create account', 'إنشاء الحساب') : L('Log in', 'دخول');
      onCta = doAuth;
      ctaDisabled = busy;
      break;
    case 'profile':
      body = (
        <View style={{ gap: 14 }}>
          <Pressable onPress={pickPhoto} style={{ alignSelf: 'center', alignItems: 'center', gap: 8 }}>
            <Avatar name={name || 'W'} size={96} hue={152} ring="gold" uri={photo} />
            <T v="small" w="bold" c={palette.goldText}>{photo ? L('Change photo', 'تغيير الصورة') : L('Add profile photo', 'أضف صورة')}</T>
          </Pressable>
          <Input label={L('Your name', 'اسمك')} icon="user" value={name} onChangeText={setName} placeholder={L('e.g. Lina Haddad', 'مثال: لينا حداد')} />
          <Input label={L('Username', 'اسم المستخدم')} icon="at-sign" value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="lina.h" />
          {username && uname !== username.trim().toLowerCase() ? <T v="small" muted>{L('Will be saved as', 'سيُحفظ كـ')} @{uname}</T> : null}
          <Input label={L('Mobile number', 'رقم الجوال')} icon="phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+962 7X XXX XXXX" />
          {phone.trim() && !phoneE164 ? <T v="small" c={th.danger}>{L('That number does not look right.', 'الرقم مش صحيح.')}</T> : null}
          <T v="small" muted>{L('So friends who have your number can find you. It is never shown to anyone, and you can turn this off in Settings.', 'عشان أصحابك اللي رقمك عندهم يلاقوك. الرقم ما بيظهر لحدا، وبتقدر توقف هالشي من الإعدادات.')}</T>
        </View>
      );
      ctaDisabled = !name.trim() || uname.length < 3 || !phoneE164;
      break;
    case 'place':
      body = (
        <View style={{ gap: 14 }}>
          <Input label={L('City', 'المدينة')} icon="map-pin" value={city} onChangeText={setCity} />
          <Input label={L('Country', 'الدولة')} icon="globe" value={country} onChangeText={setCountry} />
          <T v="small" muted>{L('Prayer calculation method', 'طريقة حساب المواقيت')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CALC_METHODS.slice(0, 6).map((m) => <Chip key={m.id} label={m.name} active={method === m.id} onPress={() => setMethod(m.id)} />)}
          </View>
          <T v="small" muted>{L('Prayer times are calculated live by the AlAdhan API for your city. You can change this later.', 'تُحسب المواقيت مباشرة عبر AlAdhan لمدينتك.')}</T>
        </View>
      );
      ctaDisabled = !city.trim() || !country.trim();
      break;
    case 'goals':
      body = (
        <View style={{ gap: 14 }}>
          <GoalEditor goals={effGoals} onChange={setGoals} monthDays={month.length} />
        </View>
      );
      ctaDisabled = !anyGoal || (goals.memorization.enabled && !memoAyahs(goals).length);
      break;
    case 'friends':
      body = (
        <View style={{ gap: 12 }}>
          <Card tone="soft" style={{ gap: 6 }}>
            <T v="small" muted>{L('Your invite code', 'رمز الدعوة الخاص بك')}</T>
            <Row justify="space-between">
              <T v="h2" style={{ letterSpacing: 2 }}>{inviteCode}</T>
              <Pressable onPress={shareCode} hitSlop={10} accessibilityRole="button" accessibilityLabel={L('Share invite code', 'شارك رمز الدعوة')}>
                <Feather name="share-2" size={20} color={palette.goldText} />
              </Pressable>
            </Row>
          </Card>
          {isSupabaseConfigured && Platform.OS !== 'web' ? (
            <ContactSuggestions load={findContacts} isAdded={(f) => found.some((x) => x.id === f.id)} onAdd={(f) => setFound((l) => [...l, f])} />
          ) : null}
          {!isSupabaseConfigured ? <T v="small" muted>{L('Sample people (demo mode)', 'أشخاص نموذجيون (وضع تجريبي)')}</T> : null}
          {!isSupabaseConfigured ? SAMPLE_FRIENDS.slice(0, 5).map((f0) => {
            const f = localizeFriend(f0, lang);
            const on = friends.includes(f.id);
            return (
              <Row key={f.id} gap={12}>
                <Avatar name={f.name} hue={f.hue} />
                <View style={{ flex: 1 }}><T v="body" w="semibold">{f.name}</T><T v="small" muted>@{f.username} · {f.city}</T></View>
                <Chip label={on ? L('Added', 'أُضيف') : L('Add', 'إضافة')} icon={on ? 'check' : 'user-plus'} active={on} onPress={() => setFriends(on ? friends.filter((x) => x !== f.id) : [...friends, f.id])} />
              </Row>
            );
          }) : null}
        </View>
      );
      cta = friends.length || found.length ? L('Continue', 'متابعة') : L('Skip for now', 'تخطَّ الآن');
      break;
    case 'plan':
      body = (
        <View style={{ gap: 12 }}>
          {startAt > 1 ? (
            <Card tone="soft" style={{ gap: 4 }}>
              <T v="body" w="bold">{L(`Your journey starts today, on day ${startAt}`, `رحلتك بتبدأ اليوم، من اليوم ${startAt}`)}</T>
              <T v="small" muted>{L('Your streak starts at 0, and you get 2 freezes to protect it.', 'الستريك بيبدأ من صفر، ومعك تجميدتين يحموه.')}</T>
            </Card>
          ) : null}
          {previewDays.map((d) => {
            const p = preview[d - 1];
            return (
              <Card key={d} style={{ gap: 6 }}>
                <T v="caption" upper c={palette.goldText}>{L('Day', 'اليوم')} {d}</T>
                {goals.reading.enabled ? <Row gap={8}><Feather name="book-open" size={14} color={th.textMuted} /><T v="small">{readingLabel(p, lang)}</T></Row> : null}
                {p.memorization.length ? <Row gap={8}><Feather name="layers" size={14} color={th.textMuted} /><T v="small" style={{ flex: 1 }}>{rangeLabel(p.memorization, lang)}</T></Row> : null}
              </Card>
            );
          })}
          <T v="small" muted center>{L(`+ ${month.length - startAt + 1 - previewDays.length} more days. Coming days adjust to what you actually read and memorize.`, `+ ${month.length - startAt + 1 - previewDays.length} يوم كمان. الأيام الجاية بتتعدّل حسب اللي بتقرأه وبتحفظه فعلاً.`)}</T>
          {!isSupabaseConfigured ? (
            <Card tone="gold">
              <ToggleRow icon="play-circle" label={L('Explore with sample progress', 'استكشف ببيانات نموذجية')} sub={L('Demo mode: starts you on Day 12 with sample friends, moments and challenges. Turn off to start fresh.', 'وضع تجريبي: يبدأ من اليوم ١٢ مع أصدقاء ولحظات وتحديات نموذجية.')} value={seed} onChange={setSeed} />
            </Card>
          ) : null}
        </View>
      );
      cta = L('Start my journey', 'ابدأ رحلتي');
      onCta = finish;
      break;
  }

  const titles: Record<string, [string, string, string, string]> = {
    account: ['Create your account', 'أنشئ حسابك', 'Save your journey and join friends.', 'احفظ رحلتك وانضم لأصدقائك.'],
    profile: ['Tell us about you', 'عرّفنا بنفسك', 'This is how friends will find you.', 'هكذا سيجدك أصدقاؤك.'],
    place: ['Your location', 'موقعك', 'For prayer times and your experience.', 'لمواقيت الصلاة وتجربتك.'],
    goals: ['Your goal this month', 'هدفك هالشهر', 'Daily reading, memorization, or both.', 'الورد اليومي، أو الحفظ، أو كلاهما.'],
    friends: ['Better together', 'معاً أفضل', 'Add friends to share the journey, or skip.', 'أضف أصدقاء لمشاركة الرحلة أو تخطَّ.'],
    plan: ['Your plan for the month is ready', 'خطة الشهر جاهزة', 'Here is how your first days look.', 'هكذا تبدو أيامك الأولى.'],
  };
  const [tEn, tAr, sEn, sAr] = titles[STEPS[step]];

  return (
    <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top, direction: rtl ? 'rtl' : 'ltr' }}>
      <Row gap={12} style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
        <Pressable onPress={prev} hitSlop={10}><Feather name={rtl ? 'arrow-right' : 'arrow-left'} size={22} color={th.text} /></Pressable>
        <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
          {STEPS.slice(1).map((_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < step ? th.primary : th.surfaceAlt }} />)}
        </View>
      </Row>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
        <T v="h1">{ar ? tAr : tEn}</T>
        <T v="body" muted style={{ marginTop: 4, marginBottom: 20 }}>{ar ? sAr : sEn}</T>
        {body}
      </ScrollView>
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: insets.bottom + 16 }}>
        <Button title={busy ? '…' : cta} onPress={onCta} disabled={ctaDisabled} />
      </View>
    </View>
  );
}
