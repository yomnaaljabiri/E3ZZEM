import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import Svg, { Path, Circle, G } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { palette, useTheme } from '../theme';
import { T, Crescent, GeoPattern, haptic } from './ui';
import type { DayState } from '../lib/stats';
import { useT } from '../i18n';
import { HIJRI_MONTHS, RAMADAN } from '../lib/hijri';

const SPACING = 104;
const BANNER = 132;
const TOP = 24;
const WAVE = [0, 0.72, 1, 0.72, 0, -0.72, -1, -0.72];
const ODD_NIGHTS = [21, 23, 25, 27, 29];

// A short line under the month's banner (Ramadan has its three ashras instead).
const MONTH_NOTE: Record<number, [string, string]> = {
  1: ['A new Hijri year · Ashura on the 10th', 'سنة هجرية جديدة · عاشوراء يوم ١٠'],
  7: ['One of the sacred months', 'من الأشهر الحرم'],
  8: ["Sha'ban · getting ready for Ramadan", 'شعبان · استعداد لرمضان'],
  10: ['Six days of Shawwal', 'ست من شوال'],
  11: ['One of the sacred months', 'من الأشهر الحرم'],
  12: ['The first ten days · Arafah on the 9th', 'العشر الأوائل · عرفة يوم ٩'],
};

type Props = {
  days: { day: number; state: DayState; ratio: number; parts: Part[]; extra?: number }[];
  today: number;
  /** the Hijri month on the map */
  month: { year: number; month: number };
  onPressDay: (day: number) => void;
  onTodayY?: (y: number) => void;
};

const useNative = Platform.OS !== 'web';

function Pulse({ size, color }: { size: number; color: string }) {
  const a = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: useNative }));
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color,
      opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
      transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }],
    }} />
  );
}

function Bob({ children }: { children: React.ReactNode }) {
  const a = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
      Animated.timing(a, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: useNative }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return <Animated.View style={{ transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] }}>{children}</Animated.View>;
}

const PART_FILL: Record<string, string> = { reading: palette.gold, memorization: palette.sage, revision: '#9FD6C6' };
const DONE_FILL = palette.sage; // completed level: the theme's sage green
const BASE_FILL = '#FFF8EA';
const BASE_EDGE = '#CDBB98';

type Part = { kind: string; done: boolean; ratio?: number };

/** SVG arc path on a circle, angles in degrees: 0 = top, clockwise. */
function arc(c: number, r: number, a0: number, a1: number) {
  const pt = (a: number) => { const t = ((a - 90) * Math.PI) / 180; return `${c + r * Math.cos(t)} ${c + r * Math.sin(t)}`; };
  return `M${pt(a0)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(a1)}`;
}

/**
 * A day as a plain circle.
 *  - complete: filled sage green, no ring
 *  - otherwise: the usual cream circle with a ring split in two halves, right half for the daily
 *    reading and left half for memorization, each filling with that goal's progress
 *    (one goal → the whole ring is its own)
 */
