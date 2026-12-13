import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { palette } from '../theme';

/** Each badge's colors: main, dark (rim, ribbon), light (inner star, card tint). No pink. */
export const BADGE_COLORS: Record<string, { main: string; dark: string; light: string }> = {
  first_step: { main: '#6DBFA8', dark: '#3E8F78', light: '#D4EFE6' },
  seven_flame: { main: '#F5A524', dark: '#C27508', light: '#FFE7B8' },
  quran_explorer: { main: '#5FA8BF', dark: '#357A90', light: '#D6EDF3' },
  together_strong: { main: '#E2B260', dark: '#A8792B', light: '#F8E8C6' },
  ramadan_finisher: { main: '#5C7DB0', dark: '#3A5785', light: '#DCE5F3' },
};
const LOCKED = { main: '#E3D8C4', dark: '#C9BBA2', light: '#F3EDE2' };

/** Eight-pointed star (two squares), as a path around (cx, cy). */
function star(cx: number, cy: number, R: number) {
  const r = R * 0.7654; // inner corners of two overlapping squares
  const pts = Array.from({ length: 16 }, (_, k) => {
    const rad = ((k * 22.5 - 90) * Math.PI) / 180;
    const d = k % 2 ? r : R;
    return `${(cx + d * Math.cos(rad)).toFixed(2)} ${(cy + d * Math.sin(rad)).toFixed(2)}`;
  });
  return `M${pts.join(' L')}Z`;
}

