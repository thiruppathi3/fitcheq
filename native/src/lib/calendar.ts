// The history calendar's rules, with no screen in them: which days a month or week shows, and what a day's dots and grey mean.
import { addDays, key, monday, today } from '@/lib/dates';
import { MEALS } from '@/lib/format';
import type { DietLog, MemberMeal, WorkoutAssignment } from '@/data/types';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

export interface CalData { meals: MemberMeal[]; logs: DietLog[]; wa: WorkoutAssignment[] }
export const emptyCal: CalData = { meals: [], logs: [], wa: [] };

// every day of the month's weeks, Monday to Sunday, including the few days of the neighbouring months that fill the first and last row
export function monthDays(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1), last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const start = monday(first), end = addDays(monday(last), 6), out: Date[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}
export const weekDays = (anchor: Date): Date[] => Array.from({ length: 7 }, (_, i) => addDays(monday(anchor), i));

export interface DayInfo {
  planned: boolean;      // something is on record for this day (a planned meal or workout, or a meal the member marked); if not, the day is greyed out
  workoutDone: boolean;  // a dot: the workout was done
  mealsHad: boolean;     // a dot: at least one meal was had
  words: string;         // the same thing for a screen reader
}
export function dayInfo(c: CalData, d: Date): DayInfo {
  const dk = key(d);
  const planned = c.meals.some((m) => m.on_date === dk) || c.wa.some((w) => w.on_date === dk) || c.logs.some((l) => l.on_date === dk);
  const workoutDone = c.wa.some((w) => w.on_date === dk && w.status === 'done');
  const mealsHad = c.logs.some((l) => l.on_date === dk && l.status === 'done');
  const words = !planned ? 'nothing planned' : workoutDone && mealsHad ? 'workout done, meals had' : workoutDone ? 'workout done' : mealsHad ? 'meals had' : 'nothing done';
  return { planned, workoutDone, mealsHad, words };
}

// Meals on a planned basis: every meal planned from `fromKey` to `toKey`, plus any meal that was marked on a day with no plan row. A planned meal nobody marked is not had.
export function tallyMeals(meals: MemberMeal[], logs: DietLog[], fromKey: string, toKey: string): { had: number; total: number } {
  const all = new Set<string>(), had = new Set<string>();
  for (const m of meals) if (m.on_date >= fromKey && m.on_date <= toKey) all.add(m.on_date + '|' + m.meal);
  for (const l of logs) if (l.on_date >= fromKey && l.on_date <= toKey) { all.add(l.on_date + '|' + l.meal); if (l.status === 'done') had.add(l.on_date + '|' + l.meal); }
  return { had: had.size, total: all.size };
}

export interface Glance {
  workoutsDone: number; workoutsPlanned: number;
  mealsHad: number; mealsPlanned: number;          // meals had out of meals planned
  bestStreak: number;                              // most workouts done in a row, over the planned workout days
  daysNothingDone: number;                         // past days with something planned where no workout was done and no meal had
  skipped: { meal: string; name: string; count: number }[];   // meals marked skipped, most first, only those skipped at least once
}

// The month at a glance for the month `anchor` is in, counted up to today (a month that has not started has nothing to count, so null).
// Same rules as the member app: against what was planned, today's included, and a streak is workouts done in a row.
export function monthGlance(c: CalData, anchor: Date, now: Date = today()): Glance | null {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1), last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  if (first > now) return null;
  const from = key(first), to = key(last < now ? last : now), tk = key(now);
  const wa = c.wa.filter((w) => w.on_date >= from && w.on_date <= to).sort((a, b) => (a.on_date < b.on_date ? -1 : 1));
  const { had, total } = tallyMeals(c.meals, c.logs, from, to);
  let best = 0, run = 0;
  for (const w of wa) { run = w.status === 'done' ? run + 1 : 0; best = Math.max(best, run); }
  let nothing = 0;
  for (let d = first; key(d) <= to; d = addDays(d, 1)) {
    if (key(d) >= tk) break;   // today is still in progress
    const i = dayInfo(c, d);
    if (i.planned && !i.workoutDone && !i.mealsHad) nothing++;
  }
  const counts = new Map<string, number>();
  for (const l of c.logs) if (l.status === 'skipped' && l.on_date >= from && l.on_date <= to) counts.set(l.meal, (counts.get(l.meal) ?? 0) + 1);
  const skipped = MEALS.map(([meal, name]) => ({ meal: meal as string, name: name as string, count: counts.get(meal) ?? 0 })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  return { workoutsDone: wa.filter((w) => w.status === 'done').length, workoutsPlanned: wa.length, mealsHad: had, mealsPlanned: total, bestStreak: best, daysNothingDone: nothing, skipped };
}
