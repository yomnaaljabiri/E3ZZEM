import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../theme';
import { useT } from '../i18n';
import { useApp } from '../store/useApp';
import { usePrayerTimes, fmtIn } from '../hooks/usePrayerTimes';
import { CALC_METHODS, PRAYERS } from '../lib/api';
import { scheduleDay, notificationsSupported } from '../lib/notifications';
import { RAMADAN } from '../lib/hijri';
import { Button, Card, Chip, Crescent, GeoPattern, Header, Input, Row, Screen, SectionTitle, T, ToggleRow } from '../components/ui';

const AR: Record<string, string> = { Fajr: 'الفجر', Sunrise: 'الشروق', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' };
const ICON: Record<string, any> = { Fajr: 'sunrise', Sunrise: 'sun', Dhuhr: 'sun', Asr: 'cloud', Maghrib: 'sunset', Isha: 'moon' };

export default function Prayer() {
  const th = useTheme();
  const { lang } = useT();
  const ar = lang === 'ar';
  const s = useApp();
  const { data, error, loading, reload, next } = usePrayerTimes();
  const [city, setCity] = useState(s.settings.city);
  const [country, setCountry] = useState(s.settings.country);
  const [scheduled, setScheduled] = useState<number | null>(null);
  const n = s.settings.notifications;
  // Suhoor and Iftar only mean something while the plan's month is Ramadan.
  const ramadan = s.settings.hijri.month === RAMADAN;

  return (
    <Screen header={<Header title={ar ? 'مواقيت الصلاة' : 'Prayer times'} sub={`${s.settings.city}, ${s.settings.country}`} onBack={() => router.back()} />}>
      <View style={{ backgroundColor: th.hero, borderRadius: 24, padding: 22, overflow: 'hidden', gap: 6 }}>
        <GeoPattern opacity={0.1} />
        <View style={{ position: 'absolute', right: 16, top: 16 }}><Crescent size={56} color="rgba(214,182,117,0.5)" /></View>
        {loading ? <ActivityIndicator color={palette.goldText} /> : error || !data ? (
          <View style={{ gap: 8 }}>
            <T v="h3" c={palette.ink}>{ar ? 'تعذر تحميل المواقيت' : 'Live prayer times unavailable'}</T>
            <T v="small" c="rgba(61,52,39,0.7)">{ar ? 'لم نتمكن من الوصول إلى AlAdhan، والمدينة ليست في قائمة الحساب على الجهاز. لا نعرض أوقاتاً ثابتة أبداً. تحقق من الاتصال أو اسم المدينة.' : 'E3ZZEM only shows times calculated live by the AlAdhan API, never hardcoded ones. Check your connection or city name.'}</T>
            <Button small kind="gold" title={ar ? 'إعادة المحاولة' : 'Retry'} onPress={reload} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : (
          <>
            <T v="caption" upper c={palette.goldText}>{data.hijri} · {data.gregorian}</T>
            <T v="small" c="rgba(61,52,39,0.7)">{ar ? 'الصلاة القادمة' : 'Next prayer'}</T>
            <T v="display" c={palette.ink}>{ar ? AR[next!.name] : next!.name} · {next!.at}</T>
            <T v="h3" c={palette.goldText}>{ar ? 'بعد' : 'in'} {fmtIn(next!.inMin, ar)}</T>
          </>
        )}
      </View>

      {data ? (
        <>
          {ramadan ? <Row gap={10} style={{ marginTop: 14 }}>
            <Card tone="gold" style={{ flex: 1, gap: 2 }}>
              <Row gap={6}><Feather name="moon" size={14} color={th.text} /><T v="caption" upper>{ar ? 'السحور حتى' : 'Suhoor until'}</T></Row>
              <T v="h1">{data.timings.Imsak}</T>
            </Card>
            <Card tone="soft" style={{ flex: 1, gap: 2 }}>
              <Row gap={6}><Feather name="sunset" size={14} color={palette.goldText} /><T v="caption" upper c={palette.goldText}>{ar ? 'الإفطار' : 'Iftar'}</T></Row>
              <T v="h1">{data.timings.Maghrib}</T>
            </Card>
          </Row> : null}
          <Card style={{ marginTop: 14, paddingVertical: 6 }}>
            {PRAYERS.map((p, i) => {
              const isNext = next?.name === p;
              return (
                <Row key={p} gap={12} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: th.border }}>
                  <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: isNext ? palette.gold : th.primarySoft }}>
                    <Feather name={ICON[p]} size={16} color={isNext ? palette.forest : th.primary} />
                  </View>
                  <T v="body" w={isNext ? 'bold' : 'medium'} style={{ flex: 1 }}>{ar ? AR[p] : p}</T>
                  <T v="h3" c={isNext ? th.primary : th.text}>{data.timings[p]}</T>
                </Row>
              );
            })}
          </Card>
          <T v="caption" muted center style={{ marginTop: 8 }}>{data.source === 'device' ? (ar ? 'محسوبة على الجهاز (بدون إنترنت)' : 'Calculated on device (offline)') : 'AlAdhan API'} · {CALC_METHODS.find((m) => m.id === s.settings.calcMethod)?.name} · {data.timezone}</T>
        </>
      ) : null}

      <SectionTitle title={ar ? 'التنبيهات' : 'Notifications'} />
      <Card>
        <ToggleRow icon="bell" label={ar ? 'أذان الصلوات' : 'Prayer (Adhan) alerts'} value={n.prayers} onChange={(v) => s.updateSettings({ notifications: { ...n, prayers: v } })} />
        {ramadan ? <>
        <ToggleRow icon="moon" label={ar ? 'تذكير السحور' : 'Suhoor reminder'} sub={ar ? 'قبل الإمساك بـ ٣٠ دقيقة' : '30 min before Imsak'} value={n.suhoor} onChange={(v) => s.updateSettings({ notifications: { ...n, suhoor: v } })} />
        <ToggleRow icon="sunset" label={ar ? 'تذكير الإفطار' : 'Iftar reminder'} sub={ar ? 'قبل المغرب بـ ١٥ دقيقة' : '15 min before Maghrib'} value={n.iftar} onChange={(v) => s.updateSettings({ notifications: { ...n, iftar: v } })} />
        </> : null}
        {notificationsSupported ? (
          <Button small kind="outline" icon="check" title={scheduled === null ? (ar ? 'جدولة تنبيهات اليوم' : "Schedule today's alerts") : `${scheduled} ${ar ? 'تنبيهات مجدولة' : 'alerts scheduled'}`} disabled={!data}
            onPress={async () => data && setScheduled(await scheduleDay(data, s.settings))} style={{ marginTop: 8 }} />
        ) : <T v="small" muted style={{ marginTop: 6 }}>{ar ? 'التنبيهات متاحة على iOS وAndroid.' : 'Alerts are delivered on iOS and Android builds (not in the web preview).'}</T>}
      </Card>

      <SectionTitle title={ar ? 'الموقع وطريقة الحساب' : 'Location & method'} />
      <View style={{ gap: 10 }}>
        <Input value={city} onChangeText={setCity} icon="map-pin" placeholder={ar ? 'المدينة' : 'City'} />
        <Input value={country} onChangeText={setCountry} icon="globe" placeholder={ar ? 'الدولة' : 'Country'} />
        <Button small title={ar ? 'تحديث الموقع' : 'Update location'} disabled={city === s.settings.city && country === s.settings.country} onPress={() => s.updateSettings({ city: city.trim(), country: country.trim() })} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          {CALC_METHODS.map((m) => <Chip key={m.id} label={m.name} active={s.settings.calcMethod === m.id} onPress={() => s.updateSettings({ calcMethod: m.id })} />)}
        </View>
      </View>
    </Screen>
  );
}
