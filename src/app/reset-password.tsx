import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import { Button, Card, Header, Input, Screen, T } from '../components/ui';
import { PasswordRules } from '../components/PasswordRules';
import { setNewPassword } from '../lib/auth';
import { isSupabaseConfigured } from '../lib/supabase';

/** Opened from the recovery email link (Supabase signs the user in with a recovery session first). */
export default function ResetPassword() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setErr('');
    if (pw !== pw2) return setErr(ar ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
    setBusy(true);
    const r = await setNewPassword(pw, ar);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setDone(true);
  };

  return (
    <Screen header={<Header title={ar ? 'كلمة مرور جديدة' : 'New password'} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}>
      {!isSupabaseConfigured ? (
        <Card tone="gold"><T v="small">{ar ? 'إعادة تعيين كلمة المرور تحتاج خادماً. التطبيق الآن في الوضع التجريبي.' : 'Password reset needs a backend. The app is in demo mode.'}</T></Card>
      ) : done ? (
        <Card style={{ gap: 10 }}>
          <T v="h3">{ar ? 'تم تغيير كلمة المرور' : 'Password updated'}</T>
          <Button kind="gold" title={ar ? 'متابعة' : 'Continue'} onPress={() => router.replace('/')} />
        </Card>
      ) : (
        <Card style={{ gap: 12 }}>
          <Input label={ar ? 'كلمة المرور الجديدة' : 'New password'} icon="lock" value={pw} onChangeText={setPw} secureTextEntry />
          <PasswordRules pw={pw} ar={ar} />
          <Input label={ar ? 'تأكيد كلمة المرور' : 'Confirm password'} icon="lock" value={pw2} onChangeText={setPw2} secureTextEntry />
          {err ? <T v="small" c={th.danger}>{err}</T> : null}
          <Button kind="gold" title={ar ? 'حفظ' : 'Save'} disabled={busy} onPress={save} />
        </Card>
      )}
      <View style={{ height: 20 }} />
      <T v="caption" c={palette.goldText} center>{ar ? 'لا تُخزَّن كلمات المرور في التطبيق.' : 'Passwords are never stored in the app.'}</T>
    </Screen>
  );
}
