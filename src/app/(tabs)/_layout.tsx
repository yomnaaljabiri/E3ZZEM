import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { Tabs, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { palette, useTheme } from '../../theme';
import { T, haptic } from '../../components/ui';
import { useT } from '../../i18n';

const ICONS: Record<string, any> = { index: 'map', photos: 'camera', habits: 'check-square', profile: 'user' };

/** Journey: a dotted road of levels leading up to a crescent. */
function JourneyIcon({ color }: { color: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M7.6 19.4 C11 19.4 16.5 18.5 16.8 15.6" strokeDasharray="0.1 2.6" />
      <Path d="M15.6 11.4 C14 9.6 10.4 10.6 8.8 9.9" strokeDasharray="0.1 2.6" />
      <Circle cx={5.4} cy={19.4} r={2.2} />
      <Circle cx={17} cy={13.4} r={2.2} />
      <Path d="M10.6 1.8 A4 4 0 1 0 10.6 9.8 A5.6 5.6 0 0 1 10.6 1.8Z" fill={color} strokeWidth={1.2} />
    </Svg>
  );
}

/** Moments: two stacked snapshots, the front one with a little landscape and sun. */
function MomentsIcon({ color, bg }: { color: string; bg: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3.2} y={4.2} width={12.5} height={14} rx={2} transform="rotate(-10 9.4 11.2)" />
      <Rect x={8} y={6.5} width={13} height={15} rx={2} fill={bg} />
      <Path d="M10.5 16.6 L13.6 13.4 L15.6 15.2 L17 14 L18.6 16.6Z" fill={color} strokeWidth={1.2} />
      <Circle cx={16.8} cy={10.2} r={1.3} fill={color} stroke="none" />
    </Svg>
  );
}

/** Companions: two people side by side with a small heart between them. */
function CircleIcon({ color }: { color: string }) {
  return (
    <Svg width={24} height={22} viewBox="0 0 24 22" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={6.5} cy={5} r={3} />
      <Circle cx={17.5} cy={5} r={3} />
      <Path d="M1.5 19v-2.5a4.5 4.5 0 0 1 4.5-4.5h1" />
      <Path d="M22.5 19v-2.5a4.5 4.5 0 0 0-4.5-4.5h-1" />
      <Path d="M12 19.5l-2.6-2.6a1.6 1.6 0 0 1 2.3-2.3l.3.3.3-.3a1.6 1.6 0 0 1 2.3 2.3z" fill={color} />
    </Svg>
  );
}

function TabBar({ state }: any) {
  const th = useTheme();
  const { t, rtl } = useT();
  const insets = useSafeAreaInsets();
  const labels: Record<string, string> = { index: t('journey'), photos: t('moments'), habits: rtl ? 'العادات' : 'Habits', friends: t('friends'), profile: t('profile') };
  return (
    <View style={{ position: 'absolute', left: 14, right: 14, bottom: Math.max(insets.bottom, 12), direction: rtl ? 'rtl' : 'ltr' }}>
      <View style={{
        flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.97)', borderRadius: 28, padding: 6,
        borderWidth: StyleSheet.hairlineWidth, borderColor: th.border,
        shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12,
      }}>
        {state.routes.map((r: any, i: number) => {
          const focused = state.index === i;
          return (
            <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: focused }}
              onPress={() => { haptic(); if (!focused) router.navigate((r.name === 'index' ? '/' : `/${r.name}`) as any); }}
              // long-press the Photos tab: straight to the camera
              onLongPress={r.name === 'photos' ? () => { haptic('success'); router.push('/moment/new'); } : undefined}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 22, backgroundColor: focused ? palette.gold : 'transparent', gap: 3 }}>
              {r.name === 'friends' ? <CircleIcon color={focused ? palette.ink : th.textMuted} />
                : r.name === 'index' ? <JourneyIcon color={focused ? palette.ink : th.textMuted} />
                : r.name === 'photos' ? <MomentsIcon color={focused ? palette.ink : th.textMuted} bg={focused ? palette.gold : palette.white} />
                : <Feather name={ICONS[r.name]} size={20} color={focused ? palette.ink : th.textMuted} />}
              <T v="caption" w={focused ? 'bold' : 'medium'} c={focused ? palette.ink : th.textMuted} style={{ fontSize: 10 }}>{labels[r.name]}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="photos" />
      <Tabs.Screen name="habits" />
      <Tabs.Screen name="friends" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
