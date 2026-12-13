import React, { ReactNode, useEffect, useState } from 'react';
import {
  Animated, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, TextProps, TextStyle, View, ViewStyle, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, LinearGradient as SvgLG, Path, Pattern, Rect, Stop } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { fonts, palette, radius, useTheme } from '../theme';
import { useT } from '../i18n';

export type IconName = React.ComponentProps<typeof Feather>['name'];

export const haptic = (k: 'light' | 'success' = 'light') => {
  if (Platform.OS === 'web') return;
  if (k === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

/* ---------- Typography ---------- */
const sizes = {
  display: { fontSize: 34, lineHeight: 40, w: 'heavy' },
  h1: { fontSize: 26, lineHeight: 32, w: 'heavy' },
  h2: { fontSize: 20, lineHeight: 26, w: 'bold' },
  h3: { fontSize: 16, lineHeight: 22, w: 'bold' },
  body: { fontSize: 15, lineHeight: 22, w: 'regular' },
  small: { fontSize: 13, lineHeight: 18, w: 'medium' },
  caption: { fontSize: 11, lineHeight: 14, w: 'semibold' },
} as const;

type TProps = TextProps & {
  v?: keyof typeof sizes;
  w?: keyof typeof fonts.en;
  c?: string;
  muted?: boolean;
  center?: boolean;
  upper?: boolean;
  style?: TextStyle | TextStyle[];
};
export function T({ v = 'body', w, c, muted, center, upper, style, ...rest }: TProps) {
  const th = useTheme();
  const { lang } = useT();
  const s = sizes[v];
  const family = fonts[lang][w ?? s.w];
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: family,
          fontSize: s.fontSize,
          lineHeight: lang === 'ar' ? s.lineHeight + 4 : s.lineHeight,
          color: c ?? (muted ? th.textMuted : th.text),
          textAlign: center ? 'center' : undefined,
          letterSpacing: upper ? 1.2 : v === 'display' || v === 'h1' ? -0.4 : 0,
          textTransform: upper && lang === 'en' ? 'uppercase' : undefined,
        },
        style as any,
      ]}
    />
  );
}

export function QuranText({ children, size = 26, style }: { children: ReactNode; size?: number; style?: TextStyle }) {
  const th = useTheme();
  return (
    <Text style={[{ fontFamily: fonts.quran, fontSize: size, lineHeight: size * 2.1, color: th.text, textAlign: 'right', writingDirection: 'rtl' }, style]}>
      {children}
    </Text>
  );
}

/* ---------- Layout ---------- */
export function Screen({ children, scroll = true, pad = true, header, contentStyle, bg }: {
  children: ReactNode; scroll?: boolean; pad?: boolean; header?: ReactNode; contentStyle?: ViewStyle; bg?: string;
}) {
  const th = useTheme();
  const { rtl } = useT();
  const insets = useSafeAreaInsets();
  const inner = (
    <View style={[{ paddingHorizontal: pad ? 20 : 0, paddingBottom: 120 }, contentStyle]}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: bg ?? th.bg, paddingTop: insets.top, direction: rtl ? 'rtl' : 'ltr' }}>
      {header}
      {scroll ? <ScrollView showsVerticalScrollIndicator={false}>{inner}</ScrollView> : <View style={{ flex: 1 }}>{inner}</View>}
    </View>
  );
}

export function Row({ children, gap = 8, style, align = 'center', justify }: { children: ReactNode; gap?: number; style?: ViewStyle; align?: ViewStyle['alignItems']; justify?: ViewStyle['justifyContent'] }) {
  return <View style={[{ flexDirection: 'row', alignItems: align, gap, justifyContent: justify }, style]}>{children}</View>;
}