function Node({ day, state, size, onPress, milestone, parts, oddNight, extra = 0 }: { day: number; state: DayState; ratio: number; size: number; onPress: () => void; milestone: boolean; parts: Part[]; oddNight: boolean; extra?: number }) {
  const { lang } = useT();
  const ar = lang === 'ar';
  const [pressed, setPressed] = useState(false);
  const locked = state === 'locked';
  const complete = state === 'complete';
  const n = Math.max(1, Math.min(2, parts.length));
  const stroke = Math.max(5, Math.round(size * 0.09));
  const r = size / 2 - stroke / 2;
  const c = size / 2;
  const gap = n > 1 ? 6 : 0; // small break between the halves
  const fill = complete ? DONE_FILL : state === 'rest' || state === 'frozen' ? palette.sky : locked ? '#F1E9DA' : BASE_FILL;
  const label = `${ar ? 'اليوم' : 'Day'} ${day}: ${parts.map((p) => `${p.kind === 'reading' ? (ar ? 'الورد' : 'reading') : (ar ? 'الحفظ' : 'memorization')} ${p.done ? (ar ? 'مكتمل' : 'done') : `${Math.round((p.ratio ?? 0) * 100)}%`}`).join('، ')}${locked ? (ar ? '، مقفل' : ', locked') : ''}${extra ? (ar ? `، زِدت ${extra}` : `, ${extra} extra`) : ''}`;
  return (
    <Pressable
      onPress={() => { haptic(); onPress(); }}
      onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.95 : 1 }] }}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={`Day ${day}, ${state}`}
    >
      {state === 'today' ? <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><Pulse size={size} color={palette.sage} /></View> : null}
      <Svg width={size} height={size}>
        {complete ? (
          <Circle cx={c} cy={c} r={size / 2 - 1} fill={fill} />
        ) : (
          <>
            <Circle cx={c} cy={c} r={r - stroke / 2} fill={fill} />
            {parts.slice(0, n).map((p, i) => {
              // half i: i = 0 → right half (0°..180°), i = 1 → left half (180°..360°)
              const span = 360 / n;
              const a0 = i * span + gap / 2;
              const a1 = (i + 1) * span - gap / 2;
              const prog = locked ? 0 : Math.max(0, Math.min(1, p.done ? 1 : p.ratio ?? 0));
              const color = PART_FILL[p.kind] ?? palette.gold;
              return (
                <G key={i}>
                  <Path d={n === 1 ? arc(c, r, 0, 359.99) : arc(c, r, a0, a1)} stroke={locked ? '#E4D9C4' : BASE_EDGE} strokeOpacity={0.45} strokeWidth={stroke} fill="none" strokeLinecap="round" />
                  {prog > 0 ? (
                    // right half grows down from the top; left half grows down from the top too (mirrored)
                    <Path d={n === 1 ? arc(c, r, 0, Math.min(359.99, 360 * prog)) : i === 0 ? arc(c, r, a0, a0 + (a1 - a0) * prog) : arc(c, r, a1 - (a1 - a0) * prog, a1)}
                      stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" />
                  ) : null}
                </G>
              );
            })}
          </>
        )}
      </Svg>
      <View pointerEvents="none" style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }}>
        {state === 'rest' ? <Feather name="moon" size={16} color="#4E6E78" />
          : state === 'frozen' ? <Feather name="cloud-snow" size={16} color="#3F6470" />
          : complete ? <T v={milestone ? 'h3' : 'small'} w="heavy" c={palette.ink}>{day}</T>
          : <T v={milestone ? 'h3' : 'small'} w="heavy" c={locked ? '#9A8E78' : palette.ink}>{day}</T>}
      </View>
      {/* the night's lantern: done more than the plan */}
      {extra > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: -6, right: -6, minWidth: 24, height: 24, paddingHorizontal: 5, borderRadius: 12, backgroundColor: palette.gold, borderWidth: 2, borderColor: palette.white, alignItems: 'center', justifyContent: 'center' }}>
          <T v="caption" w="heavy" c={palette.ink} style={{ fontSize: 10 }}>+{extra}</T>
        </View>
      ) : null}
      {locked ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: palette.white, borderWidth: 1, borderColor: '#DCCFB5', alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="lock" size={10} color="#8A7E69" />
        </View>
      ) : null}
      {(oddNight && ODD_NIGHTS.includes(day)) || milestone ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: -4, left: -4 }}>
          <Feather name="star" size={13} color={palette.gold} />
        </View>
      ) : null}
    </Pressable>
  );
}

