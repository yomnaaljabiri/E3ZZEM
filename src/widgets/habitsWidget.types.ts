/** What the home-screen habits widget shows: today's habits, each tappable to check it. */
export type HabitsWidgetProps = {
  /** Ramadan day (1..30) the list belongs to; 0 outside Ramadan */
  day: number;
  title: string;
  /** text shown when there is nothing to tick */
  empty: string;
  habits: { id: string; name: string; done: boolean }[];
  /** habit ids ticked in the widget since the app last synced (read back by the app on iOS) */
  changed: string[];
};

export const HABITS_WIDGET = 'HabitsWidget';