export function Card({ children, style, onPress, tone = 'surface' }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; onPress?: () => void; tone?: 'surface' | 'hero' | 'soft' | 'gold' }) {
  const th = useTheme();
  const bg = tone === 'hero' ? th.hero : tone === 'soft' ? th.primarySoft : tone === 'gold' ? th.accentSoft : th.surface;
  const base: ViewStyle = {
    backgroundColor: bg, borderRadius: radius.lg, padding: 16,
    borderWidth: tone === 'surface' ? StyleSheet.hairlineWidth : 0, borderColor: th.border,
    ...(tone === 'surface' ? { shadowColor: '#7A5A20', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 } : {}),
  };
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [base, style as any, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
        {children}
      </Pressable>
    );
  return <View style={[base, style as any]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', icon, disabled, style, small }: {
  title: string; onPress?: () => void; kind?: 'primary' | 'gold' | 'ghost' | 'outline' | 'danger'; icon?: IconName; disabled?: boolean; style?: ViewStyle; small?: boolean;
}) {
  const th = useTheme();
  const bg = kind === 'primary' ? th.primary : kind === 'gold' ? palette.gold : kind === 'danger' ? th.danger : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? palette.ink : kind === 'gold' ? palette.forest : th.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={() => { haptic(); onPress?.(); }}
      style={({ pressed }) => [{
        height: small ? 40 : 52, paddingHorizontal: small ? 14 : 20, borderRadius: radius.pill, backgroundColor: bg,
        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: disabled ? 0.45 : 1,
        borderWidth: kind === 'outline' ? 1.5 : 0, borderColor: th.border, transform: [{ scale: pressed ? 0.97 : 1 }],
      }, style]}
    >
      {icon ? <Feather name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <T v={small ? 'small' : 'h3'} w="bold" c={fg}>{title}</T>
    </Pressable>
  );
}

