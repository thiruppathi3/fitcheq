// The member app's data rules, run against the sample-data client with the clock fixed to Sunday 6 December 2026.
import { addDays, key, today } from '@/lib/dates';
import { createMockClient } from '@/lib/mockClient';
import { setClient } from '@/lib/supabase';
import { loadMe } from '@/auth/auth';
import { adherence, coachOf, loadMemberData, logOf, markWorkout, mealTally, mealsFor, monthPeriod, period, saveGoal, saveWeight, setMeal, weekPeriod } from './member';
import type { MemberData } from './types';

const NOW = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
let S: MemberData;
beforeEach(async () => {
  jest.useFakeTimers(NOW);
  setClient(createMockClient('member'));
  S = await loadMemberData((await loadMe())!);
});
afterEach(() => { jest.useRealTimers(); setClient(null); });

test('the loader brings back everything the member screens use', () => {
  expect(S.m.profile_id).toBe(S.me.user.id);
  expect(S.trainers.map((t) => t.full_name).sort()).toEqual(['Karthik Selvam', 'Priya Raman', 'Prozone Owner']);
  expect(S.meals.length).toBeGreaterThan(50); expect(S.wa.length).toBeGreaterThan(5); expect(S.weights).toHaveLength(7);
  expect(S.events.length).toBe(3); expect(S.fees).toHaveLength(4); expect(S.fac).toHaveLength(9);
  expect(S.notices.length).toBeGreaterThan(0);
});

test('coachOf finds the member’s own trainer', () => {
  expect(coachOf(S)!.full_name).toBe('Priya Raman');
  expect(coachOf({ ...S, m: { ...S.m, trainer_id: null } })).toBeUndefined();
});

test('mealsFor lists the planned meals in meal order, with their names and times', () => {
  const ms = mealsFor(S, today());
  expect(ms.map((m) => m.name)).toEqual(['Breakfast', 'Mid-morning', 'Lunch', 'Evening snack', 'Dinner']);
  expect(ms.map((m) => m.time)).toEqual(['8:00', '11:00', '13:30', '17:00', '20:30']);
  expect(mealsFor(S, new Date(2020, 0, 1))).toEqual([]);
});

const logAt = (offset: number, meal: string, status: 'done' | 'skipped') => ({ member_id: 'x', gym_id: 'g', on_date: key(addDays(today(), offset)), meal, status });
const planAt = (offset: number, meal: string) => ({ id: `${offset}${meal}`, member_id: 'x', gym_id: 'g', on_date: key(addDays(today(), offset)), meal, items: 'Food', kcal: 300, protein_g: 20 });

test('adherence is the share of planned meals that were had, or null when nothing was planned or marked', () => {
  const a = adherence(S)!;
  expect(a).toBeGreaterThan(0); expect(a).toBeLessThanOrEqual(1);
  expect(adherence({ ...S, meals: [], logs: [] })).toBeNull();
  const marked = { ...S, meals: [], logs: [logAt(-1, 'lunch', 'done'), logAt(-1, 'dinner', 'skipped')] };   // no plan rows: the marked meals are the total
  expect(adherence(marked)).toBe(0.5);
  const planned = { ...S, meals: [planAt(-1, 'lunch'), planAt(-1, 'dinner'), planAt(-2, 'lunch'), planAt(-2, 'dinner')], logs: [logAt(-1, 'lunch', 'done')] };   // 1 had of 4 planned
  expect(adherence(planned)).toBe(0.25);
});

test('meals not yet marked count against the plan, today included, and a marked meal is never counted twice', () => {
  const t = key(today());
  const S1 = { ...S, meals: [planAt(0, 'breakfast'), planAt(0, 'lunch'), planAt(1, 'lunch')], logs: [logAt(0, 'breakfast', 'done')] };
  expect(mealTally(S1, t, t)).toEqual({ had: 1, total: 2 });   // tomorrow's meal is not counted yet
  expect(period(S1, t).meals).toBe(0.5);
  expect(mealTally({ ...S1, meals: [], logs: [] }, t, t)).toEqual({ had: 0, total: 0 });
  expect(period({ ...S1, meals: [], logs: [] }, t).meals).toBeNull();
});

