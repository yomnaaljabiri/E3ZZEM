import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import { Avatar, Button, Chip, Input, Row, T, haptic } from '../../components/ui';
import { MomentImage } from '../../components/Scenes';
import type { Moment } from '../../types';

/** New moment: shot live with the in-app camera. There is no gallery option on purpose. */
export default function NewMoment() {
  const th = useTheme();
  const { lang, rtl } = useT();
  const ar = lang === 'ar';
  const insets = useSafeAreaInsets();
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const s = useApp();
  const cam = useRef<CameraView>(null);
  const [perm, requestPerm] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uri, setUri] = useState<string | undefined>();
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<Moment['audience']>(s.settings.privacy.momentsDefault);
  const [selected, setSelected] = useState<string[]>([]);
  const [err, setErr] = useState('');

  const shoot = async () => {
    if (!cam.current || !ready || busy) return;
    setBusy(true); setErr('');
    try {
      haptic();
      const pic = await cam.current.takePictureAsync({ quality: 0.9 });
      if (pic?.uri) setUri(pic.uri);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  const retake = () => { setUri(undefined); setReady(false); };

  const share = () => {
    s.addMoment({ uri, caption: caption.trim(), prompt, audience, audienceIds: audience === 'group' ? s.closeGroup : audience === 'selected' ? selected : [] });
    router.back();
  };

  const round = (icon: React.ComponentProps<typeof Feather>['name'], onPress: () => void, label: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,251,243,0.9)', alignItems: 'center', justifyContent: 'center' }}>
      <Feather name={icon} size={22} color={palette.ink} />
    </Pressable>
  );

  // Viewfinder: shown until a photo is taken.
  const viewfinder = () => {
    if (!perm) return <ActivityIndicator color={palette.goldText} />;
    if (!perm.granted) {
      return (
        <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
          <Feather name="camera-off" size={32} color={palette.goldText} />
          <T v="body" center>{ar ? 'اللحظات بتنصوّر مباشرة بالكاميرا، فبنحتاج إذن الكاميرا.' : 'Moments are taken live with the camera, so we need camera access.'}</T>
          {perm.canAskAgain
            ? <Button kind="gold" icon="camera" title={ar ? 'اسمح بالكاميرا' : 'Allow camera'} onPress={requestPerm} />
            : <T v="small" muted center>{ar ? 'فعّل إذن الكاميرا من إعدادات الجهاز.' : 'Turn on camera access in your device settings.'}</T>}
        </View>
      );
    }
    return (
      <>
        <CameraView ref={cam} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} facing={facing} mode="picture"
          onCameraReady={() => setReady(true)} onMountError={(e) => setErr(e.message)} />
        <View style={{ position: 'absolute', bottom: 18, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' }}>
          <View style={{ width: 48 }} />
          <Pressable onPress={shoot} disabled={!ready || busy} accessibilityRole="button" accessibilityLabel={ar ? 'التقط' : 'Take photo'}
            style={({ pressed }) => ({ width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: palette.cream, alignItems: 'center', justifyContent: 'center', opacity: ready ? 1 : 0.5, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
            <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: palette.gold, alignItems: 'center', justifyContent: 'center' }}>
              {busy ? <ActivityIndicator color={palette.ink} /> : null}
            </View>
          </Pressable>
          {round('refresh-cw', () => { setReady(false); setFacing(facing === 'back' ? 'front' : 'back'); }, ar ? 'اقلب الكاميرا' : 'Flip camera')}
        </View>
      </>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.cream, paddingTop: insets.top, direction: rtl ? 'rtl' : 'ltr' }}>
      <Row justify="space-between" style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel={ar ? 'إغلاق' : 'Close'}><Feather name="x" size={26} color={palette.ink} /></Pressable>
        <T v="h3" c={palette.ink}>{ar ? 'لحظة جديدة' : 'New moment'}</T>
        <View style={{ width: 26 }} />
      </Row>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140, gap: 16 }} keyboardShouldPersistTaps="handled" scrollEnabled={!!uri}>
        {prompt ? (
          <View style={{ backgroundColor: palette.sand, padding: 12, borderRadius: 14 }}>
            <T v="caption" upper c={palette.goldText}>{ar ? 'لحظة اليوم' : 'Daily Moment'}</T>
            <T v="h3" c={palette.ink}>{prompt}</T>
          </View>
        ) : null}
        <View style={{ aspectRatio: 0.75, borderRadius: 24, overflow: 'hidden', backgroundColor: palette.sky, alignItems: 'center', justifyContent: 'center' }}>
          {uri ? (
            <>
              <MomentImage uri={uri} />
              <View style={{ position: 'absolute', top: 12, end: 12 }}>{round('rotate-ccw', retake, ar ? 'أعد التصوير' : 'Retake')}</View>
            </>
          ) : viewfinder()}
        </View>
        {err ? <T v="small" c={th.danger}>{err}</T> : null}
        {uri ? (
          <>
            <Input value={caption} onChangeText={setCaption} placeholder={ar ? 'أضف تعليقاً…' : 'Add a caption…'} maxLength={140} />
            <T v="small" c="rgba(61,52,39,0.7)">{ar ? 'مين بيشوفها؟' : 'Who can see this?'}</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip label={ar ? 'كل الأصدقاء' : 'All friends'} icon="users" active={audience === 'all'} onPress={() => setAudience('all')} />
              <Chip label={`${ar ? 'المقربون' : 'Close friends'} (${s.closeGroup.length})`} icon="star" active={audience === 'group'} onPress={() => setAudience('group')} />
              <Chip label={ar ? 'اختيار' : 'Select'} icon="check-square" active={audience === 'selected'} onPress={() => setAudience('selected')} />
            </Row>
            {audience === 'selected' ? (
              <View style={{ gap: 10 }}>
                {s.friends.map((f) => {
                  const on = selected.includes(f.id);
                  return (
                    <Pressable key={f.id} onPress={() => setSelected(on ? selected.filter((x) => x !== f.id) : [...selected, f.id])} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Avatar name={f.name} hue={f.hue} size={36} />
                      <T v="body" c={palette.ink} style={{ flex: 1 }}>{f.name}</T>
                      <Feather name={on ? 'check-circle' : 'circle'} size={22} color={on ? palette.gold : 'rgba(61,52,39,0.4)'} />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <Row gap={8}><Feather name="clock" size={14} color="rgba(61,52,39,0.6)" /><T v="small" c="rgba(61,52,39,0.6)">{ar ? 'تنحذف نهائياً بعد ٢٤ ساعة' : 'Permanently deleted after 24 hours'}</T></Row>
          </>
        ) : null}
      </ScrollView>
      {uri ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 16 }}>
          <Button kind="gold" icon="send" title={ar ? 'شارك' : 'Share moment'} disabled={(audience === 'selected' && !selected.length) || (audience === 'group' && !s.closeGroup.length)} onPress={share} />
        </View>
      ) : null}
    </View>
  );
}
