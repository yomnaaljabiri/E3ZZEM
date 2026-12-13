import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { useApp } from '../store/useApp';
import { Avatar } from './ui';

export function AvatarStack({ ids, size = 30 }: { ids: string[]; size?: number }) {
  const s = useApp();
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row' }}>
      {ids.slice(0, 5).map((id, i) => {
        const f = s.friends.find((x) => x.id === id);
        return (
          <View key={id} style={{ marginLeft: i ? -10 : 0, borderWidth: 2, borderColor: th.surface, borderRadius: size }}>
            <Avatar size={size} name={id === 'me' ? s.profile.name : f?.name ?? '?'} hue={f?.hue ?? 150} uri={id === 'me' ? s.profile.photo : undefined} />
          </View>
        );
      })}
    </View>
  );
}