export function Roadmap({ days, today, month, onPressDay, onTodayY }: Props) {
  const th = useTheme();
  const { t, rtl, lang } = useT();
  const ar = lang === 'ar';
  const ramadan = month.month === RAMADAN;
  const count = days.length; // nodes on the map
  const len = days[count - 1]?.day ?? count; // the month's length (the map may start after day 1)
  const milestones = [7, 14, 21, len];
  // Ramadan: a banner per ashra; any other month: one banner with its name
  const [w, setW] = useState(360);
  const amp = Math.min(w * 0.27, 110);
  const cx = w / 2;

  const layout = useMemo(() => {
    const pts: { x: number; y: number; day: number; size: number; banner?: number }[] = [];
    let y = TOP;
    days.forEach((d, i) => {
      let banner: number | undefined;
      // the map may start after day 1 (the day the user joined): the first node always gets a banner
      if (i === 0 || (ramadan && (d.day === 11 || d.day === 21))) { banner = y; y += BANNER; }
      const size = milestones.includes(d.day) ? 80 : 68;
      const off = WAVE[i % WAVE.length] * amp * (rtl ? -1 : 1);
      pts.push({ x: cx + off, y: y + 40, day: d.day, size, banner });
      y += SPACING;
    });
    return { pts, height: y + 40 };
  }, [days.length, w, rtl, ramadan]);

  // index of a day on the map (the map may start after day 1)
  const idxOf = (day: number) => Math.max(0, Math.min(count - 1, day - (days[0]?.day ?? 1)));
  useEffect(() => {
    const p = layout.pts[idxOf(today)];
    if (p && onTodayY) onTodayY(p.y);
  }, [layout, today]);

  const path = (from: number, to: number) => {
    const ps = layout.pts.slice(from, to + 1);
    if (ps.length < 2) return '';
    let d = `M${ps[0].x} ${ps[0].y}`;
    for (let i = 1; i < ps.length; i++) {
      const a = ps[i - 1], b = ps[i];
      const my = (a.y + b.y) / 2;
      d += ` C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
    }
    return d;
  };
  const reached = today >= (days[0]?.day ?? 1) ? idxOf(today) : 0;

  const name = HIJRI_MONTHS[ar ? 'ar' : 'en'][month.month - 1];
  const note = MONTH_NOTE[month.month];
  const banners = ramadan ? [
    { title: t('ashra1'), sub: t('ashraSub1'), icon: 'heart' as const },
    { title: t('ashra2'), sub: t('ashraSub2'), icon: 'feather' as const },
    { title: t('ashra3'), sub: ar ? `الأيام ٢١–${len} · العتق من النار` : `Days 21–${len} · Itq min an-Nar`, icon: 'sun' as const },
  ] : [{ title: `${name} ${month.year}`, sub: note ? note[ar ? 1 : 0] : (ar ? `${len} يوم` : `${len} days`), icon: 'moon' as const }];
  const next = HIJRI_MONTHS[ar ? 'ar' : 'en'][month.month % 12];
  const finish = ramadan ? (ar ? 'عيد الفطر' : 'Eid al-Fitr') : month.month === 12 ? (ar ? `سنة جديدة · ${next}` : `New year · ${next}`) : (ar ? `بعده: ${next}` : `Next: ${next}`);

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: layout.height, width: '100%' }}>
      <Svg width={w} height={layout.height} style={{ position: 'absolute' }}>
        <Path d={path(0, count - 1)} stroke={th.locked} strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray="2 16" />
        {reached > 0 ? <Path d={path(0, reached)} stroke="#F7C873" strokeWidth={10} fill="none" strokeLinecap="round" opacity={0.9} /> : null}
      </Svg>

      {/* Decorations on the opposite side of the wave */}
      {layout.pts.map((p, i) => {
        const wv = WAVE[i % WAVE.length] * (rtl ? -1 : 1);
        if (Math.abs(wv) !== 1 || i % 16 === 0) return null;
        const left = wv > 0;
        const lit = days[i].day <= today;
        return (
          <View key={`deco${i}`} pointerEvents="none" style={{ position: 'absolute', top: p.y - 60, [left ? 'left' : 'right']: 18, opacity: lit ? 0.95 : 0.35 } as any}>
            <Crescent size={i % 3 === 0 ? 38 : 26} color={lit ? palette.gold : '#D8C9AC'} star={i % 3 === 0} />
          </View>
        );
      })}

      {/* Month banner (Ramadan: one per ashra) */}
      {layout.pts.filter((p) => p.banner !== undefined).map((p) => {
        // Ramadan: the ashra the day belongs to; other months: the one month banner
        const a = ramadan ? banners[p.day <= 10 ? 0 : p.day <= 20 ? 1 : 2] : banners[0];
        const active = today >= p.day;
        return (
          <View key={`b${p.day}`} style={{ position: 'absolute', top: p.banner! + 8, left: 0, right: 0, height: BANNER - 28, borderRadius: 22, overflow: 'hidden', backgroundColor: active ? palette.sky : th.surfaceAlt, padding: 18, justifyContent: 'center' }}>
            {active ? <GeoPattern opacity={0.12} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: active ? palette.white : th.locked, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name={a.icon} size={22} color={active ? palette.goldText : th.textMuted} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="caption" upper c={active ? palette.goldText : th.textMuted}>{a.sub}</T>
                <T v="h2" c={active ? palette.ink : th.textMuted}>{a.title}</T>
              </View>
              {!active ? <Feather name="lock" size={18} color={th.textMuted} /> : null}
            </View>
          </View>
        );
      })}

      {/* Nodes */}
      {layout.pts.map((p, i) => {
        const d = days[i];
        return (
          <View key={d.day} style={{ position: 'absolute', left: p.x - p.size / 2, top: p.y - p.size / 2, alignItems: 'center' }}>
            {d.state === 'today' ? (
              <View pointerEvents="none" style={{ position: 'absolute', top: p.size / 2 - 18, width: 96, alignItems: p.x > cx ? 'flex-end' : 'flex-start', ...(p.x > cx ? { right: p.size + 14 } : { left: p.size + 14 }) }}>
                <Bob>
                  <View style={{ backgroundColor: th.surface, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, borderWidth: 1.5, borderColor: palette.sage, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8 }}>
                    <T v="caption" w="bold" c={palette.ink} upper>{t('today')}</T>
                  </View>
                </Bob>
              </View>
            ) : null}
            <Node day={d.day} state={d.state} ratio={d.ratio} parts={d.parts} extra={d.extra} size={p.size} milestone={milestones.includes(d.day)} oddNight={ramadan} onPress={() => onPressDay(d.day)} />
          </View>
        );
      })}

      {/* Finish */}
      <View style={{ position: 'absolute', top: layout.height - 40, left: 0, right: 0, alignItems: 'center' }}>
        <T v="caption" upper muted>{finish}</T>
      </View>
    </View>
  );
}
