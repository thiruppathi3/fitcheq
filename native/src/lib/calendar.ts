// The history calendar's rules, with no screen in them: which days a month or week shows, and what a day's dots and grey mean.
import { addDays, key, monday } from '@/lib/dates';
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