export function IconBtn({ name, onPress, size = 20, tone = 'surface', badge }: { name: IconName; onPress?: () => void; size?: number; tone?: 'surface' | 'clear' | 'hero'; badge?: number }) {
  const th = useTheme();
  const bg = tone === 'surface' ? th.surface : tone === 'hero' ? 'rgba(61,52,39,0.12)' : 'transparent';
  const fg = tone === 'hero' ? palette.ink : th.text;
  return (
    <Pressable onPress={() => { haptic(); onPress?.(); }} hitSlop={8}
      style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1, borderWidth: tone === 'surface' ? StyleSheet.hairlineWidth : 0, borderColor: th.border })}>
      <Feather name={name} size={size} color={fg} />
      {badge ? (
        <View style={{ position: 'absolute', top: 4, right: 4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: palette.gold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
          <Text style={{ fontSize: 10, fontFamily: fonts.en.bold, color: palette.forest }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName }) {
  const th = useTheme();
  return (
    <Pressable onPress={() => { haptic(); onPress?.(); }}
      style={{ paddingHorizontal: 14, height: 36, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: active ? th.primary : th.surface, borderWidth: 1, borderColor: active ? th.primary : th.border }}>
      {icon ? <Feather name={icon} size={14} color={active ? palette.ink : th.text} /> : null}
      <T v="small" w="semibold" c={active ? palette.ink : th.text}>{label}</T>
    </Pressable>
  );
}

export function Segmented<V extends string | number>({ options, value, onChange }: { options: { label: string; value: V }[]; value: V; onChange: (v: V) => void }) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: th.surfaceAlt, borderRadius: radius.pill, padding: 4 }}>
      {options.map((o) => {
        const a = o.value === value;
        return (
          <Pressable key={String(o.value)} onPress={() => { haptic(); onChange(o.value); }}
            style={{ flex: 1, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: a ? th.surface : 'transparent' }}>
            <T v="small" w={a ? 'bold' : 'medium'} c={a ? th.text : th.textMuted}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({ value, onChange, min = 0, max = 999, step = 1, suffix }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  const th = useTheme();
  const btn = (name: IconName, d: number, dis: boolean) => (
    <Pressable disabled={dis} onPress={() => { haptic(); onChange(Math.max(min, Math.min(max, value + d))); }}
      style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: th.primarySoft, alignItems: 'center', justifyContent: 'center', opacity: dis ? 0.35 : 1 }}>
      <Feather name={name} size={16} color={palette.goldText} />
    </Pressable>
  );
  return (
    <Row gap={10}>
      {btn('minus', -step, value <= min)}
      <T v="h3" style={{ minWidth: 44, textAlign: 'center' }}>{value}{suffix ? ` ${suffix}` : ''}</T>
      {btn('plus', step, value >= max)}
    </Row>
  );
}

export function Input(props: React.ComponentProps<typeof TextInput> & { label?: string; icon?: IconName }) {
  const th = useTheme();
  const { lang } = useT();
  const { label, icon, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="small" muted>{label}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: th.surface, borderRadius: radius.md, borderWidth: 1, borderColor: th.border, paddingHorizontal: 14, minHeight: 50 }}>
        {icon ? <Feather name={icon} size={18} color={th.textMuted} /> : null}
        <TextInput
          placeholderTextColor={th.textMuted}
          {...rest}
          style={[{ flex: 1, color: th.text, fontFamily: fonts[lang].medium, fontSize: 15, paddingVertical: 12, textAlign: lang === 'ar' ? 'right' : 'left', outlineStyle: 'none' } as any, style as any]}
        />
      </View>
    </View>
  );
}

export function ToggleRow({ label, sub, value, onChange, icon }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; icon?: IconName }) {
  const th = useTheme();
  return (
    <Row gap={12} style={{ paddingVertical: 10 }}>
      {icon ? <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: th.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Feather name={icon} size={16} color={palette.goldText} /></View> : null}
      <View style={{ flex: 1 }}>
        <T v="body" w="semibold">{label}</T>
        {sub ? <T v="small" muted>{sub}</T> : null}
      </View>
      <Switch value={value} onValueChange={(v) => { haptic(); onChange(v); }} trackColor={{ true: th.primary, false: th.locked }} thumbColor="#FFFFFF" />
    </Row>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const th = useTheme();
  return (
    <Row justify="space-between" style={{ marginTop: 26, marginBottom: 12 }}>
      <T v="h2">{title}</T>
      {action ? <Pressable onPress={onAction} hitSlop={8}><T v="small" w="bold" c={palette.goldText}>{action}</T></Pressable> : null}
    </Row>
  );
}

/* ---------- Progress ---------- */
export function ProgressBar({ value, color, height = 8, track }: { value: number; color?: string; height?: number; track?: string }) {
  const th = useTheme();
  const anim = useState(() => new Animated.Value(0))[0];
  useEffect(() => { Animated.timing(anim, { toValue: Math.max(0, Math.min(1, value)), duration: 600, useNativeDriver: false }).start(); }, [value]);
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track ?? th.surfaceAlt, overflow: 'hidden' }}>
      <Animated.View style={{ height, borderRadius: height, backgroundColor: color ?? th.primary, width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

export function ProgressRing({ value, size = 64, stroke = 7, color, track, children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode }) {
  const th = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track ?? th.surfaceAlt} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color ?? th.primary} strokeWidth={stroke} fill="none"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - v)} strokeLinecap="round" />
      </Svg>
      {children}
    </View>
  );
}

/* ---------- Avatar ---------- */
export function Avatar({ name, hue = 150, size = 44, ring, uri, onPress }: { name: string; hue?: number; size?: number; ring?: 'gold' | 'muted' | null; uri?: string; onPress?: () => void }) {
  const th = useTheme();
  const initials = /[\u0600-\u06FF]/.test(name) ? name.trim().charAt(0) : name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '·';
  const ringColor = ring === 'gold' ? palette.gold : ring === 'muted' ? th.locked : 'transparent';
  const inner = size - (ring ? 6 : 0);
  const body = (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring ? 2.5 : 0, borderColor: ringColor, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: inner - (ring ? 2 : 0), height: inner - (ring ? 2 : 0), borderRadius: inner, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: `hsl(${hue}, 45%, 84%)` }}>
        {uri ? (
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          React.createElement(require('react-native').Image, { source: { uri }, style: { width: '100%', height: '100%' } })
        ) : (
          <Text style={{ color: palette.ink, fontFamily: fonts.en.bold, fontSize: size * 0.34 }}>{initials}</Text>
        )}
      </View>
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}

