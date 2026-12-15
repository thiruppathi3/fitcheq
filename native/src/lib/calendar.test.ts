import { dayInfo, emptyCal, monthDays, weekDays } from './calendar';
import { key } from './dates';
import type { CalData } from './calendar';

describe('monthDays', () => {
  test('December 2026 runs Monday 30 Nov to Sunday 3 Jan, in whole weeks', () => {
    const d = monthDays(new Date(2026, 11, 15));
    expect(key(d[0])).toBe('2026-11-30'); expect(key(d[d.length - 1])).toBe('2027-01-03');
    expect(d.length % 7).toBe(0); expect(d.length).toBe(35);
  });
  test('a month that starts on a Monday and ends on a Sunday has no extra days', () => {
    const d = monthDays(new Date(2026, 1, 10)); // February 2026: Sun 1 Feb to Sat 28 Feb
    expect(key(d[0])).toBe('2026-01-26'); expect(d.length).toBe(35);
    const f = monthDays(new Date(2027, 1, 10)); // February 2027: Mon 1 Feb to Sun 28 Feb
    expect(key(f[0])).toBe('2027-02-01'); expect(f.length).toBe(28);
  });
});
test('weekDays gives Monday to Sunday around any day', () => {
  const w = weekDays(new Date(2026, 11, 6)); // a Sunday
  expect(key(w[0])).toBe('2026-11-30'); expect(key(w[6])).toBe('2026-12-06');
});

describe('dayInfo', () => {
  const meal = (on_date: string, m: string) => ({ id: on_date + m, on_date, meal: m, items: 'x', kcal: 100, protein_g: 5 });
  const log = (on_date: string, m: string, status: 'done' | 'skipped') => ({ member_id: 'u', gym_id: 'g', on_date, meal: m, status });
  const wo = (on_date: string, status: 'assigned' | 'done' | 'skipped') => ({ id: 'w' + on_date, on_date, title: 'Legs', exercises: null, note: null, status });
  const c: CalData = {
    meals: [meal('2026-12-01', 'lunch'), meal('2026-12-02', 'lunch'), meal('2026-12-03', 'lunch')],
    logs: [log('2026-12-01', 'lunch', 'done'), log('2026-12-02', 'lunch', 'skipped')],
    wa: [wo('2026-12-01', 'done'), wo('2026-12-02', 'skipped'), wo('2026-12-04', 'assigned')],
  };
  const at = (day: number) => dayInfo(c, new Date(2026, 11, day));
  test('both dots when the workout was done and a meal was had', () => { expect(at(1)).toMatchObject({ planned: true, workoutDone: true, mealsHad: true, words: 'workout done, meals had' }); });
  test('skipped things get no dot', () => { expect(at(2)).toMatchObject({ planned: true, workoutDone: false, mealsHad: false, words: 'nothing done' }); });
  test('planned but not marked has no dots either', () => { expect(at(3)).toMatchObject({ planned: true, workoutDone: false, mealsHad: false }); expect(at(4)).toMatchObject({ planned: true, workoutDone: false }); });
  test('a day where meals were marked but no plan rows exist is not greyed out', () => {
    const logged: CalData = { meals: [], logs: [log('2026-12-01', 'lunch', 'done')], wa: [] };
    expect(dayInfo(logged, new Date(2026, 11, 1))).toMatchObject({ planned: true, mealsHad: true, workoutDone: false });
  });
  test('a day with no meals and no workout planned is greyed out', () => { expect(at(5)).toMatchObject({ planned: false, words: 'nothing planned' }); expect(dayInfo(emptyCal, new Date(2026, 11, 1)).planned).toBe(false); });
  test('only one of the two done gives one dot', () => {
    const only = dayInfo({ ...c, logs: [] }, new Date(2026, 11, 1));
    expect(only).toMatchObject({ workoutDone: true, mealsHad: false, words: 'workout done' });
  });
});
