import { Button, Column, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxWidth, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';
import { HABITS_WIDGET, type HabitsWidgetProps } from './habitsWidget.types';

// Android widget (Glance). `target` names the tapped habit; the app hears the tap (see syncHabitsWidget).
// `target` is read by the widget renderer but is not in Expo UI's Button types, hence the cast.
const WidgetButton = Button as unknown as (p: { target: string; onClick: () => unknown; modifiers?: unknown[]; children: React.ReactNode }) => React.JSX.Element;

const HabitsWidgetLayout = (props: HabitsWidgetProps) => {
  'widget';
  const done = props.habits.filter((h) => h.done).length;
  return (
    <Column modifiers={[background('#FFFBF3'), paddingAll(12), fillMaxWidth()]}>
      <Text color="#9A5C0C">{props.habits.length ? `${props.title} · ${done}/${props.habits.length}` : props.title}</Text>
      {props.habits.length ? props.habits.slice(0, 6).map((h) => (
        <WidgetButton key={h.id} target={h.id} modifiers={[fillMaxWidth()]}
          onClick={() => ({
            habits: props.habits.map((x) => (x.id === h.id ? { ...x, done: !x.done } : x)),
            changed: props.changed.includes(h.id) ? props.changed : [...props.changed, h.id],
          })}>
          <Text color="#3D3427">{`${h.done ? '✓' : '○'}  ${h.name}`}</Text>
        </WidgetButton>
      )) : <Text color="#3D3427">{props.empty}</Text>}
    </Column>
  );
};

export const HabitsWidget = createWidget<HabitsWidgetProps>(HABITS_WIDGET, HabitsWidgetLayout as any, { day: 0, title: 'عاداتي', empty: 'افتح E3ZZEM لإضافة عاداتك', habits: [], changed: [] });
