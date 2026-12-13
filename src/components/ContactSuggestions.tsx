import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import type { Friend } from '../types';
import { Avatar, Button, Card, Row, T } from './ui';

export type ContactResult = { ok: boolean; friends: Friend[]; reason?: 'demo' | 'permission' | 'unsupported' | 'error' };

/**
 * "Find friends from my contacts": asks for the contacts permission only when tapped,
 * then lists the people on E3ZZEM whose number is in the phone, each with an Add button.
 */
export function ContactSuggestions({ load, isAdded, onAdd }: {
  load: () => Promise<ContactResult>;
  isAdded: (f: Friend) => boolean;
  onAdd: (f: Friend) => void;
}) {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ContactResult | null>(null);

  const run = async () => {
    setBusy(true);
    setRes(await load());
    setBusy(false);
  };

  const why = (r?: ContactResult['reason']) =>
    r === 'permission' ? (ar ? 'ما في إذن لجهات الاتصال. اسمح فيه من إعدادات الجوال وجرّب كمان مرة.' : 'No contacts permission. Allow it in your phone settings and try again.')
    : r === 'unsupported' ? (ar ? 'جهات الاتصال بتشتغل على تطبيق الجوال بس، مش على الويب.' : 'Contacts work in the phone app only, not on the web.')
    : r === 'demo' ? (ar ? 'البحث بجهات الاتصال بده حساب حقيقي (خادم).' : 'Finding friends from contacts needs a real account (backend).')
    : (ar ? 'ما قدرنا نوصل للخادم. جرّب بعدين.' : 'Could not reach the server. Try again later.');

  return (
    <Card style={{ gap: 10 }}>
      <T v="small" muted>{ar ? 'بنقارن أرقام جهات الاتصال بالمسجّلين، والأرقام بتطلع من جوالك مشفّرة (hash) وما بتنحفظ.' : 'We compare your contacts\' numbers with people on E3ZZEM. Numbers leave your phone only as hashes and are not stored.'}</T>
      {!res || !res.ok ? (
        <Button small icon="users" title={busy ? '…' : ar ? 'لاقي أصحابي من جهات الاتصال' : 'Find friends from my contacts'} disabled={busy} onPress={run} />
      ) : null}
      {busy ? <ActivityIndicator color={palette.goldText} /> : null}
      {res && !res.ok ? <T v="small" c={th.danger}>{why(res.reason)}</T> : null}
      {res?.ok && !res.friends.length ? <T v="small" muted>{ar ? 'ما لقينا حدا من جهات اتصالك على E3ZZEM لسا. شارك رمز الدعوة معهم.' : 'None of your contacts is on E3ZZEM yet. Share your invite code with them.'}</T> : null}
      {res?.ok ? res.friends.map((f) => {
        const added = isAdded(f);
        return (
          <Row key={f.id} gap={12}>
            <Avatar name={f.name} hue={f.hue} />
            <View style={{ flex: 1 }}><T v="body" w="semibold">{f.name}</T><T v="small" muted>@{f.username}</T></View>
            <Button small kind={added ? 'outline' : 'primary'} icon={added ? 'clock' : 'user-plus'} title={added ? (ar ? 'أُرسل' : 'Requested') : (ar ? 'إضافة' : 'Add')} disabled={added} onPress={() => onAdd(f)} />
          </Row>
        );
      }) : null}
    </Card>
  );
}