/* ---------- Ornaments ---------- */
/** Subtle 8-point star (Khatam) geometric tile. */
export function GeoPattern({ color = palette.gold, opacity = 0.08, size = 56 }: { color?: string; opacity?: number; size?: number }) {
  const s = size;
  const h = s / 2;
  const q = s * 0.3;
  const star = `M${h} ${h - q} L${h + q * 0.38} ${h - q * 0.38} L${h + q} ${h} L${h + q * 0.38} ${h + q * 0.38} L${h} ${h + q} L${h - q * 0.38} ${h + q * 0.38} L${h - q} ${h} L${h - q * 0.38} ${h - q * 0.38} Z`;
  const sq = `M${h - q * 0.7} ${h - q * 0.7} H${h + q * 0.7} V${h + q * 0.7} H${h - q * 0.7} Z`;
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="geo" width={s} height={s} patternUnits="userSpaceOnUse">
          <G opacity={opacity} stroke={color} strokeWidth={1} fill="none">
            <Path d={star} />
            <Path d={sq} transform={`rotate(45 ${h} ${h})`} />
            <Path d={`M0 0 L${s * 0.12} ${s * 0.12} M${s} 0 L${s - s * 0.12} ${s * 0.12} M0 ${s} L${s * 0.12} ${s - s * 0.12} M${s} ${s} L${s - s * 0.12} ${s - s * 0.12}`} />
          </G>
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#geo)" />
    </Svg>
  );
}

export function Crescent({ size = 40, color = palette.gold, star = true }: { size?: number; color?: string; star?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Path d="M24 4a16 16 0 1 0 12 26.5A13 13 0 1 1 24 4z" fill={color} />
      {star ? <Path d="M31 9l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.8-2.1-1.9 2.8-.3z" fill={color} /> : null}
    </Svg>
  );
}

export function Lantern({ size = 48, color = palette.gold, glow = true }: { size?: number; color?: string; glow?: boolean }) {
  return (
    <Svg width={size} height={size * 1.6} viewBox="0 0 40 64">
      <Defs>
        <SvgLG id="lg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FCE7B0" stopOpacity={glow ? 0.9 : 0.3} />
          <Stop offset="1" stopColor={color} stopOpacity={glow ? 0.5 : 0.2} />
        </SvgLG>
      </Defs>
      <Path d="M20 0v8" stroke={color} strokeWidth={1.5} />
      <Circle cx={20} cy={10} r={2.5} fill="none" stroke={color} strokeWidth={1.5} />
      <Path d="M12 18 L20 12 L28 18 Z" fill={color} />
      <Path d="M11 18 h18 l3 10 -3 22 h-18 l-3 -22 z" fill="url(#lg)" stroke={color} strokeWidth={1.5} />
      <Path d="M20 18 v32 M14 18 l-2 32 M26 18 l2 32" stroke={color} strokeWidth={0.8} opacity={0.6} />
      <Path d="M11 50 h18 l-3 6 h-12 z" fill={color} />
      <Path d="M20 56 v6" stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

export function Empty({ icon, title, sub, action, onAction }: { icon: IconName; title: string; sub?: string; action?: string; onAction?: () => void }) {
  const th = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, gap: 8 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: th.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={26} color={palette.goldText} />
      </View>
      <T v="h3" center>{title}</T>
      {sub ? <T v="small" muted center style={{ maxWidth: 280 }}>{sub}</T> : null}
      {action ? <Button title={action} onPress={onAction} small style={{ marginTop: 8 }} /> : null}
    </View>
  );
}

export function Header({ title, onBack, right, sub }: { title: string; onBack?: () => void; right?: ReactNode; sub?: string }) {
  const { rtl } = useT();
  return (
    <Row gap={12} style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
      {onBack ? <IconBtn name={rtl ? 'arrow-right' : 'arrow-left'} onPress={onBack} /> : null}
      <View style={{ flex: 1 }}>
        <T v="h2" numberOfLines={1}>{title}</T>
        {sub ? <T v="small" muted numberOfLines={1}>{sub}</T> : null}
      </View>
      {right}
    </Row>
  );
}

export { Feather };
