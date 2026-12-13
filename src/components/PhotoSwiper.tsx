import React, { useRef, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions, type ListViewToken as ViewToken } from 'react-native';
import { palette } from '../theme';
import type { Friend, Moment } from '../types';
import { Avatar, Row, T } from './ui';
import { MomentImage } from './Scenes';

export const agoText = (t: number, ar: boolean) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60e3));
  if (m < 60) return ar ? `منذ ${m} د` : `${m}m ago`;
  return ar ? `منذ ${Math.round(m / 60)} س` : `${Math.round(m / 60)}h ago`;
};

/** One photo as a big rounded square, caption on the photo, as in Locket-style feeds. */
export function PhotoSquare({ m, size, onPress }: { m: Moment; size: number; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={m.caption || undefined}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.12), overflow: 'hidden', backgroundColor: palette.sand }}>
      <MomentImage uri={m.uri} scene={m.scene} />
      {m.caption ? (
        <View style={{ position: 'absolute', bottom: 14, left: 14, right: 14, alignItems: 'center' }} pointerEvents="none">
          <View style={{ backgroundColor: 'rgba(61,52,39,0.55)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, maxWidth: '100%' }}>
            <T v="small" w="semibold" c={palette.white} numberOfLines={2} center>{m.caption}</T>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

type Props = {
  moments: Moment[];
  friends: Friend[];
  ar: boolean;
  onOpen: (m: Moment) => void;
  /** called once a photo has been on screen */
  onSeen?: (m: Moment) => void;
};

/** Swipe one photo at a time (horizontal), with dots. */
export function PhotoSwiper({ moments, friends, ar, onOpen, onSeen }: Props) {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 72, 360);
  const [idx, setIdx] = useState(0);
  const seen = useRef(new Set<string>());
  // FlatList needs one stable callback for its whole life
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const v = viewableItems[0];
    if (v?.index == null) return;
    setIdx(v.index);
    const m = v.item as Moment;
    if (!seen.current.has(m.id)) { seen.current.add(m.id); onSeen?.(m); }
  });

  return (
    // paging is laid out left-to-right on every platform; RTL flipping breaks snap offsets
    <View style={{ gap: 12, direction: 'ltr' }}>
      <FlatList
        data={moments}
        keyExtractor={(m) => m.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onViewableItemsChanged={onViewable}
        renderItem={({ item: m }) => {
          const f = friends.find((x) => x.id === m.authorId);
          return (
            <View style={{ width, alignItems: 'center', gap: 10 }}>
              <PhotoSquare m={m} size={size} onPress={() => onOpen(m)} />
              <Row gap={8}>
                <Avatar name={f?.name ?? ''} hue={f?.hue} size={26} />
                <T v="small" w="bold" c={palette.white}>{f?.name.split(' ')[0] ?? ''}</T>
                <T v="caption" c="rgba(255,255,255,0.75)">{agoText(m.createdAt, ar)}</T>
              </Row>
            </View>
          );
        }}
      />
      {moments.length > 1 ? (
        <Row gap={6} justify="center">
          {moments.map((m, i) => <View key={m.id} style={{ width: i === idx ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === idx ? palette.gold : 'rgba(255,255,255,0.45)' }} />)}
        </Row>
      ) : null}
    </View>
  );
}
