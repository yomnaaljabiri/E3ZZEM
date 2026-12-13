// Web (and type-checking) fallback: home-screen widgets exist only on iOS and Android.
import type { Widget } from 'expo-widgets';
import type { HabitsWidgetProps } from './habitsWidget.types';

export const HabitsWidget: Widget<HabitsWidgetProps> | null = null;