test('this week and this month count the workouts that were planned, today’s included', () => {
  const w = weekPeriod(S), m = monthPeriod(S);
  expect(w.done).toBe(5); expect(w.planned).toBeGreaterThanOrEqual(w.done);
  expect(m.planned).toBeGreaterThan(0); expect(m.done).toBeLessThanOrEqual(m.planned);
  const todays = { ...S, wa: [{ id: 'a', on_date: key(today()), title: 'T', exercises: [], note: null, status: 'assigned' as const }] };
  expect(period(todays, key(today())).planned).toBe(1);   // not marked yet, but it was planned: 0 of 1 (FIT-128)
  expect(period(todays, key(today())).done).toBe(0);
  expect(period({ ...todays, wa: [{ ...todays.wa[0], status: 'skipped' as const }] }, key(today()))).toMatchObject({ done: 0, planned: 1 });
  expect(period({ ...todays, wa: [{ ...todays.wa[0], status: 'done' as const }] }, key(today())).done).toBe(1);
});

test('period reports the weight change since the start of the period', () => {
  const p = period(S, key(addDays(today(), -21)));
  expect(p.change).not.toBeNull(); expect(p.change!).toBeLessThan(0); // Arjun is losing weight
  expect(period({ ...S, weights: [] }, key(today())).change).toBeNull();
});

test('ticking a meal logs it, ticking again leaves it marked, and skipping replaces a tick', async () => {
  const dk = key(today());
  const had = await setMeal(S, dk, 'lunch', 'done');
  expect(logOf(had, today(), 'lunch')).toBe('done');
  expect(logOf(await setMeal(had, dk, 'lunch', 'done'), today(), 'lunch')).toBe('done');   // never cleared
  expect(logOf(await setMeal(had, dk, 'lunch', 'skipped'), today(), 'lunch')).toBe('skipped');
  expect(S.logs.filter((l) => l.on_date === dk)).toHaveLength(0); // the original data is not changed in place
});

test('marking a workout updates that workout only', async () => {
  const w = S.wa.find((x) => x.status === 'assigned')!;
  const next = await markWorkout(S, w.id, 'done');
  expect(next.wa.find((x) => x.id === w.id)!.status).toBe('done');
  expect(next.wa.filter((x) => x.status === 'done')).toHaveLength(S.wa.filter((x) => x.status === 'done').length + 1);
  await expect(markWorkout(S, 'missing', 'done')).rejects.toMatchObject({ message: 'Workout not found' });
  expect(await markWorkout(next, w.id, 'done')).toBe(next);   // marking it the same way again changes nothing
});

test('saving a weight checks the range, replaces today’s entry and updates current weight', async () => {
  await expect(saveWeight(S, 10)).rejects.toThrow('Enter your weight in kg');
  await expect(saveWeight(S, 400)).rejects.toThrow('Enter your weight in kg');
  const a = await saveWeight(S, 86.4), b = await saveWeight(a, 86.2);
  expect(b.m.current_weight).toBe(86.2);
  expect(b.weights.filter((x) => x.on_date === key(today()))).toEqual([{ on_date: key(today()), weight: 86.2 }]);
  expect(b.m.start_weight).toBe(S.m.start_weight);
});

test('saving a goal checks the numbers and keeps the old ones when a field is blank', async () => {
  await expect(saveGoal(S, { diet: 'veg', target: '10', height: '', goal: 'lose' })).rejects.toThrow('Target weight looks wrong');
  await expect(saveGoal(S, { diet: 'veg', target: '80', height: '50', goal: 'lose' })).rejects.toThrow('Height should be in cm, between 100 and 230');
  const next = await saveGoal(S, { diet: 'veg', target: '', height: '', goal: 'fit' });
  expect(next.m.target_weight).toBe(S.m.target_weight); expect(next.m.height_cm).toBe(S.m.height_cm);
  expect([next.m.diet_type, next.m.goal]).toEqual(['veg', 'fit']);
});
