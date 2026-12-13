import React, { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette, radius, useTheme } from '../theme';
import { useT } from '../i18n';
import type { TaskState, TaskStatus } from '../types';
import type { TaskDef } from '../lib/tasks';
import { Button, Card, ProgressBar, Row, T, haptic } from './ui';

const KIND_ICON: Record<string, any> = { reading: 'book-open', memorization: 'layers', revision: 'repeat' };

function TaskStatusPill({ status }: { status: TaskStatus }) {
  const th = useTheme();
  const { t } = useT();
  const cfg = {
    not_started: { bg: th.surfaceAlt, fg: th.textMuted, label: t('notStarted') },
    in_progress: { bg: th.primarySoft, fg: palette.goldText, label: t('inProgress') },
    completed: { bg: th.primarySoft, fg: th.success, label: t('completed') },
  }[status];
  return (
    <View style={{ backgroundColor: cfg.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill }}>
      <T v="caption" c={cfg.fg}>{cfg.label}</T>
    </View>
  );
}

/** A Quran task of the day. It moves only through its voice session: no manual ticks or +/-. */
export function TaskRow({ task, state, locked, onOpen, xp }: {
  task: TaskDef; state: TaskState; locked: boolean; onOpen?: () => void; xp?: number;
}) {
  const th = useTheme();
  const { lang } = useT();
  const done = state.status === 'completed';
  const measurable = task.target > 1;
  const [pop] = useState(() => new Animated.Value(1));
  const prev = useRef(done);
  useEffect(() => {
    if (done && !prev.current) {
      haptic('success');
      Animated.sequence([
        Animated.spring(pop, { toValue: 1.25, useNativeDriver: false, speed: 40 }),
        Animated.spring(pop, { toValue: 1, useNativeDriver: false, speed: 20 }),
      ]).start();
    }
    prev.current = done;
  }, [done]);

  return (
    <Card style={{ gap: 12, opacity: locked ? 0.6 : 1, borderWidth: done ? 1.5 : undefined, borderColor: done ? th.success : undefined }}>
      <Row gap={12} align="flex-start">
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: done ? th.primary : th.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name={KIND_ICON[task.kind]} size={19} color={done ? palette.ink : th.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <T v="h3">{task.title}</T>
            {xp ? <T v="caption" c={palette.goldText}>+{xp} XP</T> : null}
          </Row>
          <T v="small" muted>{task.subtitle}</T>
        </View>
        {/* a check appears only once the session really finished it */}
        {done ? (
          <Animated.View accessibilityLabel={lang === 'ar' ? 'مكتمل' : 'Done'} style={{ transform: [{ scale: pop }], width: 32, height: 32, borderRadius: 16, backgroundColor: th.success, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="check" size={18} color={palette.white} />
          </Animated.View>
        ) : locked ? <Feather name="lock" size={16} color={th.textMuted} /> : null}
      </Row>

      {measurable ? (
        <View style={{ gap: 8 }}>
          <ProgressBar value={state.value / task.target} color={done ? th.success : th.primary} />
          <Row gap={8}>
            <TaskStatusPill status={state.status} />
            <T v="small" muted>{state.value}/{task.target} {task.unit}</T>
          </Row>
        </View>
      ) : (
        <Row gap={8}><TaskStatusPill status={state.status} /></Row>
      )}

      {onOpen && !locked ? (
        <Button icon="mic" kind={done ? 'outline' : 'primary'} onPress={onOpen}
          title={task.kind === 'reading'
            ? (done ? (lang === 'ar' ? 'اقرأ مرة أخرى' : 'Read again') : lang === 'ar' ? 'ابدأ جلسة القراءة بالصوت' : 'Start the voice reading session')
            : task.kind === 'revision' ? (lang === 'ar' ? 'ابدأ المراجعة' : 'Start the review')
            : (done ? (lang === 'ar' ? 'سمّع مرة أخرى' : 'Recite again') : lang === 'ar' ? 'ابدأ جلسة الحفظ' : 'Start the memorization session')} />
      ) : null}
    </Card>
  );
}
