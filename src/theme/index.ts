
// E3ZZEM identity: light and warm only (no dark surfaces, no pink).
export const palette = {
  ink: '#3D3427', // text
  forest: '#3D3427', // legacy name: text on light/gold surfaces
  emerald: '#4FA58C',
  gold: '#F5A524', // saffron: reading, primary actions
  goldText: '#9A5C0C', // saffron dark enough for text and icons on light grounds
  sage: '#6DBFA8', // memorization
  sky: '#E6F3F6',
  sand: '#F6EAD3',
  cream: '#FFFBF3',
  ivory: '#3D3427', // legacy name: text on hero surfaces (heroes are light now)
  white: '#FFFFFF',
  gray: '#6E6353',
};

export type Theme = {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  onPrimary: string;
  success: string;
  locked: string;
  hero: string;
  heroText: string;
  danger: string;
};

export const lightTheme: Theme = {
  bg: palette.cream,
  surface: palette.white,
  surfaceAlt: palette.sand,
  text: palette.ink,
  textMuted: '#6E6353',
  border: 'rgba(61,52,39,0.10)',
  primary: palette.gold,
  primarySoft: 'rgba(245,165,36,0.14)',
  accent: palette.sage,
  accentSoft: 'rgba(109,191,168,0.20)',
  onPrimary: palette.ink,
  success: '#2F7D68',
  locked: '#EFE6D3',
  hero: palette.sky,
  heroText: palette.ink,
  danger: '#B5524A',
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
export const space = (n: number) => n * 4;

export function useTheme(): Theme {
  return lightTheme;
}

const appFonts = {
  regular: 'ReadexPro_400Regular',
  medium: 'ReadexPro_500Medium',
  semibold: 'ReadexPro_600SemiBold',
  bold: 'ReadexPro_700Bold',
  heavy: 'BalooBhaijaan2_800ExtraBold', // display headings
};
export const fonts = {
  en: appFonts,
  ar: appFonts,
  quran: 'AmiriQuran_400Regular',
};
