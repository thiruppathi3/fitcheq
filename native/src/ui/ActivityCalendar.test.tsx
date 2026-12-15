import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DayDetail } from './ActivityCalendar';
import type { CalData } from '@/lib/calendar';

const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (c: CalData) => render(<SafeAreaProvider initialMetrics={frame}><DayDetail c={c} d={new Date(2026, 11, 1)} /></SafeAreaProvider>);
const log = (meal: string, status: 'done' | 'skipped') => ({ member_id: 'u', gym_id: 'g', on_date: '2026-12-01', meal, status });
const workout = { id: 'w', on_date: '2026-12-01', title: 'Leg day', exercises: [{ name: 'Squat', sets: '4 × 8' }], note: null, status: 'done' as const };

describe('DayDetail', () => {
  test('meals the member marked still show when the trainer’s plan rows for that day are gone', async () => {
    await wrap({ meals: [], logs: [log('breakfast', 'done'), log('dinner', 'skipped')], wa: [workout] });
    expect(screen.getByText(/Breakfast/)).toBeTruthy(); expect(screen.getByText(/Dinner/)).toBeTruthy();
    expect(screen.getAllByText('No plan details were saved for this day')).toHaveLength(2);
    expect(screen.getByText('Had')).toBeTruthy(); expect(screen.getByText('Skipped')).toBeTruthy();
    expect(screen.getByText('Leg day')).toBeTruthy();   // the workout is still there
  });
  test('a planned meal with a mark shows its items and status; one without a mark says Not marked', async () => {
    const plan = (meal: string, items: string) => ({ id: meal, on_date: '2026-12-01', meal, items, kcal: 300, protein_g: 20 });
    await wrap({ meals: [plan('lunch', 'Dal rice'), plan('snack', 'Fruit')], logs: [log('lunch', 'done')], wa: [] });
    expect(screen.getByText('Dal rice')).toBeTruthy(); expect(screen.getByText('Had')).toBeTruthy(); expect(screen.getByText('Not marked')).toBeTruthy();
  });
  test('a day with nothing on record says so', async () => {
    await wrap({ meals: [], logs: [], wa: [] });
    expect(screen.getByText('Nothing was planned for this day.')).toBeTruthy();
  });
});
