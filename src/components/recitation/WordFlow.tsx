import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { fonts, palette, useTheme } from '../../theme';
import { toArabicDigits } from '../../i18n';
import type { WordState } from '../../lib/recitation/align';
import { BASMALAH, hasBasmalahBefore } from '../../lib/quranText';
import { SURAHS } from '../../data/surahs';

export type FlowAyah = { key: string; surah: number; ayah: number; words: string[]; offset: number };

/** Mushaf-style surah opening: a framed surah name, then the basmalah line where the Mushaf has one. */
export function SurahBanner({ surah, size = 26 }: { surah: number; size?: number }) {
  const info = SURAHS[surah - 1];
  return (
    <View style={{ width: '100%', alignItems: 'center', marginTop: 14, marginBottom: 6, gap: 6 }} accessibilityRole="header" accessibilityLabel={`سورة ${info.ar}`}>
      <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, height: 1.5, backgroundColor: palette.gold, opacity: 0.6 }} />
        <View style={{ borderWidth: 1.5, borderColor: palette.gold, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 4, backgroundColor: palette.sand }}>
          <Text style={{ fontFamily: fonts.quran, fontSize: size * 0.85, lineHeight: size * 1.7, color: palette.goldText, textAlign: 'center' }}>سُورَةُ {info.ar}</Text>
        </View>
        <View style={{ flex: 1, height: 1.5, backgroundColor: palette.gold, opacity: 0.6 }} />
      </View>
      {hasBasmalahBefore(surah, 1) ? <Text style={{ fontFamily: fonts.quran, fontSize: size * 0.9, lineHeight: size * 1.8, color: palette.ink, textAlign: 'center' }}>{BASMALAH}</Text> : null}
    </View>
  );
}

type Props = {
  ayahs: FlowAyah[];
  states: WordState[];
  cursor: number;
  mode: 'reading' | 'memorization';
  hidden?: boolean[]; // memorization: which words are concealed
  firstLetters?: boolean; // stage 4 cue
  hinted?: Set<number>; // first letter shown on demand
  onPressWord?: (index: number) => void;
  /** each word's top edge inside the flow, so a screen can keep the current word in view */
  onWordLayout?: (index: number, y: number) => void;
  size?: number;
};

const COLORS = {
  correct: '#2F7D68',
  wrongBg: 'rgba(181,82,74,0.12)',
  wrong: '#A8443C',
  skippedBg: '#FBE7CC',
  uncertain: '#9A5C0C',
};

// The first written letter of a word (diacritics and small marks skipped), for hints.
const firstLetter = (w: string) => (w.match(/[ء-يٱ]/)?.[0] ?? w[0]) as string;

/** The passage, one tappable word at a time, coloured by recitation status. */
export function WordFlow({ ayahs, states, cursor, mode, hidden, firstLetters, hinted, onPressWord, onWordLayout, size = 26 }: Props) {
  const th = useTheme();
  const lh = size * 1.9;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', direction: 'rtl', columnGap: 6, rowGap: 4, alignItems: 'center' }} accessibilityLanguage="ar">
      {ayahs.map((a) => (
        <React.Fragment key={a.key}>
          {a.ayah === 1 ? <SurahBanner surah={a.surah} size={size} /> : null}
          {a.words.map((w, k) => {
            const i = a.offset + k;
            const st = states[i];
            const isCur = i === cursor && st?.status !== 'correct' && st?.status !== 'revealed';
            const status = st?.status ?? 'pending';
            const concealed = mode === 'memorization' && hidden?.[i] && status !== 'correct' && status !== 'revealed';
            if (concealed) {
              const showLetter = firstLetters || hinted?.has(i);
              return (
                <Pressable key={i} onPress={() => onPressWord?.(i)} accessibilityRole="button"
                  accessibilityLabel={isCur ? 'الكلمة الحالية، مخفية' : 'كلمة مخفية'}
                  style={{
                    minWidth: Math.max(34, Math.min(120, w.length * 7)), height: lh * 0.82, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: status === 'wrong' ? COLORS.wrongBg : isCur ? th.primarySoft : th.surfaceAlt,
                    borderWidth: isCur || status === 'wrong' || status === 'uncertain' ? 2 : 1,
                    borderStyle: status === 'uncertain' ? 'dashed' : 'solid',
                    borderColor: status === 'wrong' ? COLORS.wrong : isCur ? palette.gold : status === 'uncertain' ? COLORS.uncertain : th.border,
                  }}>
                  {showLetter ? <Text style={{ fontFamily: fonts.quran, fontSize: size * 0.8, color: th.textMuted }}>{firstLetter(w)}…</Text> : null}
                </Pressable>
              );
            }
            const color = status === 'correct' ? COLORS.correct : status === 'wrong' ? COLORS.wrong : status === 'revealed' ? palette.goldText : status === 'skipped' ? th.textMuted : th.text;
            return (
              <Pressable key={i} onPress={() => onPressWord?.(i)} accessibilityRole="button"
                onLayout={onWordLayout ? (e) => onWordLayout(i, e.nativeEvent.layout.y) : undefined}
                accessibilityLabel={`${w} ${status === 'correct' ? 'صحيحة' : status === 'wrong' ? 'خطأ' : status === 'skipped' ? 'متجاوزة' : status === 'uncertain' ? 'غير مؤكدة' : ''}`}
                style={{
                  borderRadius: 8, paddingHorizontal: 3,
                  backgroundColor: status === 'wrong' ? COLORS.wrongBg : status === 'skipped' ? COLORS.skippedBg : isCur ? th.primarySoft : 'transparent',
                  borderBottomWidth: isCur ? 3 : status === 'uncertain' ? 2 : 0,
                  borderStyle: status === 'uncertain' ? 'dashed' : 'solid',
                  borderBottomColor: isCur ? palette.gold : COLORS.uncertain,
                }}>
                <Text style={{ fontFamily: fonts.quran, fontSize: size, lineHeight: lh, color, opacity: status === 'pending' && !isCur && mode === 'reading' ? 0.8 : 1 }}>{w}</Text>
              </Pressable>
            );
          })}
          <Text style={{ fontFamily: fonts.quran, fontSize: size * 0.85, lineHeight: lh, color: palette.goldText }}>﴿{toArabicDigits(a.ayah)}﴾</Text>
        </React.Fragment>
      ))}
    </View>
  );
}
