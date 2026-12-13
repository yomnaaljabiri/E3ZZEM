import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { SURAHS } from '../data/surahs';
import { useTheme, palette } from '../theme';
import { useT } from '../i18n';
import { Button, Chip, Input, Row, T } from './ui';

export function SurahPicker({ value, onChange, label }: { value: number[]; onChange: (v: number[]) => void; label: string }) {
  const th = useTheme();
  const { lang, rtl } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const insets = useSafeAreaInsets();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? SURAHS.filter((x) => x.en.toLowerCase().includes(s) || x.ar.includes(q.trim()) || String(x.n) === s) : SURAHS;
  }, [q]);
  const toggle = (n: number) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n]);

  return (
    <View style={{ gap: 8 }}>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {value.map((n) => <Chip key={n} label={lang === 'ar' ? SURAHS[n - 1].ar : SURAHS[n - 1].en} active icon="x" onPress={() => toggle(n)} />)}
        <Chip label={label} icon="plus" onPress={() => setOpen(true)} />
      </Row>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top + 8, direction: rtl ? 'rtl' : 'ltr' }}>
          <View style={{ paddingHorizontal: 20, gap: 12 }}>
            <Row justify="space-between">
              <T v="h2">{label}</T>
              <T v="small" muted>{value.length} selected</T>
            </Row>
            <Input placeholder="Search Surah" value={q} onChangeText={setQ} icon="search" />
          </View>
          <FlatList
            data={list}
            keyExtractor={(s) => String(s.n)}
            contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
            renderItem={({ item }) => {
              const sel = value.includes(item.n);
              return (
                <Pressable onPress={() => toggle(item.n)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: th.border }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: th.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                    <T v="small" w="bold" c={palette.goldText}>{item.n}</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T v="body" w="semibold">{item.en}</T>
                    <T v="small" muted>{item.verses} verses</T>
                  </View>
                  <T v="h3" style={{ fontFamily: 'AmiriQuran_400Regular' }}>{item.ar}</T>
                  <Feather name={sel ? 'check-circle' : 'circle'} size={22} color={sel ? th.primary : th.textMuted} />
                </Pressable>
              );
            }}
          />
          <View style={{ position: 'absolute', left: 20, right: 20, bottom: insets.bottom + 16 }}>
            <Button title="Done" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
