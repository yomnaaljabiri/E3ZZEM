import React, { useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions, type ListViewToken as ViewToken } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { palette } from '../../theme';
import { useT } from '../../i18n';
import { useApp } from '../../store/useApp';
import type { Moment } from '../../types';
import { Avatar, Row, T, haptic } from '../../components/ui';
import { PhotoSquare, agoText } from '../../components/PhotoSwiper';

const EMOJIS = ['🤲', '💚', '✨', '🌙', '😊'];

/**
 * Photo viewer: one photo per screen, swipe up/down for the next one (Locket-style).
 * The list is the one the user came from: the grid filter (`who`) or the home tray (`list`).
 */
export default function MomentViewer() {
  const { lang } = useT();
  const ar = lang === 'ar';
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const params = useLocalSearchParams<{ id: string; who?: string; list?: string }>();
  const s = useApp();

  // snapshot of ids when the viewer opens, so marking photos seen doesn't reshuffle the pages
  const [ids] = useState<string[]>(() => {
    if (params.list) return params.list.split(',').filter(Boolean);
    const who = params.who ?? 'all';
    return s.moments
      .filter((m) => m.expiresAt > Date.now() && (m.authorId === 'me' || s.friends.some((f) => f.id === m.authorId)))
      .filter((m) => who === 'all' || m.authorId === who)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((m) => m.id);
  });
  const list = ids.map((id) => s.moments.find((m) => m.id === id)).filter((m): m is Moment => !!m && m.expiresAt > Date.now());
  const start = Math.max(0, list.findIndex((m) => m.id === params.id));
  const [idx, setIdx] = useState(start);
  const [pageH, setPageH] = useState(0);

  // FlatList needs one stable callback for its whole life
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const v = viewableItems[0];
    if (v?.index == null) return;
    setIdx(v.index);
    const m = v.item as Moment;
    if (!m.viewed && m.authorId !== 'me') useApp.getState().viewMoment(m.id);
  });

  if (!list.length) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.sand, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Feather name="clock" size={30} color={palette.goldText} />
        <T v="h3" c={palette.ink}>{ar ? 'انتهت صلاحية هذه اللحظة' : 'This moment has expired'}</T>
        <Pressable onPress={() => router.back()}><T v="small" c={palette.goldText}>{ar ? 'رجوع' : 'Go back'}</T></Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.sand }} onLayout={(e) => setPageH(e.nativeEvent.layout.height || winH)}>
      {pageH ? (
        <FlatList
          data={list}
          keyExtractor={(m) => m.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({ length: pageH, offset: pageH * i, index: i })}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onViewableItemsChanged={onViewable}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item, index }) => <Page m={item} height={pageH} top={insets.top} bottom={insets.bottom} ar={ar} hasNext={index < list.length - 1} />}
        />
      ) : null}
      {/* fixed on top: position and close */}
      <Row style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16 }} justify="space-between">
        <View style={{ backgroundColor: 'rgba(255,255,251,0.85)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <T v="caption" c={palette.ink}>{idx + 1} / {list.length}</T>
        </View>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={ar ? 'إغلاق' : 'Close'}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,251,0.85)', alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="x" size={22} color={palette.ink} />
        </Pressable>
      </Row>
    </View>
  );
}

function Page({ m, height, top, bottom, ar, hasNext }: { m: Moment; height: number; top: number; bottom: number; ar: boolean; hasNext: boolean }) {
  const s = useApp();
  const { width } = useWindowDimensions();
  // photos take reactions only (no replies)
  const [sent, setSent] = useState('');
  const mine = m.authorId === 'me';
  const f = s.friends.find((x) => x.id === m.authorId);
  const name = mine ? s.profile.name : f?.name ?? '';
  const myReaction = m.reactions.find((r) => r.by === 'me')?.emoji;
  const size = Math.min(width - 32, height - top - bottom - 260, 520);

  return (
    <View style={{ height, paddingTop: top + 60, paddingBottom: bottom + 16, paddingHorizontal: 16, alignItems: 'center', gap: 14 }}>
      <Row gap={10} style={{ alignSelf: 'stretch' }}>
        <Avatar name={name} hue={f?.hue} uri={mine ? s.profile.photo : undefined} size={36} />
        <View style={{ flex: 1 }}>
          <T v="small" w="bold" c={palette.ink}>{mine ? (ar ? 'لحظتك' : 'Your moment') : name}</T>
          <T v="caption" c="rgba(61,52,39,0.72)">{agoText(m.createdAt, ar)} · {m.audience === 'all' ? (ar ? 'كل الأصدقاء' : 'All friends') : m.audience === 'group' ? (ar ? 'المقربون' : 'Close friends') : (ar ? 'مختارون' : 'Selected')}</T>
        </View>
        {mine ? <Pressable onPress={() => { s.deleteMoment(m.id); router.back(); }} hitSlop={10} accessibilityLabel={ar ? 'حذف' : 'Delete'}><Feather name="trash-2" size={22} color={palette.ink} /></Pressable> : null}
      </Row>

      <PhotoSquare m={m} size={Math.max(200, size)} />
      {m.prompt ? <View style={{ backgroundColor: 'rgba(214,182,117,0.9)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}><T v="caption" c={palette.ink}>{m.prompt}</T></View> : null}

      <View style={{ alignSelf: 'stretch', gap: 10 }}>
        {mine ? (
          <View style={{ gap: 6 }}>
            <T v="small" c="rgba(61,52,39,0.72)">{m.reactions.length ? `${m.reactions.length} ${ar ? 'تفاعلات' : 'reactions'} ${m.reactions.map((r) => r.emoji).join(' ')}` : (ar ? 'لسا ما في تفاعلات' : 'No reactions yet')}</T>
          </View>
        ) : (
          <>
            <Row gap={10} justify="center">
              {EMOJIS.map((e) => (
                <Pressable key={e} onPress={() => { haptic(); s.reactMoment(m.id, e); setSent(e); }}
                  style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: myReaction === e ? 'rgba(214,182,117,0.5)' : 'rgba(61,52,39,0.06)' }}>
                  <T v="h2">{e}</T>
                </Pressable>
              ))}
            </Row>
            {sent ? <T v="caption" c={palette.goldText} center>{ar ? `تفاعلت بـ ${sent}` : `Reacted ${sent}`} ✓</T> : null}
          </>
        )}
        {hasNext ? (
          <Row gap={4} justify="center" style={{ opacity: 0.6 }}>
            <Feather name="chevrons-up" size={16} color={palette.ink} />
            <T v="caption" c={palette.ink}>{ar ? 'اسحب للأعلى للصورة التالية' : 'Swipe up for the next photo'}</T>
          </Row>
        ) : null}
      </View>
    </View>
  );
}