/** The small illustration inside each medallion, drawn around (32, 37). */
const ART: Record<string, (c: { ink: string; a: string; b: string }) => React.ReactNode> = {
  // a sprout: the first step
  first_step: ({ ink, a }) => (
    <G stroke={ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <Path d="M32 54 V36" />
      <Path d="M32 42 C24 42 20 36 20 30 C27 30 32 34 32 42Z" fill={a} />
      <Path d="M32 38 C32 30 37 25 44 25 C44 32 40 37 32 38Z" fill={a} />
      <Path d="M24 54 H40" />
    </G>
  ),
  // a lantern with a flame: seven days lit
  seven_flame: ({ ink, a, b }) => (
    <G stroke={ink} strokeWidth={2.2} strokeLinejoin="round" fill="none">
      <Path d="M32 18 V22" strokeLinecap="round" />
      <Path d="M26 26 L32 22 L38 26Z" fill={b} />
      <Path d="M25 26 H39 L41 34 L39 50 H25 L23 34Z" fill="#FFF6E0" />
      <Path d="M32 46 C28 46 27 42 29 39 C30 41 31 41 31 39 C31 36 33 34 35 33 C34 36 37 38 36 42 C35 45 34 46 32 46Z" fill={a} />
      <Path d="M27 50 H37 L35 54 H29Z" fill={b} />
    </G>
  ),
  // an open book: Quran explorer
  quran_explorer: ({ ink, a, b }) => (
    <G stroke={ink} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" fill="none">
      <Path d="M32 30 C27 27 21 27 17 28 V44 C21 43 27 43 32 46 C37 43 43 43 47 44 V28 C43 27 37 27 32 30Z" fill="#FFF6E0" />
      <Path d="M32 30 V46" />
      <Path d="M21 33 H28 M21 37 H28 M36 33 H43 M36 37 H43" stroke={a} />
      <Path d="M22 56 L42 46 M42 56 L22 46" stroke={b} strokeWidth={2.6} />
    </G>
  ),
  // two lanterns side by side: together strong
  together_strong: ({ ink, a, b }) => (
    <G stroke={ink} strokeWidth={2} strokeLinejoin="round" fill="none">
      <Path d="M14 22 Q32 31 50 22" strokeLinecap="round" />
      <Path d="M23 26 V30 M41 26 V30" />
      <Path d="M18 31 H28 L29 37 L28 47 H18 L17 37Z" fill={a} />
      <Path d="M36 31 H46 L47 37 L46 47 H36 L35 37Z" fill={b} />
      <Path d="M20 47 H26 L25 50 H21Z M38 47 H44 L43 50 H39Z" fill={ink} />
      <Path d="M32 55 l-2.4-2.4a1.5 1.5 0 0 1 2.1-2.1l.3.3.3-.3a1.5 1.5 0 0 1 2.1 2.1z" fill={palette.goldText} stroke="none" />
    </G>
  ),
  // crescent and star: Ramadan finisher
  ramadan_finisher: ({ ink, a, b }) => (
    <G stroke={ink} strokeWidth={2.2} strokeLinejoin="round">
      <Path d="M36 22 A15 15 0 1 0 45 49 A12 12 0 1 1 36 22Z" fill={a} />
      <Path d="M44 25 l1.6 3.4 3.7.4-2.8 2.5.8 3.6-3.3-1.9-3.3 1.9.8-3.6-2.8-2.5 3.7-.4z" fill={b} strokeWidth={1.4} />
    </G>
  ),
};

/**
 * A badge is an eight-pointed star medallion with two ribbon tails: the outer star in the
 * badge's color, a lighter inner star, a cream disc with the illustration, and a soft shine.
 * Locked badges are drawn in muted sand with a lock.
 */
export function BadgeArt({ id, earned, size = 72 }: { id: string; icon?: string; earned: boolean; size?: number }) {
  const h = size * (78 / 64);
  const c = earned ? BADGE_COLORS[id] ?? BADGE_COLORS.seven_flame : LOCKED;
  const art = ART[id];
  const ink = earned ? palette.ink : '#A79B86';
  const a = earned ? palette.gold : '#E5DAC6';
  const b = earned ? palette.sage : '#D9CDB6';
  const g = `${id}-${earned ? 1 : 0}`;
  return (
    <View style={{ width: size, height: h, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden>
      <Svg width={size} height={h} viewBox="0 0 64 78">
        <Defs>
          <LinearGradient id={`rim-${g}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c.main} />
            <Stop offset="1" stopColor={c.dark} />
          </LinearGradient>
          <LinearGradient id={`in-${g}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.white} stopOpacity={0.9} />
            <Stop offset="1" stopColor={c.light} />
          </LinearGradient>
          <RadialGradient id={`glow-${g}`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0.55" stopColor={c.main} stopOpacity={0.35} />
            <Stop offset="1" stopColor={c.main} stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {/* ribbon tails */}
        <Path d="M22 50 L15 74 L21 70 L25 75 L30 54Z" fill={c.dark} />
        <Path d="M42 50 L49 74 L43 70 L39 75 L34 54Z" fill={c.dark} />
        <Path d="M22 50 L17.5 66 L27 56Z M42 50 L46.5 66 L37 56Z" fill={c.main} opacity={0.6} />

        {/* soft glow behind an earned badge */}
        {earned ? <Circle cx={32} cy={32} r={32} fill={`url(#glow-${g})`} /> : null}

        {/* outer star, inner star, disc */}
        <Path d={star(32, 32, 29)} fill={`url(#rim-${g})`} stroke={c.dark} strokeWidth={1} strokeLinejoin="round" />
        <Path d={star(32, 32, 24.5)} fill={`url(#in-${g})`} />
        <Circle cx={32} cy={32} r={17.5} fill={earned ? palette.cream : '#FBF7EF'} stroke={c.main} strokeWidth={1.6} />
        <Circle cx={32} cy={32} r={15} fill="none" stroke={c.main} strokeWidth={0.6} strokeDasharray="1.5 2" opacity={0.7} />

        {/* illustration, scaled into the disc */}
        <G opacity={earned ? 1 : 0.65} transform="translate(32 32) scale(0.6) translate(-32 -37)">
          {art ? art({ ink, a, b }) : null}
        </G>

        {/* shine */}
        {earned ? <Path d="M14 22 A21 21 0 0 1 30 9" stroke={palette.white} strokeWidth={2.4} strokeLinecap="round" fill="none" opacity={0.55} /> : null}
      </Svg>
      {!earned ? (
        <View style={{ position: 'absolute', top: size * 0.5 - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: palette.white, borderWidth: 1, borderColor: '#DCCFB5', alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="lock" size={11} color="#8A7E69" />
        </View>
      ) : null}
    </View>
  );
}
