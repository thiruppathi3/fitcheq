import { render, screen } from '@testing-library/react-native';
import { MonthGlance } from './MonthGlance';
import type { Glance } from '@/lib/calendar';

const g: Glance = { workoutsDone: 6, workoutsPlanned: 8, mealsHad: 2, mealsPlanned: 6, bestStreak: 3, daysNothingDone: 1, skipped: [{ meal: 'lunch', name: 'Lunch', count: 4 }, { meal: 'dinner', name: 'Dinner', count: 1 }] };

describe('MonthGlance', () => {
  test('shows the month’s workouts, meals, streak and missed days', async () => {
    await render(<MonthGlance g={g} title="December 2026 at a glance" />);
    expect(screen.getByText('December 2026 at a glance')).toBeTruthy();
    expect(screen.getByLabelText('Workouts done: 6/8')).toBeTruthy();
    expect(screen.getByLabelText('Meals had: 33%, 2 of 6')).toBeTruthy();
    expect(screen.getByLabelText('Best streak: 3, workouts in a row')).toBeTruthy();
    expect(screen.getByLabelText('Days missed: 1, nothing done')).toBeTruthy();
  });
  test('lists the meals skipped most, with how many times', async () => {
    await render(<MonthGlance g={g} title="December 2026 at a glance" />);
    expect(screen.getByText('Meals skipped most')).toBeTruthy();
    expect(screen.getByLabelText('Lunch skipped 4 times')).toBeTruthy();
    expect(screen.getByLabelText('Dinner skipped 1 time')).toBeTruthy();
  });
  test('says so when no meal was skipped, and shows dashes rather than 0% when nothing was planned', async () => {
    await render(<MonthGlance g={{ ...g, workoutsPlanned: 0, workoutsDone: 0, mealsPlanned: 0, mealsHad: 0, skipped: [] }} title="T" />);
    expect(screen.getByText('No meals were marked as skipped this month.')).toBeTruthy();
    expect(screen.getByLabelText('Workouts done: —')).toBeTruthy(); expect(screen.getByLabelText('Meals had: —')).toBeTruthy();
  });
  test('while the month loads it says so, not that the month has not started', async () => {
    await render(<MonthGlance g={undefined} title="December 2026 at a glance" />);
    expect(screen.getByText('Loading…')).toBeTruthy(); expect(screen.queryByText('This month has not started yet.')).toBeNull();
  });
  test('a month that cannot be loaded says so', async () => {
    await render(<MonthGlance g={undefined} failed title="December 2026 at a glance" />);
    expect(screen.getByText('Can’t load this month right now.')).toBeTruthy();
  });
  test('a month that has not started says so', async () => {
    await render(<MonthGlance g={null} title="January 2027 at a glance" />);
    expect(screen.getByText('This month has not started yet.')).toBeTruthy();
  });
});
