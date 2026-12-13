import type { DayPlan, DayProgress, Goals, TaskKind, TaskState, Lang } from '../types';
import { countVerses, rangeLabel, readingLabel } from './plan';

export type TaskDef = {
  id: string;
  kind: TaskKind;
  title: string;
  subtitle: string;
  target: number;
  unit: string;
};

export function buildTasks(
  plan: DayPlan | undefined,
  goals: Goals,
  lang: Lang,
): TaskDef[] {
  const ar = lang === 'ar';
  const out: TaskDef[] = [];
  if (!plan) return out;
  if (goals.reading.enabled && plan.readingPages > 0)
    out.push({
      id: 'reading', kind: 'reading',
      title: ar ? 'الورد اليومي' : 'Daily reading',
      subtitle: readingLabel(plan, lang), target: plan.readingPages, unit: ar ? 'صفحة' : 'pages',
    });
  if (goals.memorization.enabled && plan.memorization.length)
    out.push({
      id: 'memo', kind: 'memorization',
      title: ar ? 'الحفظ الجديد' : 'New Memorization',
      subtitle: rangeLabel(plan.memorization, lang), target: countVerses(plan.memorization), unit: ar ? 'آية' : 'verses',
    });
  if (goals.memorization.enabled && plan.revision.length)
    out.push({
      id: 'revision', kind: 'revision',
      title: ar ? 'المراجعة' : 'Revision',
      subtitle: rangeLabel(plan.revision, lang), target: countVerses(plan.revision), unit: ar ? 'آية' : 'verses',
    });
  return out;
}

export const EMPTY_TASK: TaskState = { status: 'not_started', value: 0, updatedAt: 0 };

export function statusFor(value: number, target: number) {
  if (value <= 0) return 'not_started' as const;
  if (value >= target) return 'completed' as const;
  return 'in_progress' as const;
}

export function dayCompletion(tasks: TaskDef[], prog?: DayProgress) {
  // every task of the day is part of the level
  const pool = tasks;
  if (!pool.length) return { done: 0, total: 0, ratio: 0, complete: false };
  const done = pool.filter((t) => prog?.tasks[t.id]?.status === 'completed').length;
  // fractional progress for the ring
  const ratio =
    pool.reduce((a, t) => a + Math.min(1, (prog?.tasks[t.id]?.value ?? 0) / Math.max(1, t.target)), 0) / pool.length;
  return { done, total: pool.length, ratio, complete: done === pool.length };
}
