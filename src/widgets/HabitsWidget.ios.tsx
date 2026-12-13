import { Button, HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { buttonStyle, containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { HABITS_WIDGET, type HabitsWidgetProps } from './habitsWidget.types';

// Runs inside the widget runtime (no app state, no imports at run time): everything comes from props.
// A tap returns the new props; the widget keeps them, and the app reads them back (see syncHabitsWidget).
const HabitsWidgetLayout = (props: HabitsWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const max = env.widgetFamily === 'systemLarge' ? 9 : env.widgetFamily === 'systemMedium' ? 4 : 3;
  const shown = props.habits.slice(0, max);
  const done = props.habits.filter((h) => h.done).length;
  return (
    <VStack alignment="leading" spacing={6} modifiers={[containerBackground('#FFFBF3', 'widget'), padding({ all: 2 })]}>
      <HStack spacing={6}>
        <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle('#9A5C0C')]}>{props.title}</Text>
        <Spacer />
        {props.habits.length ? <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#3D3427')]}>{`${done}/${props.habits.length}`}</Text> : null}
      </HStack>
      {shown.length ? shown.map((h) => (
        <Button key={h.id} target={h.id} modifiers={[buttonStyle('plain')]}
          onPress={() => ({
            habits: props.habits.map((x) => (x.id === h.id ? { ...x, done: !x.done } : x)),
            changed: props.changed.includes(h.id) ? props.changed : [...props.changed, h.id],
          })}>
          <HStack spacing={8}>
            <Image systemName={h.done ? 'checkmark.circle.fill' : 'circle'} color={h.done ? '#6DBFA8' : '#CDBB98'} size={20} />
            <Text modifiers={[font({ size: 14, weight: h.done ? 'regular' : 'medium' }), foregroundStyle('#3D3427')]}>{h.name}</Text>
            <Spacer />
          </HStack>
        </Button>
      )) : <Text modifiers={[font({ size: 13 }), foregroundStyle('#3D3427')]}>{props.empty}</Text>}
      <Spacer />
    </VStack>
  );
};

export const HabitsWidget = createWidget<HabitsWidgetProps>(HABITS_WIDGET, HabitsWidgetLayout, { day: 0, title: 'عاداتي', empty: 'افتح E3ZZEM لإضافة عاداتك', habits: [], changed: [] });
