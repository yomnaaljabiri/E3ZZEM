import React from 'react';
import { View, Image, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Ellipse, Path, Rect, G } from 'react-native-svg';
import { palette } from '../theme';
import { Crescent, Lantern } from './ui';

// Illustrated stand-ins for SAMPLE friends' photos (demo data only).
// Real moments always show the user's actual photo.
const BG: [string, string][] = [
  ['#FFF1D6', '#F7D9A0'], // iftar table, warm
  ['#E6F3F6', '#CDE9E0'], // reading corner
  ['#FFE6B0', '#BFE0EA'], // maghrib sky
  ['#E6F3F6', '#F6EAD3'], // lanterns
  ['#FFFBF3', '#F6EAD3'], // dates & water
];

function Art({ scene }: { scene: number }) {
  switch (scene) {
    case 0:
      return (
        <Svg width="100%" height="100%" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          <Rect x={0} y={190} width={200} height={110} fill="#E8C994" />
          <Ellipse cx={100} cy={200} rx={70} ry={18} fill="#EFE6D2" />
          <Ellipse cx={100} cy={196} rx={40} ry={10} fill="#C98B4A" />
          {[70, 85, 100, 115, 130].map((x, i) => <Ellipse key={i} cx={x} cy={190 - (i % 2) * 4} rx={6} ry={4} fill="#5C2E14" />)}
          <Rect x={150} y={150} width={16} height={40} rx={3} fill="rgba(255,255,255,0.35)" />
          <Rect x={150} y={165} width={16} height={25} fill="rgba(214,90,60,0.6)" />
          <Circle cx={50} cy={170} r={14} fill="#E3B05B" />
          <Circle cx={160} cy={60} r={30} fill="rgba(255,210,140,0.18)" />
        </Svg>
      );
    case 1:
      return (
        <Svg width="100%" height="100%" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          <Rect x={0} y={210} width={200} height={90} fill="#BFE0D4" />
          <Path d="M60 210 L100 170 L140 210 Z" fill="#7A4E2A" />
          <Path d="M60 210 L100 250 L140 210" stroke="#7A4E2A" strokeWidth={6} fill="none" />
          <Path d="M72 196 L100 168 L128 196 L100 186 Z" fill="#F4F0E6" />
          <Circle cx={160} cy={110} r={40} fill="rgba(214,182,117,0.25)" />
          <Rect x={155} y={120} width={10} height={90} fill="#D6B675" />
          <Path d="M140 120 h40 l-8 -22 h-24 z" fill="#D6B675" />
        </Svg>
      );
    case 2:
      return (
        <Svg width="100%" height="100%" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          <Circle cx={100} cy={200} r={36} fill="#F5A524" opacity={0.9} />
          <Path d="M0 230 h40 v-30 a14 14 0 0 1 28 0 v30 h20 v-60 l6 -10 l6 10 v60 h30 v-40 a20 20 0 0 1 40 0 v40 h30 v70 h-200 z" fill="#9CCFC0" />
        </Svg>
      );
    case 4:
      return (
        <Svg width="100%" height="100%" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          <Ellipse cx={100} cy={210} rx={64} ry={16} fill="#FFFFFF" opacity={0.85} />
          {[78, 92, 106, 120].map((x, i) => <Ellipse key={i} cx={x} cy={204} rx={9} ry={6} fill="#4A2412" />)}
          <Rect x={136} y={140} width={22} height={60} rx={4} fill="rgba(255,255,255,0.7)" />
          <Rect x={136} y={160} width={22} height={40} fill="rgba(140,200,230,0.6)" />
        </Svg>
      );
    default:
      return null;
  }
}

export function MomentImage({ uri, scene = 0, style }: { uri?: string; scene?: number; style?: ViewStyle }) {
  if (uri) return <Image source={{ uri }} style={[{ width: '100%', height: '100%' }, style as any]} resizeMode="cover" />;
  const [a, b] = BG[scene % BG.length];
  return (
    <View style={[{ width: '100%', height: '100%', overflow: 'hidden' }, style]}>
      <LinearGradient colors={[a, b]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      {scene === 3 ? (
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around', paddingTop: 20 }}>
          <Lantern size={34} /><View style={{ marginTop: 40 }}><Lantern size={28} /></View><Lantern size={38} />
          <View style={{ position: 'absolute', bottom: 40, right: 20 }}><Crescent size={50} color={palette.goldText} /></View>
        </View>
      ) : <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}><Art scene={scene} /></View>}
    </View>
  );
}
